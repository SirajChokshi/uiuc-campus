import type { FloorField } from '../../hifi-field.ts';
import { BEAMS, clamp, shine, smooth, washWall, type Fixture } from './fixtures.ts';

export const LOOK = {
  fill: 0.3,
  cap: 2.6,
  undo: 0.7,
  baked: 0.95, bare: 0.9,
  expand: 0.55,
  overhead: 0.4,
};
export const SLOTS = 8;
const CHUNK = 400;

export const lum = (a: Float32Array, k: number) => a[k * 3] * 0.2126 + a[k * 3 + 1] * 0.7152 + a[k * 3 + 2] * 0.0722;
export const capped = (r: number) => (r / (r / LOOK.cap + 1)) * (1 / LOOK.cap + 1);
export const kept = (d: number, limit: number) => 1 - smooth(limit * 0.7, limit, d);

export function moodOf(kind: string) {
  if (/bed|dorm|living|den|family|office/.test(kind)) return 1;
  if (/lounge|study|dining/.test(kind)) return 0.7;
  if (/bath|rest|shower|toilet|stair|corridor|lobby|laundry|elevator|storage|utility|garage/.test(kind)) return 0;
  return 0.5;
}

export interface Placed extends Fixture { space: number; room: number; limit: number }
export interface Layout {
  fixtures: Placed[];
  info: Float32Array;
  slots: Int16Array;
}

export class Spaces {
  readonly f: FloorField;
  readonly of: Int16Array;
  readonly from: Int32Array;
  readonly cells: number[][] = [];
  readonly mood: number[] = [];
  constructor(f: FloorField, kindOf: (id: string) => string) {
    this.f = f;
    const G = f.G, N = G.nx, byRoom = new Map<number, number>(), byId = new Map<string, number>();
    this.of = new Int16Array(G.n).fill(-1); this.from = new Int32Array(G.n).fill(-1);
    let edge: number[] = [];
    for (let k = 0; k < G.n; k++) {
      if (!f.open[k]) continue;
      let s = byRoom.get(f.room[k]);
      if (s === undefined) {
        const id = f.roomAt(G.cx(k), G.cz(k))!.id;
        s = byId.get(id);
        if (s === undefined) {
          s = this.cells.push([]) - 1;
          const all = f.together(id);
          for (const r of all) byId.set(r.id, s);
          this.mood.push(Math.max(...all.map((r) => moodOf(kindOf(r.id)))));
        }
        byRoom.set(f.room[k], s);
      }
      this.of[k] = s; this.from[k] = k; this.cells[s].push(k);
    }
    for (const cells of this.cells) for (const k of cells) edge.push(k);
    for (let pass = 0; pass < 4; pass++) {
      const next: number[] = [];
      for (const k of edge) for (const o of [1, -1, N, -N]) { const q = k + o; if (q >= 0 && q < G.n && this.from[q] < 0) { this.from[q] = this.from[k]; next.push(q); } }
      edge = next;
    }
  }
  near(x: number, z: number) {
    const G = this.f.G, k = G.at(x, z);
    if (k >= 0 && this.of[k] >= 0) return k;
    let best = -1, bd = Infinity;
    G.rect(x - 1, z - 1, x + 1, z + 1, (q, a, b) => { const d = Math.hypot(a - x, b - z); if (this.of[q] >= 0 && d < bd) { bd = d; best = q; } });
    return best;
  }
  wall(x: number, z: number, dx: number, dz: number, s: number) {
    for (let t = 0.3; t < 4; t += 0.1) { const k = this.f.G.at(x + dx * t, z + dz * t); if (k < 0 || this.of[k] !== s) return t; }
    return Infinity;
  }
}

type Found = { x: number; z: number; fixtures: Fixture[] }[];
export function layout(S: Spaces, found: Found, floor: number, clear: number): Layout {
  const job = laying(S, found, floor, clear);
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}
export function* laying(S: Spaces, found: Found, floor: number, clear: number): Generator<void, Layout> {
  const f = S.f, G = f.G, n = G.n, N = G.nx;
  const out: Layout = { fixtures: [], info: new Float32Array(n * 4), slots: new Int16Array(n * SLOTS).fill(-1) };
  const by: number[][] = S.cells.map(() => []);
  for (const { x, z, fixtures } of found) {
    const k = S.near(x, z);
    if (k < 0 || !S.mood[S.of[k]]) continue;
    const space = S.of[k];
    for (const q of fixtures) {
      if (q.power <= 0) continue;
      const lean = Math.hypot(...q.aim);
      if (q.kind === 'spot' && lean > 1e-3) washWall(q, S.wall(q.p[0], q.p[2], q.aim[0] / lean, q.aim[1] / lean, space), floor);
      by[space].push(out.fixtures.push({ ...q, space, room: f.room[k], limit: BEAMS[q.kind].range }) - 1);
    }
  }
  const F = out.fixtures;
  const A = new Float32Array(n), B = new Float32Array(n);
  for (let s = 0; s < S.cells.length; s++) {
    const cells = S.cells[s], mine = by[s];
    if (!mine.length) continue;
    yield;
    const cosy = new Set(mine.filter((i) => F[i].kind === 'lamp').map((i) => F[i].room));
    for (const i of mine) if (F[i].kind === 'ceiling' && cosy.has(F[i].room)) F[i].power *= LOOK.overhead;

    let sum = 0, logs = 0, sq = 0;
    for (const k of cells) { const l = lum(f.lamp, k), g = Math.log(Math.max(1e-3, l)); sum += l; logs += g; sq += g * g; }
    const mean = sum / cells.length, spread = Math.sqrt(Math.max(0, sq / cells.length - (logs / cells.length) ** 2));
    if (mean < 0.02) continue;

    const far = (i: number, k: number) => { const p = F[i].p, dx = p[0] - G.cx(k), dz = p[2] - G.cz(k); return Math.sqrt(dx * dx + dz * dz); };
    if (mine.length > SLOTS) {
      for (let gap = 1.5; gap <= 3 && mine.length > SLOTS; gap += 0.75) thin(F, mine, gap);
    }
    if (mine.length > SLOTS) {
      let k0 = 1;
      const q = new Float64Array(mine.length);
      for (let j = 0; j < cells.length; j++) {
        if (j % CHUNK === CHUNK - 1) yield;
        const k = cells[j];
        let m = 0;
        for (const i of mine) { const v = (far(i, k) + G.cell) / F[i].limit; if (v < k0) q[m++] = v; }
        if (m > SLOTS) k0 = q.subarray(0, m).sort()[SLOTS];
      }
      k0 = Math.max(0.25, k0 * 0.99);
      if (k0 < 1) for (const i of mine) F[i].limit *= k0;
    }
    for (let j = 0; j < cells.length; j++) {
      if (j % CHUNK === CHUNK - 1) yield;
      const k = cells[j];
      let m = 0;
      for (const i of mine) if (far(i, k) < F[i].limit + G.cell) {
        if (m < SLOTS) { out.slots[k * SLOTS + m++] = i; continue; }
        const here = mine.filter((j) => far(j, k) < F[j].limit + G.cell).sort((u, v) => far(u, k) / F[u].limit - far(v, k) / F[v].limit);
        out.slots.set(here.slice(0, SLOTS), k * SLOTS); break;
      }
    }

    const seen: number[] = [], owner: number[] = [], step = Math.max(1, Math.floor(cells.length / 240));
    for (let j = 0; j < cells.length; j += step) {
      if ((j / step) % 60 === 59) yield;
      const k = cells[j], x = G.cx(k), z = G.cz(k), here: [Fixture, number][] = [];
      for (let m = 0; m < SLOTS; m++) {
        const i = out.slots[k * SLOTS + m]; if (i < 0) break;
        here.push([F[i], kept(far(i, k), F[i].limit)]);
      }
      const at = (y: number, nx: number, ny: number, nz: number) => { let e = 0; for (const [q, w] of here) e += w * shine(q, x, floor + y, z, nx, ny, nz); seen.push(e); owner.push(f.room[k]); };
      at(0.05, 0, 1, 0); at(clear - 0.05, 0, -1, 0);
      for (const [ox, oz] of SIDES) if (S.of[k + ox + oz * N] !== s) { at(0.7, -ox, 0, -oz); at(Math.min(1.7, clear - 0.5), -ox, 0, -oz); }
    }
    const scale = balance(seen);
    if (!scale) continue;
    const flat = 1 - 0.5 * smooth(0.15, 0.5, spread);
    const rooms = new Map<number, { e: number[]; l: number; n: number; mean: number; scale: number }>();
    for (const k of cells) { let r = rooms.get(f.room[k]); if (!r) rooms.set(f.room[k], (r = { e: [], l: 0, n: 0, mean, scale })); r.l += lum(f.lamp, k); r.n++; }
    if (rooms.size > 1) {
      seen.forEach((e, j) => rooms.get(owner[j])!.e.push(e));
      for (const r of rooms.values()) {
        const own = r.e.length > 20 ? balance(r.e) : 0;
        if (own) { r.scale = Math.sqrt(scale * clamp(own, scale / 2, scale * 2)); r.mean = Math.sqrt(mean * Math.max(0.02, r.l / r.n)); }
      }
    }
    for (const k of cells) { const r = rooms.get(f.room[k])!; A[k] = r.mean; B[k] = r.scale; }
    if (rooms.size > 1) { yield* soften(S, cells, A); yield* soften(S, cells, B); }
    for (const k of cells) out.info.set([A[k], B[k], S.mood[s], flat], k * 4);
  }
  for (let k = 0; k < n; k++) {
    const q = S.from[k];
    if (q < 0 || q === k) continue;
    out.info.copyWithin(k * 4, q * 4, q * 4 + 4); out.slots.copyWithin(k * SLOTS, q * SLOTS, q * SLOTS + SLOTS);
  }
  return out;
}
function balance(seen: number[]) {
  const avg = (g: (e: number) => number) => seen.reduce((a, b) => a + g(b), 0) / seen.length;
  const ref = avg((e) => e);
  if (!(ref > 1e-4)) return 0;
  let scale = 1 / ref;
  for (let it = 0; it < 6; it++) scale = Math.min(3 / ref, scale / Math.max(0.2, avg((e) => capped(e * scale))));
  return scale;
}

function* soften(S: Spaces, cells: number[], a: Float32Array): Generator<void, void> {
  const G = S.f.G, R = Math.max(1, Math.round(1 / G.cell));
  for (let pass = 0; pass < 2; pass++) for (const stride of [1, G.nx]) {
    const src = a.slice();
    for (let j = 0; j < cells.length; j++) {
      if (j % (CHUNK * 2) === 0) yield;
      const k = cells[j];
      let sum = src[k], m = 1;
      for (const dir of [stride, -stride]) for (let t = 1; t <= R; t++) { const q = k + dir * t; if (S.of[q] !== S.of[k]) break; sum += src[q]; m++; }
      a[k] = sum / m;
    }
  }
}
function thin(F: Placed[], mine: number[], gap: number) {
  for (let a = 0; a < mine.length; a++) {
    const A = F[mine[a]];
    if (A.kind !== 'ceiling' && A.kind !== 'downlight') continue;
    for (let b = mine.length - 1; b > a; b--) {
      const B = F[mine[b]];
      if (B.kind !== A.kind || Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1], A.p[2] - B.p[2]) > gap) continue;
      const t = B.power / (A.power + B.power);
      A.p = [A.p[0] + (B.p[0] - A.p[0]) * t, A.p[1] + (B.p[1] - A.p[1]) * t, A.p[2] + (B.p[2] - A.p[2]) * t];
      A.power += B.power; B.power = 0; B.limit = 0; mine.splice(b, 1); break;
    }
  }
}
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

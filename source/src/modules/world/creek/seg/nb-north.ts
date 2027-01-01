import { COVER, FRINGE, MIX_RIPRAP, MIX_SOIL, Plant as Tuft, SCRUB, plant as tuft, vert } from '../../infra/earthworks/shared.ts';
import type { V } from '../../infra/kit.ts';
import type { Mesh } from '../../mesh.ts';
import { L as WORLD } from '../../surfaces.ts';
import { Line, clamp, lerp, noise, smooth } from '../../util.ts';
import { RIM, SHORE, across, groundAt, heightOn, stretchesOf, type Section, type Station } from '../course.ts';
import { carryTrack, fillApproaches, type Carried } from '../seams-creek-track.ts';
import { banks as shore, paint, quad, surface, type BankAt, type Bridge, type Channel, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Sink, type Species, type V3, type XZ } from '../kit/index.ts';

const CONCRETE: Finish = { layer: 'concrete', k: 0.95, wear: 0.5 };
const PALE: Finish = { layer: 'concrete', tint: 0xfff8ee, k: 1.15, wear: 0.2 };
const DARK: Finish = { layer: 'painted', tint: 0x34383a, wear: 0.3 };
const TRUSS: Finish = { layer: 'painted', tint: 0x6e3b2a, wear: 0.3 };
const LAWN: Finish = { layer: 'turf', ground: 'grass' };

const up = (p: V, h: number): V3 => [p[0], p[1] + h, p[2]];
const mix = (a: V, b: V, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const tone = (k: Mesh, c: V, r: number, g = r, b = r) => { k.c = [Math.min(255, c[0] * r), Math.min(255, c[1] * g), Math.min(255, c[2] * b)]; };
const lawnTone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

function look(k: Kit, layer: string, spare: string, tint: number, spareTint: number, b: number, wear: number): V {
  k.paint('tinted');
  const none = k.layer;
  k.paint(layer, tint, b, wear);
  if (k.layer === none) k.paint(spare, spareTint, b, wear);
  return [k.c[0], k.c[1], k.c[2]];
}
const bark = (k: Kit, b = 1) => look(k, 'polewood', 'timber', 0xe4e0dc, 0xc8c0b8, b, 0.6);


interface Stone { x: number; y: number; z: number; size: number; seed: number; up: V; water: number; big: boolean; dull?: boolean }
const STONES: shore.BankStyle = { looks: { pale: { layer: 'rockface', tint: 0xfff6ea, k: 1.45, wear: 0.2 }, fieldstone: { layer: 'rockface', tint: 0xd8ccbc, k: 0.9, wear: 0.5 } } };

function drawStones(c: Creek, list: Stone[]) {
  if (!list.length) return;
  const { x, z } = list[0];
  c.draw(x, z, (o) => {
    if (o.lod) return;
    for (const s of list) {
      if (!s.big && !o.near) continue;
      const v = (s.seed % 97) / 97;
      shore.stone(s.big ? o.flat : o.fine(s.x, s.z), s.x, s.y, s.z, {
        size: s.size, seed: s.seed, up: s.up, water: s.water, bury: 0.35, flat: 0.85 + v * 0.35, style: STONES,
        shape: s.seed % 3 ? 'block' : 'slab', surface: s.dull ? 'fieldstone' : 'pale', detail: o.near && (s.big || s.size > 0.6) ? 1 : 0,
      });
    }
  });
}


function limb(k: Kit, col: V, path: V[], r0: number, r1: number, N: number, cap = false, water = -1e9) {
  const i0 = k.n, M = path.length - 1;
  let along = 0, U: V | null = null;
  const rings: V[][] = [];
  for (let i = 0; i <= M; i++) {
    const T = norm(sub(path[Math.min(M, i + 1)], path[Math.max(0, i - 1)]));
    if (i) along += Math.hypot(...sub(path[i], path[i - 1]));
    U = U ? norm(sub(U, T.map((v) => v * dot(U!, T)))) : norm(cross(T, Math.abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
    const W = cross(U, T), r = lerp(r0, r1, i / M), ring: V[] = [];
    for (let j = 0; j <= N; j++) {
      const an = (j / N) * 6.2832, cs = Math.cos(an), sn = Math.sin(an), n = [U[0] * cs + W[0] * sn, U[1] * cs + W[1] * sn, U[2] * cs + W[2] * sn];
      const rr = r * (N > 5 ? 1 + 0.08 * Math.sin(i * 2.1 + (j % N) * 1.7) : 1), p = [path[i][0] + n[0] * rr, path[i][1] + n[1] * rr, path[i][2] + n[2] * rr];
      ring.push(p);
      tone(k, col, (0.65 + 0.45 * (n[1] * 0.5 + 0.5)) * lerp(0.6, 1, smooth(0, 0.2, p[1] - water)));
      k.v(p[0], p[1], p[2], n[0], n[1], n[2], (j / N) * r0 * 6.28, along);
    }
    rings.push(ring);
  }
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const p = i0 + i * (N + 1) + j, q = p + N + 1; k.idx.push(p, q, q + 1, p, q + 1, p + 1); }
  if (!cap) return;
  for (const [i, g] of [[0, -1], [M, 1]]) {
    const T = norm(sub(path[i], path[i - g])), c0 = k.n, e = path[i];
    tone(k, col, 1.5, 1.35, 1.15);
    k.v(e[0], e[1], e[2], T[0], T[1], T[2], 0, 0);
    for (let j = 0; j < N; j++) { const p = rings[i][j]; k.v(p[0], p[1], p[2], T[0], T[1], T[2], p[0] - e[0], p[1] - e[1] + p[2] - e[2]); }
    for (let j = 0; j < N; j++) { const p = c0 + 1 + j, q = c0 + 1 + ((j + 1) % N); if (g > 0) k.idx.push(c0, q, p); else k.idx.push(c0, p, q); }
  }
}


interface Node { x: number; y: number; z: number; n: V; a: number; b: number; l: number; c: number; u: number; v: number; rock?: boolean }
const node = (x: number, y: number, z: number): Node => ({ x, y, z, n: [0, 1, 0], a: 0, b: 0, l: 1, c: 1, u: x + 900, v: 256 + z + 1500 });

function normals(G: Node[][]) {
  for (let i = 0; i < G.length; i++) for (let j = 0; j < G[i].length; j++) {
    const A = G[Math.max(0, i - 1)][j], B = G[Math.min(G.length - 1, i + 1)][j], C = G[i][Math.max(0, j - 1)], D = G[i][Math.min(G[i].length - 1, j + 1)];
    const m = cross([B.x - A.x, B.y - A.y, B.z - A.z], [D.x - C.x, D.y - C.y, D.z - C.z]);
    if (Math.hypot(m[0], m[1], m[2]) > 1e-8) G[i][j].n = norm(m[1] < 0 ? [-m[0], -m[1], -m[2]] : m);
  }
  return G;
}

function lay(o: Sink, G: Node[][], blend: boolean, i0 = 0, i1 = G.length - 1, skin = false, step = 1, cols?: number[]) {
  const rows: number[] = [];
  for (let i = i0; i < i1; i += step) rows.push(i);
  rows.push(i1);
  const J = cols ?? G[0].map((_, j) => j);
  const made = new Map<number, number>();
  const id = (w: number, i: number, j: number) => {
    const key = (i * 256 + j) * 8 + w;
    let r = made.get(key);
    if (r !== undefined) return r;
    const q = G[i][j], [nx, ny, nz] = q.n;
    if (w === 0) { const g = o.world.g, t = 128 * lawnTone(q.x, q.z); g.layer = WORLD.grass; g.bias = 1; g.c = [t, t, t]; r = g.v(q.x, q.y, q.z, nx, ny, nz, q.x, q.z); }
    else if (w <= 4) { const rock = w > 2; r = vert(o.own(w & 1 ? COVER : FRINGE), q.x, q.y, q.z, nx, ny, nz, q.u, q.v, rock ? MIX_RIPRAP : MIX_SOIL, q.a, q.b, w & 1 ? 1 : q.c, q.l); }
    else { const k = o.flat.paint(w === 5 ? 'earth' : 'ballast', 0xffffff, (w === 5 ? 0.9 : 1.05) * q.l, 0.2); r = k.v(q.x, q.y + (skin ? 0.03 : 0), q.z, nx, ny, nz, q.x, q.z); }
    made.set(key, r);
    return r;
  };
  const cell = (m: Mesh, w: number, a: number, b: number, c: number, d: number) => { const p = id(w, a, c), q = id(w, b, c), r = id(w, b, d), s = id(w, a, d); m.up(p, q, r); m.up(p, r, s); };
  for (let n = 0; n + 1 < rows.length; n++) for (let m = 0; m + 1 < J.length; m++) {
    const a = rows[n], b = rows[n + 1], c = J[m], d = J[m + 1], Q = [G[a][c], G[b][c], G[b][d], G[a][d]];
    const lo = Math.min(Q[0].c, Q[1].c, Q[2].c, Q[3].c), hi = Math.max(Q[0].c, Q[1].c, Q[2].c, Q[3].c);
    if (!blend) {
      const A = (Q[0].a + Q[1].a + Q[2].a + Q[3].a) / 4, B = (Q[0].b + Q[1].b + Q[2].b + Q[3].b) / 4, C = (lo + hi) / 2;
      if (C > 0.5 && B > 0.45) cell(o.flat, 6, a, b, c, d);
      else if (C > 0.5 && A > 0.5) cell(o.flat, 5, a, b, c, d);
      else if (!skin) cell(o.world.g, 0, a, b, c, d);
      continue;
    }
    const rock = Q[0].rock && Q[1].rock ? 2 : 0;
    if (!skin && (lo > 0.99 || (lo > 0.8 && hi > 0.99))) { cell(o.own(COVER), 1 + rock, a, b, c, d); continue; }
    if (o.lod) { if (!skin) { if (lo + hi > 1.2) cell(o.own(COVER), 1 + rock, a, b, c, d); else cell(o.world.g, 0, a, b, c, d); } continue; }
    if (!skin) cell(o.world.g, 0, a, b, c, d);
    if (hi > 0.15) cell(o.own(FRINGE), 2 + rock, a, b, c, d);
  }
}

function solid(G: Node[][]) {
  const W = G[0].length, pos: number[] = [], idx: number[] = [];
  for (const r of G) for (const q of r) pos.push(q.x, q.y, q.z);
  for (let i = 0; i + 1 < G.length; i++) for (let j = 0; j + 1 < W; j++) {
    const a = i * W + j, b = a + W, A = G[i][j], B = G[i + 1][j], C = G[i + 1][j + 1];
    if ((B.x - A.x) * (C.z - A.z) - (B.z - A.z) * (C.x - A.x) < 0) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1);
  }
  const ring: XZ[] = [...G.map((r) => r[0]), ...G[G.length - 1].slice(1), ...G.slice(0, -1).reverse().map((r) => r[W - 1]), ...G[0].slice(1, -1).reverse()].map((q) => [q.x, q.z]);
  return { ring, pos, idx };
}


class Growth {
  private cells = new Map<number, number[]>();
  readonly list: Copy[] = [];
  readonly c: Creek; readonly on: boolean; readonly R: () => number;
  constructor(c: Creek, on: boolean) { this.c = c; this.on = on; this.R = c.rng('growth'); }
  add(x: number, y: number, z: number, cell: number, h: number, wide: number, light: number, lx = 0, lz = 0) {
    if (!this.on) return;
    const key = Math.floor(x / 32) * 4096 + Math.floor(z / 32);
    let g = this.cells.get(key);
    if (!g) this.cells.set(key, (g = []));
    g.push(x, y, z, cell, this.R() * 6.28, h, wide, light, lx, lz);
  }
  grass(x: number, y: number, z: number, h: number, lx = 0, lz = 0, light = 1) {
    const r = this.R();
    this.add(x, y - 0.1, z, r < 0.12 ? Tuft.Seeded : Tuft.Grass, h, 1.5 + this.R() * 0.6, light * (0.95 + 0.3 * this.R()), lx, lz);
  }
  leafy(x: number, y: number, z: number, h: number, light = 1) { this.add(x, y - 0.22 * h, z, Tuft.Bramble, h, 1.3, light * (0.9 + 0.25 * this.R())); }
  bush(x: number, y: number, z: number, size: number) {
    const R = this.R, cell = R() < 0.5 ? Tuft.Leaves : Tuft.LeavesAlt;
    this.add(x, y - 0.3 * size, z, Tuft.Bramble, 1.3 * size, 1.4, 0.95);
    for (let i = 0; i < 6; i++) {
      const a = R() * 6.28, r = (i ? 0.25 + R() * 0.45 : 0) * size, lift = (i ? 0.5 + R() * 0.45 : 1.0) * size * (1 - (r / size) * 0.45), h = (0.8 + R() * 0.5) * size;
      this.add(x + Math.cos(a) * r, y + lift - h / 2, z + Math.sin(a) * r, cell, h, 1.15, 0.9 + (lift / size) * 0.3, i ? Math.cos(a) * 0.5 : 0, i ? Math.sin(a) * 0.5 : 0);
    }
  }
  spray(x: number, y: number, z: number, h: number, cell: number, lx: number, lz: number) { this.add(x, y - h / 2, z, cell, h, 1.25, 0.8 + this.R() * 0.25, lx, lz); }
  plant(kind: Copy['kind'], x: number, y: number, z: number, w: number, h: number) {
    const [W, H] = GROWN[kind]!, sx = w / W, green = kind === 'drift_salvia' || kind === 'drift_shasta', r = this.R();
    this.list.push({ kind, x, y: y - 0.06 * sx, z, yaw: r * 6.28, sx, sy: clamp(h / H, sx * 0.7, sx * (green ? 1.6 : 1.35)), sz: sx, seed: r, color: green ? GREENS[Math.floor(r * 4)] : 0xffffff, paint: green ? 1 : 0 });
  }
  done() {
    this.c.copies(this.list);
    for (const g of this.cells.values()) this.c.draw(g[0], g[2], (o) => {
      if (o.lod) return;
      const k = o.own(SCRUB);
      for (let i = 0; i < g.length; i += 10) tuft(k, g[i], g[i + 1], g[i + 2], g[i + 3], g[i + 4], g[i + 5], g[i + 6], g[i + 7], g[i + 8], g[i + 9]);
    });
  }
}
const GROWN: Partial<Record<Copy['kind'], [number, number]>> = { drift_salvia: [1.25, 0.74], drift_shasta: [1.35, 0.68], fern: [1.1, 0.6], viburnum: [1.65, 1.5] };
const GREENS = [0x4c6c28, 0x56762c, 0x5e7a2c, 0x46682a];


const WOODS = 100;
const wooded = (s: number) => 1 - smooth(WOODS - 8, WOODS + 6, s);
const DECK = { x0: -923.3, x1: -915, z: -1397.4, hw: 0.8 };
const RAIL = { x: -879.22, z: -1546.81, dx: -0.9434, dz: -0.3317 };
const railAt = (u: number, v: number): XZ => [RAIL.x + RAIL.dx * u - RAIL.dz * v, RAIL.z + RAIL.dz * u + RAIL.dx * v];
const FACE = 3.6, OPEN = 2.5, SPAN = 3.5, MIDU = 0, DEEP = 1.5;
const WING = 3, wingAt = (v: number) => OPEN + 0.15 + 0.45 * clamp(v, 0, WING);
const JOIN = 7;
const southOf = (x: number, z: number) => (x - RAIL.x) * RAIL.dz - (z - RAIL.z) * RAIL.dx;

const stations = new Map<string, Station>();
function stationAt(at: BankAt) {
  if (!stations.size) for (const S of stretchesOf('nb-north')) for (let i = S.i0; i <= S.i1; i++) { const q = S.reach.st[i]; stations.set(`${S.index}:${q.x},${q.z}`, q); }
  return stations.get(`${at.stretch}:${at.x},${at.z}`);
}

function clearance(x: number, z: number, nx: number, nz: number) {
  for (let d = 0.5; d < 10; d += 0.1) {
    const px = x + nx * d, pz = z + nz * d;
    if (Math.abs(pz - DECK.z) < DECK.hw + 0.8 && ((px > DECK.x1 - 0.8 && px < DECK.x1 + 6) || (px < DECK.x0 + 0.8 && px > DECK.x0 - 6))) return d - 0.1;
  }
  return 99;
}

const armour = (s: number, len: number) => smooth(len - 12, len - 8, s);

function profile(at: BankAt): Profile {
  const k = at.side === 'left' ? 0 : 1, st = stationAt(at), s = at.s, end = at.len - s;
  const wob = noise(s / 9, k ? 7 : 0, 4) - 0.5, wood = wooded(s);
  const east = smooth(92, 100, s) * (1 - smooth(103, 107, s)), pool = smooth(103.5, 108, s) * (1 - smooth(111, 118, s)), west = smooth(112, 118, s) * (1 - smooth(126, 136, s));
  let half = (k ? 1.0 - 0.4 * east + 2.6 * pool + 0.6 * west : 1.05 + 0.8 * east - 0.45 * Math.max(pool, west * 0.8)) + wob * 0.4 * (1 - Math.max(pool, east));
  half = lerp(half, 1.3, smooth(8, 2, end));
  half = lerp(half, 1.5, 1 - smooth(14, 24, s));
  half = Math.max(0.6, half);
  const G = (o: number) => (st ? groundAt(st, k, o) : at.ground) - at.level;
  const drop = Math.max(0.4, G(half + 3));
  let run = clamp(drop * lerp(2.3, 2.2, wood), 2.3, 5.2) + wob * 0.8;
  run = lerp(run, 1.9, smooth(7, 1, end));
  run = lerp(run, 4.2, 1 - smooth(14, 24, s));
  if (st && end < 16) {
    const g = k ? 1 : -1;
    let most = 99;
    for (const e of [-2, 0, 2]) most = Math.min(most, clearance(at.x + st.nz * e, at.z - st.nx * e, st.nx * g, st.nz * g));
    for (const e of [-5, 5]) most = Math.min(most, clearance(at.x + st.nz * e, at.z - st.nx * e, st.nx * g, st.nz * g) + 1.5);
    half = Math.min(half, Math.max(0.6, most - 0.5));
    run = Math.min(run, Math.max(0.2, most - half));
  }
  run = Math.min(run, Math.max(0.3, at.half + at.room - half));
  const H = Math.max(0.3, G(half + run));
  const steep = k ? pool * 0.6 : east * 0.6;
  const shelf = lerp(0.12, 0.2, noise(s / 6, k + 3, 8)) * (1 - steep * 0.6);
  const T = [shelf, shelf + 0.16, 0.5, 0.68, 0.85];
  const form = (t: number) => { const f = (t - shelf) / (1 - shelf), e = f * 0.65 + f * f * (3 - 2 * f) * 0.35; return lerp(e, 1 - (1 - f) ** 1.8, steep); };
  const rough = (i: number) => (noise(s / 3.5, i * 1.3 + k * 9, 12) - 0.5) * 0.16;
  const shape: [number, number | null][] = T.map((t, i) => [t * run, i ? Math.min(H, 0.1 + (H - 0.1) * form(t) + rough(i) * Math.min(1, H)) : 0.1]);
  shape.push([run, null]);
  return { edge: 'natural', shift: half - at.half, shape, bare: true };
}

function toSpan(ch: Channel, r: Run): Partial<Channel> {
  const q = r.secs[JOIN], r3 = (p: XZ): XZ => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
  const secs = r.secs.slice(JOIN), edge = (k: number): XZ[] => {
    const g = k ? 1 : -1;
    return [railAt(MIDU + g * 2.3, -FACE + DEEP - 0.1), railAt(MIDU + g * 2.3, -FACE - WING), ...secs.map((m) => across(m.st, g * m.halves[k].o[SHORE]))];
  };
  const c0 = ch.course[0];
  return {
    outline: [[...edge(1), ...edge(0).reverse()].map(r3)],
    course: [{ ...c0, at: r3(railAt(MIDU, -FACE + DEEP - 0.1)) }, { ...c0, at: r3(railAt(MIDU, -FACE - WING)) }, { ...c0, level: q.level, at: r3([q.st.x, q.st.z]) }, ...ch.course.filter((p) => southOf(p.at[0], p.at[1]) > southOf(q.st.x, q.st.z) + 3)],
    extend: 0.6,
  };
}


const COLS = [0, 1, 2, 3, 4, 5, 6, 8];
const NC = COLS.length;

function dress(q: Node, s: number, len: number, h: number, f: number) {
  const { x, z } = q, n1 = noise(x / 4.5, z / 4.5, 21), n2 = noise(x / 1.5, z / 1.5, 22), wood = wooded(s);
  const arm = armour(s + (n1 - 0.5) * 3, len);
  const edge = lerp(0.3, 0.45, wood) * (0.5 + n1) + (n2 - 0.5) * 0.18;
  const mud = 1 - smooth(-0.15, 0.25, h - edge);
  const worn = lerp(smooth(0.55, 0.85, n1 * 0.7 + n2 * 0.3) * 0.6, 0.55 + 0.6 * (n1 * 0.6 + n2 * 0.4 - 0.3), wood) * (1 - smooth(lerp(0.5, 0.8, wood), 1, f));
  q.a = h < 0 ? 1 : Math.max(mud, worn);
  q.b = 0.45 * (1 - smooth(-0.05, 0.12, h)) * smooth(0.6, 0.85, noise(x / 4, z / 4, 23));
  const reach = lerp(0.95, 1.05, wood) + (n1 - 0.5) * 0.3;
  q.c = h < 0.05 ? 1 : 1 - smooth(reach - 0.3, reach, f);
  q.l = (1 - 0.42 * (1 - smooth(-0.02, 0.3, h))) * (0.9 + 0.14 * n1) * lerp(0.92, 0.95, wood);
  if (h < 0) q.l = 0.6;
  if (s > len - 15) {
    q.rock = true;
    const k = arm * (1 - smooth(0.45, 0.8, f + (n2 - 0.5) * 0.3));
    q.a = Math.max(smooth(0, 0.5, k) * 0.8, h < 0 ? 0.5 : 0);
    q.b = smooth(0.3, 0.9, k);
    q.c = h < 0.05 ? 1 : smooth(0, 0.4, k);
    q.l = lerp(q.l, 1.15 * (1 - 0.35 * (1 - smooth(0, 0.25, h))), k);
  }
  if (Math.abs(z - DECK.z) < 1.6) q.l *= lerp(0.65, 1, smooth(0.8, 1.6, Math.abs(z - DECK.z)));
  if (f >= 1) q.c = 0;
}

function halfRow(q: Section, k: number, len: number): Node[] {
  const h = q.halves[k], W = h.o[RIM] - h.o[SHORE] || 1;
  return COLS.map((j) => {
    const o = h.o[j], y = h.y[j], [x, z] = across(q.st, k ? o : -o);
    const n = node(x, y, z);
    dress(n, q.s, len, y - q.level, (o - h.o[SHORE]) / W);
    n.u = q.s + k * 40; n.v = 64 + o + (y - q.level) * 0.6;
    return n;
  });
}

function banks(c: Creek, r: Run, blend: boolean) {
  for (const k of [0, 1]) {
    const G: Node[][] = [];
    for (let i = JOIN; i < r.secs.length; i++) {
      const q = r.secs[i], row = halfRow(q, k, r.len), h = q.halves[k];
      for (const [d, lift] of [[0.4, 0.03], [0.8, -0.06]]) { const [x, z] = across(q.st, (k ? 1 : -1) * (h.o[RIM] + d)), n = node(x, c.grade(x, z) + lift, z); n.c = 0; row.push(n); }
      if (q.s > 103 && q.s < 112) {
        const p = G[G.length - 1], m = r.section((q.s + r.secs[i - 1].s) / 2), mid = halfRow(m, k, r.len);
        for (const j of [NC, NC + 1]) { const n = node((p[j].x + row[j].x) / 2, (p[j].y + row[j].y) / 2, (p[j].z + row[j].z) / 2); n.c = 0; mid.push(n); }
        G.push(mid);
      }
      G.push(row);
    }
    normals(G);
    for (const row of G) for (const j of [NC - 1, NC, NC + 1]) row[j].n = Array.from(c.M.t.normal(row[j].x, row[j].z));
    for (let i = 0; i < G.length - 1; i += 24) {
      const e = Math.min(G.length - 1, i + 24), m = G[(i + e) >> 1][0];
      c.draw(m.x, m.z, (o) => {
        if (o.lod) lay(o, G, blend, i, e, false, 8, [0, 2, 4, 6, NC - 1, NC + 1]);
        else if (!blend) lay(o, G, blend, i, e, false, 2, [0, 1, 2, 3, 4, 6, NC - 1, NC]);
        else lay(o, G, blend, i, e);
      });
    }
  }
}


function frame(x: number, z: number, ux: number, uz: number, vx: number, vz: number) {
  return {
    P: (u: number, v: number, y: number): V3 => [x + ux * u + vx * v, y, z + uz * u + vz * v],
    U: [ux, 0, uz], V: [vx, 0, vz],
    box(k: Kit, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, r = 0) {
      k.block(this.P((u0 + u1) / 2, (v0 + v1) / 2, (y0 + y1) / 2), this.U, [0, 1, 0], this.V, Math.abs(u1 - u0) / 2, (y1 - y0) / 2, Math.abs(v1 - v0) / 2, r, false);
    },
  };
}
type Frame = ReturnType<typeof frame>;

function stained(k: Kit, a: V, b: V, y0: number, ta: number, tb: number, n: V, f: Finish, wet: number) {
  paint(k, f);
  const c = k.c.slice(), l = Math.hypot(b[0] - a[0], b[2] - a[2]), mid = Math.min(wet + 0.5, Math.min(ta, tb) - 0.05);
  const rows: [number, number, number][] = mid > y0 + 0.1 ? [[y0, y0, 0.5], [mid, mid, 0.92], [ta, tb, 1.02]] : [[y0, y0, 0.6], [ta, tb, 1]];
  for (let i = 0; i + 1 < rows.length; i++) {
    const [p, q] = [rows[i], rows[i + 1]];
    quad(k, [[a[0], p[0], a[2]], [b[0], p[1], b[2]], [b[0], q[1], b[2]], [a[0], q[0], a[2]]], n, [[a[0] + a[2], p[0]], [a[0] + a[2] + l, p[1]], [a[0] + a[2] + l, q[1]], [a[0] + a[2], q[0]]], undefined, (j) => tone(k, c, j < 2 ? p[2] : q[2]));
  }
  k.c = [c[0], c[1], c[2]];
}

function wing(o: Sink, a: V, b: V, ta: number, tb: number, y0: number, n: V, thick: number, f: Finish, wet: number) {
  const k = o.mid, A2 = [a[0] - n[0] * thick, 0, a[2] - n[2] * thick], B2 = [b[0] - n[0] * thick, 0, b[2] - n[2] * thick], D = norm([b[0] - a[0], 0, b[2] - a[2]]);
  if (o.lod) paint(k, f).faceTo([a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], tb, b[2]], [a[0], ta, a[2]], n[0], 0, n[2]);
  else stained(k, a, b, y0, ta, tb, n, f, wet);
  paint(k, f, 1.06).faceTo([a[0], ta, a[2]], [b[0], tb, b[2]], [B2[0], tb, B2[2]], [A2[0], ta, A2[2]], 0, 1, 0);
  paint(k, f, 0.9).faceTo([A2[0], y0, A2[2]], [B2[0], y0, B2[2]], [B2[0], tb, B2[2]], [A2[0], ta, A2[2]], -n[0], 0, -n[2]);
  k.faceTo([b[0], y0, b[2]], [B2[0], y0, B2[2]], [B2[0], tb, B2[2]], [b[0], tb, b[2]], D[0], 0, D[2]);
  k.faceTo([a[0], y0, a[2]], [A2[0], y0, A2[2]], [A2[0], ta, A2[2]], [a[0], ta, a[2]], -D[0], 0, -D[2]);
}

function throat(o: Sink, F: Frame, w: number, y0: number, y1: number, deep: number, f: Finish) {
  const k = o.flat;
  if (o.lod) { k.paint('matte', 0x141414, 0.5, 0).faceTo(F.P(-w, 0.03, y0), F.P(w, 0.03, y0), F.P(w, 0.03, y1), F.P(-w, 0.03, y1), F.V[0], 0, F.V[2]); return; }
  paint(k, f);
  const c = k.c.slice();
  const side = (q: V[], n: V) => quad(k, q, n, [[0, 0], [deep, 0], [deep, 2], [0, 2]], undefined, (i) => tone(k, c, i === 0 || i === 3 ? 0.55 : 0.06));
  for (const g of [-1, 1]) side([F.P(g * w, 0, y0), F.P(g * w, -deep, y0), F.P(g * w, -deep, y1), F.P(g * w, 0, y1)], [-F.U[0] * g, 0, -F.U[2] * g]);
  side([F.P(-w, 0, y1), F.P(-w, -deep, y1), F.P(w, -deep, y1), F.P(w, 0, y1)], [0, -1, 0]);
  side([F.P(-w, 0, y0), F.P(-w, -deep, y0), F.P(w, -deep, y0), F.P(w, 0, y0)], [0, 1, 0]);
  k.paint('matte', 0x0c0c0c, 0.5, 0).faceTo(F.P(-w, -deep, y0), F.P(w, -deep, y0), F.P(w, -deep, y1), F.P(-w, -deep, y1), F.V[0], 0, F.V[2]);
}

function culvert(c: Creek, r: Run) {
  r.ownEnd(1);
  const q = r.secs[r.secs.length - 1], L = q.level, F = frame(q.st.x, q.st.z - 0.1, 1, 0, 0, -1);
  const g = c.grade(q.st.x, q.st.z + 0.3), top = g + 0.03, w = 1.4, roof = top - 0.3, foot = L - 0.6, back = -0.35;
  const m = r.section(r.len - 1.9);
  const wings = [0, 1].map((k) => {
    const s = k ? -1 : 1, h = m.halves[k], [x, z] = across(m.st, (k ? 1 : -1) * (h.o[RIM] - 0.1)), a = F.P(s * (w + 0.25), 0, 0), b: V3 = [x, 0, z];
    const D = norm([b[0] - a[0], 0, b[2] - a[2]]), n = [-D[2] * s, 0, D[0] * s];
    return { a, b, n: n[0] * s > 0 ? [-n[0], 0, -n[2]] : n, s, tb: c.grade(x, z) + 0.02 };
  });
  c.draw(q.st.x, q.st.z, (o) => {
    const k = paint(o.mid, CONCRETE), e = w + 0.45;
    if (o.lod) F.box(k, -e, e, back, 0, foot, top);
    else {
      for (const s of [-1, 1]) stained(k, F.P(s * w, 0, 0), F.P(s * e, 0, 0), foot, top, top, F.V, CONCRETE, L);
      paint(k, CONCRETE, 1.02).faceTo(F.P(-w, 0, roof), F.P(w, 0, roof), F.P(w, 0, top), F.P(-w, 0, top), 0, 0, -1);
      paint(k, CONCRETE, 1.08);
      F.box(k, -e, e, back, 0.04, top - 0.1, top + 0.01, 0.02);
      paint(k, CONCRETE, 0.9).faceTo(F.P(-e, back, top - 0.4), F.P(e, back, top - 0.4), F.P(e, back, top), F.P(-e, back, top), 0, 0, 1);
    }
    throat(o, F, w, L - 0.25, roof, 0.3, CONCRETE);
    for (const W of wings) wing(o, W.a, W.b, top, W.tb, foot, W.n, 0.3, CONCRETE, L);
    const gm = surface(o, LAWN, q.st.x, q.st.z);
    for (const W of wings) {
      const h = q.halves[W.s > 0 ? 0 : 1], [x, z] = across(q.st, (W.s > 0 ? -1 : 1) * (h.o[RIM] + 0.5)), y = c.grade(x, z) + 0.02;
      const pts = [[W.a[0] - W.n[0] * 0.2, top - 0.02, W.a[2] - W.n[2] * 0.2], [W.b[0] - W.n[0] * 0.2, W.tb - 0.02, W.b[2] - W.n[2] * 0.2], [x + W.s * 0.6, y, z], [W.a[0], g + 0.02, q.st.z + 0.4]];
      quad(gm, pts, [0, 1, 0], pts.map((p) => [p[0], p[2]]));
    }
  });
}

function guardrail(c: Creek, x0: number, x1: number, z: number) {
  const y = c.grade((x0 + x1) / 2, z), A: V3 = [x0, y, z], B: V3 = [x1, y, z], n = Math.round((x1 - x0) / 1.9);
  c.wall([A, B], 0.75, 0.2, 'railing');
  c.draw(x0, z, (o) => {
    const k = o.mid.paint('steel', 0x5a5c5c, 1, 0.35), H = 0.6;
    if (o.lod) { k.strut(up(A, H), up(B, H), 0.08, 0.3); return; }
    const W = [[0, -0.155], [0.08, -0.1], [0.08, -0.06], [0.01, 0], [0.08, 0.06], [0.08, 0.1], [0, 0.155], [-0.01, 0.155], [0.07, 0.1], [0.07, 0.06], [0, 0], [0.07, -0.06], [0.07, -0.1], [-0.01, -0.155]];
    const path = [[x0 - 0.35, y + H, z - 0.02], [x0 - 0.2, y + H, z + 0.1], [x1 + 0.2, y + H, z + 0.1], [x1 + 0.35, y + H, z - 0.02]];
    k.sweep(W, path, { caps: true });
    paint(k, DARK);
    for (let i = 0; i <= n; i++) {
      const p = mix(A, B, i / n);
      k.strut(up(p, -0.3), up(p, H + 0.12), 0.1, 0.12);
      if (o.near) paint(o.fine(p[0], p[2]), DARK).strut([p[0], y + H, z], [p[0], y + H, z + 0.11], 0.1, 0.24);
    }
  });
}

function recessed(G: Node[][], g: number, floor: number) {
  const S = solid(G), W = G[0].length, mid = (W - 1) / 2, i0 = S.pos.length / 3, flipped = S.idx[1] !== W;
  const back = G[0].slice(mid - 3, mid + 4).map((n) => {
    const [x, z] = railAt((n.x - RAIL.x) * RAIL.dx + (n.z - RAIL.z) * RAIL.dz, g * (FACE - DEEP));
    S.pos.push(x, Math.min(n.y, floor + 0.4), z);
    return [x, z] as XZ;
  });
  for (let j = 0; j < 6; j++) {
    const a = i0 + j, b = mid - 3 + j;
    if (flipped) S.idx.push(a, b + 1, b, a, a + 1, b + 1); else S.idx.push(a, b, b + 1, a, b + 1, a + 1);
  }
  const p = (n: Node): XZ => [n.x, n.z], last = G[G.length - 1];
  S.ring = [...G.map((r) => p(r[0])), ...last.slice(1).map(p), ...G.slice(0, -1).reverse().map((r) => p(r[W - 1])),
    ...G[0].slice(mid + 3, W - 1).reverse().map(p), back[6], back[0], ...G[0].slice(1, mid - 2).reverse().map(p)];
  return S;
}

const beds = new WeakMap<Creek, (u: number) => number>();
const CROSSING = { at: railAt, half: SPAN, face: FACE, reach: 22 }, carried = new WeakMap<Creek, Carried>();
const filled = (c: Creek, u: number, v: number, gr: number) => carried.get(c)?.fill(u, v, gr) ?? gr;
function bedOf(c: Creek) {
  let f = beds.get(c);
  if (f) return f;
  const T = carryTrack(c, CROSSING);
  if (T) { carried.set(c, T); f = (u) => T.track.base(...railAt(MIDU + u, 0)); beds.set(c, f); return f; }
  const raw = Array.from({ length: 61 }, (_, i) => { const u = (i - 30) * 2, g = c.grade(...railAt(MIDU + u, 0)); return Math.max(g, Math.min(g + 0.3, Math.max(c.grade(...railAt(MIDU + u, 1.2)), c.grade(...railAt(MIDU + u, -1.2))))); });
  let y = raw;
  for (let pass = 0; pass < 2; pass++) y = y.map((_, i) => { let sum = 0; for (let k = -6; k <= 6; k++) sum += y[clamp(i + k, 0, 60)]; return clamp(sum / 13, raw[i] - 0.04, raw[i] + 0.22); });
  const Y = y;
  f = (u) => { const q = clamp(u / 2 + 30, 0, 59.99), i = Math.floor(q); return lerp(Y[i], Y[i + 1], q - i); };
  beds.set(c, f);
  return f;
}

function deckOf(c: Creek) {
  const bed = bedOf(c), a = bed(-SPAN) - 0.1, b = bed(SPAN) - 0.1;
  return (u: number) => lerp(a, b, (u + SPAN) / (2 * SPAN));
}

function span(c: Creek, g: number, floor: number, wet: number, wingTop: (s: number) => [number, number]) {
  const [x, z] = railAt(MIDU, g * FACE), F = frame(x, z, RAIL.dx, RAIL.dz, -RAIL.dz * g, RAIL.dx * g);
  const at = (u: number, v: number) => { const p = F.P(u, v, 0); return c.grade(p[0], p[2]); };
  const deck = deckOf(c), bed = bedOf(c), under = (u: number) => deck(u) - 0.5, top = (u: number) => deck(u) + 0.25, foot = floor - 0.5;
  c.wall([F.P(-SPAN, -0.15, foot), F.P(SPAN, -0.15, foot)], Math.max(top(-SPAN), top(SPAN)) - foot, 0.3);
  const lid = (u: number, v: number): XZ => { const p = F.P(u, v, 0); return [p[0], p[2]]; };
  c.platform([lid(-OPEN - 0.2, -DEEP - 0.1), lid(OPEN + 0.2, -DEEP - 0.1), lid(OPEN + 0.2, -0.1), lid(-OPEN - 0.2, -0.1)], carried.has(c) ? (a, b) => deck((a - RAIL.x) * RAIL.dx + (b - RAIL.z) * RAIL.dz) + 0.1 : (a, b) => c.grade(a, b));
  const wings = [-1, 1].map((s) => {
    const A = F.P(s * wingAt(0), 0, 0), B = F.P(s * wingAt(WING), WING, 0), D = norm(sub(B, A));
    let n = [-D[2], 0, D[0]];
    if (dot(n, F.U) * s > 0) n = [-n[0], 0, -n[2]];
    const [ta, tb] = wingTop(s), off = (p: V): V3 => [p[0] - n[0] * 0.2, foot, p[2] - n[2] * 0.2];
    c.wall([off(A), off(B)], Math.min(ta, tb) - foot, 0.4);
    return { A, B, n, ta, tb };
  });
  c.draw(x, z, (o) => {
    const k = paint(o.mid, PALE), T = 0.4;
    const k2 = o.flat.paint('ballast', 0xe0d6cc, 0.85, 0.1);
    const strip = (U: number[], row: (u: number) => V[]) => {
      for (let i = 0; i + 1 < U.length; i++) {
        const A = row(U[i]), B = row(U[i + 1]);
        for (let j = 0; j + 1 < A.length; j++) k2.faceTo(A[j], B[j], B[j + 1], A[j + 1], F.V[0] * j * 0.5, 1, F.V[2] * j * 0.5);
      }
    };
    const back = -FACE + 1.5;
    strip([-SPAN + 0.1, 0, SPAN - 0.1], (u) => [F.P(u, back, bed(u) + 0.14), F.P(u, -0.35, deck(u) + 0.05)]);
    if (!carried.has(c)) for (const s of [-1, 1]) strip([SPAN - 0.2, 6, 9, 12, 16].map((u) => s * u), (u) => {
      const b = bed(u) - (Math.abs(u) > 15 ? 0.6 : 0), hi = (v: number, y: number) => F.P(u, v, Math.max(y, at(u, v) - 0.05));
      return [hi(back, b + 0.14), hi(-0.3, b - 0.3), F.P(u, 1.2, at(u, 1.2) - 0.5)];
    });
    const slab = (u0: number, u1: number, lo: (u: number) => number, hi: (u: number) => number, v0: number, v1: number) => {
      k.faceTo(F.P(u0, v1, lo(u0)), F.P(u1, v1, lo(u1)), F.P(u1, v1, hi(u1)), F.P(u0, v1, hi(u0)), F.V[0], 0, F.V[2]);
      k.faceTo(F.P(u0, v0, hi(u0)), F.P(u1, v0, hi(u1)), F.P(u1, v1, hi(u1)), F.P(u0, v1, hi(u0)), 0, 1, 0);
      k.faceTo(F.P(u0, v0, lo(u0)), F.P(u1, v0, lo(u1)), F.P(u1, v0, hi(u1)), F.P(u0, v0, hi(u0)), -F.V[0], 0, -F.V[2]);
      for (const [u, s] of [[u0, -1], [u1, 1]]) k.faceTo(F.P(u, v0, lo(u)), F.P(u, v1, lo(u)), F.P(u, v1, hi(u)), F.P(u, v0, hi(u)), F.U[0] * s, 0, F.U[2] * s);
    };
    slab(-SPAN, SPAN, under, top, -T, 0.2);
    if (!o.lod) { paint(k, PALE, 1.08); slab(-SPAN - 0.05, SPAN + 0.05, (u) => top(u) - 0.12, (u) => top(u) + 0.03, -T - 0.03, 0.25); }
    for (const s of [-1, 1]) {
      const a = s * OPEN, b = s * (SPAN - 0.05);
      wing(o, F.P(a, 0.02, 0), F.P(b, 0.02, 0), under(a), under(b), foot, F.V, 0.6, PALE, wet);
      if (!o.lod) { paint(k, PALE, 0.95); slab(Math.min(a - s * 0.05, b + s * 0.05), Math.max(a - s * 0.05, b + s * 0.05), (u) => under(u) - 0.2, under, -0.6, 0.08); }
    }
    for (const W of wings) wing(o, W.A, W.B, W.ta, W.tb, foot, W.n, 0.4, PALE, wet);
    if (o.lod) throat(o, F, OPEN, floor, under(0), 1, PALE);
    else {
      paint(o.flat, PALE);
      const cc = o.flat.c.slice(), D = DEEP - 0.1, sh = (i: number) => tone(o.flat, cc, i === 0 || i === 3 ? 0.5 : 0.07);
      const uv = [[0, 0], [D, 0], [D, 2], [0, 2]];
      for (const s of [-1, 1]) quad(o.flat, [F.P(s * OPEN, 0, foot), F.P(s * OPEN, -D, foot), F.P(s * OPEN, -D, under(s * OPEN)), F.P(s * OPEN, 0, under(s * OPEN))], [-F.U[0] * s, 0, -F.U[2] * s], uv, undefined, sh);
      quad(o.flat, [F.P(-OPEN, 0, under(-OPEN)), F.P(-OPEN, -D, under(-OPEN)), F.P(OPEN, -D, under(OPEN)), F.P(OPEN, 0, under(OPEN))], [0, -1, 0], uv, undefined, sh);
      quad(o.flat, [F.P(-OPEN, 0, floor), F.P(-OPEN, -D, floor), F.P(OPEN, -D, floor), F.P(OPEN, 0, floor)], [0, 1, 0], uv, undefined, sh);
      o.flat.paint('matte', 0x0c0c0c, 0.5, 0).faceTo(F.P(-OPEN, -D, foot), F.P(OPEN, -D, foot), F.P(OPEN, -D, under(OPEN)), F.P(-OPEN, -D, under(-OPEN)), F.V[0], 0, F.V[2]);
    }
  });
}

function wingTops(c: Creek, g: number) {
  const deck = deckOf(c);
  return (s: number): [number, number] => {
    const ta = deck(s * OPEN) - 0.35, gr = c.grade(...railAt(MIDU + s * (wingAt(WING) + 0.5), g * (FACE + WING)));
    if (carried.has(c)) return [ta, Math.min(ta, gr + (ta - gr) * 0.3)];
    return [ta, Math.min(gr, ta) - (g < 0 ? 0.55 : 0.4)];
  };
}

function forebay(c: Creek, r: Run, blend: boolean) {
  r.ownEnd(0, { collide: false });
  const q = r.secs[JOIN], L = r.secs[0].level, floor = L - 0.25, tops = wingTops(c, -1);
  const far = southOf(q.st.x, q.st.z) - FACE, OUT = 9.5;
  const J = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const front = (j: number, v: number) => { const w = wingAt(v); return [0, 1.2, 2.3, w + 0.05, w + 0.3, lerp(w + 0.3, OUT, 0.2), lerp(w + 0.3, OUT, 0.4), lerp(w + 0.3, OUT, 0.6), lerp(w + 0.3, OUT, 0.8), OUT][j]; };
  const cols: [number, number][] = [...J.slice().reverse().map((j): [number, number] => [-1, j]), ...J.slice(1).map((j): [number, number] => [1, j])];
  const V = [0, WING / 2, WING, ...[1, 2, 3, 4, 5, 6, 7].map((i) => lerp(WING, far, i / 7))];
  const G = V.map((v, i) => {
    const t = clamp((v - WING) / (far - WING), 0, 1), e = t * t * (3 - 2 * t), open = smooth(0, 0.45, t);
    return cols.map(([g, j]) => {
      const h = q.halves[g < 0 ? 0 : 1], out = j > RIM, o = out ? h.o[RIM] + 3.5 : h.o[j], U = g * front(j, v);
      const [ax, az] = railAt(MIDU + U, -FACE - v), [bx, bz] = across(q.st, g * o), x = lerp(ax, bx, t), z = lerp(az, bz, t);
      const [ta, tb] = tops(g), held = lerp(ta, tb, Math.min(1, v / WING)) - 0.1, gr = j > 3 && j <= RIM ? filled(c, U, FACE + v, c.grade(x, z)) : c.grade(x, z);
      const yb = out ? c.grade(bx, bz) : h.y[j], f = clamp((o - h.o[SHORE]) / (h.o[RIM] - h.o[SHORE]), 0, 1);
      const ya = j < 2 ? floor : j === 2 ? L : j === 3 ? L + 0.12 : v === 0 ? gr : lerp(held, gr, smooth(4, 7, j));
      const even = j < 3 ? lerp(ya, yb, e) : L + (gr - L) * Math.min(1, 0.15 + f);
      let y = i === V.length - 1 ? yb : out ? gr : lerp(lerp(ya, Math.min(even, gr), open), yb, e);
      if (carried.has(c) && j > 3 && i < V.length - 1) y = Math.max(y, lerp(held - Math.max(0, Math.abs(U) - wingAt(v) - 0.5) * 0.3, y, smooth(WING, WING + 3, v)));
      const n = node(x, y, z);
      dress(n, lerp(0, q.s, t), r.len, n.y - L, f);
      n.a *= lerp(0.6, 1, t);
      n.u = v + 300; n.v = 128 + g * (o + (y - L) * 0.8);
      const stony = (1 - smooth(0, 0.5, t + (noise(x / 2, z / 2, 5) - 0.5) * 0.4)) * (1 - smooth(0.05, 0.4, f));
      n.b = Math.max(n.b, stony * 0.5); n.c = Math.max(n.c, stony);
      if (out) n.c = 0;
      else if (j === RIM) n.c = 0.5 * (1 - t);
      return n;
    });
  });
  normals(G);
  c.reshape({ ...recessed(G, -1, floor), finish: null, edge: null, trees: false, key: 'grass' });
  c.draw(q.st.x, q.st.z, (o) => lay(o, G, blend, 0, V.length - 1, false, o.lod ? 4 : 1, o.lod ? [0, 3, 6, 7, 9, 11, 12, 15, 18] : undefined));
  span(c, -1, floor, L, tops);
}

function swale(c: Creek, r: Run, blend: boolean) {
  r.ownEnd(0, { collide: false }); r.ownEnd(1, { collide: false });
  const mouth = deckOf(c)(0) - 1.25 - (carried.get(c)?.lift(0) ?? 0), tops = wingTops(c, 1), OUT = 9;
  const J = [0, 1, 2, 3, 4, 5, 6, 7], cols: [number, number][] = [...J.slice().reverse().map((j): [number, number] => [-1, j]), ...J.slice(1).map((j): [number, number] => [1, j])];
  const OPENU = [0, 1.2, 2.4, 3.6, 4.8, 6.2, 7.6, OUT];
  const row = (s: number, left: number, turn: number) => {
    const q = r.section(s), fade = smooth(0.2, 16, s), into = 1 - smooth(WING, 18, left), soft = smooth(WING, 10, left), near = 1 - smooth(0, 16, left);
    const depth = 0.2 * fade * (0.7 + 0.6 * noise(s / 8, 1, 3)) + 0.25 * (1 - smooth(8, 28, left));
    return cols.map(([g, j]) => {
      const w = wingAt(left), held = [0, 1, 1.9, w + 0.05, w + 0.3, lerp(w + 0.3, OUT, 0.33), lerp(w + 0.3, OUT, 0.66), OUT][j];
      const au = lerp(held, OPENU[j], soft), wob = (noise(s / 12, 5, 7) - 0.5) * 1.2 * (1 - au / OUT) * (1 - into);
      const A = across(q.st, g * au + wob), B = railAt(MIDU + g * au, FACE + left), x = lerp(A[0], B[0], turn), z = Math.max(-1609.6, lerp(A[1], B[1], turn)), gr = j > 3 && j < 7 ? filled(c, au, FACE + left, c.grade(x, z)) : c.grade(x, z);
      let y = gr - depth * (1 - smooth(0.5, lerp(4.5, 7, near), au));
      const [ta, tb] = tops(g), low = mouth + Math.max(0, au - 1.5) * 0.08;
      const back = left === 0 ? gr : lerp(lerp(ta, tb, Math.min(1, left / WING)) - 0.12, y, smooth(4, 7, j));
      const boxed = j < 4 ? low : back, bowl = lerp(low, y, smooth(1.5, 8, au));
      y = Math.min(Math.max(y, boxed), lerp(y, lerp(boxed, bowl, soft), into));
      if (carried.has(c) && j > 3) y = Math.max(y, lerp(lerp(ta, tb, Math.min(1, left / WING)) - 0.12 - Math.max(0, au - w - 0.5) * 0.3, y, smooth(WING, WING + 3, left)));
      if (j === 7 || s < 0.5) y = gr;
      const n = node(x, y, z), n1 = noise(x / 3.5, z / 3.5, 31), n2 = noise(x / 1.2, z / 1.2, 32);
      const wet = (1 - smooth(0.3, 2.2, au + (n1 - 0.5) * 2)) * fade;
      n.a = Math.max(wet * (0.4 + 0.6 * n2), near * 0.3 * n1);
      n.b = (1 - smooth(0, 4, left)) * (1 - smooth(1, 3, au)) * 0.4;
      n.c = j === 7 ? 0 : Math.max(wet * smooth(0.3, 0.65, n1 + 0.2 * near) * 1.2, near * (1 - smooth(3, 7, au + (n1 - 0.5) * 2)) * 1.1);
      n.l = 0.8 + 0.15 * n2; n.u += y * 0.7; n.v += y * 0.7;
      return n;
    });
  };
  const G = [0, WING / 2, WING, 4.5, 6.5, 9, 12].map((v) => row(r.len - Math.max(0, v - 0.2), v, 1 - smooth(WING, 12, v)));
  for (const s of r.stations(0.2, r.len - 14.5, 3.6).reverse()) G.push(row(s, r.len - s + 0.2, 0));
  normals(G);
  c.reshape({ ...recessed(G, 1, mouth), finish: null, edge: null, key: 'grass' });
  c.removeTrees(...railAt(MIDU, FACE + 3), 6.5);
  const m = r.centre(r.len / 2);
  c.draw(m.x, m.z, (o) => (o.lod ? lay(o, G, blend, 0, G.length - 1, false, 5, [0, 3, 4, 7, 10, 11, 14]) : lay(o, G, blend)));
  span(c, 1, mouth, mouth + 0.1, tops);
  const E = G[G.length - 1], lip = [[1, -0.04], [0, 0.03], [-1.2, -0.05]].map(([d, h]) => E.map((n) => ({ ...n, y: n.y + h, z: n.z + d, c: 0, n: Array.from(c.M.t.normal(n.x, n.z)) })));
  c.draw(m.x, m.z, (o) => lay(o, lip, false));
}


function take(c: Creek, b: Bridge) {
  b.claim();
  for (let t = 0; t <= b.len; t += 1.5) { const p = b.at(t); c.removeTrees(p[0], p[2], b.half[0] + 2.5); }
  const a = -b.half[0] - 0.5, e = b.half[1] + 0.5;
  c.clearGrass([b.at(-0.3, a), b.at(b.len + 0.3, a), b.at(b.len + 0.3, e), b.at(-0.3, e)].map((p): [number, number] => [p[0], p[2]]));
}

function follow(k: Kit, b: Bridge, t0: number, t1: number, o: number, h: number, w: number, d: number, n = 4) {
  for (let i = 0; i < n; i++) k.strut(b.at(lerp(t0, t1, i / n), o, h), b.at(lerp(t0, t1, (i + 1) / n), o, h), w, d);
}

function slab(o: Sink, b: Bridge, x: number, z: number, extra: number, depth: number) {
  const mid = (b.half[1] - b.half[0]) / 2, w = b.half[0] + b.half[1] + extra, n = o.lod ? 1 : 4;
  follow(paint(o.big, CONCRETE, 0.95), b, 0, b.len, mid, -0.01 - depth / 2, w, depth, n);
  const g = surface(o, { layer: 'concrete', ground: 'concrete', k: 0.95 }, x, z);
  g.bias = 5;
  for (let i = 0; i < n; i++) {
    const t0 = (b.len * i) / n, t1 = (b.len * (i + 1)) / n, l = mid - w / 2, r = mid + w / 2;
    quad(g, [b.at(t0, l, 0.025), b.at(t1, l, 0.025), b.at(t1, r, 0.025), b.at(t0, r, 0.025)], [0, 1, 0], [[t0, l], [t1, l], [t1, r], [t0, r]]);
  }
}

function abut(c: Creek, o: Sink, b: Bridge, depth: number) {
  if (o.lod) return;
  const mid = (b.half[1] - b.half[0]) / 2, w = b.half[0] + b.half[1] + 0.5;
  for (const t of [0.3, b.len - 0.3]) {
    const p = b.at(t, mid, -depth), low = Math.min(c.ground(p[0], p[2]), p[1] - 0.3) - 0.4, h = p[1] - low;
    const q = b.at(t + 0.3, mid, -depth), m = b.at(t - 0.3, mid, -depth);
    paint(o.mid, CONCRETE, 0.9).strut([m[0], low + h / 2, m[2]], [q[0], low + h / 2, q[2]], w, h);
  }
}

function member(k: Kit, a: V3, b: V3, s: number) { k.strut(a, b, s, s); }

function trussBridge(c: Creek, b: Bridge) {
  const [x, , z] = b.at(b.len / 2), depth = 0.22;
  take(c, b);
  c.draw(x, z, (o) => {
    slab(o, b, x, z, 0.3, depth);
    abut(c, o, b, depth);
    const k = paint(o.mid, TRUSS), n = Math.max(2, Math.round(b.len / 1.25));
    for (const s of [0, 1]) {
      const off = (s ? 1 : -1) * (b.half[s] + 0.1), T = (i: number, h: number) => b.at(lerp(0.05, b.len - 0.05, i / n), off, h);
      k.strut(T(0, -0.12), T(n, -0.12), 0.12, 0.3);
      k.strut(T(0, 1.07), T(n, 1.07), 0.12, 0.1);
      if (o.lod) continue;
      member(k, T(0, 0.12), T(n, 0.12), 0.08);
      for (let i = 0; i <= n; i++) member(k, T(i, 0), T(i, 1.07), 0.08);
      for (let i = 0; i < n; i++) {
        member(k, T(i, 0.12), T(i + 1, 1.05), 0.05);
        if (o.near) member(paint(o.fine(x, z), TRUSS), T(i, 1.05), T(i + 1, 0.12), 0.05);
      }
    }
  });
}


function curve(p: XZ[], step = 1.5) {
  const out: XZ[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n, f = (e: number) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return new Line(out);
}
const TRACK = curve([[-911.3, -1393.6], [-911.3, -1398.4], [-911.6, -1408], [-912.2, -1418], [-912.3, -1428], [-910.6, -1436], [-907, -1443], [-903.6, -1449.5], [-901.6, -1455], [-900.5, -1462]]);
const onTrack = (x: number, z: number, pad = 0) => x > -918 && x < -896 && z > -1466 && TRACK.project(x, z)[1] < 1.9 + pad;

function track(c: Creek, blend: boolean, grow: Growth) {
  const U = [-2.6, -1.8, -0.9, 0, 0.9, 1.8, 2.6];
  const G = TRACK.p.map((_, i) => {
    const s = TRACK.s[i], gone = 1 - smooth(TRACK.len - 14, TRACK.len, s), worn = 1 - smooth(18, 50, s) * 0.45;
    return U.map((u) => {
      const w = u * (0.85 + 0.3 * noise(s / 5, u > 0 ? 1 : 4, 7)), [x, z] = TRACK.pt(s, w), au = Math.abs(u), n1 = noise(x / 3, z / 3, 41), n2 = noise(x / 1.1, z / 1.1, 42);
      const q = node(x, c.grade(x, z) + 0.02, z);
      q.n = Array.from(c.M.t.normal(x, z)); q.u *= 1.8; q.v = 256 + (z + 1500) * 1.8;
      const rut = 1 - smooth(0.2, 0.7, Math.abs(au - 0.85));
      q.a = clamp((0.7 + 0.4 * rut) * (1 - smooth(1.2, 2.2, au)) + (n2 - 0.5) * 0.4, 0, 1);
      q.b = clamp((0.1 + 0.5 * rut) * worn * smooth(0.25, 0.75, n1 * 0.7 + n2 * 0.3) * 1.1 * (1 - smooth(1.1, 1.8, au)) + 0.25 * (1 - smooth(8, 20, s)), 0, 0.8);
      q.c = au > 2.5 ? 0 : clamp((1 - smooth(1.1, 2.3, au)) * (0.75 + 0.5 * n1 + rut * 0.4) * gone * 1.3, 0, 1);
      q.l = 1.1 + 0.2 * n2 - rut * 0.1;
      return q;
    });
  });
  const side = (d: number) => TRACK.p.filter((_, i) => i % 2 === 0 && TRACK.s[i] < TRACK.len - 8).map((_, i): XZ => TRACK.pt(TRACK.s[i * 2], d));
  c.clearGrass([...side(-1.3), ...side(1.3).reverse()]);
  c.clearTrees([...side(-2.2), ...side(2.2).reverse()]);
  c.draw(-911, -1425, (o) => {
    if (o.lod) { if (blend) lay(o, G.map((r) => r.map((q) => ({ ...q, y: q.y + 0.1, c: 1 }))), true, 3, G.length - 8, false, 4, [1, 3, 5]); }
    else lay(o, G, blend, 0, G.length - 1, true, blend ? 1 : 2);
    const k = o.flat.paint('concrete', 0xffffff, 0.95, 0.5), y = (x: number, z: number) => [x, c.grade(x, z) + 0.045, z];
    k.faceTo(y(-914.2, -1393.7), y(-908.4, -1393.7), y(-909.4, -1396.62), y(-913.2, -1396.62), 0, 1, 0);
  });
  const R = grow.R;
  for (let i = 0; i < 90; i++) {
    const s = 6 + R() * (TRACK.len - 6), crown = R() < 0.35 && s > 25, [x, z] = TRACK.pt(s, crown ? (R() - 0.5) * 0.5 : (R() < 0.5 ? -1 : 1) * (1.6 + R() * 0.5));
    if (noise(x / 4, z / 4, 43) > 0.45) grow.add(x, c.grade(x, z) - 0.08, z, Tuft.Grass, 0.22 + R() * 0.15, 1.2, 1);
  }

  const A: V3 = [-905.6, c.grade(-905.6, -1454.6), -1454.6], B: V3 = [-898.4, c.grade(-898.4, -1452.4), -1452.4];
  c.wall([A, B], 1.1, 0.2, 'railing');
  c.draw(A[0], A[2], (o) => {
    const k = o.mid.paint('steel', 0x8a8c88, 0.9, 0.6), a = mix(A, B, 0.03), b = mix(A, B, 0.97), base = Math.max(A[1], B[1]) - 0.05;
    const P = (t: number, h: number): V3 => { const p = mix(a, b, t); return [p[0], base + h, p[2]]; };
    for (const p of [A, B]) k.tube(up(p, -0.3), [p[0], base + 1.35, p[2]], 0.07, o.lod ? 4 : 8);
    if (o.lod) { k.strut(P(0, 1.1), P(1, 1.1), 0.06, 0.1); return; }
    for (const h of [0.3, 0.57, 0.84, 1.12]) k.tube(P(0, h), P(1, h), 0.028, 6);
    for (const t of [0, 0.5, 1]) k.tube(P(t, 0.3), P(t, 1.12), 0.028, 6);
    k.tube(P(0, 0.3), P(0.5, 1.12), 0.022, 5);
    if (o.near) {
      const f = o.fine(A[0], A[2]);
      f.paint('matte', 0xd8d4c8, 1, 0.3).strut(P(0.62, 0.84), P(0.69, 0.84), 0.09, 0.3);
      f.paint('matte', 0x9a2a20, 1, 0.3).strut(P(0.625, 0.93), P(0.685, 0.93), 0.1, 0.07);
    }
  });
}


function spot(c: Creek, r: Run, s: number, k: number, d: number): V3 {
  const q = r.section(s), h = q.halves[k], o = h.o[SHORE] + d, [x, z] = across(q.st, k ? o : -o);
  return [x, o < h.o[RIM] && s > r.secs[JOIN].s ? heightOn(h, o) : c.ground(x, z), z];
}

function riprap(c: Creek, r: Run) {
  const R = c.rng('riprap'), list: Stone[] = [];
  for (const k of [0, 1]) for (let s = r.len - 12.5; s < r.len - 0.5; s += 0.4) {
    const q = r.section(s), h = q.halves[k], W = h.o[RIM] - h.o[SHORE];
    for (let d = -0.7; d < W * 0.75; d += 0.38) {
      const t = s + (R() - 0.5) * 0.35, e = d + (R() - 0.5) * 0.3, f = e / W, [x, y, z] = spot(c, r, t, k, e), pick = R(), v = R();
      const keep = armour(t + (noise(x / 4.5, z / 4.5, 21) - 0.5) * 3, r.len) * (1 - smooth(0.4, 0.72, f)) * (e < -0.25 ? 0.3 : 1);
      if (pick > keep * 1.2) continue;
      const size = lerp(0.72, 0.42, clamp(f, 0, 1)) * (0.7 + 0.6 * v) * (0.7 + 0.3 * keep);
      if (Math.abs(z - DECK.z) < 1.3 && y + size * 0.4 > 1.3) continue;
      const g = k ? 1 : -1, sl = (heightOn(h, h.o[SHORE] + e + 0.3) - heightOn(h, h.o[SHORE] + e - 0.3)) / 0.6;
      list.push({ x, y: y - 0.03, z, size, seed: Math.floor(R() * 1e6), up: [-q.st.nx * g * sl * 0.8 + (R() - 0.5) * 0.6, 1, -q.st.nz * g * sl * 0.8 + (R() - 0.5) * 0.6], water: q.level, big: size > 0.85 });
    }
  }
  drawStones(c, list);
}

function apron(c: Creek, g: number, water: number) {
  const R = c.rng(`apron${g}`), list: Stone[] = [];
  for (let i = 0; i < 30; i++) {
    const u = (R() - 0.5) * 6.4, v = 0.3 + R() * R() * 3.5, [x, z] = railAt(MIDU + u, g * (FACE + v)), y = c.ground(x, z), size = 0.3 + R() * 0.35;
    if (Math.abs(u) > wingAt(v) - 0.4 || (Math.abs(u) < 1 && R() < 0.7)) continue;
    list.push({ x, y, z, size, seed: Math.floor(R() * 1e6), up: [(R() - 0.5) * 0.6, 1, (R() - 0.5) * 0.6], water, big: false, dull: true });
  }
  drawStones(c, list);
}

function verges(c: Creek, G: Growth) {
  const R = G.R;
  for (const g of [-1, 1]) for (let i = 0; i < 520; i++) {
    const u = (R() - 0.5) * 14, v = 1.2 + R() * 14, au = Math.abs(u), [x, z] = railAt(MIDU + u, g * (FACE + v)), y = c.ground(x, z);
    if ((v < WING + 0.4 ? au < wingAt(v) + 0.6 : au < 2) || (g < 0 && y < c.water(x, z) + 0.18) || (g > 0 && v < 2 && au < 2)) continue;
    if (R() > 0.35 + noise(x / 4, z / 4, 71) * (1 - smooth(10, 16, v))) continue;
    if (R() < 0.25) G.leafy(x, y, z, 0.5 + R() * 0.5); else G.grass(x, y, z, 0.45 + R() * 0.45);
  }
}

function cobbles(c: Creek, r: Run) {
  const R = c.rng('cobbles');
  for (let s = 14; s < 125; s += 9 + R() * 10) {
    const k = R() < 0.5 ? 0 : 1, list: Stone[] = [], L = r.water(s);
    for (let i = 0; i < 12; i++) {
      const [x, y, z] = spot(c, r, s + (R() - 0.5) * 4, k, -0.9 + R() * 1.3);
      list.push({ x, y, z, size: 0.18 + R() * R() * 0.4, seed: Math.floor(R() * 1e6), up: [(R() - 0.5) * 0.4, 1, (R() - 0.5) * 0.4], water: L, big: false, dull: true });
    }
    drawStones(c, list);
  }
}

function meadow(c: Creek, r: Run, G: Growth) {
  const R = G.R, dens = c.quality === 'medium' ? 0.6 : 1;
  for (const k of [0, 1]) {
    const g = k ? 1 : -1;
    for (let s = WOODS - 6; s < r.len - 6; s += 0.4) {
      const q = r.section(s), h = q.halves[k], W = h.o[RIM] - h.o[SHORE];
      const top = (0.85 + 0.4 * (noise(s / 5, k, 51) - 0.5)) * W, on = smooth(WOODS - 6, WOODS + 2, s) * (1 - armour(s + 1, r.len));
      for (let i = 0; i < Math.round(W * 3.8 * dens); i++) {
        const d = 0.4 + 0.3 * noise(s / 3, k, 54) + R() * (top - 0.1), t = s + R() * 0.5, keep = on * (1 - smooth(top * 0.75, top + 0.4, d));
        if (R() > keep) continue;
        const [x, y, z] = spot(c, r, t, k, d), m = noise(x / 3, z / 3, 52), H = (0.5 + 0.45 * m + R() * 0.3) * (0.55 + 0.45 * keep) * lerp(1.15, 0.8, d / W);
        const lx = -q.st.nx * g * 0.18, lz = -q.st.nz * g * 0.18;
        if (R() < 0.06) G.leafy(x, y, z, H * 0.9); else G.grass(x, y, z, H, lx, lz);
      }
    }
    const step = (G.on ? 1.7 : 0.9) / clamp(c.scale, 0.5, 1.1);
    for (let s = WOODS - 2; s < r.len - 9; s += step * (0.7 + R() * 0.6)) for (const f of [0.38, 0.65]) {
      const q = r.section(s), h = q.halves[k], W = h.o[RIM] - h.o[SHORE], t = s + R() * step, [x, y, z] = spot(c, r, t, k, W * (f + (R() - 0.5) * 0.2));
      if (R() < armour(t + 2, r.len) || (G.on && f > 0.5 && R() < 0.4)) continue;
      const tall = noise(x / 4, z / 4, 53) > 0.4, w = 1.0 + R() * 0.4;
      G.plant(tall ? 'drift_salvia' : 'drift_shasta', x, y - 0.08, z, w, (tall ? 0.8 : 0.55) + R() * 0.25);
    }
  }
}

interface Limb { path: V[]; r0: number; r1: number; main: boolean; cap?: boolean }

function bent(R: () => number, a: V, dir: V, len: number, n: number, wob: number, rise = 0): V[] {
  const out = [a], D = norm(dir);
  let p = a;
  for (let i = 0; i < n; i++) {
    D[0] += (R() - 0.5) * wob; D[1] += (R() - 0.5) * wob * 0.5 + rise; D[2] += (R() - 0.5) * wob;
    const T = norm(D), l = len / n;
    p = [p[0] + T[0] * l, p[1] + T[1] * l, p[2] + T[2] * l];
    out.push(p);
  }
  return out;
}

function drawWood(c: Creek, limbs: Limb[], water: number, shade = 1) {
  if (!limbs.length) return;
  const [x, , z] = limbs[0].path[0];
  c.draw(x, z, (o) => {
    if (o.lod) return;
    for (const l of limbs) {
      if (!l.main && !o.near) continue;
      const k = l.main ? o.mid : o.fine(x, z);
      limb(k, bark(k, shade), l.path, l.r0, l.r1, l.main ? 6 : l.r0 > 0.04 ? 4 : 3, l.cap, water);
    }
  });
}

const settle = (c: Creek, path: V[], r: number, floor = -1e9): V[] => path.map((p, i) => [p[0], Math.max(floor, c.ground(p[0], p[2])) + r * (i ? 0.6 : 0.7), p[2]]);

function deadfall(c: Creek, r: Run, s0: number, s1: number, count: number, sticks: number) {
  const R = c.rng(`dead${r.index}`);
  for (let i = 0; i < count; i++) {
    const s = lerp(s0, s1, (i + R() * 0.8) / count), k = R() < 0.5 ? 0 : 1, L = r.index ? r.water(s) : -1e9;
    const across = r.index === 1 && i % 3 === 1, rad = 0.09 + R() * 0.13, len = 3 + R() * 4;
    const a = spot(c, r, s, k, across ? 1.6 : 0.5 + R() * 6), q = r.centre(s), an = Math.atan2(q.dz, q.dx) + (across ? (k ? -1 : 1) * (1.2 + R() * 0.7) : (R() - 0.5) * 2.4 + (R() < 0.5 ? 3.14 : 0));
    let path = bent(R, a, [Math.cos(an), 0, Math.sin(an)], across ? 5.5 : len, 5, 0.35);
    if (path.some((p) => onTrack(p[0], p[2], 0.5) || c.wayGap(p[0], p[2], 6) < 4)) continue;
    path = settle(c, path, rad, L);
    if (across) { const A = path[0], B = path[5]; path = path.map((p, j) => [p[0], Math.max(p[1], lerp(A[1], B[1], j / 5) - 0.15 * Math.sin((j / 5) * 3.14)), p[2]]); }
    const limbs: Limb[] = [{ path, r0: rad, r1: rad * 0.45, main: true, cap: true }];
    for (let b = 0; b < 4; b++) {
      const j = 1 + Math.floor(R() * 4), T = norm(sub(path[j + 1], path[j])), side = R() < 0.5 ? 1 : -1;
      limbs.push({ path: bent(R, path[j], [T[0] - T[2] * side, 0.3 + R() * 0.6, T[2] + T[0] * side], 0.4 + R() * 1.3, 2, 0.6), r0: rad * 0.35, r1: rad * 0.1, main: false });
    }
    drawWood(c, limbs, L, 1.1 + R() * 0.5);
  }
  for (let i = 0; i < sticks; i++) {
    const s = lerp(s0, s1, R()), k = R() < 0.5 ? 0 : 1, L = r.index ? r.water(s) : -1e9, o = spot(c, r, s, k, -0.3 + R() * 9), limbs: Limb[] = [];
    if (onTrack(o[0], o[2], 1) || c.wayGap(o[0], o[2], 6) < 4) continue;
    for (let b = 0; b < 3 + Math.floor(R() * 3); b++) {
      const an = R() * 6.28, rad = 0.02 + R() * 0.04, len = 0.8 + R() * 2;
      const path = settle(c, bent(R, [o[0] + (R() - 0.5) * 2, 0, o[2] + (R() - 0.5) * 2], [Math.cos(an), 0, Math.sin(an)], len, 3, 0.7), rad + b * 0.02, L);
      limbs.push({ path, r0: rad, r1: rad * 0.4, main: false });
      limbs.push({ path: bent(R, path[2], [Math.cos(an + 0.7), 0.15, Math.sin(an + 0.7)], len * 0.4, 2, 0.6), r0: rad * 0.6, r1: 0.008, main: false });
    }
    drawWood(c, limbs, L, 1.3 + R() * 0.6);
  }
}

function sapling(G: Growth, x: number, y: number, z: number, H: number): Limb[] {
  const R = G.R, an = R() * 6.28, lean = 0.05 + R() * 0.15, cell = R() < 0.5 ? Tuft.Leaves : Tuft.LeavesAlt;
  const stem = bent(R, [x, y - 0.2, z], [Math.cos(an) * lean, 1, Math.sin(an) * lean], H, 3, 0.22), r = 0.02 + H * 0.008;
  const limbs: Limb[] = [{ path: stem, r0: r, r1: r * 0.35, main: false }];
  const n = 4 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    const t = 0.62 + (0.36 * i) / n, j = Math.min(2, Math.floor(t * 3)), p = mix(stem[j], stem[j + 1], t * 3 - j), a = an + i * 2.4 + R(), l = H * (0.3 - 0.15 * t) * (0.7 + R() * 0.5);
    const br = bent(R, p, [Math.cos(a), 0.55, Math.sin(a)], l, 1, 0.3);
    limbs.push({ path: br, r0: r * 0.45, r1: 0.008, main: false });
    const e = br[1], sz = 0.45 + R() * 0.25 + H * 0.04;
    G.spray(e[0], e[1], e[2], sz, cell, Math.cos(a) * 0.5, Math.sin(a) * 0.5);
    if (i % 2) G.spray(lerp(p[0], e[0], 0.6), lerp(p[1], e[1], 0.6) + 0.1, lerp(p[2], e[2], 0.6), sz * 0.8, cell, -Math.sin(a) * 0.4, Math.cos(a) * 0.4);
  }
  G.spray(stem[3][0], stem[3][1], stem[3][2], 0.6 + H * 0.04, cell, 0, 0);
  return limbs;
}

function woods(c: Creek, r: Run, G: Growth, s0: number, s1: number, amount: number) {
  const R = G.R, L = s1 - s0, dens = clamp(c.scale, 0.5, 1.1) * amount, lower = r.index === 1;
  const ok = (x: number, z: number) => !onTrack(x, z, 0.6) && !(x > -906 && z > -1462 + (x + 906) * -0.8) && c.wayGap(x, z, 8) > 4.5 && z > -1606;
  const clump = (x: number, z: number) => noise(x / 7, z / 7, 61) * 0.7 + noise(x / 2.5, z / 2.5, 62) * 0.3;
  const any = (d0: number, d1: number) => spot(c, r, lerp(s0, s1, R()), R() < 0.5 ? 0 : 1, d0 + (d1 - d0) * R() ** 1.3);

  for (let i = 0; i < L * 44 * dens; i++) {
    const [x, y, z] = any(lower ? 0.3 : -0.5, 10), m = clump(x, z);
    if (R() > smooth(0.33, 0.58, m) * 0.9 + 0.08 || !ok(x, z)) continue;
    if (R() < 0.4) G.leafy(x, y, z, 0.4 + R() * 0.45 + m * 0.25, 1.2); else G.grass(x, y, z, 0.35 + R() * 0.35, 0, 0, 1.15);
  }
  for (let i = 0; i < (L / 4.2) * dens; i++) {
    const [x, , z] = any(2, 11);
    if (!ok(x, z)) continue;
    const n = 2 + Math.floor(R() * 4), kind: Copy['kind'] = R() < 0.5 ? 'fern' : 'drift_shasta';
    for (let j = 0; j < n; j++) {
      const a = R() * 6.28, d = j * 0.45 + R() * 0.8, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d, y = c.ground(u, v), sz = (j ? 0.7 : 0.9) + R() * 0.45;
      if (!ok(u, v) || (lower && y < r.water(r.locate(u, v).s) + 0.3)) continue;
      if (j === 0 || !G.on) G.plant('viburnum', u, y - 0.1, v, 1.5 * sz, 1.5 * sz * (0.8 + R() * 0.5));
      else G.bush(u, y, v, sz);
    }
    for (let j = 0; j < 4; j++) {
      const a = R() * 6.28, d = 1.2 + R() * 2, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d, y = c.ground(u, v), w = 1 + R() * 0.7;
      if (ok(u, v) && (!lower || y > r.water(r.locate(u, v).s) + 0.12)) G.plant(kind, u, y, v, w, w * 0.5);
    }
  }
  if (G.on) for (let i = 0; i < (L / 1.3) * dens; i++) {
    const [x, y, z] = any(1, 10);
    if (ok(x, z)) drawWood(c, sapling(G, x, y, z, 3.2 + R() * 3), -1e9, 1.1);
  }
  const kinds: Species[] = ['locust', 'redbud', 'oak', 'locust'];
  for (let i = 0; i < (L / 8) * amount; i++) {
    const [x, y, z] = any(4.5, 12), kind = kinds[i % 4];
    if (ok(x, z) && c.free(x, z, 1.5)) c.tree(x, z, { species: kind, height: kind === 'redbud' ? 5 + R() * 2 : 6 + R() * 4, y });
  }
}

function restore(c: Creek, r: Run) {
  c.trees((t) => {
    const l = r.locate(t.x, t.z);
    if (l.s <= 0 || l.s >= r.len) return;
    const k = l.o < 0 ? 0 : 1, h = r.section(l.s).halves[k];
    if (Math.abs(l.o) > h.o[RIM] + 0.3) return;
    if (l.s < 14 || l.s > r.len - 14) return;
    const [x, y, z] = spot(c, r, l.s, k, Math.max(1.8, (h.o[RIM] - h.o[SHORE]) * 0.7));
    if (!onTrack(x, z, 1)) t.move(x, z, y - 0.1);
  }, 2);
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  water: {
    depth: 0.25, speed: 0.15,
    along: (s) => (s > 104 && s < 118 ? { depth: 0.4, speed: 0.06 } : {}),
    channel: (ch, stretch, _live, run) => (stretch === 0 ? null : toSpan(ch, run)),
  },
  banks: [
    { stretch: 0, mode: 'lowered', profile: (at) => ({ edge: 'natural', shift: 1 - at.half, run: at.len - at.s < 6 ? 1 : 4.5, bare: true }) },
    { stretch: 1, mode: 'lowered', profile },
  ],
  build(c) {
    if (c.mode !== 'lowered') return;
    const [far, r] = c.runs, blend = shore.styleFor(c).ground === 'blend', G = new Growth(c, blend);
    for (const b of c.bridges) trussBridge(c, b);
    forebay(c, r, blend);
    swale(c, far, blend);
    const T = carried.get(c);
    if (T) fillApproaches(c, CROSSING, T);
    banks(c, r, blend);
    culvert(c, r);
    guardrail(c, -922.8, -916.2, -1394.05);
    track(c, blend, G);
    riprap(c, r);
    apron(c, -1, r.water(0));
    apron(c, 1, -1e9);
    verges(c, G);
    cobbles(c, r);
    restore(c, r);
    for (const [x, z, h] of [[-927.5, -1421, 7], [-926, -1441, 8]]) if (c.free(x, z, 1)) c.tree(x, z, { species: 'locust', height: h });
    meadow(c, r, G);
    woods(c, r, G, 16, WOODS + 2, 1);
    woods(c, far, G, 14, far.len - 8, 0.6);
    deadfall(c, r, 14, WOODS - 4, 9, 30);
    deadfall(c, far, 8, far.len - 8, 3, 10);
    G.done();
  },
};

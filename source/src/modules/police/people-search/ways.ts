import type { XZ } from '../../../core/data.ts';
import { clamp, dist, Heap, Path, type Obstacles } from '../nav.ts';

export type Ground = Pick<Obstacles, 'free' | 'crosses' | 'clear' | 'sees'>;

const CELL = 3;
const STEPS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export class Field {
  readonly at: XZ;
  readonly reach: number;
  private g: Ground;
  private n: number;
  private far: Float32Array;
  private prev: Int32Array;
  private open: Uint8Array;
  readonly cells: number[] = [];
  readonly root: number;

  constructor(g: Ground, x: number, z: number, reach: number) {
    this.g = g; this.at = [x, z]; this.reach = reach;
    const half = Math.ceil(reach / CELL), n = (this.n = half * 2 + 1);
    this.far = new Float32Array(n * n).fill(Infinity);
    this.prev = new Int32Array(n * n).fill(-1);
    this.open = new Uint8Array(n * n);
    this.root = half * n + half;
    this.open[this.root] = 1; this.far[this.root] = 0;
    const heap = new Heap(), done = new Uint8Array(n * n);
    heap.push(this.root, 0);
    while (heap.size) {
      const c = heap.pop();
      if (done[c]) continue;
      done[c] = 1; this.cells.push(c);
      const i = c % n, j = (c - i) / n, cx = this.x(c), cz = this.z(c);
      for (const [di, dj, k] of STEPS) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const o = b * n + a, d = this.far[c] + k * CELL;
        if (d > reach || d >= this.far[o] || !this.isOpen(o)) continue;
        if (di && dj && (!this.isOpen(j * n + a) || !this.isOpen(b * n + i))) continue;
        if (!di || !dj) { if (g.crosses(cx, cz, this.x(o), this.z(o), false)) continue; }
        this.far[o] = d; this.prev[o] = c; heap.push(o, d);
      }
    }
  }

  x(c: number) { return this.at[0] + ((c % this.n) - (this.n >> 1)) * CELL; }
  z(c: number) { return this.at[1] + (Math.floor(c / this.n) - (this.n >> 1)) * CELL; }
  walk(c: number) { return this.far[c]; }
  private isOpen(c: number) {
    if (!this.open[c]) this.open[c] = this.g.free(this.x(c), this.z(c), 0.8, false) ? 1 : 2;
    return this.open[c] === 1;
  }

  near(x: number, z: number, r = 6) {
    const half = this.n >> 1, i = Math.round((x - this.at[0]) / CELL) + half, j = Math.round((z - this.at[1]) / CELL) + half, k = Math.ceil(r / CELL);
    let best = -1, bd = r;
    for (let b = Math.max(0, j - k); b <= Math.min(this.n - 1, j + k); b++) for (let a = Math.max(0, i - k); a <= Math.min(this.n - 1, i + k); a++) {
      const c = b * this.n + a;
      if (this.far[c] === Infinity) continue;
      const d = dist(x, z, this.x(c), this.z(c));
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  along(c: number, len: number) {
    while (c !== this.root && this.far[c] > len) c = this.prev[c];
    return c;
  }

  route(c: number): XZ[] {
    const raw: XZ[] = [];
    for (let o = c; o >= 0; o = this.prev[o]) raw.push([this.x(o), this.z(o)]);
    raw.reverse();
    return pull(this.g, raw);
  }
}

export function pull(g: Ground, raw: XZ[]): XZ[] {
  const out: XZ[] = [raw[0]];
  for (let i = 0; i < raw.length - 1;) {
    let j = raw.length - 1;
    while (j > i + 1 && !g.clear(raw[i][0], raw[i][1], raw[j][0], raw[j][1], 0.4)) j = i + Math.max(1, Math.floor((j - i) / 2));
    out.push(raw[j]);
    i = j;
  }
  return out;
}

export interface Way { cell: number; end: XZ; mid: XZ; route: Path; score: number; taken: boolean }

export interface Belief {
  dir: XZ;
  trust: number;
  len: number;
  favour?: (x: number, z: number) => number;
  from?: XZ | null;
}

export function likelihood(F: Field, c: number, b: Belief) {
  const [x, z] = F.at, ox = F.x(c) - x, oz = F.z(c) - z, d = Math.hypot(ox, oz) || 1;
  const m = F.along(c, 12), mx = F.x(m) - x, mz = F.z(m) - z, md = Math.hypot(mx, mz) || 1;
  const ahead = (0.6 * (mx * b.dir[0] + mz * b.dir[1])) / md + (0.4 * (ox * b.dir[0] + oz * b.dir[1])) / d;
  let s = ahead * b.trust;
  if (b.from) {
    const fx = b.from[0] - x, fz = b.from[1] - z, fd = Math.hypot(fx, fz) || 1;
    s -= Math.max(0, (ox * fx + oz * fz) / (d * fd) - 0.3) * 0.8;
  }
  s -= (1 - d / Math.max(1, F.walk(c))) * 0.8;
  return s - Math.abs(F.walk(c) - b.len) / b.len;
}

export function waysOut(F: Field, b: Belief, count: number, apart = 22): Way[] {
  const last = F.cells[F.cells.length - 1], top = F.walk(last);
  const len = Math.min(b.len, top), B = { ...b, len };
  const cand: { c: number; s: number }[] = [];
  for (const c of F.cells) {
    const w = F.walk(c);
    if (w < len * 0.7 || w > len * 1.3) continue;
    cand.push({ c, s: likelihood(F, c, B) });
  }
  cand.sort((p, q) => q.s - p.s);
  const short: { c: number; s: number }[] = [], per = new Uint8Array(16);
  for (const k of cand) {
    const x = F.x(k.c), z = F.z(k.c), q = Math.floor(((Math.atan2(z - F.at[1], x - F.at[0]) + Math.PI) / (Math.PI * 2)) * 16) & 15;
    if (per[q] >= 3 || short.some((o) => dist(F.x(o.c), F.z(o.c), x, z) < 7)) continue;
    per[q]++;
    short.push({ c: k.c, s: k.s + (b.favour?.(x, z) ?? 0) });
  }
  short.sort((p, q) => q.s - p.s);
  const out: Way[] = [];
  for (const gap of [apart, apart * 0.65]) {
    for (const k of short) {
      if (out.length >= count) return out;
      const end: XZ = [F.x(k.c), F.z(k.c)], m = F.along(k.c, F.walk(k.c) * 0.55), mid: XZ = [F.x(m), F.z(m)];
      if (out.some((o) => dist(o.end[0], o.end[1], end[0], end[1]) < gap || dist(o.mid[0], o.mid[1], mid[0], mid[1]) < gap * 0.4)) continue;
      out.push({ cell: k.c, end, mid, route: new Path(F.route(k.c)), score: k.s, taken: false });
    }
  }
  return out;
}

export const expected = (level: number, speed: number) => clamp(22 + level * 4 + Math.min(speed, 8) * 2.5, 28, 60);

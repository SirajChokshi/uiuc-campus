import type { XZ } from '../../../core/data.ts';
import { HALF, type Plan, type Wall } from '../plan.ts';

export const BODY = 0.27;

export interface Solid { x: number; z: number; c: number; s: number; hx: number; hz: number; x0: number; z0: number; x1: number; z1: number }

export function solid(x: number, z: number, w: number, d: number, yaw: number): Solid {
  const c = Math.cos(yaw), s = Math.sin(yaw), hx = w / 2, hz = d / 2;
  const ex = Math.abs(c) * hx + Math.abs(s) * hz, ez = Math.abs(s) * hx + Math.abs(c) * hz;
  return { x, z, c, s, hx, hz, x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez };
}

export function gapTo(b: Solid, x: number, z: number) {
  const dx = x - b.x, dz = z - b.z, u = Math.abs(dx * b.c - dz * b.s) - b.hx, v = Math.abs(dx * b.s + dz * b.c) - b.hz;
  return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
}

export const onWall = (w: Wall, t: number, o = 0): XZ => [w.a[0] + w.dx * t - w.dz * o, w.a[1] + w.dz * t + w.dx * o];
export const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
export const across = (w: Wall, [x, z]: XZ) => -(x - w.a[0]) * w.dz + (z - w.a[1]) * w.dx;

const flushed = new WeakSet<Plan>();
export const flushExits = (p: Plan) => { flushed.add(p); };
export const exitStop = (p: Plan, w: Wall, sg: number) => (flushed.has(p) && (w.left < 0 || w.right < 0) ? -sg * 0.15 : sg * 0.15);

export function wallSolids(p: Plan, w: Wall, out: Solid[] = []) {
  const ext = w.left < 0 || w.right < 0, yaw = Math.atan2(-w.dz, w.dx);
  const put = (t0: number, t1: number, o: number, dep: number) => { const [x, z] = onWall(w, (t0 + t1) / 2, o); out.push(solid(x, z, t1 - t0, dep, yaw)); };
  if (ext) {
    const sg = w.left >= 0 ? 1 : -1, stop = exitStop(p, w, sg);
    if (stop === -sg * 0.15 || !w.cuts.some((c) => c.kind === 'exit')) { put(-0.02, w.len + 0.02, -sg * 0.15, 0.3); return out; }
    for (const c of w.cuts) if (c.kind === 'exit') put(c.t0, c.t1, stop, 0.3);
  }
  for (const [a, b] of p.solids(w)) put(a, b, ext ? (w.left < 0 ? 0.15 : -0.15) : 0, ext ? 0.3 : HALF * 2);
  return out;
}

export class Shell {
  p: Plan;
  private cells = new Map<number, Wall[]>();
  private made = new Map<Wall, Solid[]>();
  constructor(p: Plan) {
    this.p = p;
    for (const w of p.walls) {
      const x0 = Math.floor((Math.min(w.a[0], w.b[0]) - 1) / 4), x1 = Math.floor((Math.max(w.a[0], w.b[0]) + 1) / 4);
      const z0 = Math.floor((Math.min(w.a[1], w.b[1]) - 1) / 4), z1 = Math.floor((Math.max(w.a[1], w.b[1]) + 1) / 4);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const k = i * 100003 + j, l = this.cells.get(k);
        if (l) l.push(w); else this.cells.set(k, [w]);
      }
    }
  }
  changed(w: Wall) { this.made.delete(w); }
  of(w: Wall) { let l = this.made.get(w); if (!l) this.made.set(w, (l = wallSolids(this.p, w))); return l; }
  walls(x: number, z: number, r: number): Wall[] {
    const out = new Set<Wall>();
    for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++) for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) {
      for (const w of this.cells.get(i * 100003 + j) ?? []) out.add(w);
    }
    return [...out];
  }
  near(x: number, z: number, r: number): Solid[] {
    const out: Solid[] = [], hit = (b: Solid) => b.x0 < x + r && b.x1 > x - r && b.z0 < z + r && b.z1 > z - r;
    for (const w of this.walls(x, z, r)) for (const b of this.of(w)) if (hit(b)) out.push(b);
    return out;
  }
  room(x: number, z: number, most = 1) {
    let d = most;
    for (const b of this.near(x, z, most)) d = Math.min(d, gapTo(b, x, z));
    return d;
  }
}

let queue = new Int32Array(1024);

export class Patch {
  x0: number; z0: number; S: number; W: number; H: number;
  free: Uint8Array; room: Int32Array;
  constructor(p: Plan, x0: number, z0: number, x1: number, z1: number, S: number, list: Solid[], r: number) {
    this.x0 = x0; this.z0 = z0; this.S = S;
    const W = (this.W = Math.max(1, Math.ceil((x1 - x0) / S))), H = (this.H = Math.max(1, Math.ceil((z1 - z0) / S)));
    const free = (this.free = new Uint8Array(W * H)), room = (this.room = new Int32Array(W * H).fill(-1)), g = p.grid;
    const cols = new Int32Array(W);
    for (let i = 0; i < W; i++) { const c = g.ci(x0 + (i + 0.5) * S); cols[i] = c >= 0 && c < g.w ? c : -1; }
    const shut = p.rooms.map((q) => (q.kind === 'reserved' ? 0 : 1));
    for (let j = 0; j < H; j++) {
      const gj = g.cj(z0 + (j + 0.5) * S);
      if (gj < 0 || gj >= g.h) continue;
      for (let i = 0, k = j * W, row = gj * g.w; i < W; i++, k++) {
        if (cols[i] < 0) continue;
        const c = p.cellRoom[row + cols[i]];
        if (c >= 0) { room[k] = c; free[k] = shut[c]; }
      }
    }
    for (const b of list) {
      const i0 = Math.max(0, Math.floor((b.x0 - r - x0) / S)), i1 = Math.min(W - 1, Math.floor((b.x1 + r - x0) / S));
      const j0 = Math.max(0, Math.floor((b.z0 - r - z0) / S)), j1 = Math.min(H - 1, Math.floor((b.z1 + r - z0) / S));
      const square = Math.abs(b.c) < 1e-6 || Math.abs(b.s) < 1e-6, { c, s, hx, hz } = b;
      for (let j = j0; j <= j1; j++) {
        const dz = z0 + (j + 0.5) * S - b.z;
        for (let i = i0, k = j * W + i0; i <= i1; i++, k++) {
          if (!free[k]) continue;
          const dx = x0 + (i + 0.5) * S - b.x;
          let u: number, v: number;
          if (square) { u = Math.max(b.x0 - (dx + b.x), dx + b.x - b.x1); v = Math.max(b.z0 - (dz + b.z), dz + b.z - b.z1); }
          else { u = Math.abs(dx * c - dz * s) - hx; v = Math.abs(dx * s + dz * c) - hz; }
          if (u >= r || v >= r) continue;
          if (u <= 0 || v <= 0 || u * u + v * v < r * r) free[k] = 0;
        }
      }
    }
  }
  cx(k: number) { return this.x0 + ((k % this.W) + 0.5) * this.S; }
  cz(k: number) { return this.z0 + (Math.floor(k / this.W) + 0.5) * this.S; }
  idx(x: number, z: number) {
    const i = Math.floor((x - this.x0) / this.S), j = Math.floor((z - this.z0) / this.S);
    return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : j * this.W + i;
  }
  near(x: number, z: number, r: number, ok: (k: number) => boolean = (k) => !!this.free[k]) {
    const R = Math.ceil(r / this.S), ci = Math.floor((x - this.x0) / this.S), cj = Math.floor((z - this.z0) / this.S);
    let best = -1, bd = r * r;
    for (let j = Math.max(0, cj - R); j <= Math.min(this.H - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(this.W - 1, ci + R); i++) {
      const k = j * this.W + i, ex = this.cx(k) - x, ez = this.cz(k) - z, d = ex * ex + ez * ez;
      if (d <= bd && ok(k)) { bd = d; best = k; }
    }
    return best;
  }
  flood(from: number[], seen = new Uint8Array(this.free.length), mark = 1) {
    const { W, H, free } = this;
    if (queue.length < free.length) queue = new Int32Array(free.length);
    const q = queue;
    let n = 0;
    for (const k of from) if (k >= 0 && free[k] && !seen[k]) { seen[k] = mark; q[n++] = k; }
    for (let h = 0; h < n; h++) {
      const k = q[h], i = k % W;
      if (i > 0 && free[k - 1] && !seen[k - 1]) { seen[k - 1] = mark; q[n++] = k - 1; }
      if (i < W - 1 && free[k + 1] && !seen[k + 1]) { seen[k + 1] = mark; q[n++] = k + 1; }
      if (k >= W && free[k - W] && !seen[k - W]) { seen[k - W] = mark; q[n++] = k - W; }
      if (k < W * (H - 1) && free[k + W] && !seen[k + W]) { seen[k + W] = mark; q[n++] = k + W; }
    }
    return seen;
  }
}

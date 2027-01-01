
import { toeFor } from '../modules/player/indoorcam/rig.ts';
import type { Any } from './api.ts';
import type { Frame, Plan, V3 } from './dxleaf-swing.ts';

export interface Way { s0: number; s1: number; a0: number; a1: number }

const KEEP = 0.2;
const LEAST = 0.32;

export function wayBetween(F: { s0: number; s1: number; a: number; half?: number; leaves: readonly Plan[] }, side: number, turn: readonly number[], fold = false): Way | null {
  let s0 = F.s0, s1 = F.s1, deep = 0;
  const t = (F.half ?? 0.03) * 2;
  F.leaves.forEach((L, i) => {
    const w = L.s1 - L.s0, th = turn[i] ?? 1.5, u = Math.max(0, w * Math.cos(th)) + t * (fold ? 2 : 1);
    deep = Math.max(deep, w * Math.sin(th) * (fold ? 0.5 : 1));
    if (L.side < 0) s0 = Math.max(s0, L.s0 + u); else s1 = Math.min(s1, L.s1 - u);
  });
  if (s1 - s0 < 0.4) return null;
  return { s0, s1, a0: F.a - (side < 0 ? deep : 0), a1: F.a + (side > 0 ? deep : 0) };
}

export function guide(gate: Any, now: () => { f: Frame; way: Way } | null, used: () => void) {
  const route = gate.route;
  let shift = 0, led = false;
  const through = (h: V3, lead: () => number): number => {
    const N = now();
    if (!N || N.f.nx * gate.nx + N.f.nz * gate.nz < 0.98) return lead();
    const { f, way } = N, s = (f.z - gate.z) * gate.nx - (f.x - gate.x) * gate.nz;
    const { x, z, half, lo, hi } = gate, a = gate.along(f.x, f.z);
    const mid = s + (way.s0 + way.s1) / 2, fit = Math.max(LEAST, (way.s1 - way.s0) / 2 - KEEP);
    if (Math.abs(gate.aside(h.x, h.z) - mid) > fit + 1.5) return lead();
    gate.x = x - gate.nz * mid; gate.z = z + gate.nx * mid; gate.half = Math.min(half, fit);
    const sg = gate.along(h.x, h.z) > (lo + hi) / 2 ? 1 : -1;
    gate.lo = Math.min(lo, a + way.a0 - 0.25); gate.hi = Math.max(hi, a + way.a1 + 0.25);
    shift = sg > 0 ? hi - gate.hi : gate.lo - lo; led = true;
    used();
    try { return lead(); } finally { gate.x = x; gate.z = z; gate.half = half; gate.lo = lo; gate.hi = hi; shift = 0; led = false; }
  };
  gate.route = function (h: V3, th: number, len: number, k: number, o: V3, most = Infinity) {
    return through(h, () => route.call(gate, h, th, len, k, o, led ? most + shift : most));
  };
}

export interface Slab { ax: number; az: number; bx: number; bz: number; lo: number; hi: number; on: boolean }

export function slabsOf(F: { f: Frame; a: number; y0: number; y1: number; leaves: readonly Plan[] }, side: number, turn: readonly number[], fold = false): Slab[] {
  const f = F.f, X = (s: number, a: number) => f.x + f.nx * a - f.nz * s, Z = (s: number, a: number) => f.z + f.nz * a + f.nx * s;
  return F.leaves.map((L, i) => {
    const w = (L.s1 - L.s0) * (fold ? 0.5 : 1) + 0.1, th = turn[i] ?? 1.5, h = (L.side < 0 ? L.s0 : L.s1) - L.side * (fold ? 0.16 : 0.08), s = h - L.side * w * Math.cos(th), a = F.a + side * w * Math.sin(th);
    return { ax: X(h, F.a), az: Z(h, F.a), bx: X(s, a), bz: Z(s, a), lo: f.y + Math.min(F.y0, 0), hi: f.y + F.y1, on: true };
  });
}

export class Told {
  private to: Any = null; private list: Slab[] | null = null;
  set(leaves: Any, list: Slab[] | null) {
    if (list === this.list && (!list || leaves === this.to)) return;
    this.drop();
    if (!list || typeof leaves?.seal !== 'function' || leaves.fixed?.length) return;
    leaves.seal(list); leaves.moved++;
    this.to = leaves; this.list = list;
  }
  drop() {
    if (this.to && this.to.fixed === this.list) { this.to.seal([]); this.to.moved++; }
    this.to = this.list = null;
  }
}

const LENS = 0.4, FLARE = 0.3;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function funnel(way: Way, s: number, a: number, bs: number, ba: number, lo: number, hi: number) {
  const mid = (way.s0 + way.s1) / 2, fit = Math.max(0.12, (way.s1 - way.s0) / 2 - LENS);
  const a0 = Math.min(way.a0, lo) - 0.25, a1 = Math.max(way.a1, hi) + 0.25;
  const off = Math.abs(bs - mid) - fit - 0.4, out = Math.max(0, a0 - a, a - a1);
  const caught = Math.abs(s - mid) < (way.s1 - way.s0) / 2 + 0.05;
  if ((!caught && off > 0.8) || ba < a0 - 5 || ba > a1 + 5) return 0;
  const freed = (ba < a0 && a < a0) || (ba > a1 && a > a1) ? 0.8 : FLARE;
  const room = fit + out * freed + Math.max(0, off) * 2 * (caught ? Math.min(1, out * 2) : 1);
  return Math.min(room, Math.max(-room, s - mid)) - (s - mid);
}

export function keep(view: Any, now: () => { f: Frame; way: Way; top: number } | null, used: () => void) {
  if (view.__leafed || typeof view.glide?.step !== 'function' || typeof view.aim !== 'function') return;
  view.__leafed = true;
  const { aim, done } = view, G = view.glide, step = G.step;
  let ctx: { N: { f: Frame; way: Way; top: number }; b: V3; bs: number; ba: number; lo: number; hi: number } | null = null;
  const read = (p: Any, b: V3) => {
    const N = now(), g = p?.gate;
    if (!N || !g || p.first || N.f.nx * g.nx + N.f.nz * g.nz < 0.98) return null;
    const f = N.f, off = (g.x - f.x) * f.nx + (g.z - f.z) * f.nz;
    return { N, b, bs: (b.z - f.z) * f.nx - (b.x - f.x) * f.nz, ba: (b.x - f.x) * f.nx + (b.z - f.z) * f.nz, lo: off + g.lo, hi: off + g.hi };
  };
  const along = (q: V3) => { const { N: { f }, b } = ctx!; return (b.x + q.x - f.x) * f.nx + (b.z + q.z - f.z) * f.nz; };
  const shift = (q: V3) => { const { N, b, bs, ba, lo, hi } = ctx!, f = N.f; return funnel(N.way, (b.z + q.z - f.z) * f.nx - (b.x + q.x - f.x) * f.nz, along(q), bs, ba, lo, hi); };
  const inside = (q: V3) => { const a = along(q), { N, lo, hi } = ctx!; return a > Math.min(N.way.a0, lo) - 0.3 && a < Math.max(N.way.a1, hi) + 0.3; };
  const head = (q: V3) => Math.max(0, ctx!.b.y + q.y - Math.max(ctx!.N.top - 0.3, ctx!.b.y + 1.75));
  const toe = (x: number, z: number) => (Math.hypot(x, z) > 0.4 ? toeFor(wrap(Math.atan2(x, z) - view.rig.yaw)) : 0);
  const move = (q: Any, d: number) => {
    const f = ctx!.N.f, was = toe(q.x, q.z);
    q.x -= f.nz * d; q.z += f.nx * d;
    const t = toe(q.x, q.z) - was;
    q.toe += t;
    return t;
  };
  view.aim = function (p: Any, s: Any, dt: number) {
    ctx = read(p, s.target);
    try { aim.call(this, p, s, dt); } finally { ctx = null; }
  };
  G.step = function (g: Any, pace: Any, dt: number) {
    if (!ctx) return step.call(this, g, pace, dt);
    const d0 = shift(g);
    if (d0) move(g, d0);
    if (inside(g)) g.y -= head(g);
    step.call(this, g, pace, dt);
    const n = this.now, d = shift(n), f = ctx.N.f;
    if (d) {
      const out = Math.max(0, Math.min(ctx.N.way.a0, ctx.lo) - 0.25 - along(n), along(n) - Math.max(ctx.N.way.a1, ctx.hi) - 0.25);
      const most = Math.max(3 * dt, Math.abs(d) * Math.min(1, dt * 8), out < 0.5 ? Math.abs(d) - out * 0.6 : 0);
      const k = Math.max(-most, Math.min(most, d));
      this.toe.x += move(n, k);
      const vs = this.vz * f.nx - this.vx * f.nz;
      if (vs * k < 0) { this.vx += f.nz * vs; this.vz -= f.nx * vs; }
      used();
    }
    if (inside(n)) { const h = head(n); if (h > 0) { n.y -= Math.min(h, 3 * dt); this.vy = Math.min(0, this.vy); } }
    return n;
  };
  view.done = function (p: Any, a: number, dt: number) {
    const c = read(p, this.last);
    if (c && this.home < 4) {
      ctx = c;
      const held = Math.abs(shift(this.base)) > 0.03;
      ctx = null;
      if (held) { this.home += dt; return false; }
    }
    return done.call(this, p, a, dt);
  };
}

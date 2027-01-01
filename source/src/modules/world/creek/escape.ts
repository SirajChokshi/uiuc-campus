import type { Sink } from '../infra/types.ts';
import { lerp } from '../util.ts';
import type { Run, V3 } from './build.ts';
import { LOOK, RIM, SHORE, SIDES, soft, type Half, type Section } from './course.ts';
import { WADE, onHalf } from './field.ts';
import { rail } from './kit/basic.ts';
import { paint, quad } from './lining.ts';
import type { Finish, Side } from './types.ts';

export const WALK = 0.8, STEP = 0.35;
export const SPACING = 120;

export function climbable(q: Section, h: Half) {
  const floor = q.level - WADE;
  let run = 0, flat = 0;
  for (let j = SHORE; j < RIM; j++) {
    const d = h.o[j + 1] - h.o[j], u = Math.max(h.y[j + 1], floor) - Math.max(h.y[j], floor);
    if (u > 0.02 && u > d * WALK) { run += u; flat = 0; if (run > STEP) return false; } else if ((flat += d) > 0.6) run = 0;
  }
  return true;
}

export function sheer(h: Half) {
  let most = 0, run = 0;
  for (let j = SHORE; j < RIM; j++) {
    const d = h.o[j + 1] - h.o[j], up = h.y[j + 1] - h.y[j];
    if (d < 1e-3 && Math.abs(up) < 1e-3) continue;
    if (up > 0.05 && up > d * 1.2) most = Math.max(most, (run += up)); else if (d > 0.6) run = 0;
  }
  return most;
}

export interface Exit { run: Run; side: Side; s0: number; s1: number; s2: number; width: number; y0: number; y1: number; out: number }

const K = (s: Side) => (s === 'right' ? 1 : 0);
const GRADE = 0.6, LANDING = 1.4;

export function exitAt(run: Run, side: Side, s: number, clear: (x: number, z: number) => boolean, grade = GRADE): Exit | null {
  const k = K(side), a = run.section(s), y0 = a.level - WADE;
  let len = 3, y1 = 0, width = 1.1;
  for (let it = 0; it < 3; it++) {
    const b = run.section(s + len + LANDING / 2), h = b.halves[k];
    y1 = Math.max(...h.y.slice(SHORE));
    len = Math.max(1.5, (y1 - y0) / grade);
  }
  const s1 = s + len, s2 = s1 + LANDING;
  if (s < 1 || s2 > run.len - 1) return null;
  let out = 0;
  for (const t of run.stations(s, s2, 1)) {
    const q = run.section(t), h = q.halves[k], b = run.bank(t, side);
    if (h.o[SHORE] + q.halves[1 - k].o[SHORE] < 2.4) return null;
    width = Math.min(width, Math.max(0.9, (h.o[SHORE] + q.halves[1 - k].o[SHORE]) * 0.4));
    const R = h.o[RIM] - h.o[SHORE];
    for (const d of [-width, 0, R / 2, R, R + 0.8, R + 1.5]) { const [x, , z] = b.at(d); if (!clear(x, z)) return null; }
  }
  const top = run.section(s1 + LANDING / 2).halves[k];
  for (let j = SHORE; j <= RIM; j++) if (top.y[j] >= y1 - 0.05) { out = top.o[j] - top.o[SHORE]; break; }
  for (const t of [s1, s2]) for (const v of run.section(t).halves[k].y.slice(SHORE)) y1 = Math.max(y1, v);
  return { run, side, s0: s, s1, s2, width, y0, y1, out };
}

const heightAt = (e: Exit, s: number) => lerp(e.y0, e.y1, Math.min(1, Math.max(0, (s - e.s0) / (e.s1 - e.s0))));
const back = (e: Exit, s: number) => {
  if (s >= e.s1) return e.out + 0.3;
  const h = e.run.section(s).halves[K(e.side)], y = heightAt(e, s);
  for (let j = SHORE; j < RIM; j++) if (h.y[j + 1] >= y && h.y[j + 1] > h.y[j]) return lerp(h.o[j], h.o[j + 1], Math.max(0, (y - h.y[j]) / (h.y[j + 1] - h.y[j]))) - h.o[SHORE] + 0.2;
  return h.o[RIM] - h.o[SHORE] + 0.2;
};
const P = (e: Exit, s: number, d: number, y: number): V3 => e.run.bank(s, e.side).at(d, y);

export function exitFloor(e: Exit) {
  const pos: number[] = [], idx: number[] = [], ss = [...e.run.stations(e.s0, e.s1, 1), e.s1, e.s2];
  ss.forEach((s, i) => {
    const y = heightAt(e, s), landing = i >= ss.length - 2;
    pos.push(...P(e, s, -e.width, y), ...P(e, s, landing ? e.out + 0.3 : Math.max(0, back(e, Math.min(s, e.s1 - 0.01))), y));
    if (i) { const a = 2 * i - 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
  return { pos, idx };
}

export function drawExit(o: Sink, e: Exit) {
  const edge = e.run.section(e.s1).halves[K(e.side)].edge, f: Finish = edge === 'stone' ? LOOK.stone.face : edge === 'sheet' ? { layer: 'concrete', k: 0.9, wear: 0.5 } : { ...LOOK.concrete.face, k: 0.92 };
  const k = paint(o.mid, f), n = Math.max(2, Math.ceil((e.y1 - e.y0) / (o.lod ? 0.6 : 0.2))), lo = e.y0 - 0.4;
  const c = e.run.centre(e.s1), b = e.run.bank(e.s1, e.side), inward = [-b.out[0], 0, -b.out[1]], down = [-c.dx, 0, -c.dz];
  const face = (q: V3[], N: number[]) => quad(k, q, N, q.map((p) => (N[1] ? [p[0], p[2]] : [p[0] * N[2] - p[2] * N[0], p[1]])));
  for (let i = 0; i < n; i++) {
    const a = lerp(e.s0, e.s1, i / n), z = i === n - 1 ? e.s2 : lerp(e.s0, e.s1, (i + 1) / n), y = heightAt(e, lerp(e.s0, e.s1, (i + 0.5) / n)) + (i === n - 1 ? (e.y1 - e.y0) / n / 2 + 0.02 : 0);
    const w0 = Math.max(back(e, a), i === n - 1 ? e.out + 0.3 : 0), w1 = Math.max(back(e, Math.min(z, i === n - 1 ? z : e.s1 - 0.01)), w0), prev = i ? heightAt(e, lerp(e.s0, e.s1, (i - 0.5) / n)) : lo;
    face([P(e, a, -e.width, y), P(e, z, -e.width, y), P(e, z, w1, y), P(e, a, w0, y)], [0, 1, 0]);
    face([P(e, a, -e.width, prev), P(e, a, w0, prev), P(e, a, w0, y), P(e, a, -e.width, y)], down);
    face([P(e, a, -e.width, lo), P(e, z, -e.width, lo), P(e, z, -e.width, y), P(e, a, -e.width, y)], inward);
    if (i === n - 1) face([P(e, z, -e.width, lo), P(e, z, w1, lo), P(e, z, w1, y), P(e, z, -e.width, y)], [c.dx, 0, c.dz]);
  }
}

export function guardRuns(run: Run, side: Side, exits: Exit[], near: (x: number, z: number) => boolean, open: (x: number, z: number) => boolean): [number, number][] {
  const out: [number, number][] = [], k = K(side);
  let start = -1, last = 0;
  for (const s of run.stations(0, run.len, 1)) {
    const q = run.section(s), h = q.halves[k];
    let on = !h.bare && sheer(h) > 1.2 && !exits.some((e) => e.run === run && e.side === side && s > e.s1 - 0.6 && s < e.s2 + 0.6);
    if (on) { const [x, z] = onHalf(q, k, h.o[RIM] + 1.5), [u, v] = onHalf(q, k, h.o[RIM]); on = near(x, z) && open(u, v); }
    if (on && start < 0) start = s;
    if (!on && start >= 0) { if (last - start >= 2) out.push([start, last]); start = -1; }
    last = s;
  }
  if (start >= 0 && last - start >= 2) out.push([start, last]);
  return out;
}

export const guardLine = (run: Run, side: Side, s0: number, s1: number): V3[] => run.stations(s0, s1, 2).map((s) => {
  const b = run.bank(s, side), h = b.half;
  let j = RIM;
  while (j > SHORE + 1 && h.y[j - 1] >= b.top - 0.05) j--;
  return b.at(Math.min(h.o[RIM], h.o[j] + 0.15) - h.o[SHORE], b.top);
});
export const drawGuard = (o: Sink, line: V3[]) => rail(o, line, { style: 'bars', h: 1.07 });

export function planExits(chain: Run[], free: (r: Run, s: number, side: Side) => boolean, allowed: (r: Run) => boolean, clear: (x: number, z: number) => boolean, bars: { run: Run; s0: number; s1: number }[] = []): Exit[] {
  if (!chain.some(allowed)) return [];
  const all: Spot[] = [], cuts: [number, number][] = [];
  let g0 = 0;
  for (const r of chain) {
    for (let s = 1.5; s < r.len - 1; s += 2) all.push({ r, s, g: g0 + s, ok: SIDES.some((d) => free(r, s, d)) });
    for (const b of bars) if (b.run === r) cuts.push([g0 + b.s0, g0 + b.s1]);
    g0 += r.len;
  }
  cuts.sort((a, b) => a[0] - b[0]);
  const out: Exit[] = [];
  let from = 0;
  for (const [a, b] of [...cuts, [g0, g0]]) {
    if (a - from >= 3) {
      const lo = from, hi = a, fits = (e: Exit, p: Spot) => p.g + (e.s2 - e.s0) < hi - 0.3;
      out.push(...pocket(all.filter((p) => p.g > lo + 0.5 && p.g < hi - 0.5), (lo + hi) / 2, allowed, clear, fits, cuts.length > 0));
    }
    from = Math.max(from, b);
  }
  return out;
}
interface Spot { r: Run; s: number; g: number; ok: boolean }

function pocket(at: Spot[], mid: number, allowed: (r: Run) => boolean, clear: (x: number, z: number) => boolean, fits: (e: Exit, p: Spot) => boolean, shut: boolean): Exit[] {
  const out: Exit[] = [];
  const ways = at.filter((p) => p.ok).map((p) => p.g);
  const dist = (g: number) => ways.reduce((m, w) => Math.min(m, Math.abs(w - g)), Infinity);
  for (let tries = 0; tries < 40; tries++) {
    let worst: (typeof at)[number] | undefined, far = SPACING / 2;
    for (const p of at) { const d = dist(p.g); if (d > far && allowed(p.r)) { far = d; worst = p; } }
    if (!worst) break;
    const near = ways.reduce((m, w) => (Math.abs(w - worst!.g) < Math.abs(m - worst!.g) ? w : m), Infinity);
    const aim = Number.isFinite(near) ? near + Math.sign(worst.g - near) * Math.min(far, SPACING * 0.75) : mid;
    let made: Exit | null = null, best = Infinity;
    const order = at.slice().sort((a, b) => Math.abs(a.g - aim) - Math.abs(b.g - aim));
    for (const grade of shut && !ways.length ? [GRADE, WALK] : [GRADE]) {
      for (const p of order) {
        if (!allowed(p.r) || Math.abs(p.g - worst.g) > SPACING / 2 || dist(p.g) < SPACING / 3) continue;
        for (const side of SIDES) {
          const e = exitAt(p.r, side, p.s, clear, grade);
          if (!e || !fits(e, p)) continue;
          const cost = Math.abs(p.g - aim) + (e.y1 - e.y0) * 6 + e.out * 3 + (soft(p.r.section(p.s).halves[K(side)].edge) ? 4 : 0);
          if (cost < best) { best = cost; made = e; }
        }
        if (made && Math.abs(p.g - aim) > best) break;
      }
      if (made) break;
    }
    if (!made) { ways.push(worst.g); continue; }
    const o = at.find((p) => p.r === made!.run)!;
    out.push(made); ways.push(o.g - o.s + made.s0);
  }
  return out;
}

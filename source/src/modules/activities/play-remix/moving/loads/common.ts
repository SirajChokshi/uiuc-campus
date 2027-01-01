import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Bar } from '../../../packs/jobs/panel.ts';
import type { Stop } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Cargo, Host, Piece, PlanCtx, Setting } from '../api.ts';
import { dropoff, metres, near, pickCargo, route, seek } from '../kit.ts';

export { BAD, COOL, GOOD, GREY, WARN, type Bar } from '../../../packs/jobs/panel.ts';
export { clamp };

export const VIOLET = '#c792ff';

export const variantOf = <V extends string>(c: PlanCtx, all: readonly V[]): V => all.find((v) => v === c.variant) ?? all[Math.floor(c.rng() * all.length)];
export const one = <T>(c: PlanCtx, list: readonly T[]): T => list[Math.floor(c.rng() * list.length)];
export const fresh = (c: PlanCtx, list: readonly Cargo[], taken: readonly Cargo[] = []) => pickCargo(c, 1, undefined, list.filter((k) => !taken.includes(k)))[0];

export const mph = (v: number) => Math.round(v * 2.237);
export const secs = (s: number) => `${Math.max(0, Math.round(s))}s`;
export const pct = (v: number) => `${Math.round(v * 100)}%`;

export const drive = (d: number, stops = 1) => d / PACE + stops * 4;
export const PACE = 12.5;

export function span(c: PlanCtx, lo: number, hi: number): [number, number] {
  const mid = clamp((c.near + c.far) / 2, lo + 40, hi - 40);
  return [Math.max(lo, mid - 70), Math.min(hi, mid + 70)];
}

export const closeBy = (c: PlanCtx, want?: readonly Setting[]) => seek(c.roads, c.from, 60, 170, c.rng, { want, avoid: c.avoid, came: c.came, rough: c.rough });

export const gap = (c: PlanCtx, a: XZ, b: XZ) => (dist(a, b) < 8 ? 0 : metres(c, a, b));
export const walk = (c: PlanCtx, pts: XZ[]) => pts.slice(1).reduce((d, p, i) => d + gap(c, pts[i], p), 0);

export function beside(c: PlanCtx, at: XZ, lo: number, hi: number, others: Stop[], want?: readonly Setting[], came?: XZ, ok: (s: Stop) => boolean = () => true) {
  const g = c.roads.sites.graph('car');
  if (g.empty) return null;
  const R = g.reachFrom(at, hi * 2 + 200);
  const find = (test: (s: Stop) => boolean) => near(c, at, lo, hi, { want, came, avoid: [...c.avoid, ...others.map((s) => s.lane)], accept: (s) => R(s.center) < hi * 1.3 + 30 && others.every((o) => dist(o.lane, s.lane) > 45) && test(s) });
  return find(ok) ?? find(() => true);
}

export function clearOf(c: PlanCtx, ...ways: [XZ, XZ][]): (s: Stop) => boolean {
  const paths = c.rough ? [] : ways.map(([a, b]) => route(c, a, b));
  return (s) => paths.every((p) => !p || p.project(s.lane).d > 30);
}

export function retry<T>(c: PlanCtx, f: (c: PlanCtx) => T | null, n = 3): T | null {
  const tried: XZ[] = [];
  for (let i = 0; i < (c.rough ? 1 : n); i++) {
    const q = { ...c };
    tries.set(q, tried);
    const t = f(q);
    if (t) return t;
  }
  return null;
}
const tries = new WeakMap<PlanCtx, XZ[]>();

export function haul(c: PlanCtx, at: Stop, want: readonly Setting[] | undefined, lo: number, hi: number): Stop | null {
  const tried = tries.get(c) ?? [];
  const to = dropoff(c, at, want, { near: lo, far: hi, avoid: [...c.avoid, at.lane, ...tried], accept: (s) => dist(s.center, at.center) > lo * 0.55 });
  if (to) tried.push(to.lane);
  return to;
}

export interface Detour { stop: Stop; a: number; b: number; extra: number }

export function detour(c: PlanCtx, from: Stop, to: Stop, direct: number, lo: number, hi: number, others: Stop[], want?: readonly Setting[], share: [number, number] = [0.3, 0.85]): Detour | null {
  const g = c.roads.sites.graph('car');
  if (g.empty) return null;
  const lim = direct + hi + 300, A = g.reachFrom(from.center, lim), B = g.reachFrom(to.center, lim);
  const mid: XZ = [(from.center[0] + to.center[0]) / 2, (from.center[1] + to.center[1]) / 2];
  const all = [from, to, ...others];
  const off = clearOf(c, [from.center, to.center]);
  for (const slack of c.rough ? [1.6] : [1, 1.8, 2]) {
    const fit = (s: Stop) => {
      if (all.some((o) => dist(o.lane, s.lane) < 70) || (slack < 2 && !off(s))) return false;
      const a = A(s.center), b = B(s.center), x = a + b - direct;
      return a > direct * share[0] * 0.8 && a < direct * share[1] * 1.1 + hi * 0.5 && x > lo / slack && x < hi * slack;
    };
    const stop = seek(c.roads, mid, 30, direct * 0.6 + hi, c.rng, { want, avoid: [...c.avoid, ...all.map((s) => s.lane)], rough: c.rough, accept: fit });
    if (!stop) continue;
    const a = metres(c, from.center, stop.center), b = metres(c, stop.center, to.center), extra = a + b - direct;
    if (extra > lo * 0.5 && extra < hi * 2.2) return { stop, a, b, extra };
  }
  return null;
}

export const aboard = (h: Host) => h.pieces.filter((p) => p.state === 'aboard');
export const waiting = (h: Host) => h.pieces.filter((p) => p.state === 'waiting');
export const wild = (h: Host) => h.style === 'careless';
export const spotOf = (p: Piece): XZ => (p.state === 'aboard' ? p.to.lane : p.item.from.lane);
export const nearest = (h: Host, list: readonly Piece[]) => list.reduce<Piece | undefined>((b, p) => (!b || dist(h.here, spotOf(p)) < dist(h.here, spotOf(b)) ? p : b), undefined);

export function urgent(h: Host) {
  if (h.motion.lean > 0.75) return true;
  return aboard(h).some((p) => (p.needs.maxSpeed && h.motion.speed > p.needs.maxSpeed) || (p.needs.minSpeed && h.motion.speed < p.needs.minSpeed && p.aboard > 6 && dist(h.here, p.to.lane) > 60));
}

export const bar = (label: string, value: number, text: string, color: string, urgent = false): Bar => ({ label, value: clamp(value), text, color, urgent });

import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import type { Dest, PlanCtx, Roads, Setting, Stop, Venue, XZ } from '../api.ts';
import { curbSide, destAt, reach, walkable } from '../places.ts';

export const fill = (t: string, o: Record<string, string | number>) => t.replace(/\{(\w)\}/g, (m, k: string) => String(o[k] ?? m));

export function dispatch(t: string, v: string, n: number | string) {
  const line = fill(t, { v, n });
  return line.length <= 110 ? line : fill(t, { v: 'the scene', n }).replace(' at the scene', '');
}

export function order<T extends { id: string }>(c: PlanCtx, all: readonly T[]): { asked?: T; list: T[] } {
  const asked = all.find((t) => t.id === c.variant);
  if (asked) return { asked, list: [asked] };
  const list = all.map((t) => ({ t, k: c.rng() + (c.before.some((b) => b.variant === t.id) ? 2 : 0) })).sort((a, b) => a.k - b.k).map((q) => q.t);
  return { list };
}

const sameWay = (a: Stop, b: Stop) => Math.cos(a.yaw - b.yaw) > 0.8;

function slide(roads: Roads, base: Stop, f: number): Stop | null {
  const sites = roads.sites, q = local(base.center, base.yaw, f);
  const home = sites.geo.roadsNear(base.center[0], base.center[1], 3)[0];
  const hit = home && sites.geo.roadsNear(q[0], q[1], 3, (r) => r === home.road)[0];
  if (!hit) return null;
  const dx = hit.x - base.center[0], dz = hit.z - base.center[1], move = (p: XZ): XZ => [p[0] + dx, p[1] + dz];
  const center = move(base.center), side = curbSide(base), off = dist(base.center, base.curb);
  const curb = [off, off + 1.5, off + 3].map((r) => local(center, base.yaw, 0, side * r)).find((p) => sites.inBounds(p, 20) && !sites.blocked(p, 0.7) && !sites.onRoadway(p) && !sites.fenced(center, p));
  return curb ? { ...base, center, lane: move(base.lane), curb } : null;
}

export function kerb(roads: Roads, base: Stop, n: number, gap = 21): Stop[] {
  const out = [base], side = curbSide(base);
  const take = (s: Stop | null) => {
    if (!s || out.length >= n || !sameWay(s, base) || curbSide(s) !== side) return;
    if (out.some((o) => dist(o.lane, s.lane) < 18) || dist(s.lane, base.lane) > 90) return;
    out.push({ ...s, name: base.name, leg: base.leg });
  };
  const run = (dir: number) => [1, 2, 3].map((k) => slide(roads, base, dir * k * gap));
  const ahead = run(1), back = run(-1), [one, two] = ahead.filter(Boolean).length >= back.filter(Boolean).length ? [ahead, back] : [back, ahead];
  for (const s of [...one, ...two]) take(s);
  for (let k = 1; k <= 4 && out.length < n; k++) for (const dir of [1, -1]) take(roads.stopAt(local(base.center, base.yaw, dir * k * gap * 1.2, side * 8), 24));
  return out;
}

const GRIM = /nuclear|radiation|reactor|hospital|health|clinic|church|chapel|mosque|temple|synagogue/i;

export function stage<T extends { id: string; at: Setting[]; prefer?: RegExp }>(c: PlanCtx, all: readonly T[], ask: { from?: XZ; near?: number; far?: number; accept: (v: Venue) => boolean }, lax: (v: Venue) => boolean = () => true) {
  const { asked, list } = order(c, all);
  const avoid = c.care.map((d) => d.stop.center);
  const fit = (v: Venue) => !GRIM.test(v.name) && lax(v);
  const q = { ...ask, avoid, accept: (v: Venue) => !GRIM.test(v.name) && ask.accept(v) };
  for (const t of list.slice(0, c.rough ? 1 : 5)) {
    const v = c.venue({ settings: t.at, prefer: t.prefer, ...q, fallback: false });
    if (v) return { t, v };
  }
  const settings = asked ? asked.at : [...new Set(list.flatMap((t) => t.at))];
  const v = (c.rough ? null : c.venue({ settings, ...q, accept: fit, fallback: false }) ?? c.venue({ settings: ['green', 'sport', 'plaza', 'dorm', 'study', 'stage'], ...q, accept: fit, fallback: false })) ?? c.venue({ settings, ...q, accept: fit }) ?? c.venue({ settings, from: ask.from, near: ask.near, far: ask.far, avoid });
  if (!v) return null;
  return { t: asked ?? list.find((t) => t.at.includes(v.setting)) ?? list[0], v };
}

export function ownDest(c: PlanCtx, here: XZ, settings: Setting[], keep: XZ[], o: Partial<Dest> & { worth: number; perk: string; id: string }, far = 340, only = false): Dest | null {
  if (c.rough) return null;
  const clear = [...keep, ...c.care.map((d) => d.stop.center)];
  const accept = (v: Venue) => !GRIM.test(v.name) && clear.every((k) => dist(k, v.stop.center) > 70);
  const v = c.venue({ settings, from: here, near: 130, far, avoid: clear, accept, fallback: false })
    ?? (only ? c.venue({ settings, from: here, near: 100, far: far + 120, avoid: clear, accept, fallback: false }) : null)
    ?? (only ? null : c.venue({ settings: ['food', 'dorm', 'study', 'shop'], from: here, near: 120, far: far + 80, avoid: clear, accept, fallback: false }));
  if (v) return destAt(v, { kind: v.setting === 'dorm' ? 'home' : 'other', ...o, id: `${o.id}:${v.name}` });
  if (only) return null;
  const s = c.roads.find(here, 130, far, c.rng, { avoid: clear, rough: true, accept: (s) => clear.every((k) => dist(k, s.center) > 70) });
  if (!s) return null;
  const name = o.name ?? `the corner of ${s.name}`;
  return destAt({ ...s, name }, { ...o, name, id: `${o.id}:${name}` });
}

export function nearby(c: PlanCtx, base: Stop, taken: Stop[], lo = 45, hi = 110): Stop | null {
  const way = reach(c.roads, base.center), turn = c.rng() * Math.PI * 2;
  let spare: Stop | null = null;
  for (let i = 0; i < 28; i++) {
    const d = lo + (hi - lo) * ((i % 4) / 3), q = local(base.center, turn + i * 2.4, d);
    const s = c.roads.stopAt(q, 35);
    if (!s) continue;
    const gap = dist(s.center, base.center);
    if (gap < 35 || gap > hi + 20 || taken.some((t) => dist(t.center, s.center) < 35)) continue;
    if (c.care.some((k) => dist(k.stop.center, s.center) < 50)) continue;
    const leg = way(s.center);
    if (leg < 160) return { ...s, name: base.name };
    if (leg < 260) spare ??= { ...s, name: base.name };
  }
  return spare ?? kerb(c.roads, base, 2, 40).find((s) => taken.every((t) => dist(t.center, s.center) > 30)) ?? null;
}

export function behind(roads: Roads, s: Stop, along = 0): XZ | null {
  const side = curbSide(s);
  for (const [f, r] of [[along, 3], [along + 3, 2.5], [along - 3, 2.5], [along + 5, 0.5], [along - 5, 0.5]]) {
    const p = local(s.curb, s.yaw, f, side * r);
    if (roads.sites.inBounds(p, 20) && !roads.sites.blocked(p, 1) && !roads.sites.onRoadway(p) && walkable(roads, s.curb, p)) return p;
  }
  return null;
}

export function setBack(roads: Roads, s: Stop, p: XZ = s.curb): XZ {
  const side = curbSide(s);
  for (const r of [3.5, 2.5, 1.5]) {
    const q = local(p, s.yaw, 0, side * r);
    if (roads.sites.inBounds(q, 20) && !roads.sites.blocked(q, 0.8) && !roads.sites.onRoadway(q) && walkable(roads, s.curb, q)) return q;
  }
  return p;
}

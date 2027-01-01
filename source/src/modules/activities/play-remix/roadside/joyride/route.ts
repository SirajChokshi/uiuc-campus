import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';
import type { Env } from '../../../packs/encounters/common.ts';
import { fwd } from '../../../packs/encounters/layout.ts';
import type { Leg, Snap } from '../../../play-popin/pursuit/drive/net.ts';
import { plans, type Found } from '../../../play-popin/pursuit/drive/plan.ts';
import type { Site } from '../../../sites.ts';
import { GRIM as UNFIT, chartOf, cutoffFrom, escapeFrom, goalFrom, placesAround, scale, type Chart, type DriveStyle, type Launch } from '../routes.ts';

export interface Shortcut { at: XZ; via: Path }
export interface Trip { place: string; to: XZ; path: Path; cut: Shortcut | null }

const GRIM = /child|elementary|daycare|preschool|funeral|hospital|clinic|church|chapel|catholic|newman|mosque|synagogue|temple|counsel|police|jail|court|shelter|veteran|hospice|crisis|recovery|rehab|abortion|planned parenthood|middle school|academy$|entrance|pavilion|programs|facility$|press box|school|nuclear|cattle|bank$|connector|service|administrat|personnel|storage|tomb|shrine|cross$|warehouse| - /i;
const fine = (n: string) => !!n && n.length < 40 && !UNSUITABLE.test(n) && !SOLEMN.test(n) && !GRIM.test(n) && !UNFIT.test(n);
const toll = (o: Leg) => (o.core ? 0 : o.len * 3);

function snap(c: Chart, p: XZ, yaw: number): Snap | null {
  const F = fwd(yaw);
  for (const q of c.net.near(p[0], p[1], 14)) {
    const dot = q.dx * F[0] + q.dz * F[1];
    if (Math.abs(dot) < 0.7) continue;
    const o = dot > 0 ? q : c.net.flip(q);
    if (o) return o;
  }
  return null;
}

function ends(c: Chart, p: XZ): Snap[] {
  const q = c.net.nearest(p);
  if (!q || dist([q.x, q.z], p) > 140) return [];
  const l = c.net.legs[q.leg];
  if (!l.core) return [];
  const s = l.len > 50 ? Math.min(l.len - 22, Math.max(22, q.s)) : l.len / 2;
  const a: Snap = { leg: l.id, s, d: 0, ...c.net.at(l, s) }, b = c.net.flip(a);
  return b ? [a, b] : [a];
}

export function haunts(e: Env, from: Launch, likes: RegExp, kinds: RegExp, lo: number, hi: number, any = true): Site[] {
  const F = fwd(from.yaw);
  const fits = (s: Site) => {
    const d = dist(s.at, from.center);
    return d >= lo && d <= hi && fine(s.name) && ((s.at[0] - from.center[0]) * F[0] + (s.at[1] - from.center[1]) * F[1]) / d > -0.2;
  };
  const mix = (l: Site[]) => l.map((s) => ({ s, k: e.rng() })).sort((a, b) => a.k - b.k).map((x) => x.s);
  const sights = mix(e.sites.landmarks.filter((s) => s.known && likes.test(s.name) && fits(s)));
  const halls = mix([
    ...e.sites.buildingsAround(from.center, lo, hi, kinds, 10, (b) => !!b.name && fine(b.name)),
    ...e.sites.buildingsAround(from.center, lo, hi, /^(academic|dorm|library|arena|stadium|dining)/, 6, (b) => !!b.name && likes.test(b.name) && fine(b.name)),
  ].filter(fits));
  const seen = new Set<string>();
  return [...sights.slice(0, 3), ...halls.slice(0, 3), ...(any ? placesAround(e, from.center, lo, hi).filter(fits) : [])]
    .filter((s) => !seen.has(s.name) && !!seen.add(s.name));
}

const endOf = (p: Path) => p.sample(p.length).at;

function nameNear(e: Env, at: XZ, name: string) {
  if (name !== e.sites.streetAt(at)) return name;
  const near = [...e.sites.landmarks.filter((s) => s.known && dist(s.at, at) < 250), ...e.sites.buildingsAround(at, 0, 220, /^(academic|dorm|library|arena|stadium|dining)/, 8, (b) => !!b.name && fine(b.name))];
  return near.filter((s) => fine(s.name)).sort((a, b) => dist(a.at, at) - dist(b.at, at))[0]?.name ?? name;
}

export function tripFrom(e: Env, from: Launch, likes: RegExp, kinds: RegExp, style: DriveStyle, min = 550, max = 950): Trip | null {
  const c = chartOf(e.sites), start = c && snap(c, from.center, from.yaw);
  if (!c) return null;
  const k = scale(e), lo = min * k, hi = max * k;
  if (start) {
    const own = haunts(e, from, likes, kinds, lo * 0.5, hi, false).slice(0, 4);
    for (const s of [...own, ...haunts(e, from, /$^/, /^$/, lo * 0.6, hi * 0.85).slice(0, 3)]) {
      const f = c.plan.find([{ q: start, cost: 0 }], ends(c, s.at), style, toll, 5000);
      const path = f && c.plan.path(f, style), give = own.includes(s) ? 0.75 : 0.9;
      if (path && path.length >= lo * give && path.length <= hi * (give < 0.9 ? 1.4 : 1.15)) return { place: s.name, to: endOf(path), path, cut: null };
    }
  }
  const g = goalFrom(e, from, min, max, { style });
  if (g) return { place: nameNear(e, g.at, g.name), to: g.at, path: g.path, cut: null };
  const p = escapeFrom(e, from, style);
  return p && { place: e.sites.streetAt(endOf(p)) ?? from.street, to: endOf(p), path: p, cut: null };
}

export function shortcutTo(c: Chart, theirs: Path, s: number, me: XZ, yaw: number, slack = 1): Shortcut | null {
  const plan = plans.get(theirs);
  if (!plan) return null;
  const shared = new Set(plan.legs.map((i) => c.net.legs[i].pair));
  const starts = c.plan.starts(me, yaw, 120);
  let best: Shortcut | null = null, top = Infinity;
  for (const share of [0.45, 0.65, 0.85]) {
    const want = s + (theirs.length - s) * share;
    const at = c.straightOn(theirs, Math.max(s + 120, want - 50), Math.min(want + 40, theirs.length - 25)) ?? Math.min(want, theirs.length - 25);
    if (at - s < 120) continue;
    const q = c.snapOn(theirs, at);
    if (!q) continue;
    const qb = c.net.flip(q), f = c.plan.find(starts, qb ? [q, qb] : [q], 'direct', toll, 4000);
    if (!f) continue;
    const via = c.plan.path(f, 'direct');
    let same = 0;
    for (const sp of plans.get(via)?.spans ?? []) if (shared.has(c.net.legs[sp.leg].pair)) same += sp.s1 - sp.s0;
    const ratio = via.length / (at - s);
    if (ratio > slack || via.length - same < Math.min(120, via.length * 0.4) || ratio + share * 0.3 >= top) continue;
    top = ratio + share * 0.3; best = { at: theirs.sample(at).at, via };
  }
  return best;
}

function join(c: Chart, a: Found, b: Found): Path | null {
  if (a.legs[a.legs.length - 1] !== b.legs[0]) return null;
  const legs = [...a.legs, ...b.legs.slice(1)];
  if (new Set(legs.map((i) => c.net.legs[i].pair)).size < legs.length) return null;
  return c.plan.path({ legs, a: a.a, b: b.b, cost: a.cost + b.cost }, 'direct');
}

export function detourFrom(e: Env, from: Launch, likes: RegExp, kinds: RegExp, min = 600, max = 1000): Trip | null {
  const c = chartOf(e.sites), start = c && snap(c, from.center, from.yaw);
  if (!c) return null;
  const k = scale(e), lo = min * k, hi = max * k;
  const lead = 70 * k;
  if (start) for (const s of [...haunts(e, from, likes, kinds, 200 * k, 650 * k, false).slice(0, 4), ...haunts(e, from, /$^/, /^$/, 220 * k, 520 * k).slice(0, 2)]) {
    const goal = ends(c, s.at);
    if (!goal.length) continue;
    const d = dist(s.at, from.center) || 1, ux = (s.at[0] - from.center[0]) / d, uz = (s.at[1] - from.center[1]) / d;
    for (const side of [1, -1]) {
      const bulge = Math.max(200 * k, d * 0.75) * side;
      const mid = ends(c, [from.center[0] + ux * d * 0.45 - uz * bulge, from.center[1] + uz * d * 0.45 + ux * bulge]);
      const a = mid.length ? c.plan.find([{ q: start, cost: 0 }], mid, 'direct', toll, 4000) : null;
      if (!a) continue;
      const last = c.net.legs[a.legs[a.legs.length - 1]], used = new Set(a.legs.map((i) => c.net.legs[i].pair));
      const b = c.plan.find([{ q: { leg: last.id, s: a.b, d: 0, ...c.net.at(last, a.b) }, cost: 0 }], goal, 'direct', (o) => (used.has(o.pair) ? Infinity : toll(o)), 4000);
      const path = b && join(c, a, b);
      if (!path || path.length < lo * 0.85 || path.length > hi * 1.15) continue;
      const cut = shortcutTo(c, path, lead, from.at, from.yaw, e.big ? 1 : 1.15);
      if (cut) return { place: s.name, to: endOf(path), path, cut };
    }
  }
  const cut = cutoffFrom(e, from, min, max, kinds);
  if (cut) {
    const mine = shortcutTo(c, cut.theirs, lead, from.at, from.yaw, 1.25) ?? { at: cut.at, via: cut.mine };
    return { place: nameNear(e, cut.goal.at, cut.goal.name), to: cut.goal.at, path: cut.theirs, cut: mine };
  }
  return tripFrom(e, from, likes, kinds, 'direct', min, max);
}

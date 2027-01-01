import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import { clamp, hardness, mix } from '../../packs/jobs/rules.ts';
import { shuffled, wageFor, type Setup } from '../../packs/jobs/shift.ts';
import { kit } from '../../plan.ts';
import { pick } from '../../sites.ts';
import type { Branch, FinaleKind, Fork, Kind, Offer, PlaceKind, PlanCtx, Slice, Spot } from './api.ts';
import { layCrowds, type Crowd } from './crowds.ts';
import { forcedRun, type Forced } from './debug.ts';
import { finishAt, finishes, placeAt, placesNear } from './places.ts';
import { kerbSpots, layout, onRoute, sideStreet, turnOf } from './route.ts';
import { tuning, type Tuning } from './rules.ts';
import { incidentAllowed, paradeAllows, peacefulSlices, peacefulTuning } from '../../peaceful-missions/jobs/parade.ts';

export const THEMES = ['the club fair parade', 'the welcome-week parade', 'the last-day-of-class parade', 'the alumni reunion parade', 'the intramural victory parade'];
export const SPACING = 13, AHEAD = 16;

export interface Planned { kind: Kind; spot: Spot }
export interface Leg { path: Path; incidents: Planned[]; crowds: Crowd[]; finale: { kind: FinaleKind; spot: Spot } | null; finish: string;   par: number }
export interface ParadePlan { t: Tuning; legs: Leg[]; fork: Fork | null; seat: number; looks: number[]; theme: string; time: number; only?: string }

const RIVAL_KINDS = ['prank', 'lure', 'ambush'];
const KIN: Record<string, string[]> = { prank: [...RIVAL_KINDS, 'hazard'], stray: ['stray', 'late', 'hazard'], block: ['hazard', 'block', 'works', 'spill', 'crowd', 'errand'] };
export const together = (a: Kind, b: Kind) => !a.solo && !b.solo && (!!a.raid !== !!b.raid) || (a.pairs !== false || !!a.shares) && (b.pairs !== false || !!b.shares) && (a.pairs !== false || b.pairs !== false);
const recent: string[] = [];
export function remember(ids: string[]) { recent.splice(0, recent.length, ...ids); }

export function planCtx(roads: Roads, rng: Rng, level: number, path: Path, from: number, to: number, used: string[] = [], taken: XZ[] = [], variant?: string): PlanCtx {
  const sites = roads.sites;
  return {
    roads, rng, level, hard: hardness(level), path, from, to, used, taken, variant,
    on: (s, side) => onRoute(path, s, side),
    place: (p) => placeAt(sites, p),
    kerb: (s, n) => kerbSpots(sites, path, s, n),
    straight(span) {
      const room = Math.max(0, to - from - span), k0 = rng();
      for (let i = 0; i < 12; i++) {
        const s = from + ((k0 + i * 0.37) % 1) * room;
        let ok = true;
        for (let u = 0; u <= span && ok; u += 8) ok = kit.bendAt(path, s + u, 10) < 0.15;
        if (ok && taken.every((q) => dist(q, path.sample(s).at) > 40)) return onRoute(path, s);
      }
      return null;
    },
    branch: (s, length) => sideStreet(sites, path, s, length, rng),
    aside(s, near, far, kinds?: readonly PlaceKind[]) {
      const o = path.sample(s).at, g = sites.graph('car');
      const reach = g.reachFrom(o, far * 1.5 + 100);
      const fits = (st: Stop | null): st is Stop => {
        if (!st || path.project(st.center).d < Math.min(60, near * 0.6) || taken.some((q) => dist(q, st.center) < 60)) return false;
        const d = reach(st.center);
        if (d < near * 0.7 || d > far * 1.3) return false;
        st.leg = d; return true;
      };
      const named = placesNear(sites, o, near * 0.6, far, kinds);
      for (const pl of shuffled(named.slice(0, 14), rng).slice(0, 6)) {
        const st = roads.stopAt(pl.at, 90);
        if (fits(st)) return { ...st, name: pl.name, place: { ...pl, street: st.name } };
      }
      const st = roads.find(o, near, far, rng, { avoid: [...taken], rough: true, accept: (q) => fits(q) });
      if (!st) return null;
      const place = placeAt(sites, st.center);
      return { ...st, name: place.name, place };
    },
  };
}

const PLAIN: Offer = { title: 'The usual way', note: '', color: '#ffc23c', icon: 'intro', crowds: 2, hype: 1, pace: 1, trouble: [], time: 0 };

export function planRun(slices: Slice[], roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean, asked: Forced | null = rough ? null : forcedRun()): Setup<ParadePlan> | null {
  const origin = roads.origin(from);
  if (!origin) return null;
  const force = asked && !paradeAllows(asked.id) ? null : asked;
  if (force?.level) level = force.level;
  const sites = roads.sites, t = peacefulTuning(tuning(level)), hard = hardness(level);
  const seat = 6 + SPACING * (t.floats - 1) + AHEAD;
  if (rough) {
    const g = sites.graph('car'), n = g.nearest(origin.center), reach = g.tree(n, t.length * 1.2);
    let far = n, most = 0;
    for (const [i, l] of reach.len) if (l > most) { most = l; far = i; }
    if (most < 250) return null;
    const path = g.toPath(reach.pathTo(far)), work = (most - seat) / (t.speed * 0.9) + t.incidents * 24 * 0.6 + 30;
    return { level, start: origin, rng, roads, pay: wageFor(work * 0.62, level), plan: { t, legs: [{ path, incidents: [], crowds: [], finale: null, finish: origin.name, par: work }], fork: null, seat, looks: [0, 1, 2, 3], theme: THEMES[0], time: Math.ceil(work * 1.5) } };
  }
  slices = peacefulSlices(slices);
  const all = slices.flatMap((s, i) => (s.kinds ?? []).map((k) => ({ k, i })));
  const forkKind = slices.find((s) => s.fork)?.fork, finales = slices.flatMap((s) => s.finales ?? []);
  const only = force && all.find((a) => a.k.id === force.id);
  const onlyFinale = force && (finales.find((f) => f.id === force.id) ?? (force.id === 'finale' ? finales[0] : undefined));
  const onlyFork = force?.id === 'fork';
  const length = only || onlyFinale ? 650 : onlyFork ? 900 : t.length;
  const head = seat + (onlyFork ? 170 : 400), tail = 190;
  const lay = layout(sites, origin.center, origin.yaw, length + seat, head, tail, finishes(sites, origin.center, length * 0.45, length), rng, false);
  if (!lay) return null;

  let fork: Fork | null = null;
  if (lay.split && forkKind && !only && !onlyFinale) {
    const sp = lay.split;
    const mk = (i: number): Branch => {
      const path = sp.paths[i], mid = path.sample((sp.s + sp.ends[i]) / 2).at;
      return { path, from: sp.s, to: sp.ends[i], gate: onRoute(path, sp.s + 40), place: placeAt(sites, mid, undefined, 120), turn: turnOf(path, sp.s), offer: { ...PLAIN } };
    };
    fork = { s: sp.s, branches: [mk(0), mk(1)] };
    const [a, b] = fork.branches;
    if (a.place.name === b.place.name) b.place = { ...b.place, name: b.place.street !== a.place.name ? b.place.street : b.place.name };
    forkKind.dress(planCtx(roads, rng, level, a.path, a.from, a.to, [], [], force?.variant), fork);
  }

  const paths = fork ? fork.branches.map((b) => b.path) : [lay.path];
  const finKind = onlyFinale ?? (finales.length ? pick(finales, rng) : undefined);
  const finSeed = rng();
  const pool = all.filter((a) => (a.k.minLevel ?? 1) <= level && !a.k.raid);
  const raiders = shuffled(all.filter((a) => a.k.raid && (a.k.minLevel ?? 1) <= level).map((a) => a.k), rng);
  const order = pool.map((a) => ({ ...a, w: Math.pow(rng(), 1 / (a.k.weight ?? 1)) - (recent.includes(a.k.id) ? 0.5 : 0) })).sort((x, y) => y.w - x.w);
  const deck: typeof order = [];
  while (order.length) {
    const last = deck[deck.length - 1], i = Math.max(0, order.findIndex((a) => !last || a.i !== last.i));
    deck.push(...order.splice(i, 1));
  }

  const fill = (path: Path, a: number, b: number, n: number, out: Planned[], prefer: string[] = [], force1?: Kind, shun: string[] = []) => {
    if (n <= 0 || b - a < 50) return;
    const span = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const prev = out[out.length - 1];
      const pair = !force1 && !shun.includes('prank') && i > 0 && prev && (prev.kind.pairs !== false || !!prev.kind.shares) && rng() < t.pairs;
      const lo = pair ? Math.max(a, prev.spot.s + 20) : a + i * span, hi = Math.min(b, lo + Math.max(120, span));
      const used = out.map((q) => q.kind.id);
      let tries: Kind[] = force1 ? [force1] : [...prefer.map((id) => pool.find((q) => q.k.id === id)?.k).filter((k): k is Kind => !!k), ...deck.map((d) => d.k)];
      const rank = (k: Kind) => Math.floor(used.filter((u) => u === k.id).length / Math.max(1, (k.weight ?? 1) / 2)) * 2 + (shun.includes(k.id) ? 5 : 0);
      if (prefer.length) tries = [...tries.filter((k) => prefer.includes(k.id) || prefer.some((id) => KIN[id]?.includes(k.id))).sort(() => rng() - 0.5), ...tries];
      const late = (k: Kind) => (!prev && !force1 && (k.lead ?? 110) < 60 ? 1 : 0);
      tries = [...new Set(tries)].sort((x, y) => rank(x) - rank(y) || late(x) - late(y));
      if (pair) tries = tries.filter((k) => together(prev.kind, k));
      for (const k of tries.slice(0, 5)) {
        const spot = k.plan(planCtx(roads, rng, level, path, lo, hi, out.filter((q) => q.kind === k).map((q) => q.spot.variant), out.map((q) => q.spot.at), force1 ? force?.variant : undefined));
        if (spot && !incidentAllowed(k, spot)) continue;
        if (spot && !pair && prev && spot.s - prev.spot.s < 60 && k !== tries[tries.length - 1]) continue;
        if (spot) { out.push({ kind: k, spot }); break; }
      }
    }
  };

  const first = seat + AHEAD + 120;
  const finLen = 200;
  const pre: Planned[] = [];
  const preN = fork ? (onlyFork ? 0 : Math.max(1, Math.round(t.incidents * 0.45))) : 0;
  if (fork) fill(fork.branches[0].path, first - 20, fork.s - 140, preN, pre, [], undefined, ['late', 'errand']);
  const usedFans = new Set<string>();
  const preCrowds = fork ? layCrowds(sites, paths[0], seat + 50, fork.s - 60, 2, rng, { avoid: pre.map((q) => q.spot.s), used: usedFans }) : [];

  const raids: Planned[] = [];
  let shared: Planned[] | undefined;
  const legs: Leg[] = paths.map((path, i) => {
    const end = path.length - finLen, incidents = [...pre];
    const finRng = (() => { let x = finSeed; return () => (x = (x * 9301 + 0.49297) % 1); })();
    const fc = planCtx(roads, finRng, level, path, end, path.length, [], [], onlyFinale ? force?.variant : undefined);
    fc.place = (p) => finishAt(sites, p);
    const fs = finKind?.plan(fc);
    const stop = fs ? fs.s - 40 : path.length - 60;
    let crowds: Crowd[];
    if (fork) {
      const br = fork.branches[i], rest = onlyFork ? 0 : t.incidents - pre.length;
      if (br.offer.trouble.length) {
        const onB = Math.min(rest, Math.max(1, Math.round(rest * clamp((br.to - br.from) / Math.max(1, stop - br.from), 0.5, 1))));
        fill(path, br.from + 110, Math.min(br.to + 30, stop), onB, incidents, br.offer.trouble);
        fill(path, br.to + 40, stop, rest - (incidents.length - pre.length), incidents);
      } else {
        fill(path, br.from + 140, stop, Math.max(pre.length ? 0 : 1, rest - 1), incidents, [], undefined, RIVAL_KINDS);
      }
      const avoid = incidents.map((q) => q.spot.s), used = new Set(usedFans);
      const own = layCrowds(sites, path, br.from + 50, Math.min(br.to, stop), br.offer.crowds, rng, { avoid, prefer: br.offer.fans, hype: br.offer.hype, used });
      br.laid = own.length;
      crowds = [...preCrowds, ...own,
        ...layCrowds(sites, path, br.to + 30, stop, Math.round((stop - br.to) / 160), rng, { avoid, used })];
    } else {
      if (only) fill(path, first + 60, stop, 1, incidents, [], only.k);
      else if (!onlyFinale) fill(path, first + 40, stop, t.incidents, incidents);
      crowds = layCrowds(sites, path, seat + 50, stop, only || onlyFinale ? 1 : t.crowds, rng, { avoid: incidents.map((q) => q.spot.s) });
    }
    if (raiders.length && !force) {
      const n = t.raids;
      for (let r = 0; r < n; r++) {
        const anchor = incidents[r % Math.max(1, incidents.length)];
        const s0 = anchor && r < incidents.length ? anchor.spot.s - 30 : first + ((r + 0.5) / n) * (stop - first);
        const s1 = clamp(s0, first, stop - 40);
        if (fork && Math.abs(s1 - fork.s) < 60) continue;
        const uses = (k: Kind) => [...incidents, ...raids].filter((q) => q.kind === k).length;
        for (const k of [...raiders].sort((a, b) => uses(a) - uses(b))) {
          const rc = planCtx(roads, rng, level, path, s1, Math.min(stop, s1 + 80), [...incidents, ...raids].filter((q) => q.kind === k).map((q) => q.spot.variant));
          rc.crowds = crowds.map((c) => c.s); rc.halt = fork && s1 < fork.s ? fork.s - 165 : (fs?.s ?? path.length - 160) - 5;
          const spot = k.plan(rc);
          if (spot) { raids.push({ kind: k, spot }); break; }
        }
      }
      if (fork) {
        const early = raids.filter((q) => q.spot.s < fork.s);
        shared ??= early;
        incidents.push(...shared, ...raids.filter((q) => q.spot.s >= fork.s)); raids.length = 0;
      } else incidents.push(...raids.splice(0));
    }
    incidents.sort((x, y) => x.spot.s - y.spot.s);
    return { path, incidents, crowds, finale: fs && finKind && incidentAllowed(finKind, fs) ? { kind: finKind, spot: fs } : null, finish: finishAt(sites, path.sample(path.length).at).name, par: 0 };
  });

  const work = (l: Leg) => (l.path.length - seat) / (t.speed * 0.9) + l.incidents.reduce((s, q) => s + q.spot.seconds * 0.6, 0) + (l.finale?.spot.seconds ?? 0);
  for (const l of legs) l.par = work(l) * mix(0.92, 0.85, hard);
  const longest = Math.max(...legs.map(work));
  const p0 = onRoute(paths[0], seat);
  const start: Stop = { lane: p0.at, center: p0.at, curb: p0.at, yaw: p0.yaw, name: sites.streetAt(p0.at) ?? 'the start', oneway: false, width: p0.width, leg: 0 };
  return {
    level, start, rng, roads, pay: wageFor(work(legs[0]) * 0.7, level),
    plan: { t, legs, fork, seat, looks: shuffled([0, 1, 2, 3], rng), theme: pick(THEMES, rng), time: Math.ceil(longest * mix(1.45, 1.25, hard) + 25), only: force?.id },
  };
}

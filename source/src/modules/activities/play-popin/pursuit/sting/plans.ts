import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import type { Rng } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import type { Setting } from '../api.ts';
import type { Atlas, Place, Routes } from '../contract.ts';
import { quick } from './quick.ts';
import { anyWay, called, dirAt, dot, doublesBack, endOf, heading, line, nameAt, overlap, part, ptsOf, scaleOf, startOf, streetsOf, turn, vague } from './streets.ts';

export interface Ground { atlas: Atlas; routes: Routes; rng: Rng; me: XZ; place: Place; home: XZ;   seen?: (p: XZ) => boolean;   shy?: boolean }

function spread<T extends { at: XZ; s: number }>(list: T[], n: number, gap: number) {
  const out: T[] = [];
  for (const c of list.sort((a, b) => b.s - a.s)) {
    if (out.every((o) => dist(o.at, c.at) > gap)) out.push(c);
    if (out.length >= n) break;
  }
  return out;
}


export interface StingPlan {
    path: Path;
    trap: number;
    post: XZ;
    from: string;
    drive: number;
}

export function planSting(w: Ground): StingPlan | null {
  const net = streetsOf(w.atlas.roads), k = scaleOf(w.atlas), c = w.place.stop.center;
  const mine = anyWay(w.atlas.roads).way(w.me, c), drive = mine?.length ?? dist(w.me, c) * 1.3;
  const want = clamp(drive * 0.7 + 140 * k, 280 * k, 560);
  const heads = net.heads(c);
  let best: { path: Path; at: number } | null = null, top = -Infinity;
  const judge = (path: Path, at: number) => {
    if (at < 150 * k || path.length - at < 80 || doublesBack(path)) return;
    const o = startOf(path);
    if (dist(o, w.me) < 90) return;
    let clear = 999;
    if (mine) for (let s = 0; s < at - 60; s += 30) clear = Math.min(clear, mine.project(path.sample(s).at).d);
    const score = -Math.abs(at - want) / want * 2 + Math.min(clear, 150) / 75 - (mine ? overlap(path, mine, 30, 0, at) * 4 : 0)
      - dist(path.sample(at).at, c) / 60 - kit.bendAt(path, at, 30) * 2 - (w.seen?.(o) ? (w.shy ? 20 : 3) : 0) + w.rng() * 0.5;
    if (score > top) { top = score; best = { path, at }; }
  };
  const rate = (n: { at: XZ; len: number }) => ({ s: -Math.abs(n.len - want) / want * 2 + clamp((dist(n.at, w.me) - dist(c, w.me)) / want, -1, 1) * 1.5 + (mine ? Math.min(150, mine.project(n.at).d) / 100 : 0) - (w.shy && w.seen?.(n.at) ? 5 : 0) });
  const reach = want + 200;

  for (const out of heads) {
    const exit = spread(net.fan(c, 450, out).spots(120 * k, 400).map((n) => ({ ...n, s: dot(heading(c, n.at), out) * 2 + n.len / 400 })), 1, 1)[0];
    if (!exit) continue;
    const tail = exit.path();
    for (const n of spread(net.upstream(c, want * 0.5, reach, out).map((q) => ({ ...q, ...rate(q) })), 5, 100 * k)) {
      const lead = n.path();
      judge(line([...ptsOf(lead), ...ptsOf(tail)]), lead.length);
    }
  }
  if (!best) {
    const around = net.fan(c, reach + 200).spots(want * 0.5, reach);
    for (const n of spread(around.map((q) => ({ ...q, ...rate(q) })), 6, 120 * k)) {
      const h = heading(n.at, c);
      const far = spread(around.filter((q) => q.len < 450).map((q) => ({ ...q, s: dot(heading(c, q.at), h) })), 1, 1)[0];
      const path = far && net.way(n.at, far.at);
      if (!path) continue;
      const hit = path.project(c, 150 * k, path.length - 90);
      if (hit.d < 220) judge(path, hit.s);
    }
  }
  if (!best) return null;
  const { path, at } = best as { path: Path; at: number };
  let trap = at, low = Infinity;
  for (let o = -100; o <= 100; o += 10) {
    const s = at + o;
    if (s < 140 * k || s > path.length - 70) continue;
    const cost = kit.bendAt(path, s, 30) * 4 + kit.bendAt(path, s - 40, 25) * 2 + Math.max(0, 35 - net.toJunction(path.sample(s).at)) / 15
      + Math.max(0, 30 - net.toJunction(path.sample(s - 35).at)) / 15 + Math.abs(o) / 120;
    if (cost < low) { low = cost; trap = s; }
  }
  return { path, trap, post: postBeside(w, path, trap), from: nameAt(w.atlas, startOf(path), 'across town'), drive };
}

function postBeside(w: Ground, path: Path, s: number): XZ {
  const q = path.sample(s), sites = w.atlas.roads.sites;
  const width = sites.geo.nearestRoad(q.at[0], q.at[1], 8)?.road.width ?? q.width;
  for (const r of [width / 2 + 1, width / 2, width / 2 - 1.2, width / 4]) {
    const p: XZ = [q.at[0] + q.dz * r, q.at[1] - q.dx * r];
    if (!sites.blocked(p, 1.2) && !sites.fenced(q.at, p)) return p;
  }
  return q.at;
}


export interface GetawayPlan {
  hide: Place;
    path: Path;
    cut: number;
  cutName: string;
    shortcut: Path;
}

const HIDES: Partial<Record<Setting, number>> = { lot: 1.2, landmark: 1, lanes: 0.5, strip: 0.4 };

export function planGetaway(w: Ground): GetawayPlan | null {
  const net = quick(streetsOf(w.atlas.roads), w.atlas.roads), k = scaleOf(w.atlas), c = w.place.stop.center;
  const lo = 420 * k, hi = 700 * k;
  const fan = net.fan(c, hi * 1.6), away = heading(w.me, c);
  const rate = (p: Place, slack: number) => {
    if (dist(p.stop.center, c) < 250 * k) return -Infinity;
    const d = fan.len(p.stop.center);
    if (!(d > lo / slack && d < hi * slack)) return -Infinity;
    return (HIDES[p.setting] ?? 0) - (vague(p.name) ? 1 : 0) + dot(heading(c, p.stop.center), away) * 0.8 - Math.abs(d - (lo + hi) / 2) / hi * 2 - Math.max(0, dist(p.stop.center, w.home) - 1300) / 300 + w.rng() * 0.8;
  };
  let pool: Place[] = [];
  for (const slack of [1.15, 1.6]) if (!pool.length) pool = spread(w.atlas.places.map((p) => ({ p, at: p.stop.center, s: rate(p, slack) })).filter((x) => x.s > -Infinity), 6, 200 * k).map((x) => x.p);
  if (!pool.length) { const p = w.atlas.pick('hideout', c, [550, 900], w.rng, [w.place], w.home); if (p) pool.push(p); }
  const own = quick(anyWay(w.atlas.roads), w.atlas.roads), mine = own.way(w.me, c), from = mine && mine.length > 130 ? mine.sample(mine.length - 110).at : w.me;

  let best: GetawayPlan | null = null, top = -Infinity;
  for (const [i, hide] of pool.entries()) {
    if (i >= 3 && top > 3.5) break;
    const goal = hide.stop.center, direct = net.way(c, goal);
    if (!direct || direct.length < 250 * k) continue;
    const tries: (Path | null)[] = [net.way(c, goal, { shun: net.nodesOn(direct, direct.length * 0.15, direct.length * 0.7) })];
    const mid = direct.sample(direct.length / 2).at, h = heading(c, goal);
    const leave = net.heads(c).sort((x, y) => dot(y, away) - dot(x, away))[0];
    tries.push(net.way(c, goal, { dir: leave }));
    for (const side of [1, -1]) {
      const r = Math.max(160, direct.length * 0.3) * side, via: XZ = [mid[0] - h[1] * r, mid[1] + h[0] * r];
      const a = net.way(c, via), b = a && net.way(endOf(a), goal, { dir: dirAt(a, a.length - 5) });
      if (a && b) tries.push(line([...ptsOf(a), ...ptsOf(b)]));
    }
    tries.push(direct);
    for (const path of tries) {
      if (!path || (path !== direct && path.length > Math.min(w.atlas.big ? 1150 : 950, Math.max(direct.length * 1.8, w.atlas.big ? 900 : 950))) || doublesBack(path)) continue;
      const back = Math.min(150 * k, path.length * 0.25);
      const cut = w.routes.straightOn(path, path.length - back - 50 * k, path.length - back * 0.6) ?? path.length - back;
      const at = path.sample(cut).at, shortcut = own.way(from, at);
      if (!shortcut) continue;
      const gain = cut / shortcut.length, shared = overlap(shortcut, path, 25, shortcut.length * 0.2, shortcut.length * 0.85);
      const score = clamp(gain, 0.6, 1.3) * 4 - Math.max(0, gain - 1.6) * 2 - shared * 4 + (HIDES[hide.setting] ?? 0) * 0.5 - Math.max(0, path.length - (w.atlas.big ? 950 : 800)) / 100
        + dot(dirAt(path, 10), away) - (path.project(from, 0, 200).d < 40 ? 2 : 0);
      if (score > top) { top = score; const name = nameAt(w.atlas, at);
        best = { hide, path, cut, cutName: name === called(w.atlas, hide) ? nameAt(w.atlas, at, 'the next corner', true) : name, shortcut }; }
    }
    if (top > 4.2) break;
  }
  return best;
}


export interface SplitPlan { a: Path; b: Path; aTo: string; bTo: string }

export function planSplit(w: Ground): SplitPlan | null {
  const net = streetsOf(w.atlas.roads), k = scaleOf(w.atlas), c = w.place.stop.center, len = 600 * Math.max(k, 0.6);
  const away = heading(w.me, c), legs: Path[] = [];
  for (const t of [-1.6, -0.6, 0.6, 1.6]) {
    const d = turn(away, t);
    const p = w.routes.escape(c, Math.atan2(-d[0], -d[1]), w.me, 'direct', len, w.rng, { toward: dist(c, w.home) > 900 ? w.home : undefined });
    if (p && p.length > 150 * k && !legs.some((q) => dist(endOf(q), endOf(p)) < 80)) legs.push(p);
  }
  for (const h of net.heads(c)) {
    const spots = net.fan(c, len * 1.2, h).spots(len * 0.6, len * 1.1);
    for (const n of spread(spots.map((q) => ({ ...q, s: dot(heading(c, q.at), away) * 0.6 + dist(c, q.at) / q.len + q.len / len })), 4, 220 * k)) legs.push(part(n.path(), 0, len));
  }
  const mine = anyWay(w.atlas.roads).way(w.me, c), inward = mine && mine.length > 40 ? part(mine, mine.length - 260) : null;
  const against = (p: Path) => {
    let m = 0;
    if (inward) for (let s = 30; s <= Math.min(220, p.length); s += 10) if (inward.project(p.sample(s).at).d < 15) m += 10;
    return m;
  };
  const clear = legs.filter((p) => against(p) < 30);
  const first = clear[0] ?? (net.heads(c).length === 1 ? legs[0] : undefined);
  if (first && (net.heads(c).length === 1 || clear.length < legs.length)) {
    const shun = net.nodesOn(first, 40);
    if (inward) for (const n of net.nodesOn(inward, 0, inward.length - 30)) shun.add(n);
    const side = net.fan(c, len * 1.2, dirAt(first, 15)).spots(len * 0.5, len * 1.1).map((q) => ({ ...q, s: first.project(q.at).d }));
    for (const q of spread(side, 6, 150 * k)) legs.push(part(q.path(), 0, len));
    for (const q of spread(legs.filter((p) => p !== first).map((p) => ({ p, at: endOf(p), s: dist(endOf(p), endOf(first)) })), 4, 150 * k)) {
      const p = net.way(c, q.at, { shun });
      if (p && p.length > 150 * k && p.length < len * 1.5 && !doublesBack(p)) legs.push(p);
    }
  }
  const head = legs.map(against);
  let best: [Path, Path] | null = null, top = -Infinity;
  const look = 160 * k;
  for (let i = 0; i < legs.length; i++) for (let j = i + 1; j < legs.length; j++) {
    const a = legs[i], b = legs[j];
    const gap = dist(a.sample(look).at, b.sample(look).at) / look;
    const score = -Math.min(head[i] + head[j], 200) / 6 + Math.min(gap, 1.2) * 3 - overlap(a, b, 30) * 3 - overlap(a, b, 20, 40, 260 * k) * 3 + (dot(heading(c, endOf(a)), away) + dot(heading(c, endOf(b)), away)) * 0.8 + Math.min(a.length, b.length) / len - dist(startOf(a), startOf(b)) / 30;
    if (score > top) { top = score; best = w.rng() < 0.5 ? [a, b] : [b, a]; }
  }
  if (!best) return null;
  const [a, b] = best;
  const to = (p: Path) => nameAt(w.atlas, p.sample(Math.min(p.length, 350 * k)).at);
  let aTo = to(a), bTo = to(b);
  if (aTo === bTo) { aTo = nameAt(w.atlas, endOf(a)); bTo = nameAt(w.atlas, endOf(b)); }
  return { a, b, aTo, bTo };
}

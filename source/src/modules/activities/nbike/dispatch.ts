import { keepVariant } from '../peaceful-friendly/variants.ts';
import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import { dist, type Path } from '../graph.ts';
import { SOLEMN, UNSUITABLE } from '../landmarks.ts';
import { placeName, type Network } from '../packs/veo/hubs.ts';
import { toPath } from '../packs/veo/route.ts';
import { kit } from '../plan.ts';
import { Lanes, waitingWay, type Tree } from './lanes.ts';

export type CallKind = 'swap' | 'rush' | 'rolling';
export interface Stop { at: XZ; name: string; hub: boolean; node: number }
export interface Call {
  kind: CallKind;
  stop: Stop;
  route: Path;
  onward?: Path;
  par: number;
}

export const NEED = 3, SILVER_AT = 5, GOLD_AT = 7, LAST = 10;
export const RUSH_TIME = 6, RUSH_PAY = 10, CLEAN_PAY = 5;

export function scoreFor(n: number) {
  if (n >= GOLD_AT) return Math.min(1, 0.8 + (0.2 * (n - GOLD_AT)) / (LAST - GOLD_AT));
  if (n >= SILVER_AT) return 0.5 + (0.3 * (n - SILVER_AT)) / (GOLD_AT - SILVER_AT);
  return Math.max(0, 0.2 + 0.1 * (n - NEED));
}
export function nextGoal(n: number) {
  const [at, what] = n < NEED ? [NEED, 'to pass'] : n < SILVER_AT ? [SILVER_AT, 'for silver'] : n < GOLD_AT ? [GOLD_AT, 'for gold'] : [LAST, 'to clear the board'];
  return n >= LAST ? 'Board cleared' : `${at - n} more ${what}`;
}

export function parOf(path: Path) {
  const t = kit.paceProfile(path, 11.5, 7).reduce((a, v) => a + 5 / v, 0);
  return t + 3;
}
export const allowance = (par: number, i: number) => Math.round(i === 0 ? par * 1.5 + 10 : par * Math.max(0.45, 1.4 - 0.15 * i));
export const BANK = 45;
export const rushWindow = (par: number) => Math.ceil(par * 1.05 + 2);
export const payFor = (par: number) => Math.round(6 + par * 0.65);

const ORDER: CallKind[] = ['swap', 'swap', 'rush', 'rolling', 'swap', 'rush', 'rolling', 'swap', 'rolling', 'rush'];
export const kindAt = (i: number, turn = 0): CallKind => keepVariant('veo-rescue', ORDER[turn % 2 && (i === 2 || i === 3) ? 5 - i : Math.min(i, ORDER.length - 1)], ['swap', 'rush', 'rolling']);

const REGION = 750;
const RACK = /^(bike_rack|bicycle_parking|bike_parking|bicycle_rack|scooter_rack)$/;
const through = (r: Road) => (isDrivable(r) && r.kind !== 'service') || r.kind === 'rail';
const shun = (n: string) => !n || UNSUITABLE.test(n) || SOLEMN.test(n) || /church|chapel|funeral|hospital|police|jail|school\b|cemetery|memorial|catholic|jewish|islamic|newman|ministry|temple|mosque|planned parenthood|impactlife|blood|health|medical|u-haul|clinic|pantry|disability|leasing|red grange|^\d|&/i.test(n);

export const heading = (r: Path): XZ => { const a = r.sample(r.length - 25).at, b = r.sample(r.length).at, l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };

export class Dispatch {
  readonly net: Network;
  readonly big: boolean;
  private made?: { at: XZ; lanes: Lanes; stops: Stop[] };

  constructor(net: Network, big: boolean) { this.net = net; this.big = big; }
  get lanes() { return this.build().lanes; }
  get stops() { return this.build().stops; }

  around(p: XZ) {
    if (this.made && this.big && dist(this.made.at, p) > 300) this.made = undefined;
    this.build(p);
  }

  private build(centre: XZ = this.net.sites.spawn) {
    if (this.made) return this.made;
    const { net } = this, sites = net.sites, geo = sites.geo;
    const near = (p: XZ, r: number) => !this.big || dist(p, centre) < r;
    const lanes = new Lanes(sites, (p) => near(p, REGION + 250) && net.zone.depth(p) > -150, centre);
    const stops: Stop[] = [];
    const add = (p: XZ, name: string, hub: boolean) => {
      if (!lanes.usable || !near(p, REGION) || shun(name) || net.zone.depth(p) < 60 || stops.some((s) => dist(s.at, p) < (this.big ? 90 : 40))) return;
      const at = this.kerb(p);
      if (!at) return;
      const node = lanes.node(at);
      if (node >= 0 && dist(lanes.graph.nodes[node].at, at) < 40) stops.push({ at, name, hub, node });
    };
    for (const h of net.hubs) if (h.fit) add(h.at, h.name, true);
    if (this.big) {
      for (const l of sites.landmarks) if (!l.grounds && l.buildingId) add(l.at, l.name, false);
      for (const p of sites.data.props ?? []) {
        if (!p?.at || !RACK.test(p.kind) || !near(p.at, REGION) || net.zone.depth(p.at) < 60 || stops.some((s) => dist(s.at, p.at) < 130)) continue;
        if (geo.nearestRoad(p.at[0], p.at[1], 20, waitingWay)) add(p.at, placeName(sites, p.at), false);
      }
    }
    for (const l of sites.landmarks) if (stops.length < 8) add(l.at, l.name, false);
    return (this.made = { at: centre, lanes, stops });
  }

  private kerb(p: XZ): XZ | null {
    const sites = this.net.sites, geo = sites.geo;
    const ok = (q: XZ) => sites.inBounds(q, 30) && !sites.solidAt(q[0], q[1]) && !geo.roadsNear(q[0], q[1], 25, through).some((h) => h.dist < h.road.width / 2 + 5)
      && !geo.roadsNear(q[0], q[1], 12, (r) => r.kind === 'steps').length;
    const roomy = (q: XZ) => [0, 1, 2, 3, 4, 5, 6, 7].every((i) => !sites.solidAt(q[0] + Math.cos(i * 0.785) * 9, q[1] + Math.sin(i * 0.785) * 9));
    const ways = geo.roadsNear(p[0], p[1], 60, waitingWay).sort((a, b) => a.dist - a.road.width * 4 - (b.dist - b.road.width * 4)).slice(0, 10);
    for (const h of ways) {
      for (const k of [0, 8, -8, 16, -16]) {
        const q: XZ = [h.x + h.dx * k, h.z + h.dz * k];
        if (k && !geo.nearestRoad(q[0], q[1], 1, waitingWay)) continue;
        if (ok(q) && roomy(q) && sites.clearLine(p, q)) return q;
      }
    }
    if (this.big) return null;
    const o = sites.open(p, 20, 1);
    return sites.blocked(o) ? null : o;
  }

  origin(p: XZ): XZ {
    const hub = this.net.nearest(p, (h) => h.fit)?.hub;
    const out = !!hub && this.big && (this.net.zone.depth(p) < 100 || dist(hub.at, p) > 800);
    const from = out ? this.net.approach(hub!) : p;
    this.around(from);
    const near = this.stops.reduce<Stop | undefined>((b, s) => (!b || dist(s.at, p) < dist(b.at, p) ? s : b), undefined);
    if (!near) return p;
    return out || dist(near.at, p) > (this.big ? 400 : 600) ? near.at : p;
  }

  next(from: XZ, dir: XZ | null, i: number, used: readonly Stop[], rng: () => number, turn = 0): Call | null {
    const { lanes, stops } = this.build();
    const lo = this.big ? 120 + Math.min(i, 6) * 6 : 70, hi = this.big ? 230 + Math.min(i, 6) * 8 : 400;
    const tree = lanes.tree(from, hi * 1.6);
    let recent = used.slice(-3);
    const home = used[0]?.at ?? from, g = lanes.graph;
    const leadsOn = (n: number) => {
      if (!dir || !tree) return 0;
      const ids = tree.pathTo(n), k = ids.findIndex((m) => dist(g.nodes[m].at, from) > 12);
      let q = g.nodes[k < 0 ? n : ids[k]].at;
      if (k >= 0) { const o = k ? g.nodes[ids[k - 1]].at : tree.from?.at ?? from, f = Math.min(1, 12 / (dist(o, q) || 1)); q = [o[0] + (q[0] - o[0]) * f, o[1] + (q[1] - o[1]) * f]; }
      return ((q[0] - from[0]) * dir[0] + (q[1] - from[1]) * dir[1]) / (dist(q, from) || 1);
    };
    const rate = (a: number, b: number, among = stops) => among.flatMap((s) => {
      const d = dist(from, s.at);
      if (d < a * 0.7 || d > b || recent.some((u) => u === s || u.name === s.name || dist(u.at, s.at) < lo * 0.5)) return [];
      const len = tree?.len.get(s.node) ?? Infinity;
      if (len < a || len > b || len > d * 1.9 + 40) return [];
      const ahead = dir ? ((s.at[0] - from[0]) * dir[0] + (s.at[1] - from[1]) * dir[1]) / d : 0;
      return [{ s, k: rng() * 1.8 + ahead * 0.9 + (s.hub ? 0.15 : 0) - (len / d - 1) * 0.8 - (used.includes(s) ? 1 : 0) - (this.big ? Math.max(0, dist(s.at, home) - 350) / 120 : 0) }];
    }).sort((x, y) => y.k - x.k).slice(0, 10).map((o) => {
      const f = leadsOn(o.s.node);
      return { s: o.s, k: o.k + f * 0.8 - (f < -0.4 ? 2 : 0) };
    }).sort((x, y) => y.k - x.k);
    let opts = rate(lo, hi);
    const poor = () => !opts.length || leadsOn(opts[0].s.node) < -0.4, wide = this.big ? 1.25 : 1.5;
    if (poor() && tree && this.big) opts = rate(lo * 0.8, hi * wide, [...stops, ...this.between(from, dir, tree, lo * 0.8, hi * wide, recent, rng)]);
    if (!opts.length) opts = rate(lo * 0.6, hi * wide);
    if (!opts.length && tree && this.big) {
      recent = used.slice(-1);
      opts = rate(lo * 0.6, hi * wide, [...stops, ...this.between(from, null, tree, lo * 0.6, hi * wide, recent, rng)]);
    }
    if (!opts.length) opts = rate(lo * 0.5, hi * 1.6);
    const way = (s: Stop) => lanes.route(from, s.at, tree?.len.has(s.node) ? tree : undefined);
    let kind = kindAt(i, turn);
    if (kind === 'rolling') for (const { s } of opts.slice(0, 6)) {
      if ((tree?.len.get(s.node) ?? 0) > hi * 1.05) continue;
      const route = way(s), onward = this.track(s, route);
      if (onward) return { kind, stop: s, route, onward, par: parOf(route) };
    }
    if (kind === 'rolling') kind = 'swap';
    const far = (s: Stop) => Math.abs((tree?.len.get(s.node) ?? dist(s.at, from) + 500) - lo) + (recent.includes(s) ? 400 : 0);
    const stop = opts[0]?.s ?? stops.filter((s) => s !== used[used.length - 1] && dist(s.at, from) > 50).sort((x, y) => far(x) - far(y))[0];
    if (!stop) return null;
    const route = way(stop);
    return { kind, stop, route, onward: this.onward(stop, heading(route), 80, 30) ?? undefined, par: parOf(route) };
  }

  private between(from: XZ, dir: XZ | null, tree: Tree, a: number, b: number, recent: readonly Stop[], rng: () => number) {
    const { net } = this, g = this.lanes.graph, out: Stop[] = [], tried: XZ[] = [];
    const all = [...tree.len].filter(([n, l]) => l >= a && l <= b && g.nodes[n].edges.length > 1).map(([n]) => n);
    const cut = Math.floor(rng() * all.length), nodes = [...all.slice(cut), ...all.slice(0, cut)];
    for (const n of nodes) {
      const p = g.nodes[n].at, d = dist(p, from) || 1;
      if (dir && ((p[0] - from[0]) * dir[0] + (p[1] - from[1]) * dir[1]) / d < 0.2) continue;
      if (net.zone.depth(p) < (dir ? 150 : 60) || recent.some((u) => dist(u.at, p) < 80) || tried.some((q) => dist(q, p) < 50)) continue;
      tried.push(p);
      if (tried.length > 12 || out.length >= 4) break;
      const at = this.kerb(p);
      if (!at || dist(at, p) > 20) continue;
      let name = placeName(net.sites, at);
      if (shun(name) || recent.some((u) => u.name === name)) name = net.sites.streetAt(at) ?? '';
      if (!shun(name)) out.push({ at, name, hub: false, node: n });
    }
    return out;
  }

  private track(s: Stop, route: Path): Path | null {
    const on = this.onward(s, heading(route), 140, 30);
    let k = route.length;
    while (k > Math.max(90, route.length - 80)) {
      const q = route.sample(k - 5);
      if (kit.bendAt(route, k - 5, 8) > 1.3 || this.crosses(q.at)) break;
      k -= 5;
    }
    const pts = [...(route.length - k > 5 ? kit.trim(route, k, route.length).points.map((q) => q.at) : [s.at]), ...(on ? on.points.slice(1).map((q) => q.at) : [])];
    const t = pts.length > 1 ? toPath(pts) : null;
    return t && t.length >= 70 ? t : null;
  }
  private crosses(p: XZ) { return this.net.sites.geo.roadsNear(p[0], p[1], 20, through).some((h) => h.dist < h.road.width / 2 + 1); }

  private onward(s: Stop, dir: XZ, want: number, least: number): Path | null {
    const { lanes, stops } = this.build(), tree = lanes.tree(s.at, want * 2.2);
    if (!tree) return null;
    const g = lanes.graph, cands: { n: number; k: number }[] = [];
    const consider = (n: number, bonus: number) => {
      const len = tree.len.get(n);
      if (len === undefined || len < least) return;
      const p = g.nodes[n].at, d = dist(p, s.at) || 1, ahead = ((p[0] - s.at[0]) * dir[0] + (p[1] - s.at[1]) * dir[1]) / d;
      if (ahead > -0.4) cands.push({ n, k: ahead + (d / len) * 1.5 + bonus });
    };
    for (const o of stops) consider(o.node, 0.3);
    let j = 0;
    for (const n of tree.len.keys()) if (j++ % 7 === 0) consider(n, 0);
    cands.sort((a, b) => b.k - a.k);
    let best: Path | null = null;
    for (const c of cands.slice(0, 6)) {
      const full = toPath([s.at, ...(tree.from ? [tree.from.at] : []), ...tree.pathTo(c.n).map((n) => g.nodes[n].at)]);
      let end = 0;
      for (let k = 10; k <= Math.min(want, full.length); k += 5) {
        const q = full.sample(k);
        if (kit.bendAt(full, k, 8) > 1.3 || this.crosses(q.at)) break;
        end = k;
      }
      if (end >= want - 5) return kit.trim(full, 0, end);
      if (end >= least && end > (best?.length ?? 0)) best = kit.trim(full, 0, end);
    }
    return best;
  }
}

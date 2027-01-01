import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import { toPath } from '../../packs/story/rules.ts';
import { kit } from '../../plan.ts';
import { isCarRoad, type Site, type Sites } from '../../sites.ts';

export interface Venue {
  name: string;
  at: XZ;
  yaw: number;
  width: number;
  stands: XZ[];
  way: number;
}

const ODD = /hospital|clinic|police|funeral|church|cemeter|preschool|daycare|child|jail|court|chapel|mosque|temple|synagogue|ministr|fire station|elementary|middle school|health|koinonia|newman|hillel|chabad|catholic|lutheran|baptist|methodist|christian|jewish|islamic|parish|presby|wesley|canterbury|mc kinley|mckinley|st\.? |saint |counsel|animal|veterin/i;
const KINDS = /dorm|residen|apartment|academic|university|commercial|office|library|retail|sport|stadium|public|civic|yes|college|fraternity|hotel|mixed/;

export const local = (p: XZ, yaw: number, f: number, r = 0): XZ => [p[0] - Math.sin(yaw) * f + Math.cos(yaw) * r, p[1] - Math.cos(yaw) * f - Math.sin(yaw) * r];
export const spoken = (n: string) => n.replace(/^University of Illinois (at Urbana-Champaign )?/, '').replace(/ for (the )?[A-Z].*$/, '').replace(/^The /, 'the ');

export function standsAt(sites: Sites, at: XZ, yaw: number, width: number, toward: XZ, n = 5): XZ[] {
  const side = (toward[0] - at[0]) * Math.cos(yaw) - (toward[1] - at[1]) * Math.sin(yaw) >= 0 ? 1 : -1, out: XZ[] = [];
  for (const s of [side, -side]) {
    for (let i = 0; i < 10 && out.length < n; i++) {
      const f = (i % 2 ? 1 : -1) * (1.5 + (i >> 1) * 2.6), q = local(at, yaw, f, s * (width / 2 + 2.6 + (i % 3) * 0.7));
      if (!sites.blocked(q, 0.6) && !sites.onRoadway(q) && !sites.fenced(at, q)) out.push(q);
    }
    if (out.length >= 3) break;
  }
  return out;
}

function venueAt(sites: Sites, name: string, p: XZ, way: (q: XZ) => number): Venue | null {
  const k = sites.curb(p, 110);
  if (!k) return null;
  const h = sites.geo.nearestRoad(k.center[0], k.center[1], 6, isCarRoad);
  if (!h || h.road.kind === 'service' || h.road.width < 7) return null;
  const w = way(k.center);
  if (!Number.isFinite(w)) return null;
  return { name: spoken(name), at: k.center, yaw: k.yaw, width: h.road.width, stands: standsAt(sites, k.center, k.yaw, h.road.width, p), way: w };
}

export interface Want { min: number; max: number; straight?: boolean; not?: string; apart?: XZ; likes?: RegExp; avoid?: XZ[];   yaw?: number; rng: () => number;   shown?: (to: XZ) => number }

export function findVenue(sites: Sites, from: XZ, o: Want): Venue | null {
  const reach = sites.graph('car').reachFrom(from, o.max * 2 + 200), avoid = o.avoid ?? [];
  const fits = (s: { name?: string }) => !!s.name && s.name.length <= 40 && s.name.length >= 5 && !ODD.test(s.name) && spoken(s.name) !== o.not;
  for (const slack of [1, 1.6, 2.5]) {
    const lo = o.min / slack, hi = o.max * slack;
    const known = sites.landmarks.filter((s) => { const d = dist(s.at, from); return d > lo * 0.6 && d < hi && fits(s); });
    const rest = sites.buildingsAround(from, lo * 0.6, hi * 0.85, KINDS, 14, fits);
    const rank = (s: Site) => {
      let k = o.rng() * 2 + (s.known ? 1.5 : 0) + (o.likes?.test(s.name) ? 2.5 : 0);
      if (o.yaw !== undefined) { const f = ((s.at[0] - from[0]) * -Math.sin(o.yaw) + (s.at[1] - from[1]) * -Math.cos(o.yaw)) / (dist(s.at, from) || 1); k += f * 1.5; }
      if (o.apart) { const a = Math.atan2(o.apart[1] - from[1], o.apart[0] - from[0]) - Math.atan2(s.at[1] - from[1], s.at[0] - from[0]); k += Math.min(2, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))) * 3; }
      return k;
    };
    const pool = [...known, ...rest].filter((s) => avoid.every((a) => dist(a, s.at) > 110)).map((s) => ({ s, k: rank(s) })).sort((a, b) => b.k - a.k);
    let checks = 0;
    for (const { s } of pool.slice(0, 8)) {
      const v = venueAt(sites, s.name, s.at, reach);
      if (!(v && v.way >= lo && v.way <= hi && avoid.every((a) => dist(a, v.at) > 100) && (!o.straight || slack > 1 || straightAt(sites, v)))) continue;
      if (o.shown && slack < 2 && checks++ < 3) { const d = o.shown(v.at); if (d > hi * 1.3 + 40) continue; v.way = Math.max(v.way, d); }
      return v;
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = o.rng() * Math.PI * 2, r = (o.min + o.max) * 0.4, p: XZ = [from[0] + Math.cos(a) * r, from[1] + Math.sin(a) * r];
    if (!sites.inBounds(p, 30)) continue;
    const name = sites.streetAt(p);
    const v = name ? venueAt(sites, name, p, reach) : null;
    if (v && v.way > o.min * 0.5 && avoid.every((q) => dist(q, v.at) > 80)) return v;
  }
  return null;
}

export function straightAt(sites: Sites, v: Venue) {
  if (v.width < 8) return false;
  for (const f of [-70, -35, 35, 70]) if (!sites.geo.nearestRoad(...local(v.at, v.yaw, f), 8, isCarRoad)) return false;
  return true;
}

export function road(sites: Sites, a: XZ, b: XZ, route?: (a: XZ, b: XZ) => XZ[] | null | undefined): Path | null {
  let pts: XZ[] | null | undefined;
  try { pts = route?.(a, b); } catch { pts = null; }
  if (!pts || pts.length < 2) pts = sites.graph('car').route(a, b)?.points.map((q) => q.at);
  if (!pts || pts.length < 2) return null;
  return toPath(pts);
}

export function onward(sites: Sites, v: Venue, from: XZ, len: number, rng: () => number): Path | null {
  const g = sites.graph('car');
  let best: Path | null = null, top = -Infinity;
  const base = Math.atan2(v.at[1] - from[1], v.at[0] - from[0]);
  for (const o of [0, 0.7, -0.7, 1.4, -1.4]) {
    const a = base + o + (rng() - 0.5) * 0.3, p: XZ = [v.at[0] + Math.cos(a) * len, v.at[1] + Math.sin(a) * len];
    if (!sites.inBounds(p, 40)) continue;
    const path = g.route(v.at, p);
    if (!path || path.length < len * 0.6) continue;
    const cut = kit.trim(path, 0, Math.min(path.length, len));
    let bend = 0;
    for (let s = 15; s < cut.length - 15; s += 15) bend += kit.bendAt(cut, s, 10);
    const k = cut.length - bend * 25 - Math.abs(o) * 20;
    if (k > top) { top = k; best = cut; }
  }
  return best;
}

export function gatesOn(path: Path, n = 6): XZ[] {
  const out: XZ[] = [], span = Math.min(path.length - 10, 170);
  for (let i = 0; i < n; i++) {
    const q = path.sample(10 + (span * i) / (n - 1)), off = Math.min(2.6, Math.max(1.2, q.width / 2 - 2.2)) * (i % 2 ? 1 : -1);
    out.push([q.at[0] - q.dz * off, q.at[1] + q.dx * off]);
  }
  return out;
}

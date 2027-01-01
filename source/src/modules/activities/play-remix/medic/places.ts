import type { Building, XZ } from '../../../../core/data.ts';
import { centroid, yawFromDir } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import type { ShopKind } from '../../goods.ts';
import { SOLEMN } from '../../landmarks.ts';
import { driveFrom } from '../../njobs/oneway.ts';
import { local, type Rng, type Roads, type Stop } from '../../packs/jobs/roads.ts';
import { exposed, standingTent, watched } from '../../play-world/medic/memory.ts';
import type { Site } from '../../sites.ts';
import type { Dest, Setting, Venue, VenueAsk } from './api.ts';

const SKIP = /cemeter|graveyard|burial|infant|yingying|child|daycare|preschool|nursery|elementary|middle school|high school|tigers|playground|funeral|hospice|cancer|counsel|crisis|memorial (garden|bell)|in memory|remembrance|rehab|disabilit|research subjects|police|fire service|firefighter|veterinar|vetmed|dog park|animal|meat|catholic|jewish|islamic|muslim|hindu|buddhis|lutheran|baptist|methodist|episcopal|christian|newman|koinonia|hillel|chabad|presby|church|chapel|ministry|hillel|wesley|fraternity|sorority|\b(alpha|beta|gamma|delta|kappa|sigma|omega|theta)\b|annex|storage|connector|scoreboard|press box|grandstand|pavilion|facility$|archives|^\d|fairground|morrow plots|round barns|observatory|japan house|lounge building|office|football house|gelvin|greenway|administration|cannabis|dispensary|liquor|smoke|vape|tobacco|hookah/i;
const FOOD = new Set<ShopKind>(['dining', 'fast', 'dessert', 'burrito', 'asian', 'restaurant', 'pizza', 'bakery', 'sandwich', 'mediterranean', 'bbq', 'chicken', 'noodles', 'fresh', 'coffee', 'tea']);
const SHOP = new Set<ShopKind>(['grocery', 'convenience', 'pharmacy', 'books', 'general']);

interface Cand { name: string; setting: Setting; at: XZ; known: boolean; site?: () => Site | null; stop?: Stop | null; spot?: XZ; size?: number; alts?: Map<number, Stop | null> }
interface Atlas { cands: Cand[]; care: Site[] }
const atlases = new WeakMap<Roads, Atlas>();

const tidy = (n: string) => n.replace(/ \([\d, –-]+\)$/, '').replace(/ – .*$/, '').replace(/^OSF HealthCare /, '').replace(/^John Bardeen Engineering Quadrangle$/, 'Bardeen Quad').replace(/^Beckman Quadrangle$/, 'Beckman Quad').replace(/^Krannert Center for the Performing Arts$/, 'Krannert Center').replace(/^Activities and Recreation Center$/, 'the ARC').replace(/^Armory$/, 'the Armory').replace(/^Henry Dale & Betty Smith /, '').replace(/^Susan and Clint Atkins /, '').replace(/^Sidney Lu /, '').replace(/^Graduate School of Library and Information Science$/, 'the iSchool').replace(/^Gary R\. Wieneke Track$/, 'Wieneke Track').replace(/^University of Illinois /, '').replace(/^Ice Arena$/, 'the Ice Arena').replace(/^Campus Recreation Center East$/, 'CRCE');

function settingOf(b: Building): Setting | null {
  const n = b.name ?? '';
  if (b.kind === 'stadium' || b.kind === 'arena' || /recreation center|^ice arena$|^armory$|kenney gym|huff hall|softball|baseball|football|training center|field house|tennis/i.test(n)) return 'sport';
  if (/foellinger auditorium|krannert center|theat(er|re)$/i.test(n) && b.kind === 'academic') return 'stage';
  if (b.kind === 'dining' || /food service/i.test(n)) return 'food';
  if (b.kind === 'dorm') return 'dorm';
  if (b.kind === 'library' || (b.kind === 'academic' && /hall|library|center|building|laboratory|institute|union/i.test(n) && !/services|institute of aviation|research park/i.test(n))) return 'study';
  return null;
}

function atlas(roads: Roads): Atlas {
  let a = atlases.get(roads);
  if (a) return a;
  const sites = roads.sites, cands: Cand[] = [], names = new Set<string>();
  const add = (name: string | undefined, setting: Setting | null, at: XZ | undefined, known: boolean, site?: () => Site | null) => {
    if (!name || !setting || !at || SKIP.test(name) || SOLEMN.test(name)) return;
    const n = tidy(name), k = n.toLowerCase();
    if (names.has(k) || !sites.inBounds(at, 40)) return;
    names.add(k); cands.push({ name: n, setting, at, known, site });
  };
  const marks = new Map(sites.landmarks.map((l) => [l.name, l]));
  for (const p of sites.data.places ?? []) {
    const k = p.kind, n = p.name ?? '';
    const s: Setting | null = /plaza|court$/i.test(n) || k === 'plaza' ? 'plaza' : /field|track|courts/i.test(n) || k === 'sports' || k === 'stadium' ? 'sport'
      : k === 'quad' || k === 'park' ? 'green' : k === 'theatre' || k === 'museum' ? 'stage' : null;
    const l = marks.get(n);
    if (!/pool|practice|greenway|gelvin|gallery|colwell|studio theater|great hall|festival/i.test(n)) add(n, s, l?.at ?? p.at, !!l || k === 'quad', () => l ?? sites.place(p));
  }
  for (const l of sites.landmarks) if (l.grounds && /quad/i.test(l.name)) add(l.name, 'green', l.at, true, () => l);
  for (const r of sites.data.areas ?? []) if (r.name && r.kind === 'park' && r.polygon?.[0]?.length > 2) add(r.name, 'green', centroid(r.polygon[0]), false);
  for (const b of sites.buildings) {
    if (!b.name) continue;
    const s = settingOf(b);
    if (s) add(b.name, s, b.polygon[0][0], marks.has(b.name), () => sites.building(b));
  }
  for (const s of sites.shops) {
    const k: Setting | null = FOOD.has(s.kind) ? 'food' : SHOP.has(s.kind) ? 'shop' : null;
    if (k && !s.host) add(s.business.name, k, s.at, s.kind === 'dining', () => sites.shopSite(s));
  }
  const care = [...roads.careSites(), ...sites.shops.filter((s) => s.kind === 'clinic').map((s) => sites.shopSite(s))];
  atlases.set(roads, (a = { cands, care }));
  return a;
}

export const careSites = (roads: Roads) => atlas(roads).care;

const trees = new WeakMap<Roads, Map<number, (b: XZ) => number>>();
let guessing = false;
export function guessed<T>(f: () => T): T { guessing = true; try { return f(); } finally { guessing = false; } }
export function reach(roads: Roads, a: XZ): (b: XZ) => number {
  if (guessing) return (b) => dist(a, b) * 1.35;
  const g = roads.sites.graph('legal');
  let m = trees.get(roads);
  if (!m) trees.set(roads, (m = new Map()));
  const n = Math.round(a[0] / 8) * 100000 + Math.round(a[1] / 8);
  let f = m.get(n);
  if (!f) { if (m.size > 200) m.clear(); m.set(n, (f = driveFrom(g, a, 1500))); }
  const t = f;
  return (b) => { const d = dist(a, b); return d < 50 ? d : Math.max(d, t(b)); };
}
const shown = new WeakMap<Roads, Map<string, number>>();
export function shownLen(roads: Roads, a: XZ, b: XZ) {
  if (!roads.router) return driveLen(roads, a, b);
  let m = shown.get(roads);
  if (!m || m.size > 4000) shown.set(roads, (m = new Map()));
  const k = `${Math.round(a[0] / 6)},${Math.round(a[1] / 6)},${Math.round(b[0] / 6)},${Math.round(b[1] / 6)}`;
  let d = m.get(k);
  if (d === undefined) m.set(k, (d = roads.drive(a, b)));
  return d;
}
export function driveLen(roads: Roads, a: XZ, b: XZ) { const d = reach(roads, a)(b); return Number.isFinite(d) ? d : dist(a, b) * 2 + 200; }

function settle(roads: Roads, c: Cand): Stop | null {
  if (c.stop === undefined) {
    const s = c.site?.();
    c.spot = s?.at ?? roads.sites.open(c.at, 40);
    c.size = s?.grounds ? s.size : 0;
    c.stop = roads.stopAt(c.spot, c.setting === 'green' || c.setting === 'sport' ? 160 : 120);
    if (c.stop) c.stop.name = c.name;
  }
  return c.stop;
}

function facing(roads: Roads, c: Cand, from: XZ): Stop | null {
  const s = settle(roads, c);
  if (!s || !c.size) return s;
  const k = Math.round(Math.atan2(from[1] - c.spot![1], from[0] - c.spot![0]) / (Math.PI / 2)) & 3;
  c.alts ??= new Map();
  if (!c.alts.has(k)) {
    const a = k * Math.PI / 2, o = roads.stopAt([c.spot![0] + Math.cos(a) * 70, c.spot![1] + Math.sin(a) * 70], 120);
    if (o) o.name = c.name;
    c.alts.set(k, o && dist(o.center, c.spot!) < 170 ? o : null);
  }
  return c.alts.get(k) ?? s;
}

const recent: string[] = [];
export function used(name: string) { recent.push(name); if (recent.length > 14) recent.shift(); }
export function forgetPlaces() { recent.length = 0; }

export interface Search { from: XZ; near: number; far: number; avoid: XZ[]; rng: Rng; rough: boolean; home?: XZ; limit?: number; loose?: boolean; strict?: boolean }

export function findVenue(roads: Roads, q: Search, ask: VenueAsk): Venue | null {
  const from = q.from, near = ask.near ?? q.near, far = ask.far ?? q.far, avoid = [...q.avoid, ...(ask.avoid ?? [])];
  const gap = Math.min(90, Math.max(45, near * 0.6));
  const clear = (p: XZ) => avoid.every((a) => dist(a, p) > gap);
  const way = reach(roads, from), limit = q.limit ?? 650;
  const real = (s: Stop, leg: number, cap: number) => {
    if (q.rough || !roads.router) return leg;
    const d = shownLen(roads, from, s.center);
    if (d > cap) return -1;
    if (q.home && shownLen(roads, s.center, q.home) > limit + 80) return -1;
    return d;
  };
  const pool: { c: Cand; w: number }[] = [];
  for (const c of atlas(roads).cands) {
    const rank = ask.settings.indexOf(c.setting);
    if (rank < 0) continue;
    const d = dist(c.at, from);
    if (d > far * 1.2 + 80 || d < near * 0.4) continue;
    const away = q.home ? dist(q.home, c.at) : 0;
    if (away > limit * 0.85) continue;
    const back = (away > 320 ? (away - 320) / 80 : 0) + (d > far ? 1 : 0);
    pool.push({ c, w: rank * 0.6 + q.rng() * 1.6 + back - (c.known ? 0.6 : 0) - (ask.prefer?.test(c.name) ? 2 : 0) + (recent.includes(c.name) ? 2.6 : 0) + (q.rough ? 0 : exposed(roads, c.at) * 1.5) });
  }
  pool.sort((a, b) => a.w - b.w);
  let tries = q.rough ? 4 : 24, spare: Venue | null = null;
  for (const { c } of pool) {
    if (tries <= 0) break;
    tries--;
    const s = facing(roads, c, from);
    if (!s || !clear(s.center)) continue;
    const leg = way(s.center);
    if (!Number.isFinite(leg) || leg < near * 0.6 || leg > far * 1.5) continue;
    if (q.home && driveLen(roads, s.center, q.home) > limit) continue;
    if (leg > far * 1.2 && spare) continue;
    const v: Venue = { name: c.name, setting: c.setting, at: c.spot!, stop: { ...s, leg }, known: c.known };
    if (ask.accept && !ask.accept(v)) continue;
    if (leg > far * 1.2) { spare = v; continue; }
    const d = real(s, leg, far * 1.3 + 40);
    if (d < 0) continue;
    v.stop.leg = d;
    return v;
  }
  if (spare) { const d = real(spare.stop, spare.stop.leg, far * 1.5); if (d >= 0) { spare.stop.leg = d; return spare; } }
  if (ask.fallback === false) return null;
  if (q.strict) return null;
  if (!q.rough) {
    const other = findVenue(roads, { ...q, loose: true, near: near * 0.7, far: far * 1.3, limit: limit * 1.15 }, { ...ask, near: undefined, far: undefined, fallback: false })
      ?? findVenue(roads, { ...q, loose: true }, { ...ask, settings: ['study', 'dorm', 'green', 'sport', 'food', 'plaza', 'stage', 'shop'], fallback: false });
    if (other) return other;
  }
  const make = (s: Stop): Venue => { const c = atlas(roads).cands.find((c) => c.name === s.name); return { name: s.name, setting: c?.setting ?? 'street', at: s.curb, stop: s, known: !!c?.known }; };
  let budget = q.rough ? 3 : 8;
  const s = roads.find(from, near, far, q.rng, { avoid, rough: true, anchor: q.home, kinds: q.rough ? undefined : /^(dorm|academic|library|dining)/, accept: (s) => {
    if (budget-- <= 0 || (q.home && driveLen(roads, s.center, q.home) > limit * 1.2)) return false;
    return (!ask.accept || ask.accept(make(s))) && real(s, 0, far * 1.4 + 60) >= 0;
  } }) ?? (ask.accept ? null : roads.find(from, near, far, q.rng, { avoid, rough: true, anchor: q.home }));
  if (s) s.leg = driveLen(roads, from, s.center);
  return s ? make(s) : null;
}

export const walkable = (roads: Roads, a: XZ, b: XZ) => roads.sites.clearLine(a, b) && !roads.sites.fenced(a, b);
const standable = (roads: Roads, p: XZ, m = 1) => roads.sites.inBounds(p, 20) && !roads.sites.blocked(p, m) && !roads.sites.onRoadway(p);

export const curbSide = (s: Stop) => (dist(local(s.center, s.yaw, 0, 5), s.curb) < dist(local(s.center, s.yaw, 0, -5), s.curb) ? 1 : -1);

export function offRoad(roads: Roads, s: Stop, min: number, max: number, rng: Rng, toward?: XZ): XZ | null {
  const base = toward && dist(toward, s.curb) > 8 ? yawFromDir(toward[0] - s.curb[0], toward[1] - s.curb[1]) : s.yaw - curbSide(s) * Math.PI / 2;
  for (let i = 0; i < 28; i++) {
    const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.22, d = max - (max - min) * ((i * 0.37 + rng() * 0.3) % 1);
    const p = local(s.curb, a, d);
    if (standable(roads, p, 1.5) && walkable(roads, s.curb, p) && !roads.sites.onRoadway([(p[0] + s.curb[0]) / 2, (p[1] + s.curb[1]) / 2])) return p;
  }
  return null;
}

export function spread(roads: Roads, s: Stop, n: number, gap = 3): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; out.length < n && i < n * 6; i++) {
    const k = (i % 2 ? 1 : -1) * Math.ceil(i / 2), p = local(s.curb, s.yaw, k * gap);
    if (standable(roads, p, 0.6) && walkable(roads, s.curb, p)) out.push(p);
  }
  while (out.length < n) out.push(local(s.curb, s.yaw, (out.length - n / 2) * 1.2));
  return out;
}

export function stroll(roads: Roads, a: XZ, len: number, rng: Rng): XZ[] {
  const g = roads.sites.graph('walk');
  for (let i = 0; i < 10; i++) {
    const b = roads.sites.open(local(a, rng() * Math.PI * 2, len), 20);
    if (dist(a, b) < len * 0.5) continue;
    const r = g.route(a, b);
    if (!r || r.length > len * 1.8) continue;
    const pts = r.points.map((q) => q.at);
    if (dist(a, pts[0]) > 20 || !walkable(roads, a, pts[0])) continue;
    const out: XZ[] = [a];
    for (const p of pts) { if (roads.sites.onRoadway(p)) break; out.push(p); }
    let l = 0;
    for (let j = 1; j < out.length; j++) l += dist(out[j - 1], out[j]);
    if (l >= len * 0.5) return out;
  }
  const b = roads.sites.nearby(a, len * 0.4, len * 0.8, rng() * 6.28);
  return walkable(roads, a, b) ? [a, b] : [a];
}

export function tentSpot(roads: Roads, s: Stop): XZ | null {
  const side = curbSide(s);
  return roads.verge(s.center, s.yaw, s.width, side, 3) ?? roads.verge(s.center, s.yaw, s.width, -side, 3);
}

export function destAt(v: Venue | Stop, o: Partial<Dest> & { worth: number; perk: string }): Dest {
  const stop = 'stop' in v ? v.stop : v;
  return { id: `${o.kind ?? 'other'}:${stop.name}:${Math.round(stop.lane[0])},${Math.round(stop.lane[1])}`, name: stop.name, kind: 'other', stop, ...o };
}

export function careFor(roads: Roads, from: XZ, rng: Rng, rough: boolean, avoid: XZ[]): Dest[] {
  const way = reach(roads, from);
  const near = careSites(roads).filter((c) => dist(c.at, from) < 900).sort((a, b) => dist(a.at, from) - dist(b.at, from));
  let main: Dest | null = null;
  for (const c of near.slice(0, 3)) {
    const d = roads.dropAt(c, from);
    if (d && dist(d.center, from) > 60 && (rough ? way(d.center) : shownLen(roads, from, d.center)) < 720) {
      d.name = tidy(d.name);
      main = { id: 'clinic', name: d.name, kind: 'clinic', stop: d, worth: 1, perk: 'best care, +1 kit', kits: 1, icon: 'cross' };
      break;
    }
  }
  const left = (id: string, keep: XZ[]) => (rough ? null : standingTent(roads, id, from, keep, (p) => (way(p) < 600 ? shownLen(roads, from, p) : Infinity)));
  const fits = (s: Stop, keep: XZ[]) => !!tentSpot(roads, s) && keep.every((k) => dist(k, s.center) > 80) && way(s.center) < 600 && (rough || shownLen(roads, from, s.center) < 520);
  const tent = (at: XZ, lo: number, hi: number, keep: XZ[]) => (!rough && watched(roads) ? roads.find(at, lo, hi, rng, { avoid: keep, rough: true, accept: (s) => !exposed(roads, s.curb) && fits(s, keep) }) : null) ?? roads.find(at, lo, hi, rng, { avoid: keep, rough: true, accept: (s) => fits(s, keep) }) ?? roads.find(at, lo * 0.6, hi * 1.4, rng, { avoid: keep, rough: true });
  if (!main) {
    const s = left('clinic', avoid) ?? tent(from, 200, 380, avoid) ?? roads.find(from, 60, 600, rng, { rough: true });
    if (!s) return [];
    s.name = 'the medic tent';
    main = { id: 'clinic', name: s.name, kind: 'clinic', stop: s, worth: 1, perk: 'best care, +1 kit', kits: 1, icon: 'cross' };
  }
  const out = [main];
  const m = main.stop.center, d = dist(m, from) || 1;
  const other: XZ = [from[0] - ((m[0] - from[0]) / d) * 160, from[1] - ((m[1] - from[1]) / d) * 160];
  const s = left('tent', [...avoid, m]) ?? tent(other, 40, 260, [...avoid, m]);
  if (s && dist(s.center, m) > 120) {
    s.name = 'the quick-aid tent';
    out.push({ id: 'tent', name: s.name, kind: 'tent', stop: s, worth: 0.86, perk: 'quick fix, +15s', time: 15, room: 3, icon: 'cross' });
  }
  return out;
}

export function setBack(roads: Roads, s: Stop, p: XZ = s.curb): XZ {
  const side = curbSide(s);
  for (const r of [3, 2, 1.2]) {
    const q = local(p, s.yaw, 0, side * r);
    if (standable(roads, q, 0.8) && walkable(roads, s.curb, q)) return q;
  }
  return p;
}

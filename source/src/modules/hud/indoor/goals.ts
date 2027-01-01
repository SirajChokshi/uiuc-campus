import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Objective } from '../../activities/api.ts';
import type { Marker } from '../api.ts'; import { goalHidden } from '../peaceful-hud/block.ts';
import type { Spot } from '../places.ts';
import { dist, isXZ } from '../util.ts';
import { clean, floorTitle, fold } from './names.ts';
import { climbToward, exitToward, nearPoly, roomAt, route, type FloorPlan, type Indoor, type PlanWay } from './plan.ts';
import { fin } from './solid.ts';

export interface Placed { level?: number; y?: number; buildingId?: string }

export interface Goal {
  id: string;
  role: 'goal' | 'waypoint' | 'mark';
  name: string; text: string;
  company?: string;
  at: XZ; color: string; icon: string; glyph?: string;
  level: number | null;
  path?: XZ[];
  via?: XZ;
  minor?: boolean;
  under?: boolean;
  spread?: { level: number; at: XZ }[];
  byRoom?: boolean;
}

const ours = (I: Indoor, id: string) => id === I.buildingId || I.joined.includes(id);
const on = (I: Indoor, l: number, at: XZ) => {
  const s = I.storeys.find((q) => q.level === l);
  if (l === I.level) {
    const p = I.plan(l)!, c = p.trace?.grid.index(at[0], at[1]) ?? -1;
    return p.rooms.some((r) => nearPoly(r.poly, r.box, at[0], at[1], 0.8)) || (c >= 0 && !!p.trace!.cells[c]);
  }
  return !!s?.rooms.some((r) => inPolygon(r, at[0], at[1]));
};
export const nearestLevel = (I: Indoor, l: number) => I.storeys.reduce((m, s) => (Math.abs(s.level - l) < Math.abs(m.level - l) ? s : m)).level;

export function levelFor(I: Indoor, at: XZ, said: Placed = {}): number | null {
  if (said.buildingId && !ours(I, said.buildingId)) return null;
  if (fin(said.level)) return said.buildingId || on(I, said.level, at) || I.storeys.some((s) => on(I, s.level, at)) || (I.sited && !!I.footprint && inPolygon(I.footprint, at[0], at[1])) ? said.level : null;
  if (fin(said.y)) {
    const s = I.storeys.findLast((q) => q.y <= said.y! + 0.8) ?? I.storeys[0], top = I.storeys[I.storeys.length - 1];
    if (!said.buildingId && (!on(I, s.level, at) || said.y < I.storeys[0].y - 2 || said.y > top.y + 8)) return null;
    return s.level;
  }
  if (on(I, I.level, at)) return I.level;
  const other = I.storeys.filter((s) => s.level !== I.level && on(I, s.level, at)).sort((a, b) => Math.abs(a.level - I.level) - Math.abs(b.level - I.level))[0];
  return other ? other.level : said.buildingId ? I.level : null;
}

function indoorGuide(ctx: Ctx, at?: XZ | null) {
  const G = ctx.services.activities?.indoorGuide, p = G?.place, g = G?.guidance;
  if (goalHidden(ctx.services.activities) && !G?.chosen) return null;
  if (!G || !p || !g || !fin(p.level) || !isXZ(p.near) || !isXZ(g.at)) return null;
  if (at && dist(at, g.at) > 2) return null;
  return { at: p.spot?.at ?? p.near, level: p.level, via: g.here ? undefined : g.at, path: (g.path ?? []).filter(isXZ), name: G.chosen ? G.name || p.floor || 'Destination' : '', color: G.color };
}
const plainFloor = (s: string) => floorTitle(s, 0).replace(/ · .*$/, '').toLowerCase().replace(/\s+(floor|level)$/, '').trim();

export interface Inputs { goal: XZ | null; goalColor: string; path?: readonly XZ[]; nav: XZ | null; navColor: string; navName: string; live: Spot[]; markers: Iterable<Marker> }

export function goalsFor(ctx: Ctx, I: Indoor, o: Inputs): Goal[] {
  const out: Goal[] = [], S = ctx.services, obj = S.activities?.objective as (Objective & Placed) | null | undefined;
  const guide = I.kind !== 'home' && !obj?.companyLead ? indoorGuide(ctx, o.goal) : null;
  if (o.goal || (obj && guide && !guide.name)) {
    const text = obj?.text ?? '', name = obj?.title || 'Objective', g: Goal = { id: 'goal', role: 'goal', name, text, at: o.goal ?? guide!.at, color: o.goalColor, icon: 'target', level: null };
    if (obj?.company) g.company = obj.company;
    const told = obj && (fin(obj.level) || fin(obj.y) || !!obj.buildingId);
    const led = guide && !guide.name ? guide : null;
    if (obj?.companyLead) g.level = !obj.buildingId ? null : fin(obj.y) || !ours(I, obj.buildingId) ? levelFor(I, g.at, obj) : levelFor(I, g.at);
    else if (led && o.goal) Object.assign(g, { at: led.at, level: led.level, via: led.via, path: led.path });
    else if (led) Object.assign(g, { level: led.level });
    else if (told) g.level = levelFor(I, g.at, obj!);
    else if (/^Head outside\b/.test(text)) g.level = null;
    else {
      const said = /: ([^:]+)\. Take the (stairs|elevator|ramp)/.exec(text)?.[1];
      const there = said && I.storeys.find((s) => plainFloor(s.name) === plainFloor(said));
      if (there) { g.level = there.level; g.via = g.at; }
      else if (/^Walk to the counter\b/.test(text)) g.level = I.level;
      else g.level = I.underground && !o.path?.length ? null : levelFor(I, g.at);
    }
    if (!g.path && o.path && o.path.length > 1 && g.level !== null) g.path = o.path.filter(isXZ);
    out.push(g);
  } else if (guide?.name && !obj) {
    out.push({ id: 'lead', role: 'goal', name: guide.name, text: 'Follow the arrows', at: guide.at, color: guide.color || '#ff6a2b', icon: 'target', level: guide.level, via: guide.via, path: guide.path });
  }
  if (o.nav) {
    const g: Goal = { id: 'nav', role: 'waypoint', name: o.navName || 'Waypoint', text: '', at: o.nav, color: o.navColor, icon: 'pin', level: I.underground ? null : levelFor(I, o.nav) };
    const home = o.live.find((s) => s.home && dist(s.at, o.nav!) < 3);
    if (home) { const l = homeLevel(ctx, I, home); if (l !== null) { g.level = l; g.at = home.home!.spawn?.at ?? g.at; } }
    out.push(g);
  }

  const raw = new Map<string, Marker>();
  for (const m of o.markers) raw.set(`m:${m.id}`, m);
  for (const s of o.live) {
    if (o.goal && out[0] && (dist(s.at, o.goal) < 2 || dist(s.at, out[0].at) < 3)) continue;
    const base = { id: s.id, role: 'mark' as const, name: s.name, text: s.detail, at: s.at, color: s.color, icon: s.icon, glyph: s.glyph };
    if (s.home) {
      const l = homeLevel(ctx, I, s);
      if (l === null || S.homes?.current?.id === s.home.id) continue;
      const here = I.plan(I.level)!;
      if (l === I.level && here.ways.some((w) => w.kind === 'home')) continue;
      const res = S.interiors?.reservedUnit?.(s.home.id);
      out.push({ ...base, text: 'Your place', at: res?.door ?? s.home.spawn?.at ?? s.at, level: l, minor: true });
      continue;
    }
    if (!s.id.startsWith('m:') && !s.activity) continue;
    const m = (raw.get(s.id) ?? s.activity ?? {}) as Placed;
    const said = fin(m.level) || fin(m.y) || !!m.buildingId;
    if (!said && (s.activity || /^(car|bike|bus|fuel|parking|shield|tree)$/.test(s.icon) || I.underground)) continue;
    const level = levelFor(I, s.at, said ? m : {});
    if (level === null || (!said && level !== I.level)) continue;
    out.push({ ...base, level, minor: !!s.done });
  }
  return out;
}

function homeLevel(ctx: Ctx, I: Indoor, s: Spot): number | null {
  const h = s.home!;
  if (!ours(I, s.building?.id ?? h.buildingId) && !ours(I, h.buildingId) && !(isXZ(h.spawn?.at) && I.kind === 'home' && I.storeys.some((q) => on(I, q.level, h.spawn.at)))) return null;
  if (I.kind === 'home' && I.storeys.length === 1 && ctx.services.homes?.current) return I.level;
  const l = ctx.services.interiors?.reservedUnit?.(h.id)?.level ?? h.level ?? 0;
  return nearestLevel(I, l);
}

function within(shop: string, level: number, at: XZ, said: string | undefined, I: Indoor) {
  const room = level === I.level ? roomAt(I.plan(level)!, at[0], at[1]) : undefined, name = room ? room.name : said ? clean(said, [shop]).name : '';
  if (room?.tenant && fold(room.tenant) !== fold(shop) || I.plan(I.level)!.context?.keep?.includes(name)) return '';
  return name && fold(name) !== fold(shop) && !/^(?:rooms?|shop|restroom)$/i.test(name) ? name : '';
}

export function counters(ctx: Ctx, I: Indoor, style: (kind: string, trade: string) => { icon: string; color: string }): Goal[] {
  if (I.kind === 'home') return [];
  const out: Goal[] = [];
  for (const { id, name, kind, trade, place: p } of (ctx.services.activities?.indoorShops ?? []).slice(0, 40)) {
    if (!p || (p as { elsewhere?: unknown }).elsewhere) continue;
    const spot = p.spot?.at ?? p.near;
    if (!isXZ(spot) || out.some((q) => q.level === p.level && dist(q.at, spot) < 3)) continue;
    out.push({ id: `shop:${id}`, role: 'mark', name, text: within(name, p.level, spot, p.room, I), at: spot, level: p.level, ...style(String(kind), trade ?? 'goods'), minor: true });
  }
  const here = I.plan(I.level)!;
  for (const t of I.tenants ?? []) {
    const key = fold(t.name), mine = (q: Goal) => q.id === `shop:${t.id}` || fold(q.name) === key;
    const spread = t.floors.filter((f) => f.level !== I.level);
    const rooms = here.rooms.filter((r) => r.name && (r.tenant === t.name || fold(r.name) === key));
    const rank = (r: (typeof rooms)[number]) => r.area + (fold(r.name) === key ? 1e6 : 0) + (r.closed ? 0 : 2e6);
    const room = rooms.sort((m, n) => rank(n) - rank(m))[0];
    if (room) spread.push({ level: I.level, at: room.at });
    const counter = out.find(mine);
    if (counter && counter.level !== null && !spread.some((f) => f.level === counter.level)) spread.push({ level: counter.level, at: counter.at });
    if (!spread.length) continue;
    const order = (l: number) => I.storeys.findIndex((s) => s.level === l);
    spread.sort((m, n) => order(m.level) - order(n.level));
    if (counter) {
      const f = spread.find((q) => q.level === counter.level)!;
      f.at = counter.at;
      if (spread.length > 1) counter.spread = spread;
    } else out.push({ id: `shop:${t.id}`, role: 'mark', name: t.name, text: '', ...spread[0], ...style(t.category, 'goods'), minor: true, under: true, byRoom: true, spread });
  }
  return out;
}

export function listedOn(I: Pick<Indoor, 'storeys'>, g: Goal, level: number): Goal {
  if (!g.spread?.length || g.level === level) return g;
  const i = (l: number) => I.storeys.findIndex((s) => s.level === l), far = (l: number) => Math.abs(i(l) - i(level));
  const f = g.spread.reduce((m, q) => (far(q.level) < far(m.level) ? q : m));
  return f.level === g.level ? g : { ...g, at: f.at, level: f.level, text: '' };
}

export function floorsSaid(I: Pick<Indoor, 'storeys'>, g: Goal): string {
  const at = (g.spread ?? []).map((f) => I.storeys.findIndex((s) => s.level === f.level)).filter((i) => i >= 0).sort((m, n) => m - n);
  if (at.length < 2) return '';
  const name = (i: number) => I.storeys[i].name;
  return at.length <= 3 && at[at.length - 1] - at[0] >= at.length ? at.map(name).join(', ') : `${name(at[0])} – ${name(at[at.length - 1])}`;
}

export interface Leg { way?: PlanWay; path: XZ[]; end: XZ | null }

export function exitLevel(I: Indoor, from = I.level): number | undefined {
  return I.storeys.filter((s) => s.exit).sort((a, b) => Math.abs(a.level - from) - Math.abs(b.level - from))[0]?.level;
}

export function legTo(I: Indoor, p: FloorPlan, g: Pick<Goal, 'at' | 'level' | 'path' | 'via'>): Leg {
  if (g.level === I.level && g.via) return { way: p.ways.find((w) => dist(w.land, g.via!) < 4), end: g.via, path: g.path && g.path.length > 1 ? g.path : p.grid ? route(p.grid, I.me, g.via) : [] };
  if (g.level === I.level) {
    const path = g.path && g.path.length > 1 ? g.path : p.grid ? route(p.grid, I.me, g.at) : [];
    return { path, end: g.at };
  }
  let way: PlanWay | undefined;
  if (g.via) way = p.ways.filter((w) => (w.up || w.down) && dist(w.land, g.via!) < 4).sort((a, b) => dist(a.land, g.via!) - dist(b.land, g.via!))[0];
  if (!way && g.level === null) {
    way = exitToward(p, I.me, g.at);
    const l = way ? undefined : exitLevel(I);
    if (l !== undefined && l !== I.level) way = climbToward(p, I.storeys, I.me, l, g.at);
  } else if (!way && g.level !== null) way = climbToward(p, I.storeys, I.me, g.level, g.at);
  const end = g.via ?? way?.land ?? null;
  if (!end) return { way, path: [], end };
  return { way, end, path: g.path && g.path.length > 1 ? g.path : p.grid ? route(p.grid, I.me, end) : [] };
}

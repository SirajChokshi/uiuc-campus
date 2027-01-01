import type { Building, Entrance, XZ } from '../../../../../core/data.ts';
import { boundsOf, inPolygon, yawForward, type RoadHit } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import type { Sites } from '../../../sites.ts';
import { RANGE, REACH, type Facade } from '../api.ts';
import { Recent } from '../perf-play-jobs/grid.ts';
import { holdFront, holdingOf, signed, signsOn, spanOn, type Front } from '../hard-fire-scout/frontage.ts';
import { bareCost, stacked } from '../hard-fire-scout/glazing.ts';
import { holdsFront, tenant } from '../hard-fire-scout/shop.ts';
import { liveOf, safely, thingsNear, type Thing } from './ground.ts';
import { isStreet, junctionGap, segAt } from './streets.ts';
import { alongOf, filled, isPorch, massesOf, outOf, sideClad, wallAt, wallsOf, type Mass, type Wall } from './walls.ts';

export interface Fit {   first: number; storey: number; lift: number;   porch: number; back: boolean; hit: RoadHit; score: number }
export const fits = new WeakMap<Facade, Fit>();

export interface Door { at: XZ; out: XZ; main: boolean; back: boolean; sure: boolean; porch: number; span: number; shop?: string }
export interface Want { near: XZ; width: number; rear: boolean;   shop?: { id: string; yaw?: number };   own?: boolean }
export interface Found { f: Facade; road: XZ; fit: Fit }

const solidKind = (b: Building) => !/^(canopy|skybridge|roof|underground)$/.test(b.kind);

export function doorsOf(sites: Sites, b: Building): Door[] {
  const seen: Entrance[] = [...sites.entrances(b)];
  for (const e of b.entrances ?? []) if (e?.at && /service|exit/.test(e.kind ?? '') && !seen.some((s) => dist(s.at, e.at) < 1)) seen.push(e);
  const small = b.kind === 'house';
  const out: Door[] = [];
  for (const e of seen) {
    if (!Number.isFinite(e.yaw) || e.door === 'overhead' || /garage|loading|gate/.test(e.kind ?? '')) continue;
    const t = e.treatment ?? '', w = e.width ?? (small ? 1.1 : 2.2);
    const porch = t === 'porch' ? 2.4 : t === 'portico' ? 2.6 : t === 'vestibule' ? 1.8 : t === 'canopy' ? (e.canopy?.depth ?? (small ? 1.2 : 2.2)) : (e.steps ?? 0) > 1 ? 1.2 : 0;
    out.push({ at: e.at, out: yawForward(e.yaw), main: !!e.main, back: /service|exit/.test(e.kind ?? ''), sure: !e.inferred, porch, span: t === 'porch' ? (small ? 10 : 7) : t === 'portico' ? Math.max(w + 4, 8) : w + 1.2 });
  }
  const fronts = liveOf(sites)?.signage?.forBuilding;
  if (fronts) for (const s of safely(() => liveOf(sites)!.signage!.forBuilding(b.id), [])) {
    if (s.mode !== 'full' || !s.center) continue;
    const d = safely(() => s.drawnDoor, undefined);
    if (d && !d.drawn) continue;
    out.push({ at: d?.at ?? s.door, out: yawForward(d?.yaw ?? s.yaw), main: false, back: false, sure: true, porch: 0, span: 2, shop: s.business.id });
  }
  return out;
}

function frontOf(sites: Sites, b: Building, doors: Door[]): XZ | null {
  if (Number.isFinite(b.front)) return yawForward(b.front!);
  const d = doors.find((q) => q.main) ?? doors[0];
  if (d) return d.out;
  const p = b.polygon[0][0], h = sites.geo.nearestRoad(p[0], p[1], 80, isStreet);
  if (!h || h.dist < 0.1) return null;
  return [(h.x - p[0]) / h.dist, (h.z - p[1]) / h.dist];
}

interface Survey { walls: Wall[]; doors: Door[]; front: XZ | null; ms: Mass[]; shops: { at: XZ; out?: XZ; w: number }[]; signs?: Front[] }
const MOST_SURVEYS = 160;
const surveys = new WeakMap<Sites, Recent<Building, Survey>>();

function survey(sites: Sites, b: Building): Survey {
  let all = surveys.get(sites);
  if (!all) surveys.set(sites, (all = new Recent(MOST_SURVEYS)));
  let s = all.get(b);
  if (s) return s;
  const bb = boundsOf(b.polygon[0]), cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
  const near = sites.geo.buildingsNear(cx, cz, Math.max(bb.maxX - cx, bb.maxZ - cz) + 4).filter((o) => o.id !== b.id && solidKind(o));
  const walls = wallsOf(b, 5, (x, z) => near.find((o) => inPolygon(o.polygon, x, z))?.height ?? 0);
  const doors = doorsOf(sites, b);
  const live = liveOf(sites)?.signage;
  const shops: Survey['shops'] = live?.forBuilding ? safely(() => live.forBuilding(b.id), []).filter((q) => q.mode === 'full' && q.center).map((q) => ({ at: q.center, out: yawForward(q.yaw), w: q.width }))
    : (sites.data.businesses ?? []).filter((q) => q?.buildingId === b.id && q.at && /street|whole/.test(q.storefront ?? '') && q.category !== 'apartments').map((q) => ({ at: q.at, out: Number.isFinite(q.yaw) ? yawForward(q.yaw!) : undefined, w: q.frontageWidth ?? 8 }));
  all.set(b, (s = { walls, doors, front: frontOf(sites, b, doors), ms: massesOf(b), shops }));
  return s;
}

export function openLine(sites: Sites, a: XZ, b: XZ, self?: Building) {
  const L = dist(a, b);
  if (L < 1) return true;
  const mid: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const near = sites.geo.buildingsNear(mid[0], mid[1], L / 2).filter((o) => o.id !== self?.id && solidKind(o) && (o.height ?? 5) > 2.2);
  const own = self ? massesOf(self) : [];
  if (!near.length && !own.length) return true;
  const n = Math.ceil(L / 1.5);
  for (let i = 1; i < n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n;
    if (own.length && filled(own, x, z)) return false;
    for (const o of near) if (inPolygon(o.polygon, x, z)) return false;
  }
  return true;
}

export function shade(trees: readonly Thing[], a: XZ, b: XZ) {
  const L = dist(a, b) || 1, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  let k = 0;
  for (const t of trees) {
    if (!t.crown) continue;
    const m = (t.x - a[0]) * ux + (t.z - a[1]) * uz;
    if (m > 0 && m < L && Math.abs((t.x - a[0]) * uz - (t.z - a[1]) * ux) < t.crown * 0.7) k += 0.5;
  }
  return Math.min(1, k);
}

function storeys(b: Building, m: Mass) {
  const H = m.hi, whole = Math.max(1, b.levels || Math.round(b.height / 3.5));
  const each = b.floorHeight && b.floorHeight > 2.4 ? b.floorHeight : b.height / whole;
  let floors = Math.max(1, Math.round(m.levels || (Math.abs(H - b.height) < 0.5 ? whole : H / each)));
  if (H / floors < 2.4) floors = Math.max(1, Math.floor(H / 2.8));
  let first = H / floors;
  if (floors > 1 && b.groundFloorHeight && b.groundFloorHeight > 2.4 && (H - b.groundFloorHeight) / (floors - 1) > 2.4) first = b.groundFloorHeight;
  return { floors, first, storey: floors > 1 ? (H - first) / (floors - 1) : first };
}

export const reachIn = (sites: Sites) => (sites.data.manifest.fixture ? RANGE - 2 : REACH + 2);

export function facadesOf(sites: Sites, b: Building, want: Want): Found[] {
  const sv = survey(sites, b), { walls, doors, front, ms, shops } = sv, reach = reachIn(sites);
  const shopFront = want.shop ? safely(() => liveOf(sites)?.signage?.get?.(want.shop!.id), undefined) : undefined;
  const shopAt = shopFront && shopFront.mode !== 'kiosk' && shopFront.center ? shopFront.center : want.near;
  const shopYaw = shopFront?.center && shopFront.mode === 'full' ? shopFront.yaw : want.shop?.yaw;
  const facing = want.rear ? front : shopYaw !== undefined && Number.isFinite(shopYaw) ? yawForward(shopYaw) : front;
  const near = want.shop ? shopAt : want.near;
  const hold = want.own && want.shop && !want.rear ? holdingOf(sites, b, want.shop.id) : undefined, kept = hold && !hold.whole ? hold : undefined;
  const own = !kept && !!want.shop && !want.rear && tenant(sites, b, want.shop.id);
  const signs = () => (sv.signs ??= signsOn(sites, b));
  const mates: Front[] = kept && !liveOf(sites)?.signage ? signs() : [];
  const found: Found[] = [];
  let trees: Thing[] | undefined;

  const consider = (w: Wall) => {
    const clad = sideClad(w.mass, w.out);
    const margin = Math.min(1, Math.max(0, (w.len - want.width) / 2));
    const room = w.len - 2 * margin;
    const turn = facing ? facing[0] * w.out[0] + facing[1] * w.out[1] : 1;
    const shopSide = (s: number, half: number) => shops.some((q) => (!q.out || q.out[0] * w.out[0] + q.out[1] * w.out[1] > 0.7) && Math.abs(outOf(w, q.at)) < (q.out ? 4 : 12) && Math.abs(alongOf(w, q.at) - s) < half + q.w / 2);
    const mine = doors.filter((d) => d.out[0] * w.out[0] + d.out[1] * w.out[1] > 0.8).map((d) => ({ d, s: alongOf(w, d.at), o: outOf(w, d.at) }))
      .filter((q) => q.o > -3 && q.o < 3.5 && q.s > 0.6 && q.s < w.len - 0.6)
      .sort((p, q) => rank(q.d) - rank(p.d));
    function rank(d: Door) { return (want.shop && d.shop === want.shop.id ? 8 : 0) + (d.shop ? -1 : 0) + (want.rear ? (d.back ? 3 : 0) : d.main ? 4 : d.back ? -3 : 0) + (d.sure ? 1 : 0); }
    const span = kept ? spanOn(kept, w, mates) : null;
    if (kept && (!span || span[1] - span[0] < want.width)) return;
    const use = span ? Math.min(span[1] - span[0], Math.max(want.width, 22)) : Math.min(room, Math.max(want.width, 22));
    const clampS = (s: number) => Math.min(w.len - margin - use / 2, Math.max(margin + use / 2, s));
    const aims = span ? [(span[0] + span[1]) / 2] : [clampS(alongOf(w, near))];
    if (mine[0] && !span) aims.push(clampS(mine[0].s));
    if (!span && w.len > use + 16) for (const k of [0.25, 0.5, 0.75]) aims.push(clampS(w.len * k));
    const tried: number[] = [];
    for (const s of aims) {
      if (tried.some((t) => Math.abs(t - s) < 3)) continue;
      tried.push(s);
      const at = wallAt(w, s);
      const hits = sites.geo.roadsNear(at[0], at[1], reach, isStreet);
      let h: RoadHit | undefined;
      for (const q of hits) {
        const k = ((q.x - at[0]) * w.out[0] + (q.z - at[1]) * w.out[1]) / (q.dist || 1);
        if (k < 0.75 || Math.abs(q.dx * w.along[0] + q.dz * w.along[1]) < 0.7) continue;
        if (!segAt(sites, [q.x, q.z], 4)) continue;
        h = q; break;
      }
      if (!h) continue;
      const road: XZ = [h.x, h.z];
      const most = Math.max(reach, REACH) + 5;
      let width = use;
      const endGap = (u: number) => dist(wallAt(w, s + u), road);
      while (width > want.width && Math.max(endGap(-width / 2), endGap(width / 2)) > most) width = Math.max(want.width, width - 2);
      const stretch = { at, along: w.along, out: w.out, width };
      if (own && !holdsFront(stretch, near, shopYaw, shopFront?.width)) continue;
      if (!openLine(sites, wallAt(w, s, 0.6), road, b)) continue;
      const ends = [-1, 1].filter((k) => openLine(sites, wallAt(w, s + k * (width / 2 - 0.5), 0.6), road, b)).length;
      if (!ends) continue;

      const door = mine.find((q) => Math.abs(q.s - s) <= width / 2 - Math.min(1, width / 8) && (!kept || !q.d.shop || q.d.shop === kept.id));
      let porch = 0;
      for (const q of mine) if (Math.abs(q.s - s) < width / 2 + q.d.span / 2) porch = Math.max(porch, q.d.porch);
      for (const m of ms) if (isPorch(m)) for (let o = 0.5; o < 6; o += 0.5) { const p = wallAt(w, s, o); if (inPolygon(m.poly, p[0], p[1])) porch = Math.max(porch, o + 0.25); }
      if ((b.columns ?? []).some((c) => /porch|portico|colonnade/.test(c.kind) && (c.yaw === undefined ? turn > 0.7 : Math.cos(c.yaw - Math.atan2(-w.out[0], -w.out[1])) > 0.7))) porch = Math.max(porch, 2.2);

      trees ??= thingsNear(sites, at, 70).filter((t) => t.crown);
      const hidden = (shade(trees, wallAt(w, s - width / 4), road) + shade(trees, wallAt(w, s + width / 4), road)) / 2;
      const back = turn < 0.5 && !(want.rear && (shopSide(s, width / 2) || signed(signs(), w, s, width / 2)));
      const away = dist(at, near);
      if (want.shop && !kept && away > (want.rear ? 70 : 40)) continue;
      let score = h.dist * 0.6 + (2 - ends) * 6 + hidden * 10 + (h.road.width < 7 ? 4 : 0) + Math.max(0, 5 - (h.dist - h.road.width / 2)) * 1.5;
      score += want.shop ? away * (want.rear ? 0.5 : 1.2) : Math.min(away, 60) * 0.15;
      score += want.rear ? (back ? turn * 6 - 20 : 20) : kept ? 0 : -turn * 8;
      if (door) score -= want.rear ? 2 : 10;
      if (!want.rear) score += bareCost(b, w.mass, stretch, !!want.shop && turn > 0.5 && away < width / 2 + 6);
      const mass = stacked(b, w.mass, stretch, ms);
      if (mass.hi < Math.min(b.height, 9) * 0.6) score += 8;
      if (/connector/.test(w.mass.kind)) score += 10;
      if (porch > 1.5 && b.kind !== 'house') score += want.rear ? 10 : 2;
      if (want.rear && porch) score += 3;
      score -= Math.min(width, 20) * 0.3;
      const gap = junctionGap(sites, road, 14);
      if (gap < 14) score += (14 - gap) * 0.5;

      const { floors, first, storey } = storeys(b, mass);
      const base = Number.isFinite(b.baseY) ? b.baseY : sites.geo.height(at[0], at[1]);
      const f: Facade = { building: b, at, along: w.along, out: w.out, width, base, height: mass.hi, floors };
      if (door) f.door = door.s - s;
      if (kept) holdFront(f, kept.id);
      const lift = Math.min(Math.max(clad.sillHeight ?? 0.9, 0.6), 1.4);
      const fit: Fit = { first, storey, lift, porch, back, hit: h, score };
      fits.set(f, fit);
      found.push({ f, road, fit });
    }
  };

  const usable = walls.filter((w) => w.len >= want.width);
  for (const w of usable) consider(w);
  return found.sort((p, q) => p.fit.score - q.fit.score);
}


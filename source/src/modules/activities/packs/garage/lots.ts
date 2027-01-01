import type { Building, Business, Road, XZ } from '../../../../core/data.ts';
import { boundsOf, centroid, inPolygon, type RoadHit } from '../../../../core/geo.ts';
import { dist, Path } from '../../graph.ts';
import { shopBay } from '../../nrace/shopbay.ts';
import { isCarRoad, type Sites } from '../../sites.ts';

export interface Lot {
  id: string;
  name: string;
  dealer: boolean;
  at: XZ;
  yaw: number;
  desk: XZ;
  about?: string;
}

export const openRoad = (r: Road) => isCarRoad(r) && !r.bridge && !r.layer && r.tags?.motor_vehicle !== 'no' && r.tags?.access !== 'no'
  && r.tags?.covered !== 'yes' && !r.tags?.tunnel && r.tags?.service !== 'drive-through' && r.tags?.service !== 'emergency_access';
const street = (r: Road) => openRoad(r) && r.kind !== 'service';
const off = (p: XZ, x: number, z: number, d: number): XZ => [p[0] + x * d, p[1] + z * d];
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export function roomy(sites: Sites, p: XZ, yaw: number, half = 2.8) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return sites.fenceNear(p, 4) > 3 && [-1, 0, 1].every((k) => !sites.blocked(off(p, fx, fz, k * half), 1.8));
}

function trade(b: Business): 'dealer' | 'repair' | '' {
  const cat = `${b.category ?? ''}`.toLowerCase(), sub = `${b.subcategory ?? ''}`.toLowerCase(), t = `${cat} ${sub}`;
  if (!/^(auto|automotive|car|vehicle|car_repair|car repair)/.test(cat.replace(/_/g, ' ')) && !/^(car_repair|car dealer)/.test(t)) return '';
  const what = sub || b.name.toLowerCase();
  if (/dealer|sales|dealership/.test(what)) return 'dealer';
  if (/parts|wash|glass|rental|insurance/.test(what) || (/detail/.test(what) && !/repair/.test(what)) || (/oil|lube/.test(what) && !/repair/.test(what))) return '';
  return 'repair';
}

interface Bay { at: XZ; yaw: number; desk: XZ }

function across(sites: Sites, a: XZ, b: XZ, skip?: Road) {
  const n = Math.ceil(dist(a, b) / 5), other = (r: Road) => street(r) && r !== skip && (!skip?.name || r.name !== skip.name);
  for (let i = 1; i < n; i++) {
    const h = sites.geo.nearestRoad(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, 14, other);
    if (h && h.dist < h.road.width / 2 - 1) return true;
  }
  return false;
}

function bay(sites: Sites, home: XZ, taken: readonly XZ[], b?: Building): Bay | null {
  const g = sites.graph('legal');
  const centre: XZ = b?.polygon?.[0]?.length ? centroid(b.polygon[0]) : home;
  const lots = (sites.data.areas ?? []).filter((a) => {
    if (a.kind !== 'parking' || !a.polygon?.[0]?.length) return false;
    const q = boundsOf(a.polygon[0]);
    return home[0] > q.minX - 70 && home[0] < q.maxX + 70 && home[1] > q.minZ - 70 && home[1] < q.maxZ + 70;
  });
  const doors = sites.geo.buildingsNear(centre[0], centre[1], 90).flatMap((q) => [...sites.entrances(q), ...(q.entrances ?? [])]).map((e) => e.at).filter((e) => !!e);
  const shops = sites.shops.filter((s) => dist(s.at, home) < 130).map((s) => s.at);
  const stops = (sites.data.transit?.stops ?? []).map((s) => s.at).filter((s) => s && dist(s, home) < 130);
  const fl = dist(home, centre), front = b && fl > 1 ? off(home, (home[0] - centre[0]) / fl, (home[1] - centre[1]) / fl, 3) : home;
  let best: Bay | null = null, low = Infinity;
  for (const h of sites.geo.roadsNear(home[0], home[1], 60, openRoad)) {
    const r = h.road, minor = r.kind === 'service';
    if (r.width < (minor ? 5 : 6.5) || r.tags?.access === 'private' || /alley|driveway/.test(r.tags?.service ?? '')) continue;
    const path = new Path(r.points.map((at) => ({ at, width: r.width })));
    if (path.length < 8) continue;
    const n = g.nearest([h.x, h.z]);
    if (n < 0 || dist(g.nodes[n].at, [h.x, h.z]) > 150) continue;
    const s0 = path.project([h.x, h.z]).s;
    for (const k of [0, 5, -5, 10, -10, 15, -15, 22, -22]) {
      const s = s0 + k;
      if (s < 3 || s > path.length - 3) continue;
      const q = path.sample(s);
      if (sites.geo.roadsNear(q.at[0], q.at[1], 24, isCarRoad).some((o: RoadHit) => o.road !== r && Math.abs(o.dx * q.dx + o.dz * q.dz) < 0.8
        && (o.road.kind !== 'service' ? o.dist < o.road.width / 2 + (minor ? 7 : 12) : minor && o.dist < 6))) continue;
      const flip = !r.oneway && (home[0] - q.at[0]) * -q.dz + (home[1] - q.at[1]) * q.dx < 0;
      const dx = flip ? -q.dx : q.dx, dz = flip ? -q.dz : q.dz, yaw = yawOf(dx, dz);
      const outward = (home[0] - q.at[0]) * -dz + (home[1] - q.at[1]) * dx >= 0 ? 1 : -1;
      const side = minor ? (r.width >= 9 && !r.oneway ? r.width / 4 : 0) : r.oneway ? outward * Math.max(0, Math.min(r.width / 2 - 3.6, r.width / 4)) : Math.max(1.6, Math.min(r.width / 2 - 3.4, 5.3));
      const at = off(q.at, -dz, dx, side), d = dist(at, home);
      if (d > 60 || taken.some((t) => dist(t, at) < 24) || stops.some((t) => dist(t, at) < 18)) continue;
      const inLot = lots.some((l) => inPolygon(l.polygon, at[0], at[1]));
      let cost = d + (minor ? (inLot ? -4 : 6) : r.kind === 'primary' ? 26 : r.kind === 'secondary' ? 16 : 6) + Math.abs(k) * 0.3;
      if (b && (at[0] - home[0]) * (home[0] - centre[0]) + (at[1] - home[1]) * (home[1] - centre[1]) < 0) cost += 14;
      if (cost >= low || !roomy(sites, at, yaw) || sites.inVista(at)) continue;
      if (!b && !sites.clearLine(at, home)) continue;
      if (across(sites, front, at, minor ? undefined : r)) cost += 45;
      if (b && !sites.clearLine(front, at)) cost += 15;
      if (cost >= low) continue;
      let desk: XZ | undefined;
      search: for (const sgn of [outward, -outward]) for (const out of [3.8, 5, 6.5, 8, 10, 12]) for (const along of [0, 4, -4, 7, -7]) {
        const w = off(off(at, -dz * sgn, dx * sgn, out), dx, dz, along);
        if (sites.blocked(w, 1.2) || sites.fenced(at, w) || sites.inVista(w)) continue;
        if (sites.geo.roadsNear(w[0], w[1], 20, isCarRoad).some((o) => o.dist < (o.road.kind === 'service' ? 3 : o.road.width / 2 + 0.8))) continue;
        if (doors.some((e) => dist(e, w) < 6) || shops.some((e) => dist(e, w) < 7)) continue;
        desk = w; break search;
      }
      if (!desk) continue;
      best = { at, yaw, desk }; low = cost;
    }
  }
  if (best || b) return best;
  const k = sites.curb(home, 120);
  if (!k || taken.some((t) => dist(t, k.lane) < 20)) return null;
  return { at: k.lane, yaw: k.yaw, desk: sites.open(k.curb, 12, 1) };
}

export function findLots(sites: Sites, big: boolean, taken: readonly XZ[] = [], reach?: (p: XZ) => boolean): Lot[] {
  const out: Lot[] = [];
  const all = (sites.data.businesses ?? []).filter((b) => b?.name && b.at && sites.inBounds(b.at, 30) && (!reach || reach(b.at)) && trade(b))
    .sort((a, b) => dist(a.at, sites.spawn) - dist(b.at, sites.spawn));
  let own = true;
  const tryAdd = (b: Business, max = 60, picky = false) => {
    if (out.some((l) => l.id === b.id)) return;
    const home = sites.buildingOf(b) ?? undefined, mine = own && home ? shopBay(sites, b.at, taken, home, Math.min(max, 45)) : null;
    if (picky && mine?.weak) return;
    const spot: Bay | null = own ? mine && { at: mine.at, yaw: mine.yaw, desk: mine.desk } : bay(sites, b.at, taken, home);
    if (spot && dist(spot.at, b.at) <= max && (!reach || (reach(spot.at) && reach(spot.desk)))) out.push({ id: b.id, name: b.name, dealer: trade(b) === 'dealer', ...spot, ...(typeof b.flavor === 'string' && b.flavor ? { about: b.flavor } : {}) });
  };
  const repair = all.filter((b) => trade(b) === 'repair'), dealers = all.filter((b) => trade(b) === 'dealer');
  for (const b of repair) { tryAdd(b, 35, true); if (out.length) break; }
  if (!out.length) { own = false; for (const b of repair) { tryAdd(b, 35); if (out.length) break; } }
  if (!out.length) for (const b of repair) { tryAdd(b); if (out.length) break; }
  for (const b of dealers) { if (out.length >= 3) break; tryAdd(b); }
  if (own && !out.some((l) => l.dealer)) { own = false; for (const b of dealers) { if (out.length >= 3) break; tryAdd(b); } own = true; }
  for (let i = 0; i < (big ? 2 : 0); i++) {
    const gap = (b: Business) => (out.length ? Math.min(...out.map((l) => dist(l.at, b.at))) : 1e4);
    const worth = (b: Business) => gap(b) - dist(b.at, sites.spawn) * 0.6;
    const next = repair.filter((b) => gap(b) > 600).sort((a, b) => worth(b) - worth(a));
    const before = out.length;
    for (const b of next.slice(0, 6)) { tryAdd(b, 40, true); if (out.length > before) break; }
    if (out.length === before) break;
  }
  if (out.length) return out;
  const lotSpots = (sites.data.areas ?? []).filter((a) => a.kind === 'parking' && a.polygon?.[0]?.length > 2).map((a) => centroid(a.polygon[0]))
    .filter((p) => dist(p, sites.spawn) < 600).sort((a, b) => dist(a, sites.spawn) - dist(b, sites.spawn));
  const h = sites.geo.nearestRoad(...sites.outsideVista(sites.spawn), 600, street);
  for (const p of [...lotSpots.slice(0, 3), ...(h ? [[h.x + h.dx * 40, h.z + h.dz * 40] as XZ, [h.x, h.z] as XZ] : [])]) {
    if (sites.geo.nearestRoad(p[0], p[1], 70, openRoad) === undefined) continue;
    const spot = bay(sites, p, taken);
    if (spot) return [{ id: 'works', name: 'Campus Motor Works', dealer: true, ...spot }];
  }
  return out;
}

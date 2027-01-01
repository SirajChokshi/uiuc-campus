import type { Building, Road, XZ } from '../../../../../core/data.ts';
import { inPolygon, isDrivable, yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../../landmarks.ts';
import { local, type Roads, type Stop } from '../../../packs/jobs/roads.ts';
import { isCarRoad } from '../../../sites.ts';
import type { Call, Facade, Place, SpotSpec } from '../api.ts';
import { catalogue } from '../scout/catalogue.ts';
import { facadesOf, fits } from '../scout/facade.ts';
import { onSoft, thingsNear, touches, type Thing } from '../scout/ground.ts';
import { scenes } from '../scout/kerb.ts';
import { barredBuilding, HOME, offLimits } from '../scout/names.ts';
import { hydrantFor, onFacade } from '../scout/scout.ts';

const street = (r: Road) => isCarRoad(r) && r.kind !== 'service' && !r.bridge;
const SKIP = /fraternity|sorority|church|chapel|newman|koinonia|hillel|chabad|catholic|christian|jewish|islamic|mosque|temple|ymca|clarklindsey|senior|safe house|school|academy|child|\bkids?\b|\bvet|animal|\bpets?\b|health|\bcare\b|therap|pharm|walgreens|cvs|bank|credit union|funeral|\bfire\b|police|\b(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|omega|psi|phi|chi|tau)\b/i;
export const fitting = (n: string) => !!n && !offLimits(n, true) && !SKIP.test(n) && !UNSUITABLE.test(n) && !SOLEMN.test(n);

export const ahead = (s: Stop, p: XZ) => -(p[0] - s.center[0]) * Math.sin(s.yaw) - (p[1] - s.center[1]) * Math.cos(s.yaw);
export const aside = (s: Stop, p: XZ) => (p[0] - s.center[0]) * Math.cos(s.yaw) - (p[1] - s.center[1]) * Math.sin(s.yaw);

export function slide(roads: Roads, s: Stop, u: number, slack = 3): Stop | null {
  const want = local(s.center, s.yaw, u);
  const h = roads.sites.geo.nearestRoad(want[0], want[1], slack, street);
  if (!h) return null;
  const dot = -h.dx * Math.sin(s.yaw) - h.dz * Math.cos(s.yaw);
  if (Math.abs(dot) < 0.94) return null;
  const k = dot < 0 ? -1 : 1, c: XZ = [h.x, h.z];
  const yaw = yawFromDir(h.dx * k, h.dz * k);
  return { ...s, center: c, lane: local(c, yaw, 0, aside(s, s.lane)), yaw, width: h.road.width, leg: Math.max(0, s.leg + u) };
}

export const onward = (f: Facade, s: Stop) => (-f.along[0] * Math.sin(s.yaw) - f.along[1] * Math.cos(s.yaw) >= 0 ? 1 : -1);
export const facing = (f: Facade) => yawFromDir(f.out[0], f.out[1]);
export const porchOf = (f: Facade) => fits.get(f)?.porch ?? 0;

export class Plot {
  roads: Roads; stop: Stop;
  taken: { at: XZ; r: number }[] = [];
  private things: Thing[];
  lot?: (p: XZ) => boolean;
  constructor(roads: Roads, stop: Stop) { this.roads = roads; this.stop = stop; this.things = thingsNear(roads.sites, stop.center, 60); }

  roadway(p: XZ) {
    const S = this.roads.sites;
    if (!this.lot?.(p)) return S.onRoadway(p);
    return S.geo.roadsNear(p[0], p[1], 20, (r) => isDrivable(r) && r.kind !== 'service').some((h) => h.dist < h.road.width / 2 + 0.8);
  }
  free(p: XZ, r: number, gap = 1) {
    const S = this.roads.sites;
    return this.taken.every((t) => dist(t.at, p) >= t.r + r + gap) && !touches(this.things, p, r) && !S.blocked(p, r) && !this.roadway(p) && !onSoft(S, p);
  }
  take(p: XZ, r: number) { this.taken.push({ at: p, r }); return p; }
  claim(list: XZ[], r = 0.8, gap = 1.2): XZ | null {
    const p = list.find((q) => this.free(q, r, gap) && this.roads.sites.clearLine(q, this.stop.center));
    return p ? this.take(p, r) : null;
  }
  refuge(from: XZ, fires: SpotSpec[]): XZ {
    const S = this.roads.sites, s = this.stop, side = aside(s, from) >= 0 ? 1 : -1, u = ahead(s, from), depth = Math.abs(aside(s, from));
    let best: XZ | null = null, top = -Infinity;
    for (const du of [9, -9, 13, -13, 6, -6, 17, -17]) for (const d of [s.width / 2 + 2.5, s.width / 2 + 4.5, depth]) {
      const p = local(s.center, s.yaw, u + du, side * d);
      if (!this.free(p, 0.6, 1.5) || !S.clearLine(from, p) || S.fenced(from, p) || this.roadway([(from[0] + p[0]) / 2, (from[1] + p[1]) / 2])) continue;
      const room = Math.min(8, ...fires.map((f) => segDist(f.at, from, p, f)));
      const score = room - Math.abs(du) * 0.1;
      if (score > top) { top = score; best = p; }
    }
    return best ? this.take(best, 0.6) : s.curb;
  }
}

function segDist(p: XZ, a: XZ, b: XZ, f: SpotSpec) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
  const t = Math.min(L, Math.max(Math.min(4, L), ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L));
  return dist(p, [a[0] + (dx / L) * t, a[1] + (dz / L) * t]) - (f.form === 'car' ? 1.5 : 0);
}

export const near = (f: Facade, u: number, o: number): XZ[] =>
  [[0, 0], [1, 0], [-1, 0], [0, 1], [2, 0], [-2, 0], [0, -0.6], [1.5, 1.2], [-1.5, 1.2], [3, 0.5], [-3, 0.5]].map(([a, b]) => onFacade(f, u + a, Math.max(1 + porchOf(f), o + b)));

const HOMELY = /^(residential|house|dorm|commercial|mixed_use|office)$/;
export function joins(roads: Roads, b: Building) {
  if (!HOMELY.test(b.kind) || b.height < 3) return false;
  if ((b.name && (!fitting(b.name) || HOME.test(b.name))) || barredBuilding(b) || HOME.test(b.address ?? '') || catalogue(roads.sites).barred.has(b.id)) return false;
  if ((roads.sites.data.homes ?? []).some((h) => h.buildingId === b.id)) return false;
  return !roads.sites.shops.some((s) => s.building?.id === b.id && /clinic|pharmacy/.test(s.kind));
}

export function across(roads: Roads, f: Facade, s: Stop, width = 8): Facade | null {
  const d = dist(f.at, s.center), look = onFacade(f, 0, d * 2 + 6);
  let best: Facade | null = null, low = Infinity;
  for (const b of roads.sites.geo.buildingsNear(look[0], look[1], 22)) {
    if (b.id === f.building.id || !joins(roads, b)) continue;
    for (const h of facadesOf(roads.sites, b, { near: look, width, rear: false })) {
      if (h.f.out[0] * f.out[0] + h.f.out[1] * f.out[1] > -0.85) continue;
      const off = Math.abs(ahead(s, h.f.at)), far = dist(h.f.at, s.center);
      if (off > 14 || far > 22 || aside(s, h.f.at) * aside(s, f.at) > 0) continue;
      if (off + far < low) { low = off + far; best = h.f; }
    }
  }
  return best;
}

export function inLot(roads: Roads, place: Place) {
  const ring = place.lot ? roads.sites.data.areas?.find((a) => a.id === place.lot)?.polygon?.[0] : undefined;
  return (p: XZ) => !ring || inPolygon([ring], p[0], p[1]);
}

export function tapFor(roads: Roads, place: Place, busy: XZ[]): Call['hydrant'] {
  scenes.set(place.stop, { center: place.center, bays: busy.map((at) => ({ at, yaw: place.stop.yaw })) });
  return hydrantFor(roads, place.stop);
}

export function watchers(roads: Roads, s: Stop, side: number, busy: XZ[]): XZ[] {
  const out: XZ[] = [], things = thingsNear(roads.sites, s.center, 40);
  for (const u of [-12, -9, -15, 16, 19, -6]) for (const k of [side, -side]) {
    if (out.length >= 2) return out;
    const p = roads.verge(local(s.center, s.yaw, u), s.yaw, s.width, k, 0.6);
    if (p && !touches(things, p, 0.5) && busy.every((b) => dist(b, p) > 7) && out.every((o) => dist(o, p) > 2)) { out.push(p); break; }
  }
  return out;
}

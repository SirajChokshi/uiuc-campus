import type { Road, XZ } from '../../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { local, type Roads, type Stop } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { isCarRoad } from '../../../sites.ts';
import { REACH, type Facade, type Form, type Place, type SpotSpec } from '../api.ts';
import { frontShop } from '../hard-fire-scout/frontage.ts';
import { wallMass } from '../hard-fire-scout/height.ts';
import { clear, facadeOf, groundSpot, onFacade, sill, wallSpot } from '../scout/scout.ts';
import { gridOf } from '../perf-play-jobs/grid.ts';
import { roofBuried } from './hard-fire-building/place.ts';

const TOP_SILL = 10.5;
export const TOP_ROOF = 15;
const street = (r: Road) => isCarRoad(r) && r.kind !== 'service' && !r.bridge;

const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
export const alongOf = (f: Facade, p: XZ) => (p[0] - f.at[0]) * f.along[0] + (p[1] - f.at[1]) * f.along[1];
export const outOf = (f: Facade, p: XZ) => (p[0] - f.at[0]) * f.out[0] + (p[1] - f.at[1]) * f.out[1];

export function trueWall(f: Facade, lax = false): Facade | null {
  const b = f.building;
  if (!b.parts?.length) return f;
  const h = f.width / 2 - 1, mid = wallMass(f, 0);
  if (!mid) return f;
  for (const u of [-h, h]) {
    const m = wallMass(f, u);
    if (m && Math.abs(m.hi - mid.hi) > 2.5 && !lax) return null;
  }
  if (Math.abs(mid.hi - f.height) < 1) return f;
  const per = f.height / f.floors;
  return { ...f, height: mid.hi, floors: Math.max(1, mid.levels || Math.round(mid.hi / per)) };
}

export class Wall {
  readonly f: Facade;
  readonly roads: Roads;
  readonly place: Place;
  readonly dir: number;
  readonly half: number;
  private readonly mid: number;
  readonly top: number;
  readonly shop: boolean;
  private taken: XZ[] = [];
  private buried: boolean;

  constructor(roads: Roads, place: Place, f: Facade, dir?: number, span = 18, mid = 0) {
    this.roads = roads; this.place = place; this.f = f;
    const ahead = dot(yawForward(place.stop.yaw), f.along);
    this.dir = dir ?? (Math.abs(ahead) > 0.3 ? Math.sign(ahead) : alongOf(f, place.stop.center) > 0 ? -1 : 1);
    this.shop = !!frontShop(f);
    const inset = this.shop && f.width < 10 ? 1.2 : 1;
    this.half = Math.max(1, Math.min(f.width, span) / 2 - inset);
    const room = Math.max(0, f.width / 2 - inset - this.half);
    this.mid = clamp(mid, -room, room);
    let top = 0;
    while (top + 1 < f.floors && this.sill(top + 1) <= TOP_SILL) top++;
    this.top = top;
    this.buried = roofBuried(f, this.u(0), this.u(1));
  }

  get roofable() { return this.f.height <= TOP_ROOF && !this.buried; }
  get yaw() { return yawFromDir(this.f.out[0], this.f.out[1]); }
  u(t: number) { return this.mid + this.dir * (t * 2 - 1) * this.half; }
  at(t: number, o = 0): XZ { return onFacade(this.f, this.u(t), o); }

  sill(n: number) {
    const b = this.f.building, g = b.groundFloorHeight, per = b.floorHeight;
    if (n > 0 && g && per && Math.abs(b.height - this.f.height) < 1) return Math.min(this.f.height - 1.8, g + (n - 1) * per + 0.9);
    return Math.max(1.3, sill(this.f, n));
  }

  private aside(u: number, floor: number) {
    const d = this.f.door, lim = this.f.width / 2 - 0.8;
    if (this.shop && this.f.width < 10) return u;
    if (floor > 0 || d === undefined || Math.abs(u - d) > 1.6) return u;
    const way = u >= d ? 1 : -1, v = d + way * 1.8;
    return Math.abs(v) <= lim ? v : clamp(d - way * 1.8, -lim, lim);
  }

  window(t: number, floor: number, label: string, tough: number, more: Partial<SpotSpec> = {}): SpotSpec {
    const n = clamp(floor, 0, this.top);
    return wallSpot(this.f, 'window', this.aside(this.u(t), n), n, label, tough, { up: this.sill(n), ...more });
  }

  roof(t: number, label: string, tough: number, more: Partial<SpotSpec> = {}, high = 'Top floor'): SpotSpec {
    if (!this.roofable) return this.window(t, this.top, high, tough, more);
    const rise = this.f.building.roof?.shape && this.f.building.roof.shape !== 'flat' ? Math.min(0.8, (this.f.building.roof.height ?? 2) * 0.25) : 0;
    return wallSpot(this.f, 'roof', this.u(t), 0, label, tough, { up: this.f.height - 0.2 + rise, ...more });
  }

  ground(form: Form, t: number, o: number, label: string, tough: number, more: Partial<SpotSpec> = {}): SpotSpec | null {
    const sites = this.roads.sites, lim = this.f.width / 2;
    for (const shift of [0, 1.5, -1.5, 3, -3]) {
      const u = clamp(this.u(t) + shift * this.dir, -lim, lim);
      if (this.f.door !== undefined && Math.abs(u - this.f.door) < (this.shop && this.f.width < 10 ? 1.2 : 2.2)) continue;
      const p = onFacade(this.f, u, o), probe = onFacade(this.f, u, Math.max(o, 1.1));
      if (sites.blocked(probe, 0.7) || sites.onRoadway(probe) || this.taken.some((q) => dist(q, p) < 2.5)) continue;
      if (!sites.clearLine(onFacade(this.f, u, 1.5), this.place.stop.center)) continue;
      this.taken.push(p);
      return groundSpot(form, p, this.yaw, label, tough, more);
    }
    return null;
  }
}

function onStreet(roads: Roads, s: Stop, fwd: number): XZ | null {
  const p = local(s.center, s.yaw, fwd), h = roads.sites.geo.nearestRoad(p[0], p[1], 4, street);
  return h && Math.abs(dot([h.dx, h.dz], yawForward(s.yaw))) > 0.9 ? [h.x, h.z] : null;
}

export const approach = (s: Stop, back = 25): XZ => local(s.center, s.yaw, -back);

export function park(roads: Roads, s: Stop, spots: SpotSpec[], reach = REACH): Stop | null {
  const first = spots[0].at, [fx, fz] = yawForward(s.yaw);
  const lead = (first[0] - s.center[0]) * fx + (first[1] - s.center[1]) * fz;
  const others = spots.filter((q, i) => i > 0 && q.lit && !q.wave);
  let best: XZ | null = null, low = Infinity;
  for (const back of [2, 3.5, 0.5, 5, -1]) {
    const p = onStreet(roads, s, clamp(lead - back, -16, 16)) ?? s.center;
    const far = Math.max(...spots.map((q) => dist(p, q.at))), d0 = dist(p, first);
    const wrong = others.some((q) => dist(p, q.at) < d0 + 0.5);
    const score = (wrong ? 100 : 0) + Math.max(0, far - reach) * 10 + Math.abs(back - 2) * 0.2;
    if (score < low) { low = score; best = p; }
  }
  const c = best ?? s.center;
  for (const q of spots) {
    if (dist(c, q.at) <= reach) continue;
    const h = roads.sites.geo.nearestRoad(q.at[0], q.at[1], reach + 4, street);
    if (!h || h.dist > reach) return null;
    q.post = [h.x, h.z];
  }
  return { ...s, center: c, lane: c };
}

export function nextDoor(w: Wall): Wall | null {
  const { sites } = w.roads, f = w.f, homes = new Set((sites.data.homes ?? []).map((h) => h.buildingId));
  let best: Wall | null = null, low = Infinity;
  for (const b of sites.geo.buildingsNear(f.at[0], f.at[1], 28)) {
    if (b.id === f.building.id || b.kind !== 'house' || b.name || homes.has(b.id) || b.height < 2.8) continue;
    const hit = facadeOf(sites, b, onFacade(f, w.dir * 14), 6);
    if (!hit || dot(hit.f.out, f.out) < 0.85) continue;
    const u = alongOf(f, hit.f.at) * w.dir, o = outOf(f, hit.f.at);
    if (u < 7 || u > 22 || Math.abs(o) > 8) continue;
    const g = trueWall(hit.f);
    if (!g || !sites.clearLine(onFacade(g, 0, 1.5), hit.road) || !w.roads.clearOfSorrow(hit.road)) continue;
    if (u < low) { low = u; best = new Wall(w.roads, w.place, g, dot(g.along, f.along) * w.dir > 0 ? 1 : -1, 8); }
  }
  return best;
}

export function standBy(w: Wall, s: Stop, side: number, gap = 4): XZ | undefined {
  const depth = clamp(outOf(w.f, s.center) - s.width / 2 - 2.5, 2.5, 8), edge = Math.max(w.half, w.f.width / 2 - 2);
  for (const k of [side, -side]) for (const more of [0, 4]) {
    const p = clear(w.roads.sites, onFacade(w.f, w.u(0.5) + k * w.dir * (edge + gap + more), depth), 0.6);
    if (p && outOf(w.f, p) > 1 && outOf(w.f, p) < outOf(w.f, s.center) - 2 && Math.abs(alongOf(w.f, p) - w.u(0.5)) > w.half + 1.5) return p;
  }
  return undefined;
}

export function cover(roads: Roads, s: Stop, spots: readonly SpotSpec[]) {
  const sites = roads.sites, g = gridOf(sites);
  let hid = 0;
  for (const q of spots) {
    const d = dist(s.center, q.at) || 1, dx = (q.at[0] - s.center[0]) / d, dz = (q.at[1] - s.center[1]) / d;
    const eye: XZ = [s.center[0] - dx * 13, s.center[1] - dz * 13], len = d + 13;
    if (sites.solidAt(eye[0], eye[1]) || !sites.clearLine(eye, s.center)) { hid += 1; continue; }
    let worst = 0;
    g.each((eye[0] + q.at[0]) / 2, (eye[1] + q.at[1]) / 2, len / 2 + 8, (p) => {
      if (p.kind !== 'tree') return;
      const [x, z] = p.at, r = Math.min(8, p.radius ?? (p.height ?? 10) * 0.35);
      const m = (x - eye[0]) * dx + (z - eye[1]) * dz;
      if (m < -r || m > len + 1) return;
      const off = m < 0 ? Math.hypot(m, (x - eye[0]) * dz - (z - eye[1]) * dx) : Math.abs((x - eye[0]) * dz - (z - eye[1]) * dx);
      worst = Math.max(worst, clamp(1.6 - (1.3 * off) / Math.max(2, r)));
    });
    hid += worst;
  }
  return spots.length ? hid / spots.length : 0;
}

export function inJunction(roads: Roads, s: Stop) {
  const fwd = yawForward(s.yaw);
  return roads.sites.geo.roadsNear(s.center[0], s.center[1], 12, street).some((h) => Math.abs(dot([h.dx, h.dz], fwd)) < 0.7);
}

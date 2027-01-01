import type { Bounds, Road } from '../../../core/data.ts';
import { isDrivable, wrapAngle, yawForward, yawFromDir, type RoadHit } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SpawnSpot, SpawnSpotOpts, VehicleKind } from '../api.ts';
import type { ParkingIndex } from '../parking.ts';
import { clampIn, EDGE, inset } from '../limits.ts';
import { SPECS } from '../specs.ts';
import type { Car } from '../vehicle.ts';
import { along, overlaps, type Box } from './rules.ts';
import { clearOfRails } from '../rails.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const SOLID = groups(GROUP.all, GROUP.static | GROUP.prop | GROUP.vehicle);
const SLIDES = [0, 7, -7, 14, -14, 22, -22, 32, -32];
const carRoad = (r: Road) => isDrivable(r) && r.kind !== 'busway' && !r.tunnel && r.tags?.access !== 'no';

export interface Lot { readonly all: readonly Car[]; parking(): ParkingIndex | undefined; envelope(k: VehicleKind): { w: number; l: number } | undefined }

export interface Fit { hw: number; hl: number; near?: number; pad?: number;   skip?: Car }

export class Ground {
  readonly bounds: Bounds;
  private ctx: Ctx;
  private lot: Lot;

  constructor(ctx: Ctx, lot: Lot) {
    this.ctx = ctx; this.lot = lot;
    this.bounds = ctx.data.manifest.bounds;
  }

  y(x: number, z: number, near?: number) {
    const y = this.ctx.services.world?.groundY(x, z, near);
    return y !== undefined && Number.isFinite(y) ? y : this.ctx.geo.height(x, z);
  }
  floor(x: number, z: number, near?: number) {
    const g = this.y(x, z, near), hit = this.ctx.physics.raycast({ x, y: g + 1.5, z }, DOWN, 4, GROUP.ground | GROUP.static);
    return hit ? Math.max(g, hit.point.y) : g;
  }
  wet(x: number, z: number, near?: number) {
    return this.ctx.services.world?.surfaceAt(x, z, near) === 'water';
  }
  inside(x: number, z: number, margin = EDGE) { return inset(this.bounds, x, z) >= margin; }

  fits(x: number, z: number, yaw: number, f: Fit): boolean {
    const { geo, physics } = this.ctx, pad = f.pad ?? 0, hw = f.hw + pad * 0.5, hl = f.hl + pad;
    if (!this.inside(x, z, EDGE + hl) || geo.buildingAt(x, z)) return false;
    const y = this.y(x, z, f.near);
    if (!clearOfRails(this.ctx.services.world?.railClearance, x, z, yaw, f.hw * 2, f.hl * 2, y) || this.wet(x, z, y)) return false;
    const [fx, fz] = yawForward(yaw);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const px = x + fx * hl * a - fz * hw * b, pz = z + fz * hl * a + fx * hw * b;
      if (geo.buildingAt(px, pz) || this.wet(px, pz, y)) return false;
      if (Math.abs(this.y(px, pz, y) - y) > 0.6 + hl * 0.3) return false;
    }
    const me: Box = { x, z, yaw, hw: f.hw, hl: f.hl }, reach = (hl + 14) ** 2;
    for (const o of this.lot.all) {
      if (o === f.skip) continue;
      if ((o.position.x - x) ** 2 + (o.position.z - z) ** 2 > reach || Math.abs(o.position.y - y) > 3) continue;
      if (overlaps(me, { x: o.position.x, z: o.position.z, yaw: o.yaw, hw: o.spec.w / 2, hl: o.spec.l / 2 }, pad)) return false;
    }
    const P = this.ctx.services.player;
    if (P && !P.vehicle && overlaps(me, { x: P.position.x, z: P.position.z, yaw: 0, hw: 1.3, hl: 1.3 })) return false;
    if (physics.world.intersectionWithShape({ x, y: y + 1.1, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new RAPIER.Cuboid(hw, 0.6, hl), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID, undefined, f.skip?.body ?? undefined)) return false;
    const focus = this.ctx.chunks.focus;
    if (Math.hypot(focus.x - x, focus.z - z) > 80) {
      const r = hl + 2, hit = (ox: number, oz: number, or: number) => overlaps(me, { x: ox, z: oz, yaw: 0, hw: or, hl: or }, pad);
      if (this.ctx.services.nature?.treesNear(x, z, r).some((t) => hit(t.x, t.z, Math.max(0.3, t.trunk || 0)))) return false;
      if (this.ctx.services.world?.propsNear?.(x, z, r).some((p) => hit(p.x, p.z, p.radius ?? 0.4))) return false;
    }
    return true;
  }

  private roads(x: number, z: number, r: number, f: Fit) {
    const wide = (q: Road) => carRoad(q) && q.width >= f.hw * 2 + 0.6;
    const cost = (h: RoadHit) => h.dist + (h.road.kind === 'service' ? 12 : 0) + (h.road.bridge ? 30 : 0);
    return this.ctx.geo.roadsNear(x, z, r, wide).map((h) => ({ h, c: cost(h) })).sort((a, b) => a.c - b.c).slice(0, 5).map((e) => e.h);
  }

  lane(x: number, z: number, r: number, f: Fit, yaw?: number): SpawnSpot | null {
    for (const h of this.roads(x, z, r, f)) {
      const road = h.road;
      for (const t of SLIDES) {
        const p = along(road.points, h.seg, h.x, h.z, t);
        if (!p) continue;
        const ahead = yawFromDir(p.dx, p.dz);
        const dir = !road.oneway && yaw !== undefined && Math.abs(wrapAngle(ahead - yaw)) > Math.PI / 2 ? -1 : 1;
        const off = !road.oneway && road.width >= f.hw * 4 ? road.width / 4 : 0, a = dir > 0 ? ahead : wrapAngle(ahead + Math.PI);
        const px = p.x - p.dz * off * dir, pz = p.z + p.dx * off * dir;
        const near = !road.bridge && !road.layer ? this.ctx.geo.height(px, pz) : undefined;
        if (this.fits(px, pz, a, { ...f, near })) return { x: px, y: this.floor(px, pz, near), z: pz, yaw: a, street: road.name };
      }
    }
    return null;
  }

  open(x: number, z: number, yaw: number, r: number, f: Fit): SpawnSpot | null {
    const [sx, sz] = clampIn(this.bounds, x, z, EDGE + f.hl + 1);
    const at = (px: number, pz: number, a: number) => (this.fits(px, pz, a, f) ? { x: px, y: this.floor(px, pz, f.near), z: pz, yaw: a } : null);
    const here = at(sx, sz, yaw);
    if (here) return here;
    const [fx, fz] = yawForward(yaw), start = Math.atan2(fz, fx);
    for (let d = 2; d <= r; d += d < 12 ? 2 : 5) {
      const n = d < 12 ? 12 : 16;
      for (let i = 0; i < n; i++) {
        const a = start + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((Math.PI * 2) / n);
        const s = at(sx + Math.cos(a) * d, sz + Math.sin(a) * d, yaw);
        if (s) return s;
      }
    }
    return null;
  }

  find(kind: VehicleKind, x: number, z: number, o: SpawnSpotOpts = {}): SpawnSpot | null {
    if (!Number.isFinite(x + z)) return null;
    const s = SPECS[kind] ?? SPECS.sedan, env = this.lot.envelope(kind);
    const f: Fit = { hw: Math.max(s.w, env?.w ?? 0) / 2, hl: Math.max(s.l, env?.l ?? 0) / 2, pad: s.two ? 0.3 : 1 };
    const r = Math.max(5, o.radius ?? 60), where = o.where ?? (s.two ? 'any' : 'curb');
    [x, z] = clampIn(this.bounds, x, z, EDGE + 2);
    const loose = where === 'curb';
    if (where === 'curb') {
      const P = this.lot.parking(), ok = (px: number, pz: number, a: number) => Math.hypot(px - x, pz - z) <= r && this.inside(px, pz, EDGE + f.hl + 5) && this.fits(px, pz, a, { ...f, pad: 0.1 });
      if (s.l < 7) {
        const lot = this.ctx.services.world?.parkingStalls?.(x, z, r).filter((q) => q.width > f.hw * 2).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
        const curb = P?.starter(kind, x, z, ok) ?? null;
        let best: SpawnSpot | null = curb && { x: curb.x, y: this.floor(curb.x, curb.z), z: curb.z, yaw: curb.yaw, street: curb.street };
        const lim = best ? Math.hypot(best.x - x, best.z - z) - 10 : r;
        for (const q of lot ?? []) {
          if (Math.hypot(q.x - x, q.z - z) > lim) break;
          if (ok(q.x, q.z, q.yaw)) { best = { x: q.x, y: this.floor(q.x, q.z), z: q.z, yaw: wrapAngle(q.yaw + Math.PI) }; break; }
        }
        if (best) return best;
      }
    }
    if (where !== 'any') {
      const s = this.lane(x, z, r, f, o.yaw);
      if (s || !loose) return s;
    }
    return this.open(x, z, o.yaw ?? 0, Math.min(r, 60), f);
  }
}

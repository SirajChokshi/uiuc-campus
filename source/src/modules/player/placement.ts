import { outside, playBounds } from '../../cutover/build-bounds.ts';
import { sunk } from './sunk-floor.ts';
import { spotWithin } from './buginwalk/within.ts';
import type { Building, XZ } from '../../core/data.ts';
import { alightAt } from './ntransit/alight.ts';
import { boundsOf, yawForward } from '../../core/geo.ts';
import { doorstep } from './gameplay/doorstep.ts';
import { GROUP, type V3 } from '../../core/physics.ts';
import { spawnGuard, type Footing, type Intent, type SpawnGuard } from '../../core/spawn-guard.ts';
import type { Ctx } from '../../core/types.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { Body } from './body.ts';
import { clearSpot } from './ntrap/footing.ts';
import { keepDoor } from './bugenter/doorway.ts';
import { farDoor } from './entry-hands/fardoor.ts';
import { inMap } from './ntrap/edge.ts';
import { Roam } from './roam.ts';
import { standsBelow } from '../interiors/hillclimb/walkin-dh-ground-body.ts';
import { stepOut } from './stepout.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export type Spot = V3 & { yaw?: number };
const STILL = GROUP.ground | GROUP.static | GROUP.prop;

export class Placement {
  private ctx: Ctx;
  private body: Body;
  readonly guard: SpawnGuard;
  constructor(ctx: Ctx, body: Body) { this.ctx = ctx; this.body = body; this.guard = spawnGuard(ctx); }

  clampToWorld(x: number, z: number, margin = 2): XZ {
    const b = playBounds(this.ctx.data.manifest.bounds);
    return [clamp(x, b.minX + margin, b.maxX - margin), clamp(z, b.minZ + margin, b.maxZ - margin)];
  }

  groundY(x: number, z: number, near?: number) {
    const y = this.ctx.services.world?.groundY(x, z, near) ?? NaN;
    return Number.isFinite(y) ? y : this.ctx.geo.height(x, z);
  }

  enclosure(x: number, y: number, z: number): Building | null { return this.guard.inside(x, y, z); }

  private footing(vehicle = false): Footing {
    const b = this.body, roam = new Roam(this.ctx.physics), mask = vehicle ? STILL : undefined;
    return {
      groundY: (x, z) => this.groundY(x, z),
      stand: (x, y, z, up, down) => {
        const f = b.floorAt(x, y + up, z, up + down, mask);
        return f && f.ny > 0.65 && b.free(x, f.y, z, mask) ? f.y : undefined;
      },
      clear: (p, q) => b.clearLine(p, q, GROUP.static),
      trapped: vehicle ? undefined : (x, y, z) => roam.trapped(x, y, z),
    };
  }

  instead(x: number, y: number, z: number, exact: boolean, intent?: Intent, road = false, noStair = false): Spot | null {
    const ghost = this.body.ghost, under = this.body.underground;
    this.body.ghost = null; this.body.underground = false;
    const s = this.guard.check(x, y, z, this.footing(road), { exact, intent, road, noStair });
    if (!s) { this.body.ghost = ghost; this.body.underground = under; }
    return s;
  }

  guarded(x: number, y: number, z: number, exact: boolean, intent: Intent | undefined, resolve: () => Spot, noStair = false): Spot {
    if (intent === 'indoor') return resolve();
    const out = this.instead(x, Math.max(y, this.ctx.geo.height(x, z)), z, exact, intent, false, noStair);
    if (out) return out;
    const s = (intent === 'outdoor' ? this.doorstep(x, y, z, exact, resolve()) : resolve()), S = this.ctx.services;
    if ((s.x === x && s.z === z) || (!intent && (S.interiors?.inside || S.homes?.current))) return s;
    return this.instead(s.x, Math.max(s.y, this.ctx.geo.height(s.x, s.z)), s.z, exact, intent, false, noStair) ?? s;
  }

  private doorstep(x: number, y: number, z: number, exact: boolean, s: Spot): Spot {
    return (!this.body.ghost && doorstep(this.ctx, this.body, x, y, z, exact, (px, py, pz) => !!this.guard.inside(px, py, pz))) || s;
  }

  findOpen(x: number, y: number, z: number, o: NonNullable<Parameters<Body['findSpot']>[3]>): V3 | null {
    const b = this.body, fits = o.accept ?? ((px: number, py: number, pz: number) => !this.enclosure(px, py, pz));
    const also = (px: number, py: number, pz: number) => inMap(playBounds(this.ctx.data.manifest.bounds), px, pz) && fits(px, py, pz);
    const first = b.findSpot(x, y, z, { ...o, accept: also });
    const roam = new Roam(this.ctx.physics);
    if (!first || !roam.trapped(first.x, first.y, first.z)) return first;
    const open = (px: number, py: number, pz: number) => also(px, py, pz) && !roam.trapped(px, py, pz);
    const s = b.findSpot(x, y, z, { ...o, accept: open });
    if (!s) return first;
    const d = Math.hypot(s.x - first.x, s.z - first.z) || 1;
    for (const k of [1.6, 1]) {
      const px = s.x + ((s.x - first.x) / d) * k, pz = s.z + ((s.z - first.z) / d) * k, f = b.floorAt(px, s.y + 0.5, pz, 1);
      if (f && b.free(px, f.y, pz) && b.clearLine({ x: s.x, y: s.y + 0.8, z: s.z }, { x: px, y: f.y + 0.8, z: pz }) && open(px, f.y, pz)) return { x: px, y: f.y, z: pz };
    }
    return s;
  }

  findClear(x: number, y: number, z: number, o: NonNullable<Parameters<Body['findSpot']>[3]>, gentle = false): V3 | null { return clearSpot(this.ctx, this.body, this, x, y, z, o, gentle); }

  trapped(x: number, y: number, z: number) { return new Roam(this.ctx.physics).trapped(x, y, z); }

  outdoor(x: number, z: number, max = 30, exactGuess?: 'checked'): Spot {
    [x, z] = this.clampToWorld(x, z);
    const g = this.groundY(x, z);
    const out = exactGuess ? null : this.instead(x, g, z, false, 'outdoor', false, true);
    if (out) return out;
    const f = this.body.floorAt(x, g + 1, z, 3);
    const y = f ? f.y : g;
    return this.findOpen(x, y, z, { max, up: 1.2, down: 3 }) ?? { x, y, z };
  }

  outside(b: Building, x: number, z: number): Spot {
    this.body.ghost = null; this.body.underground = false;
    return this.guard.outside(b, x, z, this.footing());
  }

  atHeight(x: number, y: number, z: number): V3 {
    const { body, ctx } = this;
    body.ghost = null;
    const terrain = ctx.geo.height(x, z);
    const inside = ctx.services.interiors?.inside;
    const b = inside?.building ?? ctx.geo.buildingAt(x, z);
    const below = terrain - y;
    body.underground = standsBelow(ctx.physics, body, x, y, z) || below > 0.05 && ((!!b && below > 0.6) || !!body.floorAt(x, Math.min(y + 0.4, terrain + 0.3), z, 1.6, GROUP.static));
    if (sunk(ctx.physics, x, y, z)) body.underground = true;
    if (!body.underground && below > 0) y = terrain;
    const f = body.floorAt(x, y + 0.6, z, 1.8);
    if (f) {
      if (body.free(x, f.y, z)) return { x, y: f.y, z };
      const s = spotWithin(ctx, body, x, y, z, { max: 4 }) ?? body.findSpot(x, f.y, z, { max: 4, up: 0.5, down: 0.8 });
      if (s) return s;
    } else {
      const s = spotWithin(ctx, body, x, y, z, { min: 0.35, max: 3 }) ?? body.findSpot(x, y, z, { min: 0.35, max: 3, up: 0.6, down: 1.2 });
      if (s) return s;
    }
    if (!f && !b && !body.underground) {
      return { x, y: Math.max(y, terrain), z };
    }
    if (f) return { x, y: f.y, z };
    body.ghost = b ? { y, ...boundsOf(b.polygon[0]) } : { y, minX: x - 8, maxX: x + 8, minZ: z - 8, maxZ: z + 8 };
    return body.findSpot(x, y, z, { max: 4, up: 0.5, down: 0.5, allowGhost: true }) ?? { x, y, z };
  }

  exit(v: Vehicle, passenger: boolean): V3 {
    const curb = passenger ? alightAt(this, v) : null;
    if (curb) return curb;
    const [fx, fz] = yawForward(v.yaw), rx = -fz, rz = fx;
    const out = Math.sign(v.object.getObjectByName('anchor_exit')?.position.x ?? 0) || -1;
    const side = v.size.x / 2 + 0.6, end = v.size.z / 2 + 0.7, s = passenger ? 1 : out;
    const along = v.articulated ? v.size.z * 0.4 : passenger && v.size.z > 7 ? v.size.z * 0.3 : 0;
    const spots: XZ[] = [[s * side, along], [-s * side, along], [0, -end], [0, end], [s * side, -end * 0.6], [-s * side, -end * 0.6]];
    const cab = passenger || along ? 0 : clamp(-(v.object.getObjectByName('anchor_exit')?.position.z || v.seat?.z || 0), -v.size.z / 2, v.size.z / 2);
    if (Math.abs(cab) > 1) spots.unshift([s * side, cab], [-s * side, cab]);
    keepDoor(this.ctx, v, spots, passenger);
    farDoor(this.ctx, v, spots, passenger);
    const { x, y, z } = v.position;
    for (const level of [stepOut(this.body, v), null]) for (const [r, a] of spots) {
      const px = x + rx * r + fx * a, pz = z + rz * r + fz * a;
      const f = this.body.floorAt(px, y + 1.5, pz, 4);
      if (!f || (level && !level(px, pz, f)) || !this.body.free(px, f.y, pz) || this.guard.inside(px, f.y, pz)) continue;
      if (!this.body.clearLine({ x, y: y + 1, z }, { x: px, y: f.y + 1, z: pz }, GROUP.static)) continue;
      return { x: px, y: f.y, z: pz };
    }
    const away = this.instead(x, y, z, true, 'outdoor');
    if (away) return { x: away.x, y: away.y, z: away.z };
    return this.body.findSpot(x, y, z, { min: side, max: 15, up: 1.5, down: 4, accept: (px, py, pz) => !this.guard.inside(px, py, pz) }) ?? { x, y: y + v.size.y, z };
  }

  respawn(x: number, z: number): { x: number; z: number; yaw: number; name?: string } {
    const { data } = this.ctx;
    const care = /^(hospital|health_?cent(er|re)|clinic|respawn)$/i;
    const named = /hospital|mckinley health|urgent care|emergency (room|department)/i;
    const not = /guest|auxiliary|parking|garage|animal|veterinar/i;
    let best: { x: number; z: number; yaw: number; name?: string } | null = null, bd = Infinity;
    const offer = (px: number, pz: number, yaw: number, name?: string) => {
      if (outside(px, pz, 5)) return;
      const d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; best = { x: px, z: pz, yaw, name }; }
    };
    for (const p of data.places ?? []) if (care.test(p.kind ?? '')) offer(p.at[0], p.at[1], p.yaw ?? 0, p.name);
    if (!best) for (const b of data.buildings) {
      if (!care.test(b.kind ?? '') && !(b.name && named.test(b.name) && !not.test(b.name))) continue;
      const e = (this.ctx.services.buildings?.entrances(b) ?? b.entrances ?? [])[0];
      if (e) { const [fx, fz] = yawForward(e.yaw); offer(e.at[0] + fx * 2, e.at[1] + fz * 2, e.yaw, b.name); }
      else offer(b.polygon[0][0][0], b.polygon[0][0][1], 0, b.name);
    }
    const sp = data.manifest.spawn;
    return best ?? { x: sp.at[0], z: sp.at[1], yaw: sp.yaw };
  }

}

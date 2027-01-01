import { inTransit } from '../../../core/seamless/lock.ts';
import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { planOf } from '../../player/tightrooms/plan.ts';
import type { Moment } from './rig-gate.ts';

type Cast = (from: V3, dir: V3, dist: number) => number;
interface Wish { x: number; z: number; speed: number }

export interface GameCam {
  yaw: number;
  director?: { active: boolean };
  indoorCam?: { live?: boolean; space?: { clear?: Cast }; fade?: { set?(o: unknown, v: number, dt: number): void; value?: number }; faded?: boolean };
}
export interface Host extends PlayerService {
  yaw: number;
  cam?: GameCam;
  body?: { sweep(from: V3, dir: V3, dist: number, shape: RAPIER.Shape, mask: number, exclude?: RAPIER.RigidBody, pred?: (c: RAPIER.Collider) => boolean): number };
  eyes?: { pace(free: boolean, view: number, w: Wish, pace: number, gait?: { squared: boolean }): number };
  update?(dt: number): void;
  lateUpdate?(dt: number): void;
  tellEyes?(): void;
  active?: boolean; floored?: boolean; moving?: number; swing?: number; mount?: unknown; busWalk?: { on?: boolean };
  lent?: { driver?: unknown } | null; wishSpeed?: number; sprinting?: boolean; lookX?: number; lookY?: number;
  turnVel?: number; facing?: { vel: number };
}

export const hostOf = (ctx: Ctx): Host | null => {
  const P = ctx.services.player as Host | undefined;
  return P?.cam && P.character?.object && typeof P.lateUpdate === 'function' && typeof P.update === 'function' ? P : null;
};

interface Run { approach?: boolean; countdown?: number; session?: { data?: { story?: { goal?: { mode?: string } } } } }
interface Extra {
  skate?: { riding?: boolean };
  pursuit?: { view?: { phase?: string } | null };
  portals?: { active?: boolean };
  benches?: { seated?: boolean };
}

export function readMoment(ctx: Ctx, m: Moment, seated: (P: Host, v: Vehicle) => boolean): Moment {
  const S = ctx.services as Ctx['services'] & Extra, P = hostOf(ctx);
  m.present = !!P;
  if (!P) return m;
  const v = P.vehicle ?? null, A = S.activities, o = A?.objective, r = (A as { run?: Run | null } | undefined)?.run;
  const goal = r?.session?.data?.story?.goal?.mode, phase = S.pursuit?.view?.phase, M = P.melee, D = P.cam!.director;
  m.dead = !!P.dead || ctx.state.health <= 0;
  m.mode = P.mode; m.vehicle = v;
  m.speed = v ? Math.abs(v.speed) || 0 : 0;
  m.chased = (S.police?.level ?? 0) > 0 || phase === 'chase' || phase === 'foot';
  m.fighting = !!M && (!!M.target || !!M.isFighting?.() || (!!M.action && M.action !== 'none') || (P.swing ?? -1) >= 0);
  m.moving = !!P.moving || inTransit(ctx) || !!S.portals?.active || !!S.homes?.busy;
  m.scene = !!P.cameraShotActive || !!D?.active || goal === 'talk' || goal === 'choose';
  m.run = o ? A?.active?.id || o.title || 'on' : '';
  m.heading = !!r?.approach;
  m.countdown = (r?.countdown ?? 0) > 0;
  m.paused = !!ctx.state.paused;
  m.upset = upset(S, P, v);
  m.seated = !v || seated(P, v);
  return m;
}

function upset(S: Ctx['services'] & Extra, P: Host, v: Vehicle | null): Moment['upset'] {
  if (P.wipingOut || P.floored) return 'down';
  if (P.boarding || P.mount || P.busWalk?.on) return 'board';
  if (v) {
    const ride = S.vehicles?.ride;
    if (ride && ride.vehicle === v && ride.fallen) return 'down';
    const st = S.vehicles?.status?.(v);
    return st?.flipped ? 'busy' : '';
  }
  if (P.swimming) return 'swim';
  if (S.skate?.riding) return 'skate';
  if (P.lent?.driver || P.performing || P.traversing || P.sliding || P.arriving || S.benches?.seated) return 'busy';
  return '';
}

export const indoors = (ctx: Ctx) => !!ctx.services.interiors?.inside || !!ctx.services.homes?.current;

const ROOM = 0.13;
const SOFT = /hedge|shrub|bush|foliage|leaves|water/i;
const PLAN = { radius: 0.1, furniture: true };

export class Room {
  private ctx: Ctx;
  private P: Host;
  private ball = new RAPIER.Ball(ROOM);
  private aboard: Vehicle | null = null;
  private inside = false;

  constructor(ctx: Ctx, P: Host) { this.ctx = ctx; this.P = P; }

  private solid = (c: RAPIER.Collider) => {
    const tag = this.ctx.physics.tagOf(c), kind = tag?.kind ?? '';
    if (this.aboard && (tag?.ref === this.aboard || (kind === 'vehicle' && tag?.id === String(this.aboard.id)))) return false;
    if (this.inside) return kind !== 'building' && kind !== 'landmark' && kind !== 'ground';
    return !SOFT.test(kind);
  };

  free(from: V3, dir: V3, dist: number, aboard: Vehicle | null = null): number {
    if (!(dist > 1e-4)) return 0;
    const P = this.P, body = P.body;
    this.aboard = aboard;
    const inside = !aboard && indoors(this.ctx);
    if (!body) return this.ctx.physics?.raycast?.(from, dir, dist, GROUP.ground | GROUP.static | GROUP.prop)?.dist ?? dist;
    if (inside) {
      const I = P.cam?.indoorCam;
      let r = dist;
      if (I?.live && I.space?.clear) r = Math.min(r, I.space.clear(from, dir, dist));
      else { const plan = planOf(this.ctx.services.interiors?.clearance, P.position); if (plan) r = Math.min(r, plan.cast(from, dir, dist, PLAN)); }
      this.inside = !!this.ctx.services.interiors?.floor?.rooms?.length;
      if (r > 1e-4) r = Math.min(r, body.sweep(from, dir, r, this.ball, this.inside ? GROUP.static | GROUP.prop : GROUP.ground | GROUP.static | GROUP.prop, undefined, this.solid));
      this.inside = false;
      return Math.max(0, r);
    }
    this.inside = false;
    const ex = aboard?.body?.isValid() ? aboard.body : undefined;
    return Math.max(0, body.sweep(from, dir, dist, this.ball, GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.prop, ex, this.solid));
  }
}

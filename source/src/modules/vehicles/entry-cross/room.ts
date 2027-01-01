import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { ActorControl, Loan } from '../../pedestrians/actors/host.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Fighter } from '../../player/api.ts';
import type { Beat } from '../carin/api.ts';
import { heed } from '../njack/heed.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

const CROWDED = 1.1, APART = 1.5;
const FLANK = 0.45;
const PACE = 2.3, MOST = 1.2, WAIT = 2.5;
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const WAYS: readonly (readonly [number, number])[] = [[0.55, 1], [0.15, 1], [1, 0.6], [1, 0], [1, -0.6], [0.4, -1.4]];

type Climber = { doors?: { landing?: V3 | null } };
type Pose = ReturnType<NonNullable<Character['brawl']>>;

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

function landing(ctx: Ctx): V3 {
  const P = ctx.services.player;
  return (P.boarding === 'exit' && (P as Climber).doors?.landing) || P.position;
}

export function roomBeside(ctx: Ctx, v: Car, from: V3, at: V3): V3 | null {
  if (gap(from, at) >= CROWDED || Math.abs(from.y - at.y) > 1.5) return null;
  const hw = Math.max(v.spec.w, v.size?.x || 0) / 2, hl = Math.max(v.spec.l, v.size?.z || 0) / 2;
  const [ax, az] = frame(v, at.x, at.z), side = Math.sign(ax) || -1;
  const ground = (x: number, z: number) => {
    const hit = ctx.physics?.raycast({ x, y: from.y + 0.6, z }, { x: 0, y: -1, z: 0 }, 1.2, GROUP.ground | GROUP.static);
    return hit ? hit.point.y : from.y;
  };
  for (const far of [APART, APART - 0.35]) for (const [out, back] of WAYS) {
    const n = Math.hypot(out, back);
    let lx = ax + (side * out / n) * far;
    const lz = az + (back / n) * far;
    if (Math.abs(lz) < hl + FLANK) lx = side * Math.max(side * lx, hw + FLANK);
    const q = spot(v, lx, 0, lz), d = gap(from, q);
    if (d < 0.1) continue;
    const dir = { x: (q.x - from.x) / d, y: 0, z: (q.z - from.z) / d };
    if (ctx.geo?.buildingAt?.(q.x, q.z)) continue;
    if ([0.5, 1.1].some((h) => ctx.physics?.raycast({ x: from.x, y: from.y + h, z: from.z }, dir, d + 0.35, SOLID))) continue;
    const y = ground(q.x, q.z);
    if (Math.abs(y - from.y) > 0.45) continue;
    return { x: q.x, y, z: q.z };
  }
  return null;
}

export function makeRoom(ctx: Ctx, v: Car, a: Actor, guard: boolean, stop: () => boolean): { beat: Beat; guarded: boolean; done(passed?: boolean): void } | null {
  const P = ctx.services.player, ctl = (a.ped as { npc?: { actor?: ActorControl } } | undefined)?.npc?.actor;
  if (!ctl?.borrow || !v.alive) return null;
  const l = landing(ctx), at = { x: l.x, y: l.y, z: l.z }, to = roomBeside(ctx, v, a.position, at);
  if (!to) return null;
  const from = { x: a.position.x, y: a.position.y, z: a.position.z }, len = gap(from, to), time = Math.min(MOST, Math.max(0.45, len / PACE * 1.3));
  const ch = (a.ped as { view?: { full?: Character | null } }).view?.full;
  heed(a, undefined, false);
  a.stop(); a.play('idle');
  let loan: Loan | null = null, over = false, age = 0, pose: Pose | null = null;
  const eyes = { x: at.x, y: at.y + 1.55, z: at.z };
  const done = (passed = false) => { if (pose && !passed) { pose.stance = 'none'; pose.look = null; } pose = null; };
  const end = () => { if (!over) { over = true; loan?.giveBack(); } };
  loan = ctl.borrow({
    ended(why) { over = true; if (why !== 'back' || stop()) done(); },
    tick(dt) {
      if (!loan || dt <= 0) return;
      const b = loan.body, p = b.position;
      age += dt;
      const u = Math.min(1, age / time), k = u * u * (3 - 2 * u);
      if (stop() || age > WAIT || (u >= 1 && (!pose || !P.boarding))) { end(); return; }
      const ox = p.x, oz = p.z;
      p.x = from.x + (to.x - from.x) * k; p.z = from.z + (to.z - from.z) * k; p.y = from.y + (to.y - from.y) * k;
      b.speed = Math.hypot(p.x - ox, p.z - oz) / dt;
      const look = landing(ctx), aim = pose ? yawFromDir(look.x - p.x, look.z - p.z) : yawFromDir(to.x - from.x, to.z - from.z);
      const turn = wrapAngle(aim - b.yaw), spin = 8 * dt;
      if (!pose || gap(p, look) > 0.25) b.yaw = b.face = b.yaw + Math.max(-spin, Math.min(spin, turn));
      b.anim = pose ? 'guard' : 'walk';
      if (pose) { eyes.x = look.x; eyes.y = look.y + 1.55; eyes.z = look.z; pose.stance = 'guard'; pose.look = eyes; }
    },
  });
  if (!loan) return null;
  pose = guard ? ch?.brawl?.() ?? null : null;
  if (pose) { pose.info('jab'); pose.stance = 'guard'; pose.look = eyes; }
  loan.show('walk');
  return { beat: { dur: WAIT + 0.5, until: () => over }, guarded: !!pose, done };
}

export const stillDown = (f: Fighter) => (f.state === 'rising' || f.state === 'down' || f.state === 'out') && f.body?.alive?.() !== false;

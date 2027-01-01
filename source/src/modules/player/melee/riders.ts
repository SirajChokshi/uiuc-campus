import { ridersMayBeHit } from '../../vehicles/peaceful-riders/rules.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { BrawlPose } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Offered, Offers } from '../brawl/lend.ts';
import { shown } from '../brawl/moves.ts';
import { railedOff } from '../entry-counter/barrier.ts';
import { leadIn, lungeSpeed } from '../entry-feel/lunge.ts';
import type { MeleeRide } from '../entry-lend/api.ts';
import { SHOVE, SPACE, mark as hold, type Hold } from '../entry-strain/moves.ts';
import type { Choice, Intent } from '../njump/aim.ts';
import type { Ground } from './footing.ts';
import { MOVES, REACH, clamp, stepIn, wrap, yawOf, type Mark, type Move } from './rules.ts';

const WALLS = 1 | 2 | 32, CARS = 8, FLOORS = 1 | 2;
const RISE = 1, STEP = 0.6;
const MOVING = 0.8;
const WAIT = 0.35, HURRY = 0.55;
const STAND = 0.85, SLACK = 0.45, BODY = 0.27;
const SHOVE_REACH = 2.4, BACKING = 2.2;

export interface RiderMark extends Mark { offered?: Offered; foe?: { timid?: boolean; up?: boolean }; officer?: unknown }
interface Swing { m: Move; t: number; impact: number; windup: number; struck: boolean; mark: RiderMark | null; yaw: number; space: number; step: number }
interface Plan { t: number; shove: boolean; held: number; px: number; pz: number; hold: Hold | null }

export const rideOf = (m: RiderMark | null | undefined): MeleeRide | undefined => (m && !m.foe ? m.offered?.who.ride : undefined);

const twoWheels = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';
const off = (me: V3, x: number, z: number, aim: number) => Math.abs(wrap(yawOf(x - me.x, z - me.z) - aim));
const a: V3 = { x: 0, y: 0, z: 0 }, b: V3 = { x: 0, y: 0, z: 0 }, dir: V3 = { x: 0, y: 0, z: 0 };
const v3 = (): V3 => ({ x: 0, y: 0, z: 0 });

function carBetween(ctx: Ctx, frame: Vehicle, from: V3, to: V3) {
  const P = ctx.physics;
  if (!P?.raycast) return false;
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  if (len < 1e-3) return false;
  dir.x = (to.x - from.x) / len; dir.y = (to.y - from.y) / len; dir.z = (to.z - from.z) / len;
  const o = { x: from.x, y: from.y, z: from.z };
  let left = len, skip = frame.body ?? undefined;
  for (let i = 0; i < 6 && left > 0.01; i++) {
    const hit = P.raycast(o, dir, left, CARS, skip);
    if (!hit) return false;
    const v = hit.tag?.ref as Vehicle | undefined;
    if (!v || (v !== frame && !twoWheels(v))) return true;
    const on = hit.dist + 0.05;
    o.x += dir.x * on; o.y += dir.y * on; o.z += dir.z * on;
    left -= on;
    skip = v.body ?? undefined;
  }
  return false;
}

export function riderSeen(ctx: Ctx, G: Ground, me: V3, at: V3, frame: Vehicle) {
  const rise = Math.abs(at.y - me.y);
  if (rise > RISE) return false;
  const d = Math.hypot(at.x - me.x, at.z - me.z);
  if (rise > 0.45 && G.floorAt) {
    const n = Math.max(2, Math.ceil(d / 0.35));
    let y = me.y;
    for (let i = 1; i <= n; i++) {
      const f = G.floorAt(me.x + ((at.x - me.x) * i) / n, Math.max(me.y, at.y) + 0.4, me.z + ((at.z - me.z) * i) / n, rise + 1.2, FLOORS);
      if (!f || Math.abs(f.y - y) > STEP) return false;
      y = f.y;
    }
    if (Math.abs(at.y - y) > STEP) return false;
  }
  a.x = me.x; a.y = me.y + 1.2; a.z = me.z;
  b.x = at.x; b.y = at.y + 1.2; b.z = at.z;
  if (!G.clearLine(a, b, WALLS) || carBetween(ctx, frame, a, b)) return false;
  return !railedOff(ctx, G, me, at);
}

function standOff(r: MeleeRide, dx: number, dz: number, space: number) { return Math.max(space, r.edge(dx, dz) + BODY); }
function hitReach(r: MeleeRide, dx: number, dz: number, space: number) {
  return Math.max(space + SLACK, r.edge(dx, dz) + BODY + 0.3) + Math.min(0.2, Math.hypot(r.vx, r.vz) * 0.03);
}

export function meet(me: V3, p: V3, r: MeleeRide, base: number, space = STAND, most = REACH, run = 0) {
  const speed = Math.hypot(r.vx, r.vz);
  if (speed < MOVING) {
    const d = Math.hypot(p.x - me.x, p.z - me.z) || 1e-3;
    const gap = Math.max(0, d - standOff(r, (me.x - p.x) / d, (me.z - p.z) / d, space));
    return d > most + Math.max(0, standOff(r, (me.x - p.x) / d, (me.z - p.z) / d, space) - space) ? -1 : base + stepIn(gap);
  }
  let best = -1, cost = Infinity;
  for (let t = base * HURRY; t <= base + WAIT + 1e-6; t += 0.02) {
    const x = p.x + r.vx * t - me.x, z = p.z + r.vz * t - me.z, d = Math.hypot(x, z) || 1e-3;
    const stand = standOff(r, -x / d, -z / d, space), gap = Math.max(0, d - stand);
    if (d > most + stand - space || gap > Math.max(8, run) * t + 0.3) continue;
    const c = Math.abs(t - base - stepIn(gap)) * 4 + gap * 0.5;
    if (c < cost) { cost = c; best = t; }
  }
  return best;
}

export function riderNear(offers: Offers | undefined, me: V3) {
  if (!offers?.all.size || !ridersMayBeHit()) return false;
  for (const o of offers.all) {
    const r = o.who.ride;
    if (r && meet(me, o.who.position, r, MOVES.haymaker.impact) >= 0 && Math.abs(o.who.position.y - me.y) <= RISE && offers.live(o)) return true;
  }
  return false;
}

export function riderMarks<T extends RiderMark>(offers: Offers, me: V3, heavy: boolean, run: number, out: T[], make: (o: Offered, x: number, y: number, z: number) => T) {
  if (!ridersMayBeHit()) return;
  const base = heavy ? MOVES.haymaker.impact : MOVES.jab.impact;
  for (const o of offers.all) {
    const r = o.who.ride;
    if (!r || !offers.live(o) || offers.busy(o)) continue;
    const p = o.who.position;
    let t = meet(me, p, r, base, STAND, REACH, run);
    if (t < 0 && heavy) t = meet(me, p, r, SHOVE.impact, STAND, REACH, run);
    if (t < 0) continue;
    out.push(make(o, p.x + r.vx * t, p.y, p.z + r.vz * t));
  }
}

export class RiderBlows {
  private plans = new WeakMap<object, Plan>();
  intent!: Intent;
  private ctx: Ctx;
  private G: Ground;
  constructor(ctx: Ctx, G: Ground) { this.ctx = ctx; this.G = G; }

  seen(me: V3, t: RiderMark) {
    const r = rideOf(t);
    return !!r && riderSeen(this.ctx, this.G, me, t, r.frame);
  }

  choose<T extends RiderMark>(o: Intent, marks: readonly T[], heavy: boolean, usual: (marks: readonly T[]) => Choice<T>): Choice<T> {
    this.intent = o;
    const riders = marks.filter((t) => rideOf(t));
    if (!riders.length) return usual(marks);
    const c = usual(marks.filter((t) => !rideOf(t)));
    if (typeof c === 'string' || (c.mark?.foe && !c.mark.foe.timid)) return c;
    const me = o.me;
    let best: T | null = null, score = Infinity, shove = false;
    for (const t of riders) {
      const p = t.offered!.who.position, d = Math.hypot(t.x - me.x, t.z - me.z);
      const angle = (aim: number) => (d < 0.3 ? 0 : Math.min(off(me, t.x, t.z, aim), off(me, p.x, p.z, aim)));
      let turn = angle(o.aim), pushes = false;
      if (heavy && o.steered && d < SHOVE_REACH && off(me, t.x, t.z, o.raw ?? o.aim) > BACKING) {
        pushes = true;
        turn = angle(o.byView ? o.view : o.body);
        if (turn > 1.3) continue;
      } else if (turn > (d < 1.6 ? 1.9 : 1.3)) {
        if (o.steered) continue;
        turn = angle(o.byView ? o.body : o.view);
        if (turn > (o.byView ? 0.8 : 1.3) || (o.byView && d > 2.2)) continue;
        turn += 0.3;
      }
      const s = d + turn * 1.5 - (t.key === o.held ? 1.2 : 0);
      if (s < score && this.seen(me, t)) { score = s; best = t; shove = pushes; }
    }
    if (!best) return c;
    if (c.mark) {
      const k = c.mark, d = Math.hypot(k.x - me.x, k.z - me.z);
      const s = d + (d < 0.3 ? 0 : off(me, k.x, k.z, o.aim)) * 1.5 - (k.key === o.held ? 1.2 : 0) - (k.hostile ? 2.5 : 0);
      if (s <= score) return c;
    }
    this.plans.set(best, { t: 0, shove, held: 0, px: 0, pz: 0, hold: null });
    return { mark: best, aim: o.aim };
  }

  blow(t: RiderMark | null, m: Move) { return t && this.plans.get(t)?.shove ? SHOVE : m; }

  impact(me: V3, t: RiderMark, m: Move, space: number, run: number) {
    const r = rideOf(t)!, p = t.offered!.who.position;
    const k = meet(me, p, r, m.impact, space, REACH + 0.3, run);
    const speed = Math.hypot(r.vx, r.vz);
    if (speed < MOVING) {
      const d = Math.hypot(p.x - me.x, p.z - me.z) || 1e-3, gap = Math.max(0, d - standOff(r, (me.x - p.x) / d, (me.z - p.z) / d, space));
      return m.impact + leadIn(m, gap, stepIn(gap), run);
    }
    if (k < 0) {
      return clamp(((me.x - p.x) * r.vx + (me.z - p.z) * r.vz) / (speed * speed), m.impact * HURRY, m.impact + WAIT);
    }
    return k;
  }

  begin(s: Swing, me: V3) {
    const t = s.mark!, p = t.offered!.who.position, r = rideOf(t)!;
    const plan = this.plans.get(t) ?? { t: 0, shove: false, held: 0, px: 0, pz: 0, hold: null };
    this.plans.set(t, plan);
    plan.px = p.x; plan.pz = p.z; plan.t = s.impact;
    t.x = p.x + r.vx * s.impact; t.y = p.y; t.z = p.z + r.vz * s.impact;
    s.yaw = yawOf(t.x - me.x, t.z - me.z);
    if (plan.shove) s.space = SPACE.shove;
  }

  shove(s: Swing, me: V3, yaw: number, pose: BrawlPose | null) {
    const t = s.mark!, p = t.offered!.who.position, r = rideOf(t)!, plan = this.plans.get(t);
    if (!plan?.shove || !pose) return;
    const theirs = { point: (z: 'head' | 'body', out: V3) => r.point(z === 'head' ? 'head' : 'body', out) } as unknown as BrawlPose;
    const held: Hold & { wide: boolean } = {
      kind: 'shove', grab: s.impact, impact: s.impact, total: s.impact + (s.m.total - s.m.impact), side: 1, went: null,
      me, them: p, myYaw: yaw, theirYaw: r.frame.yaw, mine: pose, theirs, grips: [v3(), v3()], read: false, wide: false,
    };
    plan.hold = held;
    pose.play(hold(shown({ clip: s.m.clip, seconds: plan.hold.total, impact: s.impact, windup: s.impact * 0.4, weight: 0.5 }, s.m, true), plan.hold, true));
  }

  follow(s: Swing, me: V3, dt: number, yaw: number) {
    const t = s.mark!, r = rideOf(t)!, p = t.offered!.who.position, plan = this.plans.get(t);
    const speed = Math.hypot(r.vx, r.vz);
    if (plan?.hold) { plan.hold.myYaw = yaw; plan.hold.theirYaw = r.frame.yaw; }
    if (speed >= MOVING && plan) {
      const d = Math.hypot(p.x - me.x, p.z - me.z) || 1e-3, reach = hitReach(r, (me.x - p.x) / d, (me.z - p.z) / d, s.space);
      const soon = Math.max(dt, 0.03), later = Math.hypot(p.x + r.vx * soon - me.x, p.z + r.vz * soon - me.z);
      const headOn = (r.vx * (me.x - p.x) + r.vz * (me.z - p.z)) / (speed * d) > 0.85;
      if (s.t < s.impact && s.t >= plan.t * HURRY && d <= reach && (later > reach - 0.1 || (headOn && d <= standOff(r, (me.x - p.x) / d, (me.z - p.z) / d, s.space) + 0.15))) s.t = s.impact;
      else if (s.t >= s.impact && d > reach && later < d && plan.held < 0.2) { s.impact += dt; plan.held += dt; }
    }
    const left = Math.max(0, s.impact - s.t);
    t.x = p.x + r.vx * left; t.y = p.y; t.z = p.z + r.vz * left;
    if (left <= 0 && plan && speed >= MOVING) {
      const ex = p.x - plan.px, ez = p.z - plan.pz, e = ex * ex + ez * ez;
      const u = e > 1e-6 ? clamp(((me.x - plan.px) * ex + (me.z - plan.pz) * ez) / e, 0, 1) : 1;
      const x = plan.px + ex * u, z = plan.pz + ez * u;
      if (Math.hypot(p.x - x, p.z - z) < 0.4) { t.x = x; t.z = z; }
    }
    if (plan) { plan.px = p.x; plan.pz = p.z; }
  }

  aim(s: Swing, me: V3, out: V3) {
    const t = s.mark!, r = rideOf(t)!, p = t.offered!.who.position, dy = p.y - me.y;
    const zone = dy > 0.22 ? 'body' : dy < -0.22 ? 'head' : s.m.zone;
    r.point(zone, out);
    out.x += t.x - p.x; out.z += t.z - p.z;
    out.y = clamp(out.y, me.y + 0.95, me.y + 1.85);
    const dx = me.x - out.x, dz = me.z - out.z, d = Math.hypot(dx, dz) || 1;
    out.x += (dx / d) * 0.08; out.z += (dz / d) * 0.08;
  }

  lands(s: Swing, me: V3) {
    if (!ridersMayBeHit()) return false;
    const t = s.mark!, r = rideOf(t)!, p = t.offered!.who.position;
    const d = Math.hypot(t.x - me.x, t.z - me.z) || 1e-3;
    const ok = d < hitReach(r, (me.x - t.x) / d, (me.z - t.z) / d, s.space) && riderSeen(this.ctx, this.G, me, p, r.frame);
    const plan = this.plans.get(t);
    if (plan?.hold) plan.hold.went = ok ? 'landed' : 'missed';
    if (ok) { t.x = p.x; t.y = p.y; t.z = p.z; }
    return ok;
  }

  drive(s: Swing, me: V3, v: V3, dt: number) {
    const t = s.mark!, r = rideOf(t)!, speed = Math.hypot(r.vx, r.vz);
    const dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz) || 1e-3;
    let ux = -dx / d, uz = -dz / d;
    if (speed >= MOVING) {
      const fx = r.vx / speed, fz = r.vz / speed, along = ux * fx + uz * fz;
      if (Math.abs(along) > 0.5) {
        const side = ux * -fz + uz * fx >= 0 ? 1 : -1;
        ux = -fz * side * 0.87 + fx * Math.sign(along) * 0.5; uz = fx * side * 0.87 + fz * Math.sign(along) * 0.5;
      }
    }
    const stand = standOff(r, ux, uz, s.space);
    const ex = t.x + ux * stand - me.x, ez = t.z + uz * stand - me.z, gap = Math.hypot(ex, ez);
    if (gap < 0.03 || s.t >= s.impact || (speed < MOVING && d <= stand)) { v.x = v.z = 0; return; }
    const sp = Math.min(9, lungeSpeed(s.m, gap, s.t, s.impact, dt));
    v.x = (ex / gap) * sp; v.z = (ez / gap) * sp;
  }
}

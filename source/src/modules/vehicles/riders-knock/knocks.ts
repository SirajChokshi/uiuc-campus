import { Quaternion, Vector3 } from 'three/webgpu';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { bodyFor, driverOf, driverRole, heroOf, noteBody, noteWalker, seatDriver, seenPerson, walkerOf, type Person, onFoot } from '../occupant.ts';
import { frameId, riderId, riderMover } from '../riders-shared/mover.ts';
import { isDown, markDown, ownerOf, riderUp, type DownedRider, type RiderOwner, type RiderPunch } from '../riders-shared/punch.ts';
import { steppingOn } from '../twowheel/ridefeel/board.ts';
import type { Car } from '../vehicle.ts';
import { sheltered } from '../wipeout/pane.ts';
import { ridersKept } from '../peaceful-riders/borrow.ts';
import { ridersWatch } from '../peaceful-riders/inside.ts';
import { Body, seatOf } from './body.ts';
import { Frame } from './frame.ts';
import { Ground, Sight } from './ground.ts';
import { MovedFrame } from './moved.ts';
import { planKnock } from './plan.ts';
import { freeFromTraffic, nextLeg, rideAway, type Onward } from './road.ts';

type Phase = 'fall' | 'rise' | 'up' | 'back' | 'lift' | 'swing' | 'seated' | 'pause' | 'leave' | 'swap' | 'gone';
type FrameState = 'held' | 'left' | 'gone';

interface Knocked {
  v: Car;
  body: Body;
  frame: Frame;
  ground: Ground;
  phase: Phase;
  held: FrameState;
  t: number;
  down: DownedRider;
  owner: RiderOwner | null;
  lent: Character | null;
  was: { driver: Car['driver']; kinematic: boolean; unoccupied: boolean; owner: string };
  look: Person;
  spot: { x: number; z: number };
  side: number;
  best: number;
  stall: number;
  walker: Actor | null;
  left: number;
  leg: number;
  decided: boolean;
  lentOut: boolean;
  later: 'remount' | 'abandon' | null;
  lost: number;
  still: number;
  grace: number;
}

const CLEAR_AFTER = 8, CLEAR_FAR = 35, FAR = 220;
const LIFT = 0.6, SEATED = 0.2, SWAP = 0.6;
const PATIENCE = 60, ROBBED = 5, ROBBED_MOST = 15;
const at = new Vector3(), turn = new Quaternion();
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

const players = (ctx: Ctx, v: Car) => {
  const S = ctx.services;
  return v.driver === 'player' || S.vehicles.current === v || S.player?.vehicle === v || (!!v.rider && v.riderMine);
};

export function refuses(ctx: Ctx, v: Car) {
  if (!v?.alive || !v.spec?.two || !ctx.services.characters?.create || !ctx.physics || v.sheltered) return true;
  if (players(ctx, v) || isDown(v) || steppingOn(v)) return true;
  if (ownerOf(v)) return false;
  if (v.driver !== 'ai' || v.unoccupied || sheltered(v) || Math.abs(v.roll) > 1) return true;
  return v.owner !== 'traffic' && v.owner !== 'vehicles';
}

export class Knocks {
  private ctx: Ctx;
  private list: Knocked[] = [];
  private onward: Onward[] = [];
  private sight: Sight;
  private rng: () => number;
  private jumped = false;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.sight = new Sight(ctx); this.rng = ctx.rng('riders-knock');
    ridersWatch((v) => this.list.some((k) => k.v === v && k.held !== 'gone' && (k.phase === 'swing' || k.phase === 'seated')));
    ctx.events.on('vehicle:enter', (e) => {
      for (const k of this.list) if (k.v === e.vehicle && k.held !== 'gone') this.lose(k);
    });
    ctx.events.on('player:teleport', () => { this.jumped = true; });
    ctx.events.on('player:respawn', () => { this.jumped = true; });
  }

  knock(v: Car, punch: RiderPunch) {
    const { ctx } = this, C = ctx.services.characters;
    if (refuses(ctx, v)) return false;
    const owner = ownerOf(v);
    for (const k of this.list) if (k.v === v && k.held !== 'gone') this.lose(k);

    const lent = owner?.body?.(v) ?? null, seen = lent ?? v.rider;
    let look = this.lookOf(v, seen, punch.actor ?? owner?.actor?.(v));
    const [fx, fz] = yawForward(v.yaw);
    const l = v.body?.isValid() && v.chassis ? v.body.linvel() : null;
    const speed = owner && Math.abs(v.speed) < 0.1 ? v.lastSpeed || 0 : v.speed;
    const vx = l ? l.x : fx * speed, vz = l ? l.z : fz * speed;
    const roll = v.roll, pitch = v.pitch;
    const was = { driver: v.driver, kinematic: v.kinematic, unoccupied: v.unoccupied, owner: v.owner };

    seatOf(ctx, v, at, turn);
    if (seen) { seen.object.updateWorldMatrix(true, false); seen.object.getWorldPosition(at); }
    const ground = new Ground(ctx, v.position, v.body), y = ground.floor(v.position.x, v.position.z, v.position.y);
    let dx = punch.dirX, dz = punch.dirZ;
    const me = ctx.services.player.position;
    if (!(Math.hypot(dx, dz) > 1e-3)) { dx = v.position.x - me.x; dz = v.position.z - me.z; }
    if (!(Math.hypot(dx, dz) > 1e-3)) { dx = -fz; dz = fx; }
    const n = Math.hypot(dx, dz);
    dx /= n; dz /= n;
    const avoid = [{ x: me.x, z: me.z, r: ctx.services.player.vehicle ? 1.6 : 0.85 }];
    for (const k of this.list) {
      if (k.phase !== 'gone' && far(k.body.pos, v.position) < 8) avoid.push({ x: k.body.restX, z: k.body.restZ, r: 0.8 });
      if (k.held !== 'gone' && far(k.v.position, v.position) < 8) avoid.push({ x: k.frame.x, z: k.frame.z, r: 0.7 });
    }
    const mover = riderMover(ctx), id = punch.mover ?? owner?.mover?.(v) ?? riderId(v);
    if (mover) {
      mover.refresh();
      if (!mover.get(frameId(v))) mover.of(frameId(v), () => ({ at: v.position, vehicle: v, yaw: v.yaw, tracked: true, ref: v }));
      mover.of(id, () => ({ at: { x: at.x, y, z: at.z }, ref: v, yaw: v.yaw, tracked: true }));
      ground.use(mover, frameId(v), id);
    }
    const plan = planKnock({
      x: at.x, z: at.z, bx: v.position.x, bz: v.position.z, yaw: v.yaw, vx, vz, dx, dz,
      move: punch.move, heavy: punch.heavy, zone: punch.zone, standing: v.model.anim === 'ride_stand',
      lean: Math.abs(roll) > 0.03 ? -Math.sign(roll) : 0, odd: v.id % 2 ? 1 : -1,
    }, {
      free: (x, z, ux, uz, d) => ground.free(x, y, z, ux, uz, d),
      footing: (x, z) => ground.footing(x, y, z),
      avoid,
    });

    const borrowed = !!lent && lent !== v.rider;
    const who = seen && !borrowed ? seen : bodyFor(C, look);
    if (!who) return false;
    if (who === v.rider) v.rider = null;
    look = seenPerson(C, who, look, look.role, true);
    seen?.object.updateWorldMatrix(true, false);

    const body = new Body(ctx, v, who, seen, plan, ground, () => this.sound('body_fall', body.pos, punch.heavy ? 0.8 : 0.6), mover, id);
    const { x, y: y0, z } = v.position, yaw = v.yaw;
    freeFromTraffic(ctx, v);
    v.driver = 'none';
    v.control(0, 0, 0);
    v.setKinematic(true);
    if (!mover) v.place(x, y0, z, yaw, Math.hypot(vx, vz));
    if (v.rider) { v.rider.dispose(); v.rider.object.removeFromParent(); v.rider = null; }
    if (owner) v.unoccupied = true;
    markDown(v, true);
    ground.skip = v.body ?? undefined;
    const moved = mover ? new MovedFrame(mover, v) : null;
    if (moved) moved.rider = id;
    if (borrowed) lent!.object.visible = false;
    look = seatDriver(C, v, look);
    noteBody(who, look);
    who.impact?.({ x: at.x - dx, y: at.y + 1.3, z: at.z - dz }, punch.heavy ? 0.9 : 0.6);

    const frame = new Frame(ctx, v, plan, ground, roll, pitch, () => {
      this.sound('crash_bike', v.position, 0.45, 1.1 + this.rng() * 0.15);
      if (plan.frameTravel > 1.5) this.sound('scrape', v.position, 0.5, 1.1);
    }, moved);
    frame.write();

    const k: Knocked = {
      v, body, frame, ground, phase: 'fall', held: 'held', t: 0, owner, lent: borrowed ? lent : null, was, look,
      spot: { x: 0, z: 0 }, side: 1, best: Infinity, stall: 0, walker: null, left: 0, leg: 0, decided: false, lentOut: false, later: null, lost: 0, still: 0, grace: 0.15,
      down: {
        v, who, pos: body.pos, look, punch, ...(mover ? { mover: id } : {}),
        get yaw() { return body.yaw; },
        set yaw(a: number) { if (Number.isFinite(a)) body.yaw = a; },
        remount: () => this.remount(k),
        abandon: () => this.abandon(k),
        release: () => this.release(k),
        alive: () => k.held !== 'gone' && k.phase !== 'gone' && k.phase !== 'swap' && v.alive,
        hold: (on) => this.hold(k, on),
        stay: () => this.stay(k),
      },
    };
    this.list.push(k);
    return true;
  }

  private lookOf(v: Car, seen: Character | null, actor: Actor | undefined): Person {
    const C = this.ctx.services.characters, role = driverRole(v);
    if (seen && seen === v.rider && v.riderMine) return heroOf(C, this.ctx.config.seed, seen);
    const known = actor ? walkerOf(C, actor, role) : null;
    if (seen?.appearance || (seen && seen === v.rider)) return seenPerson(C, seen, known ?? driverOf(C, v), role);
    if (known) return known;
    if (actor) {
      const near = C.drawn?.().bodies.find((b) => b.object.visible && far(b.object.getWorldPosition(at), actor.position) < 0.6 && b !== this.ctx.services.player.character);
      if (near?.appearance) return seenPerson(C, near, near.appearance, role);
    }
    return driverOf(C, v);
  }

  private sound(name: string, p: { x: number; y: number; z: number }, volume: number, pitch = 1) {
    this.ctx.services.audio?.play(name, { at: { x: p.x, y: p.y + 0.3, z: p.z }, volume, pitch });
  }

  private enter(k: Knocked, phase: Phase) { k.phase = phase; k.t = 0; }

  private hold(k: Knocked, on: boolean) {
    if (k.lentOut === on) return;
    if (on) {
      if (k.phase === 'back' || k.phase === 'lift' || k.phase === 'swing') this.stay(k);
      if (k.phase !== 'up' && k.phase !== 'pause' && k.phase !== 'leave') return;
      k.body.adopt();
      k.lentOut = true;
      k.body.mover?.lend();
      return;
    }
    k.lentOut = false;
    k.body.adopt();
    k.body.show();
    if (k.phase === 'up') k.t = k.lost = k.still = 0;
    const later = k.later;
    k.later = null;
    if (later === 'remount') this.remount(k);
    else if (later === 'abandon') this.abandon(k);
  }

  private stay(k: Knocked) {
    if (k.phase === 'up') { k.decided = false; k.later = null; return true; }
    if (k.phase !== 'back' && k.phase !== 'lift' && k.phase !== 'swing') return false;
    const b = k.body, f = k.frame;
    if (k.phase === 'swing') {
      const [fx, fz] = yawForward(f.yaw);
      b.stepOff(f.x - fz * k.side * 0.55 - fx * k.v.seat.z, f.z + fx * k.side * 0.55 + fz * k.v.seat.z);
    } else b.calm();
    f.drop(b.pos);
    k.decided = false; k.later = null;
    this.enter(k, 'up');
    return true;
  }

  private remount(k: Knocked) {
    if (k.phase !== 'up' || k.decided) return;
    if (k.lentOut) { k.later = 'remount'; return; }
    k.decided = true;
    k.body.adopt();
    if (k.held !== 'held' || k.v.disabled || far(k.body.pos, k.v.position) > 40) { this.giveUp(k, 0.8); return; }
    this.pickSpot(k);
    const b = k.body;
    b.around(k.frame, k.spot.x, k.spot.z);
    b.who.lookAt?.(null);
    b.who.oneShot?.(null);
    k.best = Infinity; k.stall = 0;
    this.enter(k, 'back');
  }

  private pickSpot(k: Knocked) {
    const f = k.frame, [fx, fz] = yawForward(f.yaw), b = k.body;
    const near = (b.pos.x - f.x) * -fz + (b.pos.z - f.z) * fx >= 0 ? 1 : -1;
    const seat = -k.v.seat.z, me = this.ctx.services.player.position;
    let best = Infinity;
    for (const s of [near, -near]) {
      const out = s === f.side ? 1.25 : 0.7;
      let x = f.x - fz * s * out + fx * seat, z = f.z + fx * s * out + fz * seat;
      let open = k.ground.free(f.x, f.y, f.z, -fz * s, fx * s, out + 0.25) >= out + 0.2 && k.ground.footing(x, f.y, z);
      if (b.mover) {
        const q = b.mover.spot(x, f.y, z);
        open = !!q && b.mover.fits(x, f.y, z);
        if (q) { x = q.x; z = q.z; }
      }
      const cost = (open ? 0 : 5) + (s === near ? 0 : 1.2) + (Math.hypot(x - me.x, z - me.z) < 0.7 ? 2 : 0);
      if (cost < best) { best = cost; k.spot.x = x; k.spot.z = z; k.side = s; }
    }
  }

  private abandon(k: Knocked) {
    if (k.phase === 'back' || k.phase === 'lift' || k.phase === 'swing') this.stay(k);
    if (k.decided || k.phase !== 'up') return;
    if (k.lentOut) { k.later = 'abandon'; return; }
    k.decided = true;
    k.body.adopt();
    this.giveUp(k, k.owner ? 1 : 0.15);
  }

  private giveUp(k: Knocked, grace = 0.15) {
    this.leaveFrame(k);
    k.grace = grace;
    k.body.calm();
    this.enter(k, 'pause');
  }

  private leaveFrame(k: Knocked) {
    if (k.held !== 'held') return;
    k.held = 'left'; k.left = 0;
    k.frame.drop(k.body.pos);
    markDown(k.v, false);
  }

  cancel(v: Car) {
    for (const k of this.list) {
      if (k.v !== v) continue;
      if (k.held !== 'gone') {
        const { was } = k;
        k.held = 'gone';
        k.frame.letGo(true, true);
        if (v.alive && !players(this.ctx, v) && !ridersKept(v)) {
          v.roll = v.pitch = v.steer = 0;
          if (k.owner) {
            v.unoccupied = was.unoccupied;
            v.driver = was.driver === 'player' ? 'ai' : was.driver;
            v.setKinematic(was.kinematic);
          } else {
            v.unoccupied = was.unoccupied;
            v.driver = 'none';
            v.setKinematic(false);
            const went = rideAway(this.ctx, v);
            if (!went) { v.driver = was.driver; v.setKinematic(was.kinematic); }
            else if (went !== 'ambient') this.onward.push(went);
          }
        }
      }
      if (k.lent) k.lent.object.visible = true;
      else if (k.owner) { const o = k.owner.body?.(v); if (o) o.object.visible = true; }
      if (k.walker) { k.walker.remove(); k.walker = null; }
      if (k.phase !== 'gone') k.body.dispose();
      k.decided = true; k.lentOut = false; k.later = null;
      this.enter(k, 'gone');
    }
    markDown(v, false);
  }

  private release(k: Knocked) {
    if (k.phase === 'gone') return;
    if (k.lentOut || k.phase === 'up') k.body.adopt();
    k.lentOut = false; k.later = null; k.decided = true;
    this.leaveFrame(k);
    this.free(k);
  }

  private free(k: Knocked) {
    const b = k.body;
    if (k.lent) {
      if (k.lent.object.parent) k.lent.object.visible = true;
      b.handTo(k.lent);
    } else {
      const next = this.twin(k);
      if (next) b.handTo(next);
    }
    b.dispose();
    this.enter(k, 'gone');
  }

  private twin(k: Knocked) {
    const id = k.look.identity, p = k.body.pos;
    let best: Character | null = null, d = 0.8;
    for (const c of this.ctx.services.characters.drawn?.().bodies ?? []) {
      if (c === k.body.who || !c.object.parent || !c.object.visible || c === this.ctx.services.player.character) continue;
      const e = far(c.object.getWorldPosition(at), p);
      if (e >= d || (id && c.appearance?.identity !== id)) continue;
      best = c; d = e;
    }
    return best;
  }

  private lose(k: Knocked) {
    if (k.held === 'gone') return;
    const { v } = k, mine = k.held === 'held';
    k.held = 'gone';
    k.frame.letGo(v.alive && v.driver === 'ai' && mine, true);
    if (k.owner && v.alive && mine) v.unoccupied = k.was.unoccupied;
    else if (!k.owner && v.alive) { v.used = true; v.leftAt = this.ctx.time; }
    if (mine) markDown(v, false);
    k.ground.skip = undefined;
    k.body.mover?.part();
    k.lost = k.still = 0;
    if (k.phase === 'back' || k.phase === 'lift' || k.phase === 'swing' || k.phase === 'seated') {
      const b = k.body;
      b.who.fitRide?.(null);
      b.stepOff(b.pos.x, b.pos.z);
      this.giveUp(k, 0.8);
      b.show();
    }
  }

  private watchFrame(k: Knocked, dt: number) {
    const { v } = k;
    if (!v.alive || players(this.ctx, v) || ridersKept(v)) { this.lose(k); return; }
    if (k.owner) {
      if (k.held === 'left') {
        const lifted = v.driver === 'ai' || !v.kinematic || !!v.rider || isDown(v) || !!this.ctx.services.traffic?.info?.(v) || k.frame.lifted(dt) || k.frame.stray > 0.5;
        if (lifted) { this.lose(k); return; }
      } else if (k.frame.stray > 6) { this.lose(k); return; }
      if (this.ctx.services.traffic?.info?.(v)) freeFromTraffic(this.ctx, v);
      if (v.driver !== 'none') v.driver = 'none';
      if (!v.kinematic) v.setKinematic(true);
      if (k.held === 'held') v.unoccupied = true;
      if (k.lent && k.phase !== 'gone') k.lent.object.visible = false;
      return;
    }
    if (v.driver !== 'none' || k.frame.stray > 1.5 || v.owner !== k.was.owner) { this.lose(k); return; }
    if (!v.kinematic) v.setKinematic(true);
  }

  tick(all: readonly Car[], dt: number) {
    if (!this.list.length && !this.onward.length) { this.jumped = false; return; }
    if (this.jumped) { this.jumped = false; this.afterJump(); }
    if (dt <= 0) {
      for (const k of this.list) if (k.held !== 'gone') { this.watchFrame(k, 0); if ((k.held as FrameState) !== 'gone') k.frame.write(); }
      return;
    }
    for (let i = 0; i < this.list.length; i++) {
      const k = this.list[i];
      if (k.held !== 'gone') this.watchFrame(k, dt);
      if (k.held !== 'gone') {
        if (k.frame.lying) for (const o of all) if (o !== k.v && Math.abs(o.speed) > 0.5 && far(o.position, k.v.position) < 8) k.frame.shove(o);
        k.ground.skip = k.v.body ?? undefined;
        k.frame.step(dt);
        if (k.held === 'left') this.tidyFrame(k, dt);
      }
      if (k.lentOut) continue;
      k.t += dt;
      this.step(k, dt);
    }
    let n = 0;
    for (const k of this.list) if (k.phase !== 'gone' || k.held !== 'gone') this.list[n++] = k;
    this.list.length = n;
    this.tidyOnward(dt);
  }

  private step(k: Knocked, dt: number) {
    const b = k.body, f = k.frame;
    switch (k.phase) {
      case 'fall':
        if (b.rested && b.mover) {
          if (b.room(dt)) { b.rise(); this.enter(k, 'rise'); }
          else { b.show(); b.who.update(dt); }
          return;
        }
        b.descend(dt, k.held === 'held' ? f : null);
        if (b.rested && !b.mover) { b.rise(); this.enter(k, 'rise'); }
        return;
      case 'rise':
        b.ascend(dt);
        if (b.risen) {
          this.enter(k, 'up');
          riderUp(this.ctx, k.down);
        }
        return;
      case 'up':
        {
          const x = k.spot.x, z = k.spot.z;
          b.wait(dt);
          if (k.held === 'gone') {
            k.lost += dt;
            k.still = Math.hypot(b.pos.x - x, b.pos.z - z) > 0.01 ? Math.max(0, k.still - dt) : k.still + dt;
          }
          k.spot.x = b.pos.x; k.spot.z = b.pos.z;
          if (k.t > PATIENCE || k.still > ROBBED || k.lost > ROBBED_MOST) this.remount(k);
        }
        return;
      case 'back': {
        if (f.moving) { this.pickSpot(k); b.around(f, k.spot.x, k.spot.z); k.best = Infinity; }
        const left = b.walk(k.spot.x, k.spot.z, dt, far(b.pos, f.v.position) > 4 ? 3.2 : 2);
        if (left < k.best - 0.05) { k.best = left; k.stall = 0; } else k.stall += dt;
        if (left < 0.15 || (k.stall > 1.2 && far(b.pos, f.v.position) < 1.8)) {
          b.bend(LIFT + 0.25);
          this.enter(k, 'lift');
        } else if (k.stall > 3 || k.t > (k.owner ? 5 : 25)) this.giveUp(k, 0.8);
        return;
      }
      case 'lift': {
        if (k.t > 0.2) f.raise(LIFT);
        const [fx, fz] = yawForward(f.yaw);
        const out = b.mover ? 0.7 : 0.5;
        const x = f.x - fz * k.side * out - fx * k.v.seat.z, z = f.z + fx * k.side * out + fz * k.v.seat.z;
        if (f.over < 0.5 && Math.hypot(x - b.pos.x, z - b.pos.z) > 0.1) b.walk(x, z, dt, 1.4);
        else b.hold(f.over < 0.5 ? f.yaw : yawFromDir(f.x - b.pos.x, f.z - b.pos.z), dt);
        if (f.upright && (Math.hypot(x - b.pos.x, z - b.pos.z) < 0.25 || k.t > 1.8)) {
          if (b.mover && !b.mover.boarding() && k.t < 2.5) { b.walk(f.x - fz * k.side * 0.65, f.z + fx * k.side * 0.65, dt, 1.4); return; }
          b.beginSwing();
          this.sound('bike_mount', f.v.position, 0.6);
          this.enter(k, 'swing');
        }
        return;
      }
      case 'swing':
        if (b.swing(dt)) { b.mover?.board(); this.enter(k, 'seated'); }
        return;
      case 'seated':
        b.swing(dt);
        if (k.t >= SEATED) this.seat(k);
        return;
      case 'pause':
        b.wait(dt);
        if (k.t > k.grace) this.walkOff(k);
        return;
      case 'swap': {
        const a = k.walker!;
        b.trail(a.position.x, a.position.z, dt);
        b.yaw = a.yaw;
        b.show();
        b.who.update(dt);
        const next = this.twin(k);
        if (next || k.t > SWAP || a.state === 'removed') {
          b.handTo(next);
          b.dispose();
          this.enter(k, 'gone');
        }
        return;
      }
      case 'leave':
        this.leaving(k, dt);
        return;
      case 'gone':
        return;
      default: { const never: never = k.phase; void never; }
    }
  }

  private seat(k: Knocked) {
    const { v, body: b, owner } = k;
    if (ridersKept(v)) { this.lose(k); return; }
    b.mover?.remove();
    k.frame.letGo(true);
    if (owner) {
      k.held = 'gone';
      v.unoccupied = k.was.unoccupied;
      v.driver = k.was.driver === 'player' ? 'ai' : k.was.driver;
      v.setKinematic(k.was.kinematic);
      if (k.lent) {
        k.lent.object.visible = true;
        b.handTo(k.lent);
        b.dispose();
      } else if (v.driver === 'ai' && !k.was.unoccupied) {
        if (v.rider) { v.rider.dispose(); v.rider.object.removeFromParent(); v.rider = null; }
        b.sit();
      } else {
        const next = owner.body?.(v);
        b.handTo(next);
        b.dispose();
      }
      markDown(v, false);
      this.enter(k, 'gone');
      return;
    }
    if (v.rider) { v.rider.dispose(); v.rider.object.removeFromParent(); v.rider = null; }
    v.setKinematic(false);
    v.driver = 'none';
    const went = rideAway(this.ctx, v);
    if (!went) {
      v.setKinematic(true);
      b.who.fitRide?.(null);
      const [fx, fz] = yawForward(v.yaw);
      b.stepOff(v.position.x - fz * k.side * 0.6, v.position.z + fx * k.side * 0.6);
      this.giveUp(k, 0.8);
      return;
    }
    if (went !== 'ambient') { this.onward.push(went); v.used = true; v.leftAt = this.ctx.time; }
    b.sit();
    k.held = 'gone';
    markDown(v, false);
    this.enter(k, 'gone');
  }

  private walkOff(k: Knocked) {
    const b = k.body;
    if (k.owner && k.lent) {
      if (k.t < 1.2) return;
      this.free(k);
      return;
    }
    const a = this.ctx.services.pedestrians?.spawnActor?.({ x: b.pos.x, y: b.pos.y, z: b.pos.z }, b.yaw, { ...onFoot(k.look), indoor: false, greet: false });
    noteWalker(this.ctx.services.characters, a, k.look);
    if (a && a.dismiss) {
      b.mover?.remove();
      k.walker = a;
      void a.dismiss({ speed: 1.8 });
      this.enter(k, 'swap');
      return;
    }
    a?.remove();
    this.nextWalk(k);
    this.enter(k, 'leave');
  }

  private nextWalk(k: Knocked) {
    const p = k.body.pos, me = this.ctx.services.player.position;
    const away = Math.atan2(p.z - me.z, p.x - me.x) + (k.leg++ % 2 ? 0.5 : -0.3);
    for (const t of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) {
      const x = Math.cos(away + t), z = Math.sin(away + t);
      if (k.ground.free(p.x, p.y, p.z, x, z, 8) < 8) continue;
      k.spot.x = p.x + x * 8; k.spot.z = p.z + z * 8;
      k.best = Infinity; k.stall = 0;
      return;
    }
    k.spot.x = p.x; k.spot.z = p.z;
  }

  private leaving(k: Knocked, dt: number) {
    const b = k.body, d = far(b.pos, this.ctx.camera.position);
    if (k.t > 3 && d > 15 && !this.sight.sees(b.pos)) { b.dispose(); this.enter(k, 'gone'); return; }
    const left = b.walk(k.spot.x, k.spot.z, dt, 1.7);
    if (left < k.best - 0.05) { k.best = left; k.stall = 0; } else k.stall += dt;
    if (left < 0.5 || k.stall > 1.5) this.nextWalk(k);
  }

  private tidyFrame(k: Knocked, dt: number) {
    k.left += dt;
    if (k.owner || k.left < CLEAR_AFTER) return;
    const p = k.v.position, d = far(p, this.ctx.camera.position);
    if (d < CLEAR_FAR || (d < FAR && this.sight.sees(p))) return;
    this.clear(k);
  }

  private clear(k: Knocked) {
    k.frame.letGo(false);
    k.held = 'gone';
    markDown(k.v, false);
    if (!ridersKept(k.v)) this.ctx.services.vehicles.remove(k.v);
  }

  private afterJump() {
    const me = this.ctx.services.player.position;
    this.sight.forget();
    for (const k of this.list) {
      if (k.owner) continue;
      const bodyFar = k.phase === 'gone' || far(k.body.pos, me) > 60;
      const frameFar = k.held === 'gone' || far(k.v.position, me) > 60;
      if (!bodyFar || !frameFar) continue;
      if (k.phase !== 'gone') {
        if (k.walker) k.walker.remove();
        k.body.dispose();
        this.enter(k, 'gone');
      }
      if (k.held !== 'gone') { if (k.v.alive) this.clear(k); else k.held = 'gone'; }
    }
    for (let i = this.onward.length - 1; i >= 0; i--) {
      const v = this.onward[i].v;
      if (far(v.position, me) <= 60) continue;
      if (v.alive && v.driver === 'ai' && !ridersKept(v)) this.ctx.services.vehicles.remove(v);
      this.onward.splice(i, 1);
    }
  }

  private tidyOnward(dt: number) {
    const S = this.ctx.services;
    for (let i = this.onward.length - 1; i >= 0; i--) {
      const o = this.onward[i], v = o.v;
      o.t += dt;
      if (!v.alive || v.driver !== 'ai' || ridersKept(v) || !S.traffic?.info?.(v) || S.traffic.driver?.(v)) { this.onward.splice(i, 1); continue; }
      const d = far(v.position, this.ctx.camera.position);
      if (o.t > 3 && d > 50 && (d > FAR || !this.sight.sees(v.position))) {
        this.onward.splice(i, 1);
        S.vehicles.remove(v);
        continue;
      }
      if (S.traffic.density > 0 && S.traffic.adopt?.(v)) { this.onward.splice(i, 1); continue; }
      const wait = S.traffic.info(v)?.waiting;
      o.still = Math.abs(v.speed) < 0.2 && (wait === 'blocked' || wait === 'ped') ? o.still + dt : 0;
      if ((o.over || o.still > 4) && !nextLeg(this.ctx, o)) { o.over = false; o.still = 0; }
    }
  }
}

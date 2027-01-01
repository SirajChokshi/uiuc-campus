import { theftAllowed } from '../peaceful-entry/keys.ts';
import { breach, throughBreach } from '../entry-cover/breach.ts';
import { keepWay, keptWay } from '../carin/state.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import { noteTaken } from '../../../core/peaceful-saves/carry.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SoundHandle } from '../../audio/api.ts';
import type { Anim } from '../../characters/api.ts';
import { dropLock, forceLock } from '../../characters/animcarin/force.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type {} from '../../pedestrians/njack/witness.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { PlayerService } from '../../player/api.ts';
import { pathLength, roundCar, rounded, type P2 } from '../../player/interact/climb.ts';
import type { Vehicle, VehicleKind } from '../api.ts';
import { Forcing } from '../entry-lock/show.ts';
import { wayThrough } from '../entry-lock/wear.ts';
import { clamp, ease } from '../roadlife/rules.ts';
import { frame, spot, upness } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

const LOCKED = 0.6, ARMED = 0.45;
const TUG = 0.45, GIVES = 1.45;
const ALARM = 12, LINGER = 5;
const LANDING = 1.5;
const SEEN = 14, HEARD = 22, PATROL = 35;
const CALLS = 0.35, CALLS_LOUD = 0.6, CALL = 4, QUIET = 45;
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;

const CIVILIAN = new Set<VehicleKind>(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi']);

export type Lock = 'open' | 'locked' | 'armed';

function roll(id: string, salt: number) {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const lockOf = (id: string): Lock => (roll(id, 1) >= LOCKED ? 'open' : roll(id, 2) < ARMED ? 'armed' : 'locked');

interface Footing { floorAt(x: number, top: number, z: number, depth: number): { y: number } | null; free(x: number, y: number, z: number): boolean }
type Thief = PlayerService & { sidestep?(p: V3): void; body?: Footing; comeDown?(v: Vehicle, go: () => void): boolean };

interface Job {
  v: Car; from: V3; stage: 'land' | 'walk' | 'work'; t: number; age: number;
  path: V3[]; len: number; time: number; face: number; side: number;
  carried: boolean;
  handle?: V3;
  forcing?: Forcing | null;
}
interface Alarm { v: Car; until: number; loop: SoundHandle | null; inside: boolean }

export class BreakIns {
  private ctx: Ctx;
  private kept: (v: Car) => boolean;
  private enter: (v: Car) => void;
  private rng: () => number;
  private locks = new WeakMap<Car, Lock>();
  private job: Job | null = null;
  private alarm: Alarm | null = null;
  private call: { at: number; who: Ped; x: number; z: number } | null = null;
  private calledAt = -Infinity;

  constructor(ctx: Ctx, kept: (v: Car) => boolean, enter: (v: Car) => void) {
    this.ctx = ctx; this.kept = kept; this.enter = enter;
    this.rng = ctx.rng('breakin');
  }

  private get P() { return this.ctx.services.player as Thief; }
  private sound(name: string, volume: number, pitch = 1) { this.ctx.services.audio?.play(name, { volume, pitch }); }

  private lock(v: Car): Lock | undefined {
    let l = this.locks.get(v);
    if (l === undefined && v.spot && v.owner === 'vehicles' && !v.spec.two) {
      l = CIVILIAN.has(v.kind) && v.spec.l < 7 && !/\b(cart|plow)\b/i.test(v.name ?? '') && v.doors.list.length ? lockOf(v.spot) : 'open';
      this.locks.set(v, l);
    }
    return l;
  }
  private locked(v: Car) {
    const l = this.lock(v);
    return !!l && l !== 'open' && v.owner === 'vehicles' && v.driver === 'none' && !v.disabled && Math.abs(v.speed) < 1 && upness(v) > 0.9
      && !!this.P?.perform && !!this.P.asKeyed && !this.ctx.services.activities?.active && !this.kept(v) && !breach(this.ctx, v);
  }

  owned(v: Car) { return !theftAllowed() || this.lock(v) === undefined && v.owner !== 'traffic'; }

  label(v: Car) {
    if (!theftAllowed()) return null;
    if (this.job) return 'Stop breaking in';
    return this.locked(v) ? `Break into ${v.name}` : null;
  }

  board(v: Car) {
    if (!theftAllowed()) return false;
    if (this.job) { if (!this.job.forcing?.given) this.stop(); return true; }
    breach(this.ctx, v, true);
    if (!this.locked(v)) return throughBreach(this.ctx, v, (this.locks.get(v) ?? 'open') !== 'open');
    if (this.P.comeDown?.(v, () => { keepWay(v, null); if (v.alive && !v.disabled) this.enter(v); })) return true;
    const j: Job = (this.job = { v, from: { x: v.position.x, y: v.position.y, z: v.position.z }, stage: 'land', t: 0, age: 0, path: [], len: 0, time: 0, face: 0, side: -1, carried: this.steering() });
    this.begin(j);
    return true;
  }

  private steering() { const i = this.ctx.input; return Math.hypot(i.axis('back', 'forward'), i.axis('left', 'right')) > 0.3; }
  private act(face?: number) { void this.P.perform!('idle', 30, { hold: true, face }); return this.P.performing === 'idle'; }

  private begin(j: Job) {
    if (coverTheftOff()) { this.stop(); return; }
    const P = this.P;
    if (P.grounded === false) return;
    j.forcing = Forcing.plan(this.ctx, j);
    if (!this.act()) return;
    this.plan(j);
    if (j.len < 0.2) { this.work(j); return; }
    j.stage = 'walk'; j.t = 0;
    j.time = clamp(0.12 + j.len / 6.5, 0.22, 1.4);
  }

  private plan(j: Job) {
    if (j.forcing) return;
    j.handle = undefined;
    const { v } = j, P = this.P, p = { x: P.position.x, y: P.position.y, z: P.position.z }, body = P.body;
    const [lx, lz] = frame(v, p.x, p.z), hw = v.spec.w / 2, hl = v.spec.l / 2;
    const own = v.seat.x > 0.2 ? 1 : -1, first = keptWay(v)?.across ? -own : own;
    const world = (q: P2, y = p.y) => ({ ...spot(v, q.x, 0, q.z), y });
    if (body && P.sidestep) for (const s of [first, -first]) {
      const d = v.doors.near(s * 0.4, v.seat.z);
      if (!d || (d.side === 'right') !== s > 0) continue;
      const out = Math.max(Math.abs(d.handle.x), hw - 0.1);
      for (const gap of [0.5, 0.4, 0.65]) {
        const to = { x: s * (out + gap), z: d.handle.z + 0.05 }, w = world(to);
        const f = body.floorAt(w.x, p.y + 0.6, w.z, 1.3);
        if (!f || !body.free(w.x, f.y, w.z)) continue;
        const clear = (r: P2[]) => r.every((q, i) => !i || this.open(world(r[i - 1]), world(q)));
        const route = roundCar({ x: lx, z: lz }, to, hw, hl).find(clear);
        if (!route || pathLength(route) > 12) break;
        const bend = route.length > 2 ? rounded(route) : route, way = bend !== route && clear(bend) ? bend : route;
        j.path = way.map((q) => world(q)); j.path[0] = p; j.path[j.path.length - 1].y = f.y;
        j.len = pathLength(j.path); j.side = s;
        if (keptWay(v)) keepWay(v, { side: s, across: s !== own });
        const h = (j.handle = world(d.handle, v.position.y + d.handle.y));
        j.face = yawFromDir(h.x - w.x, h.z - w.z);
        return;
      }
    }
    const near = world({ x: clamp(lx, -hw * 0.8, hw * 0.8), z: clamp(lz, -hl * 0.8, hl * 0.8) });
    j.path = [p]; j.len = 0; j.side = lx > 0 ? 1 : -1; j.face = yawFromDir(near.x - p.x, near.z - p.z);
    const ex = clamp(lx, -hw, hw), ez = clamp(lz, -hl, hl), d = Math.hypot(lx - ex, lz - ez);
    if (!body || !P.sidestep || d < 0.7) return;
    const w = world({ x: ex + ((lx - ex) / d) * 0.5, z: ez + ((lz - ez) / d) * 0.5 }), f = body.floorAt(w.x, p.y + 0.6, w.z, 1.3);
    if (f && body.free(w.x, f.y, w.z) && this.open(p, w)) { w.y = f.y; j.path = [p, w]; j.len = d - 0.5; }
  }

  private open(a: V3, b: V3) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const dir = { x: dx / d, y: 0, z: dz / d };
    return !this.ctx.physics.raycast({ x: a.x, y: a.y + 1, z: a.z }, dir, d, SOLID) && !this.ctx.physics.raycast({ x: a.x, y: a.y + 0.5, z: a.z }, dir, d, SOLID);
  }

  private work(j: Job) {
    j.stage = 'work'; j.t = 0;
    this.act(j.face);
    j.forcing?.begin();
    if (j.handle) { this.P.character.play('idle'); return; }
    const C = this.ctx.services.characters, reach = 'reach' as Anim;
    if (C?.clipInfo?.(reach)) this.P.character.oneShot?.(reach, { seconds: TUG + 0.1, upper: false });
    else this.P.character.play('interact');
  }

  private stop() {
    const j = this.job;
    if (!j) return;
    this.job = null; dropLock(); j.forcing?.drop(); keepWay(j.v, null);
    if (j.stage !== 'land' && this.P.performing === 'idle') { this.P.character.oneShot?.(null); void this.P.perform!('idle', 0); }
  }

  update(dt: number) {
    if (this.job && inTransit(this.ctx)) this.stop();
    if (this.job) this.step(this.job, dt);
    if (this.alarm) this.ring(this.alarm);
    if (this.call && this.ctx.time >= this.call.at) {
      const { who, x, z } = this.call;
      this.call = null;
      if (who.state !== 'hit' && who.state !== 'down') this.ctx.services.police?.report('carjack', x, z);
    }
  }

  private step(j: Job, dt: number) {
    if (coverTheftOff()) { this.stop(); return; }
    const { v } = j, P = this.P, steer = this.steering();
    j.t += dt; j.age += dt;
    if (!steer) j.carried = false;
    const moved = Math.hypot(v.position.x - j.from.x, v.position.z - j.from.z) > 0.5;
    const held = v.alive && !moved && P.mode === 'foot' && !P.dead && (j.stage === 'land' || P.performing === 'idle');
    const through = held ? wayThrough(this.ctx, j) : null;
    if (through) { this.stop(); this.locks.set(v, 'open'); noteTaken(v); keepWay(v, through); P.asKeyed!(() => this.enter(v)); return; }
    if (!v.alive || moved || P.mode !== 'foot' || P.dead || !this.locked(v) || (j.stage !== 'land' && P.performing !== 'idle')) { this.stop(); return; }
    if (j.age > 0.2 && !j.forcing?.given && ((steer && !j.carried) || this.ctx.input.pressed('jump'))) { this.stop(); return; }
    if (j.stage === 'land') {
      this.begin(j);
      if (j.stage === 'land' && j.t > LANDING) this.stop();
    } else if (j.stage === 'walk') this.walk(j, dt);
    else this.toil(j, dt);
  }

  private walk(j: Job, dt: number) {
    const P = this.P, u = Math.min(1, j.t / j.time);
    let left = (0.5 * u + 0.5 * ease(u)) * j.len, i = 1;
    const seg = (k: number) => Math.hypot(j.path[k].x - j.path[k - 1].x, j.path[k].z - j.path[k - 1].z);
    while (i < j.path.length - 1 && left > seg(i)) left -= seg(i++);
    const a = j.path[i - 1], b = j.path[i], k = clamp(left / (seg(i) || 1), 0, 1);
    const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, y = P.body!.floorAt(x, P.position.y + 0.4, z, 0.9)?.y ?? P.position.y;
    P.sidestep!({ x, y, z });
    const pace = j.len / j.time;
    const aim = j.time - j.t < 0.15 || j.len < 0.8 ? j.face : yawFromDir(b.x - a.x, b.z - a.z);
    (P as { yaw: number }).yaw = wrapAngle(P.yaw + clamp(wrapAngle(aim - P.yaw), -14 * dt, 14 * dt));
    P.character.play(pace > 5.8 ? 'sprint' : pace > 2.4 ? 'run' : 'walk', Math.max(1.3, pace));
    if (u >= 1) this.work(j);
  }

  private toil(j: Job, dt: number) {
    const { v, side } = j, P = this.P, at = (s: number) => j.t >= s && j.t - dt < s;
    if (j.forcing) {
      if (!j.forcing.step(dt, () => this.noticed(j))) return;
      j.forcing.handOver();
      this.locks.set(v, 'open'); noteTaken(v);
      this.job = null;
      void P.perform!('idle', 0);
      P.asKeyed!(() => this.enter(v));
      return;
    }
    if (at(0.15)) { this.sound('door_locked', 1); v.rollV += side * 0.12; this.ctx.input.rumble?.(0.2, 90); }
    if (j.handle) forceLock(j.handle, j.side * Math.cos(v.yaw), -j.side * Math.sin(v.yaw), j.t, TUG, GIVES);
    if (at(TUG)) { if (!j.handle) P.character.play('interact'); this.sound('scrape', 0.35, 1.3); }
    if (at(0.7)) this.noticed(j);
    if (at(0.95)) { this.sound('handbrake', 0.6, 1.4); v.rollV += side * 0.08; }
    if (at(GIVES)) {
      this.sound('unlock', 1.4, 0.8); this.sound('gear_shift', 1, 0.9);
      v.rollV += side * 0.25; this.ctx.input.rumble?.(0.35, 120);
      this.locks.set(v, 'open'); noteTaken(v);
      this.job = null; dropLock();
      P.character.oneShot?.(null);
      void P.perform!('idle', 0);
      P.asKeyed!(() => this.enter(v));
    }
  }

  private noticed(j: Job) {
    if (coverTheftOff()) return;
    const { v } = j, S = this.ctx.services, loud = this.lock(v) === 'armed', now = this.ctx.time;
    const p = { x: this.P.position.x, y: this.P.position.y, z: this.P.position.z };
    if (loud) this.trip(v);
    const sees = (q: V3, r: number) => {
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      return d < r && Math.abs(q.y - p.y) < 4 && (d < 1 || !this.ctx.physics.raycast({ x: p.x, y: p.y + 1.5, z: p.z }, { x: dx / d, y: 0, z: dz / d }, d, GROUP.static));
    };
    const cops = S.police, reach = loud ? HEARD : SEEN;
    const caught = !!cops && !cops.suspended && ((cops.officers ?? []).some((o) => o.state !== 'down' && sees(o.position, PATROL))
      || (S.vehicles?.near(p.x, p.z, PATROL) ?? []).some((q) => q.kind === 'police' && q.driver === 'ai' && sees(q.position, PATROL)));
    if (caught) cops!.report('carjack', p.x, p.z);
    const far = (q: Ped) => Math.hypot(q.position.x - p.x, q.position.z - p.z);
    const seen = (S.pedestrians?.near(p.x, p.z, reach) ?? []).filter((q) => q.state !== 'npc' && sees(q.position, reach)).sort((a, b) => far(a) - far(b));
    if (!seen.length) return;
    const call = !!cops && !caught && !cops.suspended && !cops.level && !this.call && now - this.calledAt > QUIET && this.rng() < (loud ? CALLS_LOUD : CALLS);
    const e = { at: p, seen, loud, call, caller: null as Ped | null };
    this.ctx.events.emit('vehicle:breakin', e);
    if (e.caller) { this.calledAt = now; this.call = { at: now + CALL, who: e.caller, x: p.x, z: p.z }; }
  }

  private trip(v: Car) {
    if (coverTheftOff()) return;
    this.hush();
    this.alarm = { v, until: this.ctx.time + ALARM, loop: this.ctx.services.audio?.loop('car_alarm', { at: v.position, volume: 0.6 }) ?? null, inside: false };
    v.indicator = 'hazard';
  }
  private ring(a: Alarm) {
    const { v } = a, now = this.ctx.time;
    if (!v.alive || v.disabled || now > a.until || v.driver === 'ai') { this.hush(); return; }
    if (v.driver === 'player' && !a.inside) { a.inside = true; a.until = Math.min(a.until, now + LINGER); }
    if (!v.indicator) v.indicator = 'hazard';
    a.loop?.setPosition(v.position);
    if (v.driver === 'none') v.lights = (now * 1.5) % 1 < 0.5;
  }
  private hush() {
    const a = this.alarm;
    if (!a) return;
    this.alarm = null;
    a.loop?.stop();
    if (a.v.indicator === 'hazard') a.v.indicator = null;
    if (a.v.driver === 'none') a.v.lights = false;
  }
}

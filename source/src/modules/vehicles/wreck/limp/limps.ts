import type { Ctx } from '../../../../core/types.ts';
import { STEP } from '../../../../core/physics.ts';
import { engineShare } from '../../bugdrive/engine.ts';
import type { Chassis, Controls } from '../../chassis.ts';
import type { DentBook, Dents } from '../../dents.ts';
import { briskGrip, clamp, cornerGrip, driveTune, maxTurn, ramp, type DriveTune } from '../../drive/tune.ts';
import { CRITICAL } from '../../roadlife/rules.ts';
import { halfTrack } from '../../specs.ts';
import type { Car } from '../../vehicle.ts';
import { CORNERS, damageReport, type Blow } from '../api.ts';
import { SLOT, type Drawn, type Stage, type Wreck } from '../state.ts';
import { chaseOf, followChases, handled, LAST_SLIDE, type Chase } from './chase.ts';
import { Feel } from './feel.ts';
import { feelFor, heavyEngineReach, heavyFrame, heavyHit, heavyOf, heavyPack, heavyPose } from './heavy.ts';
import type { Limping } from './hook.ts';
import { coarseWheels, packCorner, SAG } from './pack.ts';
import { bendFromZones, bendOf, bursts, engineFelt, engineReach, gather, heft, hubX, hubZ, reach, strength } from './rules.ts';
import { Sparks } from './sparks.ts';

interface Host { view?: { dents?: DentBook }; life?: { lives?: { get(v: Car): { rules?: { scale?: number } | null } | undefined } } }
interface Mult { accel?: number; grip?: number; brake?: number; top?: number }
type Worn = Chassis & { wear?: unknown; fit?: Mult | null };

export const exempt = (ctx: Ctx, v: Car) => v.owner === 'activities' || !!ctx.services.activities?.active;
const NONE = [0, 0, 0, 0];

class Limp {
  readonly w: Wreck;
  readonly feel: Feel;
  readonly tune: DriveTune;
  readonly burst = new Float32Array(4);
  readonly bend = new Float32Array(4);
  readonly flat = new Float32Array(4);
  readonly seen = new Float32Array(8);
  carried = 0; total = 0;
  blown = false;
  restored = false; fresh = false;
  felt = false;
  chased = false;
  brought: Feel | null = null; of: Chase | null = null; had = false;
  key = NaN; rev = -1; mode = -1;
  heard = 0;
  readonly fit = { accel: 1, grip: 1, brake: 1, top: 1 };
  base: Mult | null = null;
  p = 0; r = 0; h = 0;
  clock = 0;
  readonly ctl: Controls = { throttle: 0, steer: 0, brake: 0, handbrake: false, boost: false };

  constructor(w: Wreck) { this.w = w; this.feel = feelFor(w.car); this.tune = driveTune(w.car.spec); }
}

export class Limps implements Limping {
  any = false;
  grip = 1; health = 1;
  private stage: Stage;
  private live = new Set<Limp>();
  private sparks = new Sparks();
  private dt = 0;
  private now: Limp | null = null;
  private out = { x: 0, y: 0, z: 0 };
  private off: () => void;
  private unfollow: () => void;
  private spun = new WeakMap<object, number>();

  constructor(stage: Stage) {
    this.stage = stage;
    this.off = stage.ctx.events.on('vehicle:part', (e) => {
      if (!e.part.startsWith('tyre:')) return;
      const book = this.host?.view?.dents, w = book?.peek ? book.peek(e.vehicle)?.wreck : (damageReport(e.vehicle) as Wreck | null);
      if (w) this.of(w);
    });
    this.unfollow = followChases(stage.ctx, (v) => this.bring(v as Car), (v) => { this.spun.set(v, stage.ctx.time ?? 0); });
  }

  private bring(v: Car) {
    if (!v.spec || v.spec.two || !(v.health > 0)) return;
    const L = this.find(v), k = chaseOf(this.stage.ctx, v);
    if (!L || !k) return;
    this.watch(L);
    const F = (L.brought ??= new Feel(v.id)), w = L.w;
    L.of = k;
    if (exempt(this.stage.ctx, v)) { L.had = F.set(NONE, outside(L), 0, 0); return; }
    const eh = v.health < 99.5 ? this.engine(v, v.health) : 100;
    L.had = F.set(w.wheels, w.tyres, engineFelt(eh), eh < CRITICAL ? 0 : 0.6 * ramp(eh, 38, CRITICAL), 1 - 0.5 * heft(v.spec));
  }

  close() { this.off(); this.unfollow(); for (const L of this.live) this.drop(L); this.sparks.clear(); }

  private get host() { return this.stage.ctx.services.vehicles as unknown as Host | undefined; }

  private record(v: Car): Wreck | null {
    const book = this.host?.view?.dents;
    if (!book) return damageReport(v) as Wreck | null;
    const d: Dents | null | undefined = book.get(v) ?? book.peek?.(v);
    if (!d) return null;
    return d.wreck ?? (v.health < 99.5 ? (damageReport(v) as Wreck | null) : null);
  }

  of(w: Wreck, infer = true): Limp {
    let L = w.own.limp as Limp | undefined;
    if (!L) {
      w.own.limp = L = new Limp(w);
      this.live.add(L); this.any = true;

      if (w.wheels.some((x) => x > 0)) L.restored = L.fresh = true;
      else if (infer && !w.own.restoring && !w.blows.length) this.infer(L);
    }
    if (w.own.restoring) { L.restored = true; L.fresh = true; }
    return L;
  }

  private watch(L: Limp) {
    const w = L.w;
    if (L.restored && !w.own.restoring) for (let i = 0; i < 4; i++) if (L.burst[i] > 0 && !(w.tyres[i] > 0)) L.burst[i] = 0;
    if (L.blown || L.restored || w.own.restoring) return;
    for (let i = 0; i < 8; i++) if (w.zones[i] !== L.seen[i]) { w.wheels.fill(0); this.infer(L); L.rev = -1; return; }
  }

  private infer(L: Limp) {
    const w = L.w, k = heavyOf(L) ? 0.9 : 1 - 0.4 * heft(w.car.spec);
    for (let i = 0; i < 4; i++) w.wheels[i] = Math.max(w.wheels[i], bendFromZones(w.zones, i, w.car.health) * k);
    L.seen.set(w.zones);
  }

  blow(w: Wreck, b: Blow) {
    const v = w.car, s = v.spec;
    if (!s.axles) return;
    const L = this.of(w, false), mine = v.driver === 'player' || (!!w.own.restoring && v.owner === 'garage');
    L.blown = true;
    const rules = this.host?.life?.lives?.get(v)?.rules;
    if (rules?.scale === 0) return;
    const weight = Math.max(b.cost, 4 * b.amount);
    L.total += weight; L.carried += weight * (heavyOf(L) ? heavyEngineReach(v, b) : engineReach(s, b));
    const hunt = chaseOf(this.stage.ctx, v);
    const a = strength(b) * (hunt ? 0.8 : 1);
    const most = hunt ? 0 : mine ? (exempt(this.stage.ctx, v) ? 0 : 1) : 2;
    const H = heavyOf(L);
    if (H && !hunt) return heavyHit(L, H, b, mine, most, this.stage);
    let burst = 0;
    for (let i = 0; i < 4; i++) if (L.burst[i] > 0) burst++;
    for (let i = 0; i < 4; i++) {
      const share = reach(s, b, i);
      if (share <= 0.05) continue;
      const had = w.wheels[i];
      w.wheels[i] = gather(had, bendOf(a * share, s));
      if (hunt) w.wheels[i] = Math.max(had, Math.min(0.5, w.wheels[i]));
      if (burst < most && w.tyres[i] < 1 && bursts(s, a, share, had, mine)) {
        burst++; w.tyres[i] = L.burst[i] = 1; w.rev++;
        if (!w.own.restoring) this.stage.tell(v, `tyre:${CORNERS[i]}`, 'broken');
      }
    }
  }

  worn(w: Wreck, k: number) {
    if (!w.car.spec.axles) return;
    const L = this.of(w, false);
    if (k < 1) {
      for (let i = 0; i < 4; i++) {
        w.wheels[i] *= k;
        if (L.burst[i] > 0) { L.burst[i] *= k; w.tyres[i] = L.burst[i] < 0.5 ? (L.burst[i] = 0) : L.burst[i]; }
      }
      L.seen.set(w.zones);
    } else if (!L.restored) this.infer(L);
  }

  mend(w: Wreck) { const L = w.own.limp as Limp | undefined; if (L) this.drop(L); }

  private drop(L: Limp) {
    this.unpose(L); this.sparks.drop(L); this.live.delete(L);
    const c = L.w.car.chassis as Worn | null | undefined;
    if (c) this.unfit(L, c);
    if (this.now === L) this.now = null;
    this.any = this.live.size > 0;
  }

  engine(v: Car, plain: number) {
    const w = this.host?.view?.dents?.peek?.(v)?.wreck ?? (this.host?.view?.dents ? null : (damageReport(v) as Wreck | null));
    if (!w) return plain;
    const L = w.own.limp as Limp | undefined, h = v.health, near = ramp(h, 22, 12);
    const share = L && L.total > 0 ? L.carried / L.total : engineShare(w.zones);
    let harm = (100 - h) * (share + (1 - share) * near);
    if (w.engine > 0) harm = Math.max(harm * near, (harm + clamp(w.engine * 100, harm * 0.6, Math.min(100, harm * 1.4 + 5))) / 2);
    return clamp(100 - harm, 1, 100);
  }

  private sync(L: Limp, mine: boolean) {
    const w = L.w, v = w.car, ctx = this.stage.ctx;
    this.watch(L);
    const hunt = chaseOf(ctx, v);
    if (!mine) L.feel.settle(true);
    else if (L.chased && !hunt) L.feel.glide();
    L.chased = !!hunt;
    if (hunt && mine) {
      const held = handled(hunt) || (!!hunt.down && (ctx.time ?? 0) - (this.spun.get(v) ?? -99) < LAST_SLIDE);
      L.feel.glide(held);
      if (held) { L.mode = -1; return (L.felt = L.feel.fading); }
    } else if (hunt && handled(hunt)) { L.mode = -1; return (L.felt = false); }
    const free = mine && !hunt && exempt(ctx, v), mode = (mine ? 1 : 0) + (free ? 2 : 0) + (hunt ? 4 : 0);
    let key = v.health * 1000 + w.engine + (hunt?.pace ?? 0) * 77;
    for (let i = 0; i < 4; i++) key += (w.wheels[i] * 7 + w.tyres[i] * 13) * (i + 1.37);
    if (L.rev === w.rev && L.key === key && L.mode === mode) return L.felt;
    L.rev = w.rev; L.key = key; L.mode = mode;
    if (free) return (L.felt = L.feel.set(NONE, outside(L), 0, 0));
    let e = 0, ill = 0;
    if (v.health > 0 && v.health < 99.5) {
      const eh = this.engine(v, v.health);
      e = engineFelt(eh);
      if (mine) ill = eh < CRITICAL ? 0 : 0.6 * ramp(eh, 38, CRITICAL);
      else ill = ramp(eh, 36, 5);
    }
    if (hunt) {
      const lost = clamp(1 - (hunt.pace ?? 1), 0, 0.5) * (mine ? 1 : 0.4);
      const bent = L.feel.set(w.wheels, w.tyres, 0, Math.min(ill, 0.3), 0.5 - 0.25 * heft(v.spec));
      const paced = L.feel.pace(1 - lost, 1 - 1.25 * lost);
      if (mine && L.had && L.of === hunt) { L.feel.worse(L.brought!); return (L.felt = true); }
      return (L.felt = paced || bent);
    }
    const H = heavyOf(L);
    if (H) return (L.felt = H.reckon(w.wheels, w.tyres, e, ill));
    return (L.felt = L.feel.set(w.wheels, w.tyres, e, ill, 1 - 0.5 * heft(v.spec)));
  }

  private find(v: Car): Limp | null {
    if (v.spec.two) return null;
    const book = this.host?.view?.dents;
    const d = book?.peek ? book.peek(v) : undefined;
    if (book?.peek) {
      if (!d) { if (v.health >= 80) return null; }
      else if (!d.wreck && v.health >= 80) return null;
    } else if (!this.any && v.health >= 80) return null;
    const w = this.record(v);
    return w && w.car.spec.axles ? this.of(w) : null;
  }

  owns(v: Car) { return !v.spec.two && v.health > 0 && (!exempt(this.stage.ctx, v) || !!chaseOf(this.stage.ctx, v)) && !!this.find(v); }

  private unfit(L: Limp, c: Worn) {
    if (c.wear === L.feel) c.wear = undefined;
    if (c.fit === L.fit) c.fit = L.base;
  }

  feel(_ctx: Ctx, v: Car, c: Chassis) {
    if (!this.any && v.health >= 80) return undefined;
    const L = this.find(v);
    if (!L) return undefined;
    const felt = this.sync(L, true);
    if (!felt && !L.feel.fading) { this.unfit(L, c); L.feel.rest(); return undefined; }
    const sp = c.speed, k = v.ctl, braking = sp > 1 && !k.handbrake ? clamp(Math.max(-k.throttle, k.brake), 0, 1) : 0;
    const t = c.arcade?.t ?? L.tune, hs = Math.max(sp, 4);
    const most = maxTurn(t, hs, cornerGrip(t, v.spec.grip, hs) * briskGrip(t, hs)) * hs;
    const F = L.feel, X = c as Worn;
    F.step(STEP, sp, k.throttle, braking, most);
    if (!L.chased) F.settle();
    if (X.fit !== L.fit) L.base = X.fit ?? null;
    const B = L.base, M = L.fit;
    M.accel = B?.accel ?? 1; M.grip = B?.grip ?? 1; M.brake = (B?.brake ?? 1) * F.brake; M.top = (B?.top ?? 1) * F.top;
    X.fit = M;
    return F;
  }

  before(v: Car, c: Chassis, dt: number, k: Controls, grip: number, health: number) {
    this.grip = grip; this.health = health; this.now = null;
    if (!this.any && v.health >= 80) return k;
    if (v.driver === 'player') {
      const L = this.host?.view?.dents?.peek?.(v)?.wreck?.own.limp as Limp | undefined;
      if (L && (c as Worn).wear === L.feel) this.now = L;
      return k;
    }
    const L = this.find(v);
    if (!L) return k;
    if (v.health > 0) this.health = 1;
    if (!this.sync(L, false)) {
      if (L.chased) this.health = health;
      return k;
    }
    const F = L.feel, sp = c.speed, s = v.spec, o = L.ctl;
    const braking = sp > 1 ? clamp(Math.max(-k.throttle, k.brake), 0, 1) : 0;
    F.step(dt, sp, k.throttle, braking, 10);
    const soft = v.owner === 'activities' && !L.chased ? 0.5 : 1;
    const power = 1 - (1 - F.power) * soft, top = s.top * (1 - (1 - F.top) * soft), brake = 1 - (1 - F.brake) * soft;
    this.grip = grip * (1 - (1 - F.grip) * soft);
    o.handbrake = k.handbrake; o.boost = k.boost; o.analog = k.analog;
    o.throttle = k.throttle; o.brake = k.brake * brake; o.steer = k.steer;
    if (k.throttle > 0 && sp >= -1.5) o.throttle = k.throttle * power * (1 - ramp(sp, top * 0.85, top));
    else if (k.throttle < 0 && sp > 1.2) o.throttle = Math.min(-0.02, k.throttle * brake);
    if (sp > 2 && v.driver === 'ai') {
      const wb = s.axles[s.axles.length - 1] - s.axles[0], g = 9.81 * s.grip * this.grip;
      const limit = Math.min(s.steer, Math.atan((wb * g * 1.05) / (sp * sp)) + 0.02);
      o.steer = clamp(k.steer + (Math.atan((wb * F.lean * soft) / (sp * sp)) / limit) * ramp(sp, 2, 8), -1, 1);
    }
    this.now = L;
    return o;
  }

  after(v: Car, c: Chassis, dt: number) {
    const L = this.now;
    this.now = null;
    if (!L || L.w.car !== v || c.grounded < 2) return;
    const p = c.preVel, hs = Math.hypot(p.x, p.z);
    if (hs < 0.5) return;
    const drag = v.driver === 'player' || L.chased ? L.feel.drag : (v.owner === 'activities' ? 0.5 : 1) * (L.feel.drag + (1 - L.feel.power) * 2 * ramp(hs, 4, 14)) + Math.max(0, hs - v.spec.top * L.feel.top) * 0.4;
    if (drag <= 0) return;
    const f = Math.max(0, hs - drag * dt) / hs;
    this.out.x = p.x *= f; this.out.y = p.y; this.out.z = p.z *= f;
    c.body.setLinvel(this.out, false);
  }

  frame(dt: number) {
    this.dt = dt;
    this.sparks.sweep();
    if (!this.any) return;
    for (const L of this.live) {
      const w = L.w, v = w.car;
      if (v.alive === false || w.dents.wreck !== w) { this.drop(L); continue; }
      this.watch(L);
      if (L.fresh && !w.own.restoring) { L.fresh = false; L.bend.set(w.wheels); L.flat.set(w.tyres); }
      L.clock += dt;
      const H = heavyOf(L);
      if (H) heavyFrame(L, H, dt, this.stage);
      for (let i = 0; i < 4; i++) {
        L.bend[i] += (w.wheels[i] - L.bend[i]) * Math.min(1, dt * 10);
        L.flat[i] += (w.tyres[i] - L.flat[i]) * Math.min(1, dt * 5);
      }
      if (L.feel.coughs !== L.heard) { L.heard = L.feel.coughs; this.cough(L); }
    }
  }

  private cough(L: Limp) {
    const v = L.w.car, S = this.stage.ctx.services, mine = v.driver === 'player';
    v.pitchV -= 0.12;
    if (!mine) return;
    if (!v.object?.userData?.electric) S.audio?.play(S.audio.has?.('engine_misfire') ? 'engine_misfire' : 'backfire', { volume: 0.4, pitch: 1 });
    S.player?.shake?.(0.03);
  }

  private unpose(L: Limp) {
    if (!L.p && !L.r && !L.h) return;
    const v = L.w.car;
    v.pitch -= L.p; v.roll -= L.r; v.heave -= L.h;
    L.p = L.r = L.h = 0;
  }

  bare() { if (this.any) for (const L of this.live) this.unpose(L); }

  pose() {
    if (!this.any) return;
    for (const L of this.live) {
      this.unpose(L);
      const v = L.w.car, s = v.spec;
      if (v.alive === false || v.trailer || v.flooded) continue;
      const H = heavyOf(L);
      if (H && !L.chased) { heavyPose(L, H); continue; }
      const sag = (v.model?.wheelR ?? s.r) * SAG;
      const d0 = sag * (L.flat[0] + 0.35 * L.bend[0]), d1 = sag * (L.flat[1] + 0.35 * L.bend[1]);
      const d2 = sag * (L.flat[2] + 0.35 * L.bend[2]), d3 = sag * (L.flat[3] + 0.35 * L.bend[3]);
      const sum = d0 + d1 + d2 + d3;
      if (sum < 1e-4) continue;
      const x = halfTrack(s), zf = s.axles[0], zr = s.axles[s.axles.length - 1];
      const gain = 1.8;
      let roll = ((d0 + d2 - d1 - d3) / (4 * x)) * gain, pitch = ((d2 + d3 - d0 - d1) / (2 * (zr - zf))) * gain;
      const heave = -Math.min(sag, (sum / 4) * gain) + ((zf + zr) / 2) * pitch;
      const sp = Math.abs(v.speed ?? 0), flat = Math.max(L.flat[0], L.flat[1], L.flat[2], L.flat[3]);
      if (flat > 0.3 && sp > 2 && v.chassis?.grounded !== 0) {
        const a = 0.0025 * flat * ramp(sp, 2, 8) * (2.8 / Math.max(2.8, zr - zf)), ph = L.clock * Math.min(38, 14 + sp);
        roll += a * Math.sin(ph); pitch += a * 0.6 * Math.sin(ph * 0.5);
      }
      L.r = clamp(roll, -0.07, 0.07); L.p = clamp(pitch, -0.05, 0.05); L.h = heave;
      v.pitch += L.p; v.roll += L.r; v.heave += L.h;
    }
  }

  pack(f: Drawn) {
    const w = f.w, v = w.car;
    if (!v.spec.axles) return;
    const L = (w.own.limp as Limp | undefined) ?? this.of(w), sp = Math.abs(v.speed ?? 0), o = SLOT.limp * 4;
    const H = heavyOf(L);
    if (H && !L.chased) return heavyPack(L, H, f, this.dt, this.sparks, this.stage);
    const fast = ramp(sp, 6, 22);
    const coarse = L.flat.some((t) => t > 0) && coarseWheels(f.parts);
    for (let i = 0; i < 4; i++) {
      const b = L.bend[i], t = L.flat[i];
      const swing = fast > 0 && b + t > 0.2 ? fast * Math.sin(L.clock * 22 + i * 1.7) : 0;
      w.data[o + i] = packCorner(Math.sqrt(b), t, swing, coarse);
    }
    if (sp > 5 && f.dist < 60 && this.dt > 0) this.spark(L, f, sp);
  }

  private spark(L: Limp, f: Drawn, sp: number) {
    const v = L.w.car, fx = this.stage.ctx.services.fx, c = v.chassis;
    if (!fx?.emit || v.depth > 0 || (v.surf ?? 1) < 0.95 || (c && (c.grounded < 2 || c.water > 0))) return;
    const e = f.base.elements, s = v.spec, sign = v.speed < 0 ? -1 : 1;
    const vx = c ? c.preVel.x : -e[8] * v.speed, vz = c ? c.preVel.z : -e[10] * v.speed;
    for (let i = 0; i < 4; i++) {
      if (L.flat[i] < 0.6) continue;
      const side = i & 1 ? 1 : -1, x = hubX(s, i) + side * s.tw * 0.4, z = hubZ(s, i) + sign * s.r * 0.3;
      const fit = 0.7 + 0.3 * Math.sin(L.clock * 17 + i) * Math.sin(L.clock * 6.3 + i * 2);
      const k = ramp(sp, 4, 14) * ramp(L.flat[i], 0.6, 0.9) * fit;
      if (k < 0.05) continue;
      this.sparks.throw(fx, L, i, e[12] + e[0] * x + e[8] * z, e[13] + e[1] * x + e[9] * z + 0.06, e[14] + e[2] * x + e[10] * z, vx, vz, e[0] * side, e[2] * side, k);
    }
  }
}

const spare = new Float32Array(4);
function outside(L: Limp) { for (let i = 0; i < 4; i++) spare[i] = L.burst[i] > 0 ? 0 : L.w.tyres[i]; return spare; }

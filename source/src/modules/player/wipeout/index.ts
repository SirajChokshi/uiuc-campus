import { Vector3 } from 'three/webgpu';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { refuse } from '../../../core/peaceful-vehicles.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import { harmAllowed } from '../peaceful-harm/block.ts';
import type { Character, Ragdoll, RagdollStart } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { type Body } from '../body.ts';
import type { CameraRig } from '../camera.ts';
import type { Placement } from '../placement.ts';
import type { Player } from '../player.ts';
import type { GlassPane, GlassShape, WipeoutCause } from './api.ts';
import { runOn } from '../agility/gait-resume.ts';
import { Shelter } from '../move-eject/chased.ts';
import { rehearse } from './arc.ts';
import { Chase } from './chase.ts';
import { Escort, planExit, type Exit } from './exit.ts';
import { Feel } from './feedback.ts';
import { breakGlass, paneOf } from './glass.ts';
import { allowsEjection, ejection, type Throw } from './rules.ts';
import { Shards } from './shards.ts';

interface Host {
  ctx: Ctx; body: Body; cam: CameraRig; where: Placement; character: Character;
  position: Vector3; velocity: Vector3; prev: Vector3; view: Vector3;
  yaw: number; prevYaw: number; vehicle: Vehicle | null; dead: boolean; locked: boolean; moving: number; settled: boolean;
  indoors: boolean;
  knocked: number; leftCar: number; anim: string | null; carryOn: number; rising: number; stun: number; landing: number; airTime: number; crest: number; swing: number;
  wishSpeed: number; jumpBuffer: number; flinch: number; pace: number; safe: V3;
  leaveVehicle(): void; letGo(): void; endMount(): void; damage(n: number, s?: string): void; surface(): string; put(p: V3, yaw: number, cut?: boolean): void;
}

export interface Begin extends RagdollStart {
  cause: WipeoutCause; rest: number; rise: number; vehicle?: Vehicle; pane?: GlassPane;
  damage?: number; source?: string;
  land?: number;
  voiced?: boolean; dragged?: boolean;
  escort?: Escort;
}
interface Run extends Begin { feel: Feel; lay: number; left: number; span: number; up: boolean; safe: V3; waited: number }

const FOOTING = GROUP.ground | GROUP.static | GROUP.prop;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
function guess(v: Vehicle): GlassShape {
  const w = v.size.x / 2, H = v.size.y, z = (v.seat?.z ?? 0) - 1.2, y0 = H * 0.64, y1 = H * 0.96, l = Math.hypot(0.65, y1 - y0);
  return { corners: [[-w * 0.85, y0, z], [w * 0.85, y0, z], [w * 0.72, y1, z + 0.65], [-w * 0.72, y1, z + 0.65]], normal: [0, 0.65 / l, -(y1 - y0) / l] };
}

const seatOf = (v: Vehicle): Readonly<V3> => { const s = v.seat ?? { x: -0.37, y: 0.55, z: 0 }; return v.cabin?.find('driver')?.at ?? { x: s.x, y: s.y - 0.08, z: s.z }; };

export class Wipeouts {
  private h: Host; private ctx: Ctx;
  private doll: Ragdoll | null;
  private run: Run | null = null;
  readonly shards: Shards;
  private chase: Chase;
  private rng: () => number;
  private car: Vehicle | null = null;
  private before = { x: 0, z: 0 };
  private due: { car: Vehicle; struck?: Vehicle; how: Throw; lean: number } | null = null;
  private took = 0;
  private wreck: { car: Vehicle; at: number; over?: boolean } | null = null;
  private camAt = new Vector3();
  private shelter: Shelter;

  constructor(h: Host) {
    this.h = h; const ctx = (this.ctx = h.ctx);
    this.doll = h.character.ragdoll?.() ?? null;
    this.shards = new Shards(ctx); this.chase = new Chase(ctx, h.body, h.cam); this.shelter = new Shelter(ctx);
    this.rng = ctx.rng('wipeout');
    if (!this.doll) return;
    rehearse();
    ctx.events.on('vehicle:crash', (e) => { this.crashed(e); if (this.wreck && !this.due && e.weighed) this.wreck.over = true; });
    ctx.events.on('vehicle:exit', (e) => { if (h.dead && e.vehicle === this.car && ctx.services.spareGlass?.throwing(e.vehicle)) this.wreck = { car: e.vehicle, at: ctx.time }; });
    ctx.events.on('vehicle:repaired', (e) => this.shards.mend(e.vehicle));
    ctx.physics.beforeStep.add((dt) => this.tick(dt));
    ctx.events.on('player:teleport', () => this.shards.clear());
  }
  static of(p: Player) { return new Wipeouts(p as unknown as Host); }

  get active() { return !!this.run; }
  get cause() { return this.run?.cause ?? null; }

  private tick(dt: number) {
    const h = this.h, v = h.vehicle;
    if (this.due) { const d = this.due; this.due = null; this.eject(d); if (this.wreck) this.wreck.over = true; }
    else if (v && v.driver === 'player') {
      const b = v.body?.isValid() && v.body.isDynamic() ? v.body.linvel() : null;
      this.car = b ? v : null;
      if (b) this.shelter.watch(v);
      if (b) { this.before.x = b.x; this.before.z = b.z; }
    } else this.car = null;
    if (this.wreck && !this.run && (this.wreck.over || this.ctx.time - this.wreck.at > 0.1)) { this.wreck = null; if (h.dead) h.character.play('down'); }
  }

  private crashed(e: GameEvents['vehicle:crash']) { if (!harmAllowed()) return;
    const W = e.weighed;
    if (!W?.ejects || refuse('eject')) return;
    const h = this.h, car = this.car;
    if (!car || this.due || this.run || e.vehicle !== car) return;
    const lost = this.wreck?.car === car && h.dead;
    if ((h.vehicle !== car && !lost) || this.shelter.keeps(car) || h.locked || h.moving) return;
    if (this.ctx.services.vehicles?.status?.(car)?.water || !this.allowed()) return;
    const how = ejection(e, car, this.before);
    if (!how) return;
    const [fx, fz] = yawForward(car.yaw), sp = Math.hypot(this.before.x, this.before.z);
    const lean = W.nx * fz - W.nz * fx + ((this.before.x * fz - this.before.z * fx) / sp) - ((e.x - car.position.x) * fz - (e.z - car.position.z) * fx) * 0.5;
    this.due = { car, struck: e.other ?? undefined, how, lean: Number.isFinite(lean) ? lean : 0 };
    const show = this.ctx.services.fx, at = (s: number, back: number) => ({ x: e.x - fz * s - fx * back, y: car.position.y + 0.3, z: e.z + fx * s - fz * back });
    for (const s of [-1, 1]) show?.burst('dust', at(s, 0.3), { count: 2, scale: 0.45, dir: { x: -fz * s, y: 0.2, z: fx * s } });
    show?.burst('smoke', at(0, car.size.z), { count: 1, scale: 0.35 });
  }

  private allowed() { const A = this.ctx.services.activities; return harmAllowed() && allowsEjection(A?.active, A?.objective?.timeLeft); }

  private seated(v: Vehicle): RagdollStart['from'] {
    const off = this.ctx.services.characters?.seatOffset?.('drive')?.y ?? 0.47, cushion = seatOf(v);
    v.object.updateWorldMatrix(true, false);
    const at = v.object.localToWorld(new Vector3(cushion.x, cushion.y - off, cushion.z));
    return { aboard: v.object, anim: 'drive', at: { x: at.x, y: at.y, z: at.z }, yaw: v.yaw };
  }

  private eject({ car, struck, how, lean }: NonNullable<Wipeouts['due']>) {
    const h = this.h;
    if (h.locked || h.moving || h.indoors || (h.vehicle && h.vehicle !== car) || !this.allowed()) return;
    const pane: GlassPane = 'front', prefer = Math.abs(lean) > 0.35 ? Math.sign(lean) : this.took ? -this.took : this.rng() < 0.5 ? 1 : -1;
    const known = paneOf(car, pane, this.ctx.services.spareGlass), shape = known ?? guess(car);
    const E = planExit(this.ctx, car, struck, shape, seatOf(car), how, prefer, this.rng);
    if (!E) return;
    this.took = E.shed;
    const { dx, dz, speed } = E, from = this.seated(car);
    if (h.vehicle === car) h.leaveVehicle();
    if (h.vehicle) return;
    this.wreck = null;
    const ok = this.begin({
      cause: 'eject', vehicle: car, pane, from, velocity: { ...E.gate.vel }, gate: E.gate, spin: { x: 0, y: 0, z: 0 },
      style: 'flung', most: how.most, least: 1, brake: E.brake, rest: how.rest, rise: 0.95, land: 5 + how.k, voiced: false, dragged: false, escort: new Escort(this.ctx, E),
    });
    if (!ok) return;
    this.ctx.events.emit('player:knocked', { kind: 'knockdown', dx, dz, strength: speed, source: 'eject' });
    this.shatter(car, pane, shape, !!known, E.at, E, how);
    this.ctx.input.rumble(0.7 + how.k * 0.3, 350);
    if (!h.dead) this.chase.begin(this.doll!.centre, dx, dz, E.shed > 0 ? -1 : 1, how.k, undefined, Math.max(1, E.reach), car);
  }

  private shatter(car: Vehicle, pane: GlassPane, shape: GlassShape, known: boolean, at: V3, { gate: { vel }, u, carry, turn, speed }: Exit, how: Throw) {
    const S = this.ctx.services, [fx, fz] = yawForward(car.yaw), bend = Math.min(1, 0.6 / (Math.abs(turn) || 1)), a = turn * bend;
    const dx = fx * Math.cos(a) + fz * Math.sin(a), dz = fz * Math.cos(a) - fx * Math.sin(a), out = Math.min(10, Math.hypot(vel.x - carry.x, vel.z - carry.z)) * 0.8;
    const shown = breakGlass(car, pane, { x: at.x, y: at.y, z: at.z, speed, dir: { x: dx, y: 0.3, z: dz } }, S.spareGlass);
    const velocity = { x: carry.x + dx * out, y: vel.y * 0.6, z: carry.z + dz * out };
    const e: GameEvents['vehicle:glass-shatter'] = { vehicle: car, pane, cause: 'eject', x: at.x, y: at.y, z: at.z, velocity, force: how.jolt, shape, shown, handled: false };
    this.ctx.events.emit('vehicle:glass-shatter', e);
    if (known && !shown) this.shards.rim(car, shape);
    if (e.handled) return;
    this.shards.burst(car, shape, velocity, how.k, u, carry);
    S.fx?.burst('debris', at, { count: 8, scale: 0.5, color: '#bfe4f2', dir: { x: dx, y: 0.5, z: dz }, velocity: { x: carry.x + dx * out * 0.5, y: 1, z: carry.z + dz * out * 0.5 } });
    S.audio?.play('glass_break', { at: { x: at.x, y: at.y, z: at.z }, volume: 1 + how.k * 0.3, pitch: 0.95 + this.rng() * 0.1 });
  }

  private ground = (p: V3) => {
    const S = this.h;
    if (S.indoors) return S.surface();
    return this.ctx.services.world?.surfaceAt(p.x, p.z, p.y) || 'concrete';
  };

  get ragdoll() { return this.doll; }
  lends(v: Vehicle) { return !!this.doll && !this.run && !this.due && !this.ctx.services.spareGlass?.sheltered(v); }
  fall(o: Begin, watch?: { dx: number; dz: number; side: number; strength: number; reach?: number }) { if (!harmAllowed()) return false;
    if (this.run || this.h.locked || !this.begin(o)) return false;
    if (watch && !this.h.dead) this.chase.begin(this.doll!.centre, watch.dx, watch.dz, watch.side, watch.strength, undefined, watch.reach ?? 0, o.vehicle);
    return true;
  }

  private begin(o: Begin): boolean { if (!harmAllowed()) return false;
    const h = this.h, d = this.doll, b = h.body;
    if (!d || h.vehicle || h.moving || !h.settled || b.ghost) return false;
    if (this.run) this.cancel();
    h.endMount(); h.letGo();
    if (!d.start({ ...o, underground: b.underground })) return false;
    const v = o.velocity, w = o.gate?.vel ?? v;
    const feel = new Feel(this.ctx, o.cause, { ...(o.vehicle && { vehicle: o.vehicle }), ...(o.pane && { pane: o.pane }), speed: Math.hypot(w.x, w.y, w.z) }, this.ground, !!o.voiced, !!o.dragged);
    this.run = { ...o, feel, lay: 0, left: 0, span: 0, up: false, safe: { x: h.position.x, y: h.position.y, z: h.position.z }, waited: 0 };
    this.camAt.set(d.centre.x, Math.max(d.ground, d.centre.y - 0.9), d.centre.z);
    b.setEnabled(false);
    b.vel.x = b.vel.y = b.vel.z = 0;
    h.knocked = 1; h.rising = h.stun = h.airTime = h.wishSpeed = h.jumpBuffer = h.flinch = h.pace = 0; h.landing = -1; h.swing = -1; h.anim = null;
    h.character.oneShot?.(null);
    this.follow();
    h.prev.copy(h.position);
    h.velocity.set(v.x, v.y, v.z);
    feel.say('start', d.centre);
    return true;
  }

  private follow() {
    const h = this.h, d = this.doll!, b = h.body, c = d.centre;
    const [x, z] = h.where.clampToWorld(c.x, c.z, 1);
    if (x !== c.x || z !== c.z) { d.shift(x - c.x, z - c.z); d.push(x !== c.x ? -d.velocity.x : 0, 0, z !== c.z ? -d.velocity.z : 0); }
    b.carry({ x, y: Math.max(c.y - 0.8, d.ground), z });
    b.grounded = d.landed;
    h.position.set(b.feet.x, b.feet.y, b.feet.z);
  }

  cancel(fade = 0) {
    const r = this.run;
    this.due = null;
    if (!r) return;
    this.run = null;
    const h = this.h, b = h.body;
    this.doll!.release(fade);
    this.chase.end(fade ? 0.4 : 0);
    r.feel.say('cancel', this.doll!.centre);
    h.knocked = 0; h.anim = null;
    b.setEnabled(true);
    if (r.up) { if (fade) return; h.character.oneShot?.(null); return; }
    const s = this.stand(h.position);
    b.place(s.x, s.y, s.z);
    h.position.set(s.x, s.y, s.z); h.prev.copy(h.position); h.velocity.set(0, 0, 0);
  }

  private footing(x: number, y: number, z: number, max: number, line = false): V3 | null {
    const b = this.h.body, f = b.floorAt(x, y + 0.6, z, 4, FOOTING), at = f?.y ?? y;
    const accept = (px: number, fy: number, pz: number) => !b.floorAt(px, fy + 1.8, pz, 1.8, GROUP.vehicle);
    return b.findSpot(x, at, z, { max, line: line && b.free(x, at, z), accept });
  }

  private bedside(up: V3, wide: boolean): V3 | null {
    const d = this.doll!, h = this.h, c = d.centre;
    const base = c.y - d.ground < 3 ? d.ground : up.y, reach = wide ? 4 : 2;
    const near = (s: V3 | null) => (s && Math.abs(s.y - base) < 1.2 && Math.hypot(s.x - c.x, s.z - c.z) < reach + 1 ? s : null);
    return near(this.footing(c.x, base, c.z, reach))
      ?? near(this.footing(up.x, up.y, up.z, reach))
      ?? (h.indoors ? null : near(this.footing(c.x, h.where.groundY(c.x, c.z, c.y), c.z, reach)));
  }

  private stand(p: V3): V3 {
    const d = this.doll!, c = d.centre, b = this.h.body;
    const s = this.footing(p.x, p.y, p.z, 2, true) ?? this.bedside(p, true);
    if (s) return s;
    const here = { x: c.x, y: c.y - d.ground < 3 ? d.ground : Math.min(p.y, c.y), z: c.z };
    return b.findSpot(c.x, here.y, c.z, { max: 8, up: 1.5, down: 4 }) ?? here;
  }

  step(dt: number): boolean {
    const r = this.run;
    if (!r) return false;
    const h = this.h, d = this.doll!, b = h.body, I = this.ctx.input;
    d.step(dt);
    r.escort?.step(d, dt);
    h.leftCar = Math.max(h.leftCar, this.ctx.time - 0.5);
    h.knocked = 1; h.flinch = 0;
    if (r.up) {
      r.left -= dt;
      if (h.dead) { this.cancel(0.3); return false; }
      const eager = r.left < r.span * 0.3 && (I.axis('back', 'forward') !== 0 || I.axis('left', 'right') !== 0 || I.pressed('jump'));
      if (r.left > 0 && !eager) return true;
      this.finish(r);
      return false;
    }
    const hit = d.hit;
    r.feel.step(d, dt);
    this.follow();
    h.velocity.set(d.velocity.x, d.velocity.y, d.velocity.z);
    if (hit?.first) {
      if (r.land) this.ctx.events.emit('player:land', { surface: this.ground(hit), speed: r.land });
      if (r.damage) h.damage(r.damage, r.source ?? r.cause);
      if (this.run !== r) return false;
      if (!h.indoors && d.centre.y - d.ground < 1 && this.ground(d.centre) === 'water') {
        const c = d.centre, y = this.ctx.services.world?.groundY(c.x, c.z, c.y) ?? d.ground;
        this.ctx.services.fx?.burst('splash', { x: c.x, y, z: c.z }, { count: 14, scale: 1 });
        this.end(r);
        b.place(c.x, y, c.z); h.position.set(c.x, y, c.z); h.prev.copy(h.position);
        return true;
      }
    }
    if (!Number.isFinite(h.position.x + h.position.y + h.position.z)) {
      h.put(r.safe, h.yaw, false);
      return true;
    }
    if (!d.settled) return true;
    r.lay += dt;
    if (r.lay === dt && r.damage && !d.landed) { h.damage(r.damage, r.source ?? r.cause); if (this.run !== r) return false; }
    if (h.dead) return true;
    const hurry = I.axis('back', 'forward') !== 0 || I.axis('left', 'right') !== 0 || I.held('jump');
    if (r.lay >= r.rest * (hurry ? 0.4 : 1)) this.getUp(r, hurry);
    return true;
  }

  private getUp(r: Run, hurry: boolean) {
    const h = this.h, d = this.doll!, b = h.body, c = d.centre;
    const I = this.ctx.input, go = hurry && (I.axis('back', 'forward') !== 0 || I.axis('left', 'right') !== 0);
    let up = d.rise(undefined, go), s: V3 | null = null;
    if (up) {
      s = this.footing(up.x, up.y, up.z, 0.8, true);
      if (s && c.y - d.ground > 1.2 && s.y - d.ground > 0.6 && c.y - d.ground < 3) s = null;
      if (!s && (s = this.bedside(up, r.waited >= 0.3))) up = d.rise(s, go) ?? up;
      if (!s && r.waited < 0.6) {
        r.waited += 0.15; r.lay = Math.max(1e-6, r.lay - 0.15);
        return;
      }
    }
    b.setEnabled(true);
    s ??= up ? { x: up.x, y: c.y - d.ground < 3 ? d.ground : up.y, z: up.z } : this.stand(h.position);
    if (!up) { b.place(s.x, s.y, s.z); h.position.set(s.x, s.y, s.z); h.prev.copy(h.position); this.end(r); return; }
    r.span = r.rise * (hurry ? 0.8 : 1);
    r.left = d.getUp({ ...up, x: s.x, y: s.y, z: s.z }, r.span);
    (r as Run & { pace?: number }).pace = up.speed ?? 0;
    this.chase.end(Math.min(1, r.span));
    if (up.speed) r.span = 0;
    r.up = true;
    b.place(s.x, s.y, s.z);
    h.position.set(s.x, s.y, s.z); h.prev.copy(h.position); h.velocity.set(0, 0, 0);
    h.yaw = h.prevYaw = wrapAngle(up.yaw);
    h.crest = s.y; h.airTime = 0; h.leftCar = this.ctx.time;
    r.feel.say('rise', s);
  }

  private finish(r: Run) {
    const h = this.h;
    this.run = null;
    h.knocked = 0; h.carryOn = 0; h.anim = null; this.easing = 0.6;
    if (h.locked) h.character.play('idle');
    const pace = (r as Run & { pace?: number }).pace ?? 0, I = this.ctx.input;
    const f = I.axis('back', 'forward'), side = I.axis('left', 'right'), n = Math.hypot(f, side);
    if (pace > 0 && !h.locked && n > 0.1) {
      const [fx, fz] = yawForward(h.yaw), [cx, cz] = yawForward(h.cam.yaw);
      const wx = (cx * f - cz * side) / n, wz = (cz * f + cx * side) / n, along = fx * wx + fz * wz;
      const k = pace * clamp(0.45 + along * 0.55, 0.35, 1) * (h.indoors ? 0.7 : 1) * (I.held('walk') ? 0.45 : 1);
      let dx = fx + wx * 0.5, dz = fz + wz * 0.5;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      (h as Host & { gait?: { reset(): void } }).gait?.reset();
      h.body.vel.x = dx * k; h.body.vel.z = dz * k; h.velocity.set(dx * k, 0, dz * k);
      if (!h.indoors) runOn(h, wx, wz, k);
    }
    r.feel.say('end', h.position);
  }

  private end(r: Run) {
    this.run = null;
    const h = this.h;
    this.doll!.release(0.35); this.chase.end(0.6);
    h.body.setEnabled(true); h.knocked = 0; h.anim = null; h.leftCar = this.ctx.time;
    h.velocity.set(0, 0, 0); this.easing = 0.6;
    r.feel.say('end', h.position);
  }


  view(dt: number): Vector3 {
    const h = this.h, d = this.doll, C = this.camAt;
    if (this.shards.busy) this.shards.update(dt);
    const aboard = h.vehicle ? h.vehicle.object : this.aboard && this.ctx.time - h.leftCar <= 1 ? this.aboard : null;
    if (aboard !== this.aboard) d?.watch((this.aboard = aboard));
    if (!d || !this.run) {
      if (this.easing > 0) { this.easing -= dt; C.lerp(h.view, 1 - Math.exp(-8 * dt)); return C; }
      return h.view;
    }
    const c = d.centre, u = this.run.up;
    if (u) { C.lerp(h.view, 1 - Math.exp(-6 * dt)); return C; }
    this.chase.update(dt, c, d.ground, Math.hypot(d.velocity.x, d.velocity.z));
    const tx = h.view.x, tz = h.view.z, ty = Math.max(Math.min(d.ground, c.y), c.y - 1.3);
    const k = 1 - Math.exp(-14 * dt);
    C.x += (tx - C.x) * k; C.z += (tz - C.z) * k;
    C.y += (ty - 0.4 - C.y) * (1 - Math.exp(-6 * dt));
    if (Math.abs(tx - C.x) + Math.abs(tz - C.z) > 10) C.set(tx, ty, tz);
    return C;
  }
  private easing = 0;
  private aboard: Vehicle['object'] | null = null;

  died() { return !!this.run || !!this.wreck; }
}

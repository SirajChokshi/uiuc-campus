import * as THREE from 'three/webgpu';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { throwFrom } from '../../characters/animseat/thrown.ts';
import { Pickup } from '../nride/pickup.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import type { Vehicle } from '../api.ts';
import { Flight } from '../nride/flight.ts';
import { bodyFor, heroOf, personOf, seenPerson, type Person } from '../occupant.ts';
import { clamp, smooth, tip } from './model.ts';
import { landing, Tumble } from './ridefeel/tumble.ts';
import type { Spill, SpillMaker } from '../../player/agility/spill.ts';

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle, FIXED = GROUP.static | GROUP.prop;
const LIE = 1.05, RISE = 0.9, HASTE = 0.6;
const dir = { x: 0, y: 0, z: 0 }, from = { x: 0, y: 0, z: 0 };

type Mount = Pick<Vehicle, 'position' | 'yaw' | 'body'> & { rider?: Character | null };

export interface FallOptions {
  look?: Appearance;
  view?: number;
  shoved?: boolean;
  daze?: number;
  spill?: SpillMaker;
  lie?: number;
  rise?: number;
  pace?: number;
  grumble?: { at: () => V3 | null; anim: Anim; seconds: number; begin: () => void };
}

export class Fall {
  side: number;
  over = 0;
  done = false;
  get gap() { return Math.hypot(this.pos.x - this.bike.position.x, this.pos.z - this.bike.position.z); }
  readonly pos = new THREE.Vector3();
  yaw = 0;
  private ctx: Ctx;
  private bike: Mount;
  who: Character | null = null;
  readonly look: Person;
  private vel = new THREE.Vector3();
  private t = 0;
  private phase: 'down' | 'rise' | 'grumble' | 'back' = 'down';
  private pt = 0;
  private span = RISE;
  private timed = false;
  private landed = false;
  private thud: () => void;
  private peak: number;
  private o: FallOptions;
  private tumble: Tumble | null = null;
  private flight: Flight | null = null;
  private spill: Spill | null = null;
  lag = 0;
  get returning() { return this.phase === 'back'; }
  private pickup = new Pickup();

  constructor(ctx: Ctx, bike: Mount, moving: V3, side: number, thud: () => void, o: FallOptions = {}) {
    this.ctx = ctx; this.bike = bike; this.side = side; this.thud = thud; this.o = o;
    const [fx, fz] = yawForward(bike.yaw), sp = Math.hypot(moving.x, moving.z);
    const mx = sp > 0.5 ? moving.x / sp : fx, mz = sp > 0.5 ? moving.z / sp : fz;
    this.peak = sp;
    this.pos.copy(bike.position); this.pos.y += 0.45;
    const F = (this.flight = o.view !== undefined && !o.shoved ? Flight.plan(ctx, bike, moving, side) : null);
    if (F) { this.o = F.fit(o); this.side = F.side; this.yaw = F.yaw; F.step(this.pos, 0); }
    else if (o.view !== undefined) this.tumble = this.beside(o.view, mx, mz, side);
    else this.fling(fx, fz, mx, mz, sp, side);
    const C = ctx.services.characters;
    const asked = o.look && o.look.outfit !== 'player' && o.look.identity !== 'player' ? personOf(C, o.look, 'cyclist', o.look, true) : heroOf(C, ctx.config.seed, ctx.services.player?.character ?? bike.rider);
    this.look = asked;
    if (C) {
      this.who = bodyFor(C, asked);
      this.look = seenPerson(C, this.who, asked, asked.role, true);
      if (F) { F.begin(this.who, ctx); this.yaw = F.yaw; }
      else { this.who.play('down'); this.who.update(0.25); }
      ctx.scene.add(this.who.object);
      throwFrom(this.who.object, bike.rider?.object);
      this.show();
      if (o.spill) this.spill = o.spill({ ctx, bike, who: this.who, moving, pos: this.pos, side: this.side, lie: this.o.lie ?? LIE + (o.daze ?? 0) * 0.65, flight: F, tumble: this.tumble, thud });
    }
  }

  private beside(view: number, mx: number, mz: number, side: number) {
    const B = this.bike.position, [fx, fz] = yawForward(this.bike.yaw), shoved = !!this.o.shoved;
    const prefer = side * (-fz * Math.cos(view) - fx * Math.sin(view)) || side;
    const mask = shoved ? FIXED : SOLID;
    const spot = landing({ view, mx, mz, prefer, shoved, spread: clamp(0.8 + this.peak * 0.03, 1, 1.3) }, (x, z, dx, dz, d) => {
      from.x = B.x + x; from.y = B.y + 0.6; from.z = B.z + z; dir.x = dx; dir.z = dz;
      return !this.ctx.physics.raycast(from, dir, d, mask, this.bike.body ?? undefined);
    });
    const right = spot.x * -fz + spot.z * fx, d = Math.hypot(spot.x, spot.z);
    this.side = right > 0 ? -1 : 1;
    this.pos.x += (spot.x / d) * 0.3; this.pos.z += (spot.z / d) * 0.3;
    this.vel.set(0, 1.8 + clamp((this.peak - 8) * 0.08, 0, 0.9), 0);
    this.yaw = yawFromDir(-spot.hx, -spot.hz);
    return new Tumble(B, this.pos, spot);
  }

  private fling(fx: number, fz: number, mx: number, mz: number, sp: number, side: number) {
    const clear = this.clear(this.pos, mx, mz, 3.5), carry = clear ? clamp(sp * 0.45, 2, 5) : 0;
    const rx = -mz, rz = mx;
    const out = this.clear(this.pos, rx * side, rz * side, 3) ? side : this.clear(this.pos, -rx * side, -rz * side, 3) ? -side : 1;
    this.side = -out * (-fz * rx + fx * rz >= 0 ? 1 : -1);
    const aside = clear ? 1.6 : 2.6, back = clear ? 0 : -1.6;
    this.pos.x += rx * out * 0.4; this.pos.z += rz * out * 0.4;
    this.vel.set(mx * (carry + back) + rx * out * aside, 2.2 + clamp((sp - 8) * 0.08, 0, 1.2), mz * (carry + back) + rz * out * aside);
    this.yaw = yawFromDir(-this.vel.x, -this.vel.z);
  }

  private shift = (dx: number, dz: number) => {
    const d = Math.hypot(dx, dz);
    if (d < 1e-5) return true;
    from.x = this.pos.x; from.y = this.floor(this.pos.x, this.pos.y, this.pos.z) + 0.6; from.z = this.pos.z;
    dir.x = dx / d; dir.z = dz / d;
    const hit = this.ctx.physics.raycast(from, dir, d + 0.25, this.o.shoved && this.t < 0.6 ? FIXED : SOLID, this.bike.body ?? undefined);
    if (hit && (hit.dist > 0 || hit.tag?.kind !== 'vehicle')) return false;
    this.pos.x += dx; this.pos.z += dz;
    return true;
  };

  private clear(p: V3, x: number, z: number, d: number) {
    from.x = p.x; from.y = p.y + 0.5; from.z = p.z; dir.x = x; dir.z = z;
    return !this.ctx.physics.raycast(from, dir, d, SOLID, this.bike.body ?? undefined);
  }

  private floor(x: number, y: number, z: number) {
    const hit = this.ctx.physics.raycast({ x, y: y + 0.8, z }, { x: 0, y: -1, z: 0 }, 6, GROUP.ground | GROUP.static);
    if (hit) return hit.point.y;
    return this.ctx.services.world?.groundY(x, z, y) ?? this.ctx.geo.height(x, z);
  }

  private move(dx: number, dz: number) {
    const d = Math.hypot(dx, dz);
    if (d < 1e-5) return true;
    from.x = this.pos.x; from.y = this.floor(this.pos.x, this.pos.y, this.pos.z) + 0.6; from.z = this.pos.z;
    dir.x = dx / d; dir.z = dz / d;
    if (this.ctx.physics.raycast(from, dir, d + (this.phase === 'down' ? 1.1 : 0.3), SOLID, this.phase === 'down' ? this.bike.body ?? undefined : undefined)) return false;
    this.pos.x += dx; this.pos.z += dz;
    return true;
  }

  private edge = 0;
  private round([mx, mz]: [number, number], step: number): [number, number] | null {
    for (const k of this.edge ? [this.edge] : [1, -1]) for (const a of [0.8, 1.3, 1.8]) {
      const c = Math.cos(a * k), s = Math.sin(a * k), x = mx * c - mz * s, z = mz * c + mx * s;
      if (this.move(x * step, z * step)) { this.edge = k; return [x, z]; }
    }
    return null;
  }

  private face(dx: number, dz: number, rate: number, dt: number) {
    this.yaw = wrapAngle(this.yaw + wrapAngle(yawFromDir(dx, dz) - this.yaw) * Math.min(1, dt * rate));
  }

  update(dt: number, hurry: boolean) {
    this.t += dt; this.pt += dt;
    const p = this.pos, v = this.vel, B = this.bike, o = this.o;
    switch (this.phase) {
      case 'down': {
        this.over = tip(this.t, 0.38);
        if (this.spill) { p.copy(this.spill.guide); }
        if (this.flight) { if (this.flight.step(p, dt)) { this.landed = true; if (!this.spill) this.thud(); } }
        else if (this.tumble) this.lag = this.tumble.step(B.position, p, this.t, this.shift);
        else if (!this.move(v.x * dt, v.z * dt)) {
          if (!this.move(v.x * dt, 0)) v.x = 0;
          if (!this.move(0, v.z * dt)) v.z = 0;
        }
        const g = this.flight ? -Infinity : this.floor(p.x, p.y, p.z);
        if (!this.flight) { v.y -= 12 * dt; p.y += v.y * dt; }
        if (p.y <= g) {
          p.y = g;
          if (!this.landed && !this.spill) this.thud();
          v.y = this.landed || this.peak < 10 ? 0 : 1.2;
          this.landed = true;
        }
        if (this.landed && p.y <= g + 0.01) { const h = Math.hypot(v.x, v.z), k = h > 0 ? Math.max(0, h - 7 * dt) / h : 0; v.x *= k; v.z *= k; }
        const lie = o.lie ?? LIE + (o.daze ?? 0) * 0.65;
        if (this.spill) { this.spill.guide.copy(p); this.yaw = this.spill.follow(p, dt); }
        if ((((this.t > lie || (hurry && this.t > lie * 0.72)) && this.landed) && (!this.spill || this.spill.ready(this.t - lie))) || this.t > lie + 3) this.rise(hurry);
        break;
      }
      case 'rise': {
        if (!o.pace) this.over = Math.min(this.over, 1 - smooth(0.3, 1, this.pt / this.span) * 0.5);
        if (this.pt >= this.span) {
          const G = o.grumble;
          if (G?.at()) { this.enter('grumble'); this.who?.oneShot?.(G.anim, { seconds: G.seconds }); G.begin(); }
          else this.enter('back');
        }
        break;
      }
      case 'grumble': {
        const G = o.grumble!, at = G.at();
        if (at) this.face(at.x - p.x, at.z - p.z, 6, dt);
        if (!at || this.pt > G.seconds) this.enter('back');
        break;
      }
      case 'back': {
        if (this.spill?.detour(p, dt)) break;
        if (this.flight) {
          const pace = this.flight.home(p, dt, hurry);
          this.yaw = this.flight.yaw; this.over = Math.max(0, this.over - dt * 3);
          if (pace) this.who?.play('run', pace); else this.done = true;
          break;
        }
        const [fx, fz] = yawForward(B.yaw);
        const near = ((p.x - B.position.x) * -fz + (p.z - B.position.z) * fx) >= 0 ? 1 : -1;
        const tx = B.position.x - fz * near * 0.6, tz = B.position.z + fx * near * 0.6;
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        const pace = o.pace ? (d > 6 ? 5 : clamp(d * 2, Math.min(1.6, o.pace), o.pace)) : clamp(d * 2.5, 3.5, 7), step = pace * dt;
        if (this.pt > (o.pace ? 4 : 1.6)) { this.done = true; break; }
        if (!o.pace || d < 1.2) this.over = Math.max(o.pace ? 0.15 : 0, this.over - dt * (o.pace ? 1.8 : 3));
        if (d <= Math.max(0.25, step)) {
          if (o.pace && this.over > 0.15) this.who?.play('idle');
          else this.done = true;
          break;
        }
        let mx = dx / d, mz = dz / d;
        if (!this.move(mx * step, mz * step)) {
          const side = this.round([mx, mz], step);
          if (!side) { this.done = true; break; }
          [mx, mz] = side;
        }
        p.y = this.floor(p.x, p.y, p.z);
        this.face(mx, mz, 14, dt);
        this.who?.play(pace < 2.4 ? 'walk' : 'run', pace);
        break;
      }
      default: { const never: never = this.phase; void never; }
    }
    if (this.spill && (this.done || this.spill.chasing)) this.done = !this.spill.home(this, dt);
    if (o.view !== undefined && this.phase !== 'down') this.pickup.step(this, B.position, this.who, this.phase === 'back', dt, hurry);
    this.show();
    this.who?.update(this.flight ? dt * this.flight.rate : this.phase === 'rise' && !this.timed && hurry ? dt * 1.6 : dt);
  }

  private rise(hurry: boolean) {
    this.enter('rise');
    this.span = this.o.rise ?? (hurry ? HASTE : RISE) + ((this.o.daze ?? 0) * 0.35 * (hurry ? HASTE / RISE : 1));
    const loose = this.spill?.rise(this.pos, this.span);
    if (loose != null) { this.yaw = loose; return; }
    if (this.flight?.rise(this.span)) return;
    this.timed = (this.who?.oneShot?.('get_up', { seconds: this.span }) ?? 0) > 0;
    this.who?.play('idle');
  }

  private enter(ph: 'rise' | 'grumble' | 'back') {
    this.phase = ph; this.pt = 0;
    if (this.timed) this.who?.oneShot?.(null);
  }
  private show() {
    if (!this.who) return;
    this.who.object.position.copy(this.pos);
    this.who.object.rotation.set(0, this.yaw, 0);
    if (this.spill) this.who.object.rotation.x = 0; else this.flight?.show(this.who.object);
  }
  dispose() { this.spill?.end(); this.who?.dispose(); this.who?.object.removeFromParent(); this.who = null; }
}

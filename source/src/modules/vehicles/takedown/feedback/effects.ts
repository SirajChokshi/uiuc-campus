import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { DecalKind, FxEmitter, FxEmitterOpts, FxKind, FxOpts, FxService } from '../../../fx/api.ts';
import { bikeBay, bikePoint, bikeSmokes, mayVent } from '../../../fx/fire/bikes/index.ts';
import '../../../render/api.ts';
import '../../../world/api.ts';
import { bend, engineEnd } from '../../../fx/fire/vehicles/end.ts';
import type { Vehicle } from '../../api.ts';
import { engineHealth } from '../../bugdrive/engine.ts';
import type { HitKind } from '../api.ts';
import { clamp, type Body } from '../core.ts';
import { covered, groundOf, isElectric, isHeavy, isTwo, plume, ramp, type Ground, type Plume, type Seam } from './model.ts';

const HAZE = '#c4c6cc', GRIT = '#b9b6b0', LENS = '#c21d18', GLASS = '#b8c8d0', SOOT = '#262524';
const DENSITY = { low: 0.5, medium: 0.75, high: 1, ultra: 1.25 };
const MOST = 4;
let smoking = 0;

interface Stream { e: FxEmitter; at: V3; vel: V3; dir: V3 }
interface Mark { on: boolean; x: number; z: number; a: number }

const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });

export class Effects {
  private ctx: Ctx; private F: FxService; private v: Vehicle;
  private k: number; private size: number; private two: boolean; private ev: boolean;
  private rand: () => number;
  private wheels: [number, number][];
  private marks: Mark[];
  private bay: { y: number; f: number };
  private streams: Stream[] = [];
  private steam: Stream | null = null; private grey: Stream | null = null; private dark: Stream | null = null;
  private tyres: Stream[] = []; private tyreKind: Ground = 'hard';
  private grind: Stream | null = null;
  private want: Plume = { steam: 0, grey: 0, dark: 0 }; private have: Plume = { steam: 0, grey: 0, dark: 0 };
  private slot = false; private cough = 1; private sense = 0;
  ground: Ground = 'hard'; wet = 0;
  spared: () => boolean = () => false;

  constructor(ctx: Ctx, F: FxService, v: Vehicle) {
    this.ctx = ctx; this.F = F; this.v = v;
    this.two = isTwo(v); this.ev = this.two ? bikeSmokes(v) : isElectric(v);
    this.size = this.two ? 0.5 : isHeavy(v) ? 1.45 : 1;
    this.k = (DENSITY[ctx.config?.quality] ?? 1) * (this.two ? 0.45 : 1);
    this.rand = ctx.rng?.('takedown.fx') ?? Math.random;
    const { x: w, y: h, z: l } = v.size, wb = l * (v.kind === 'bus' ? 0.27 : 0.31), tr = w * 0.41;
    this.wheels = this.two ? [[0, -l * 0.33], [0, l * 0.33]] : [[-tr, -wb], [tr, -wb], [-tr, wb], [tr, wb]];
    const found = (v.object?.children ?? []).filter((c) => /^wheel_[fmr][lr]?$/.test(c.name)).map((c): [number, number] => [c.position.x, -c.position.z]).sort((a, b) => a[1] - b[1]);
    const n = this.two ? 1 : 2;
    if (found.length >= n * 2) this.wheels = [...found.slice(0, n), ...found.slice(-n)];
    this.marks = this.wheels.map(() => ({ on: false, x: 0, z: 0, a: 0 }));
    const cowl = -(v.seat?.z ?? 0) + 0.9;
    this.bay = engineEnd(v) > 0 ? { y: h * 0.45, f: -l / 2 + 0.3 }
      : { y: Math.min((v.seat?.y || h * 0.34) + 0.4, h * 0.68, 1.55), f: cowl < l / 2 - 0.5 ? (cowl + l / 2) / 2 : l / 2 - 0.4 };
    if (this.two) this.bay = bikeBay(v);
    this.feel();
  }

  private get y() { return this.v.position.y; }
  private n(x: number) { return Math.max(1, Math.round(x * this.k)); }
  private burst(kind: FxKind, at: V3, count: number, o: FxOpts = {}) { if (count > 0) this.F.burst(kind, at, { ...o, count: this.n(count) }); }
  private at(t: Body, r: number, f: number, y: number, out = v3()) {
    if (this.two && y > 0.1) return bikePoint(this.v, r, y, -f, out);
    out.x = t.x + t.fx * f - t.fz * r; out.y = this.y + y; out.z = t.z + t.fz * f + t.fx * r;
    return out;
  }
  private atBay(t: Body, ahead: number, y: number, out = v3()) {
    bend(this.v, 0, -(this.bay.f + ahead), out);
    return this.at(t, out.x, -out.z, y, out);
  }
  private carry(t: Body, k: number, most = 12) {
    const s = Math.min(k, most / Math.max(0.01, t.speed));
    return v3(t.vx * s, 0, t.vz * s);
  }
  private get rear() { return this.two ? 1 : 2; }

  private feel() {
    const S = this.ctx.services, p = this.v.position, env = S.env;
    this.ground = groundOf(S.world?.surfaceAt?.(p.x, p.z, p.y), env?.snow ?? 0);
    this.wet = Math.max(env?.wetness ?? 0, env?.rain ?? 0);
  }

  private kick(at: V3, count: number, scale: number, dir?: V3, vel?: V3) {
    const g = this.ground;
    if (g === 'water' || (g === 'hard' && this.wet > 0.5)) this.burst('splash', at, count * 2, { scale: scale * 0.9, dir, velocity: vel });
    else this.burst('dust', at, count, { scale: scale * this.size, dir, velocity: vel, radius: 0.25, color: g === 'hard' ? HAZE : undefined });
  }
  private scuff(t: Body, i: number, dx: number, dz: number, len: number, a = 0.7) {
    if (this.ground === 'water' || (this.two && i > 0)) return;
    const [r, f] = this.wheels[i], p = this.at(t, r, f, 0);
    p.x += dx * len * 0.3; p.z += dz * len * 0.3;
    this.F.decal(this.ground === 'hard' ? 'skid' : 'rut', p, { size: (this.ground === 'hard' ? 0.26 : 0.3) * Math.max(0.5, this.size), length: len, yaw: Math.atan2(-dx, -dz), opacity: a * (1 - this.wet * 0.5) });
  }

  hit(t: Body, s: Seam, kind: HitKind, k: number, native: number) {
    this.feel();
    const y = this.y, tx = -s.nz, tz = s.nx, m = 0.6 + k * 0.8;
    const own = native < 0 ? 1 : 0.8, vel = this.carry(t, 0.7, 16);
    const p = (o: number, h = 0.65, back = 0.1) => v3(s.x + tx * o - s.nx * back, y + h, s.z + tz * o - s.nz * back);
    const paint = typeof this.v.object?.userData?.paint === 'string' ? (this.v.object.userData.paint as string) : undefined;
    const spare = this.spared();
    const chips = (at: V3, c: number, dir: V3, color?: string, scale = 0.9) => !spare && this.burst('debris', at, c * (native > 0.1 ? 0.7 : 1), { dir, velocity: this.carry(t, 0.5, 8), scale, color });
    const fan = (c: number, up: number, scale = 1.1) => {
      for (const f of [-1, 1]) this.burst('sparks', p(f * s.half, 0.8), c * m * own, { dir: v3(tx * f - s.nx * 0.3, up, tz * f - s.nz * 0.3), velocity: vel, scale });
    };
    switch (kind) {
      case 'rear':
        fan(20, 0.8, 1.3);
        for (const f of [-1, 1]) {
          chips(p(f * s.half * 0.8, 0.8), 3 * m, v3(tx * f, 0.6, tz * f), LENS, 0.6);
          this.kick(p(f * s.half, 0.05), 2, 0.45, v3(tx * f, 0.3, tz * f), vel);
        }
        if (k > 0.3) for (let i = 0; i < this.rear; i++) this.scuff(t, i, s.nx, s.nz, 0.8 + k, 0.45);
        break;
      case 'side': {
        const way = tx * t.fx + tz * t.fz > 0 ? -1 : 1, bx = tx * way, bz = tz * way;
        for (let i = 0; i < 3; i++) this.burst('sparks', p(way * (i - 1) * s.half * 0.8, 0.55 + i * 0.08, 0.05), 22 * m * own, { dir: v3(bx - s.nx * 0.25, 0.6, bz - s.nz * 0.25), velocity: this.carry(t, 0.75, 18), scale: 1.4 });
        chips(p(0, 0.7), 4 * m, v3(bx, 0.5, bz), paint, 0.7);
        this.kick(p(way * s.half, 0.05), 3, 0.5, v3(bx, 0.3, bz), vel);
        for (let i = 0; i < this.wheels.length; i++) if (Math.sign(this.wheels[i][0]) === s.side) this.scuff(t, i, t.fx, t.fz, 1.6 + k * 1.5, 0.5);
        break;
      }
      case 'tbone':
        fan(36, 1.1, 1.7);
        this.burst('sparks', p(0, 1.5), 26 * m * own, { dir: v3(s.nx * 0.5, 1, s.nz * 0.5), velocity: vel, scale: 1.6 });
        for (const f of [-1, 1]) {
          chips(p(f * s.half, 1.1), 6 * m, v3(tx * f, 0.8, tz * f), GLASS, 0.55);
          chips(p(f * s.half * 0.6, 0.6), 4 * m, v3(tx * f, 0.6, tz * f), paint);
        }
        for (let i = 0; i < this.wheels.length; i++) {
          const [r, f] = this.wheels[i];
          this.kick(this.at(t, r * 1.2, f, 0.05), 3, 0.6, v3(s.nx, 0.35, s.nz));
          this.scuff(t, i, s.nx, s.nz, 0.9 + k * 1.2, 0.75);
        }
        break;
      case 'headon':
        fan(38, 1, 1.8);
        this.burst('sparks', p(0, 1.5), 30 * m * own, { dir: v3(0, 1, 0), velocity: vel, scale: 1.7 });
        for (const f of [-1, 1]) {
          chips(p(f * s.half, 0.8), 6 * m, v3(tx * f, 0.7, tz * f), GLASS, 0.55);
          chips(p(f * s.half, 0.6), 4 * m, v3(tx * f, 0.5, tz * f), paint, 1);
          this.burst('dust', p(f * s.half, 0.2), 3 * m, { dir: v3(tx * f, 0.4, tz * f), scale: 0.7, color: GRIT });
        }
        if (mayVent(this.ctx, this.v)) this.burst(this.ev ? 'smoke' : 'steam', this.atBay(t, 0, this.bay.y), 10 * m, { scale: 0.8 * this.size, radius: 0.4, color: this.ev ? GRIT : undefined });
        for (let i = this.rear; i < this.wheels.length; i++) this.scuff(t, i, s.nx, s.nz, 1 + k, 0.7);
        break;
      case 'pit': {
        const way = tx * t.fx + tz * t.fz > 0 ? -1 : 1, bx = tx * way, bz = tz * way;
        this.burst('sparks', p(way * 0.5, 0.75), 34 * m * own, { dir: v3(bx - s.nx * 0.4, 0.7, bz - s.nz * 0.4), velocity: this.carry(t, 0.8, 18), scale: 1.3 });
        this.burst('sparks', p(0, 1), 14 * m * own, { dir: v3(s.nx * 0.3, 1, s.nz * 0.3), velocity: vel, scale: 1.15 });
        chips(p(0, 0.8), 3 * m, v3(bx, 0.4, bz), undefined, 0.7);
        for (let i = 0; i < this.rear; i++) {
          const [r, f] = this.wheels[i];
          this.kick(this.at(t, r * 1.3, f - 0.3, 0.05), 5, 0.75, v3(s.nx, 0.3, s.nz), this.carry(t, 0.8, 16));
        }
        break;
      }
      default: { const never: never = kind; void never; }
    }
  }

  jolt(t: Body, k: number) {
    const at = this.atBay(t, 0, this.bay.y);
    this.burst('sparks', at, 10 + k * 20, { velocity: this.carry(t, 0.7) });
    if (mayVent(this.ctx, this.v)) this.burst('smoke', at, 2 + k * 4, { scale: 0.5 * this.size, color: '#77777a', velocity: this.carry(t, 0.6) });
  }

  launch(t: Body, c = 4) {
    this.feel();
    for (let i = 0; i < this.rear; i++) {
      const [r, f] = this.wheels[i];
      this.kick(this.at(t, r * 1.25, f - 0.4, 0.05), c, 0.6, v3(-t.fx, 0.35, -t.fz), this.carry(t, 0.4));
      this.scuff(t, i, t.fx, t.fz, 1.4, 0.55);
    }
  }

  press(t: Body, s: Seam | null, kind: 'pin' | 'box', hold: number, color: string) {
    if (kind === 'pin' && s) {
      const tx = -s.nz, tz = s.nx;
      for (const f of [-1, 1]) this.burst('sparks', v3(s.x + tx * f * (s.half + 0.2), this.y + 0.8, s.z + tz * f * (s.half + 0.2)), 12 + hold * 16, { dir: v3(tx * f, 1, tz * f), scale: 1.2 + hold * 0.4 });
    } else this.F.accent?.('pulse', this.at(t, 0, 0, 0), { strength: hold * 0.2, radius: t.hl * (2.3 - hold * 0.8), color });
    const i = this.rand() < 0.5 ? 0 : this.rear - 1, [r, f] = this.wheels[i];
    this.kick(this.at(t, r * 1.3, f - 0.3, 0.05), 1 + hold * 2, 0.4 + hold * 0.15, v3(-t.fx, 0.3, -t.fz));
  }

  caught(t: Body, s: Seam | null, kind: 'pin' | 'box', color: string) {
    this.feel();
    if (kind === 'pin') {
      if (s) {
        const tx = -s.nz, tz = s.nx;
        for (const f of [-1, 1]) {
          const at = v3(s.x + tx * f * s.half, this.y + 0.7, s.z + tz * f * s.half), dir = v3(tx * f, 0.9, tz * f);
          this.burst('sparks', at, 40, { dir, scale: 1.7 });
          if (!this.spared()) this.burst('debris', at, 5, { dir, scale: 0.8 });
        }
        const reach = Math.abs(s.nx * t.fx + s.nz * t.fz) * t.hl + Math.abs(s.nz * t.fx - s.nx * t.fz) * t.hw;
        this.burst('dust', v3(t.x + s.nx * reach, this.y + 0.3, t.z + s.nz * reach), 8, { scale: 0.8, radius: 1.2, color: GRIT });
      }
      for (let i = 0; i < this.rear; i++) this.kick(this.at(t, this.wheels[i][0] * 1.3, this.wheels[i][1], 0.05), 3, 0.55);
    } else {
      this.F.accent?.('pulse', this.at(t, 0, 0, 0), { strength: 0.4, radius: t.hl * 2, color });
      for (let i = 0; i < this.wheels.length; i++) this.kick(this.at(t, this.wheels[i][0] * 1.3, this.wheels[i][1], 0.05), 2, 0.55);
    }
  }

  wreck(t: Body, color: string | null) {
    const at = this.atBay(t, 0, this.bay.y + 0.1), vel = this.carry(t, 0.6);
    this.burst('sparks', at, 50, { velocity: vel, scale: 1.8 });
    if (!this.spared()) this.burst('debris', at, 8, { velocity: this.carry(t, 0.4, 6), scale: 0.9 });
    if (mayVent(this.ctx, this.v)) {
      this.burst('smoke', at, 10, { scale: 0.85 * this.size, color: SOOT, velocity: vel, radius: 0.4 });
      if (!this.ev) this.burst('steam', at, 12, { scale: 0.9 * this.size, velocity: vel, radius: 0.5 });
    }
    if (color) this.F.accent?.('pulse', this.at(t, 0, 0, 0), { strength: 0.35, radius: t.hl * 2, color });
  }


  private open(kind: FxKind, o: FxEmitterOpts): Stream {
    const at = v3(), vel = v3(), dir = v3(o.dir?.x ?? 0, o.dir?.y ?? 1, o.dir?.z ?? 0);
    const s: Stream = { at, vel, dir, e: this.F.emit(kind, () => at, { ...o, velocity: vel, dir }) };
    s.e.strength = 0;
    this.streams.push(s);
    return s;
  }
  private shut(s: Stream | null) {
    if (!s) return null;
    s.e.stop();
    const i = this.streams.indexOf(s);
    if (i >= 0) this.streams.splice(i, 1);
    return null;
  }
  private drive(s: Stream, t: Body, strength: number, keep: number) {
    s.e.strength = strength; s.vel.x = t.vx * keep; s.vel.z = t.vz * keep;
  }

  tick(t: Body, dt: number, wear: number, slide: number, fade: number, may: boolean, time: number) {
    if ((this.sense -= dt) <= 0) { this.sense = 0.3; this.feel(); }
    this.engine(t, dt, wear, fade, may, time);
    this.rubber(t, slide * fade);
  }

  private engine(t: Body, dt: number, wear: number, fade: number, may: boolean, time: number) {
    if (!mayVent(this.ctx, this.v)) { if (this.slot) this.cool(); return; }
    const W = plume(wear, this.ev, this.want), on = may && fade > 0.01 && this.ground !== 'water' && W.steam + W.grey + W.dark > 0.01;
    if (!on) { if (this.slot) this.cool(); return; }
    if (!this.slot) { if (smoking >= MOST) return; smoking++; this.slot = true; }
    const H = covered(this.v.driver === 'player' ? engineHealth(this.ctx, this.v) : this.v.health, this.ev, this.have);
    const top = (w: number, h: number) => Math.max(w * 0.35, w - h * 0.8) * fade;
    const fill = 1 + Math.min(1.2, t.speed / 14), surge = 0.8 + 0.3 * Math.sin(time * 2.3 + (this.v.id || 0));
    const z = this.size, { y, f } = this.bay, back = f < 0 ? 1 : -1;
    const st = top(W.steam, H.steam), gr = top(W.grey, H.grey), dk = top(W.dark, H.dark);
    if (st > 0.02) {
      const s = (this.steam ??= this.open('steam', { rate: 11, scale: 0.5 * z, radius: 0.3 }));
      this.atBay(t, back * 0.3, y, s.at); this.drive(s, t, st * surge * fill, 0.6);
    } else this.steam = this.shut(this.steam);
    if (gr > 0.02) {
      const s = (this.grey ??= this.open('smoke', { rate: 8, scale: 0.55 * z, radius: 0.25, color: '#7c7d82' }));
      this.atBay(t, 0, y, s.at); this.drive(s, t, gr * fill, 0.6);
    } else this.grey = this.shut(this.grey);
    if (dk > 0.02) {
      const s = (this.dark ??= this.open('smoke', { rate: 12, scale: 0.8 * z, radius: 0.3, color: SOOT }));
      this.atBay(t, 0, y + 0.05, s.at); this.drive(s, t, dk * fill, 0.6);
      if ((this.cough -= dt) <= 0 && W.dark > 0.4 && fade > 0.5) { this.cough = 1.2 + this.rand() * 1.8; this.burst('sparks', s.at, 6, { scale: 0.6, velocity: this.carry(t, 0.8) }); }
    } else this.dark = this.shut(this.dark);
  }
  private cool() {
    this.steam = this.shut(this.steam); this.grey = this.shut(this.grey); this.dark = this.shut(this.dark);
    if (this.slot) { smoking--; this.slot = false; }
  }

  private rubber(t: Body, slide: number) {
    const g = this.ground, native = clamp(this.v.slip ?? 0);
    const air = !!this.v.handling?.airborne;
    if (slide < 0.05 || air || g === 'water' || (g === 'hard' && this.wet > 0.5) || g !== this.tyreKind) {
      for (const s of this.tyres) this.shut(s);
      this.tyres.length = 0; this.tyreKind = g;
    }
    const live = slide >= 0.05 && !air && g !== 'water';
    if (live && !(g === 'hard' && this.wet > 0.5)) {
      const add = slide * (1 - 0.5 * ramp(0.3, 0.9, native));
      if (!this.tyres.length) for (let i = 0; i < this.rear; i++) this.tyres.push(this.open('dust', { rate: 12, scale: 0.7 * this.size, radius: 0.2, color: g === 'hard' ? HAZE : undefined }));
      this.tyres.forEach((s, i) => {
        const [r, f] = this.wheels[i], o = Math.sign(r);
        this.at(t, r + o * 0.3, f - 0.3, 0.05, s.at);
        s.dir.x = -t.fz * o; s.dir.y = 0.4; s.dir.z = t.fx * o;
        this.drive(s, t, add, 0.75);
      });
    }
    const mark = live && native < 0.24 && slide > 0.2;
    const kind: DecalKind = g === 'hard' ? 'skid' : 'rut';
    for (let i = 0; i < this.marks.length; i++) {
      const M = this.marks[i];
      if (!mark) { M.on = false; continue; }
      const [r, f] = this.wheels[i], x = t.x + t.fx * f - t.fz * r, z = t.z + t.fz * f + t.fx * r;
      const dx = x - M.x, dz = z - M.z, len = Math.hypot(dx, dz);
      if (!M.on || len > 4) { M.on = true; M.x = x; M.z = z; M.a = 0.15; continue; }
      if (len < 0.6) continue;
      M.a += clamp(slide * 0.8 - M.a, -0.3, 0.3);
      this.F.decal(kind, v3(M.x + dx / 2, this.y, M.z + dz / 2), { size: 0.28 * Math.max(0.5, this.size), length: len + 0.04, yaw: Math.atan2(-dx, -dz), opacity: M.a * (1 - this.wet * 0.5) });
      M.x = x; M.z = z;
    }
  }

  squeeze(s: Seam | null, k: number) {
    if (!s || k <= 0) { this.grind = this.shut(this.grind); return; }
    const g = (this.grind ??= this.open('sparks', { rate: 50, scale: 1.2 }));
    const f = Math.sin((this.ctx.time ?? 0) * 7) > 0 ? 1 : -1;
    g.at.x = s.x - s.nz * f * (s.half + 0.2); g.at.y = this.y + 0.75; g.at.z = s.z + s.nx * f * (s.half + 0.2);
    g.dir.x = -s.nz * f; g.dir.y = 0.8; g.dir.z = s.nx * f;
    g.e.strength = k;
  }

  clear() {
    this.cool();
    for (const s of this.streams) s.e.stop();
    this.streams.length = 0; this.tyres.length = 0; this.grind = null;
  }
}

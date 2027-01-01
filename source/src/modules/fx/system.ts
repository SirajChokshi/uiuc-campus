import { sunk } from '../player/sunk-floor.ts';
import { underfoot } from '../../core/paved-floors.ts';
import * as THREE from 'three/webgpu';
import { GROUP, type V3 } from '../../core/physics.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { Weather } from '../render/api.ts';
import type { DecalKind, FxEmitter, FxEmitterOpts, FxKind, FxOpts } from './api.ts';
import { BURST, Effects, RATE, type Emit, type RGB } from './effects.ts';
import type { Wind } from './pool.ts';
import { classify, Turf, type Surface } from './ground.ts';
import { Lamps } from './driving/lamps.ts';

export const QUALITY: Record<Quality, { density: number; range: number; cell: number }> = {
  low: { density: 0.4, range: 60, cell: 96 },
  medium: { density: 0.7, range: 90, cell: 128 },
  high: { density: 1, range: 120, cell: 128 },
  ultra: { density: 1.4, range: 160, cell: 128 },
};

const DOWN = { x: 0, y: -1, z: 0 };
const tmpColor = new THREE.Color();
export const rgbOf = (c: string | number): RGB => { tmpColor.set(c); return [tmpColor.r, tmpColor.g, tmpColor.b]; };

interface Emitter extends FxEmitter { kind: FxKind; at: V3 | (() => V3 | null); o: Emit; rate: number; left: number; acc: number; dead: boolean }

export class Fx {
  readonly ctx: Ctx;
  readonly fx: Effects;
  readonly q: (typeof QUALITY)[Quality];
  private turf: Turf;
  readonly wind: Wind = { x: 0, z: 0 };
  readonly lamps = new Lamps();
  readonly counts = { scrape: 0 };
  dark = 0;
  gust = 0;
  rain = 0;
  wet = 0;
  snow = 0;
  indoors = false;
  private get inside() { return !!this.ctx.services.interiors?.inside || !!this.ctx.services.env?.indoors; }
  readonly fire = { x: 0, y: 0, z: 0, d: 0, power: 0, hold: 0 };
  readonly cam = new THREE.Vector3();
  readonly emitters: Emitter[] = [];
  private recent: { kind: FxKind; x: number; z: number; t: number }[] = [];
  private queue: (() => void)[] = [];

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.q = QUALITY[ctx.config.quality] ?? QUALITY.high;
    this.fx = new Effects(ctx.rng('fx'), this.q.density);
    this.turf = new Turf(ctx.data);
    this.fx.floorAt = (x, y, z) => this.floor(x, y, z);
    this.fx.onFire = (at, power) => {
      const f = this.fire, d = Math.hypot(at.x - this.cam.x, at.z - this.cam.z);
      if (d > 60 || (f.hold > 0 && d > f.d + 2)) return;
      f.x = at.x; f.y = at.y; f.z = at.z; f.d = d; f.power = Math.min(power, 3); f.hold = 0.3;
    };
  }

  get weather(): Weather { return this.ctx.services.env?.weather ?? 'clear'; }

  ground(x: number, z: number, nearY?: number) {
    const y = this.ctx.services.world?.groundY(x, z, nearY);
    return Number.isFinite(y) ? y! : this.ctx.geo.height(x, z);
  }

  floor(x: number, y: number, z: number) {
    const g = this.ground(x, z, y);
    const room = this.inside ? this.ctx.services.interiors?.floor?.floorY : undefined;
    if (this.inside || (y - g > 1.5 && this.ctx.geo.buildingAt(x, z))) {
      const hit = this.ctx.physics.raycast({ x, y: y + 0.3, z }, DOWN, 30, sunk(this.ctx.physics, x, y, z) ? GROUP.static : GROUP.ground | GROUP.static);
      if (hit) return hit.point.y;
      if (this.inside) return room ?? this.ctx.services.player?.position.y ?? y;
    }
    return g;
  }

  surface(x: number, z: number, key?: string, nearY?: number): Surface {
    const S = this.ctx.services, k = key ?? underfoot(S, S.world?.surfaceAt(x, z, nearY), x, nearY, z), y = nearY ?? S.player?.position.y;
    const s = this.turf.refine(classify(y !== undefined && S.homes?.footing ? S.homes.footing(x, y, z, k) : k), x, z);
    return (this.ctx.services.env?.snow ?? this.snow) > 0.4 && s.kind !== 'water' && !this.indoors ? classify('snow') : s;
  }

  near(x: number, z: number, range = this.q.range) {
    const dx = x - this.cam.x, dz = z - this.cam.z;
    return dx * dx + dz * dz < range * range;
  }

  private opts(o: FxOpts = {}): Emit {
    const { color, ...rest } = o;
    const e: Emit = color === undefined ? rest : { ...rest, rgb: rgbOf(color) };
    if (e.scale === undefined && this.inside) e.scale = 0.4;
    return e;
  }

  burst(kind: FxKind, at: V3, o?: FxOpts) {
    if (!Object.hasOwn(BURST, kind) || !at) return;
    this.recent.push({ kind, x: at.x, z: at.z, t: this.ctx.time });
    if (this.recent.length > 32) this.recent.shift();
    if (this.ctx.time > 0 && !this.near(at.x, at.z, this.q.range * 2.5)) return;
    const e = this.opts(o);
    if (kind === 'dust' && !e.rgb && !this.indoors) {
      const surf = this.surface(at.x, at.z);
      if (surf.kind !== 'water' && at.y - this.ground(at.x, at.z, at.y) < 1.5) e.rgb = surf.color;
    }
    this.fx.emit(kind, at, e);
  }

  auto(kind: FxKind, at: V3, o: Emit) {
    if (!this.claimed(kind, at)) this.fx.emit(kind, at, o);
  }
  claimed(kind: FxKind, at: V3, r = 8) {
    return this.recent.some((e) => e.kind === kind && this.ctx.time - e.t < 0.3 && Math.hypot(e.x - at.x, e.z - at.z) < r);
  }
  defer(f: () => void) { if (this.queue.length < 64) this.queue.push(f); }

  emitter(kind: FxKind, at: V3 | (() => V3 | null), o: FxEmitterOpts = {}): FxEmitter {
    const src = typeof at === 'function' ? at : { x: at.x, y: at.y, z: at.z };
    const e: Emitter = {
      kind, at: src, o: { ...this.opts(o), stream: true }, rate: o.rate ?? RATE[kind] ?? 0, left: o.duration ?? Infinity,
      acc: 0, strength: 1, dead: !Object.hasOwn(BURST, kind), stop() { this.dead = true; },
    };
    if (!e.dead) this.emitters.push(e);
    return e;
  }

  decal(kind: DecalKind, at: V3, o: { size?: number; length?: number; yaw?: number; opacity?: number } = {}) {
    const w = o.size ?? 1.5, base = this.floor(at.x, at.y, at.z), flat = Math.abs(base - this.ground(at.x, at.z, at.y)) > 0.05;
    this.fx.decals.stamp(kind, at.x, at.z, w, o.length ?? w, o.yaw ?? this.fx.r(0, 6.28), this.fx.now, o.opacity ?? 1,
      (x, z) => (flat ? base : this.ground(x, z, base)) + DECAL_LIFT);
  }

  update(dt: number) {
    const env = this.ctx.services.env, w = this.weather, t = this.ctx.time;
    this.cam.copy(this.ctx.camera.position);
    this.indoors = this.inside;
    this.fx.now = t;
    this.fire.hold -= dt;
    this.rain = env?.rain ?? (w === 'storm' ? 1 : w === 'rain' ? 0.6 : 0);
    this.wet = Math.max(env?.wetness ?? 0, this.rain);
    this.snow = env?.snow ?? (w === 'snow' ? 1 : 0);
    this.dark = this.indoors ? 0 : env?.night ?? 0; this.fx.dark = this.indoors ? 0.6 : this.dark;
    this.gust = Math.max(0, Math.sin(t * 0.31) * 0.6 + Math.sin(t * 0.83 + 1) * 0.4);
    const k = this.indoors ? 0 : 0.35 + this.gust * 0.3;
    this.wind.x = (env?.wind?.x ?? 2) * k; this.wind.z = (env?.wind?.z ?? -1.5) * k;

    try { for (const f of this.queue) f(); } finally { this.queue.length = 0; }

    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      if (e.dead || (e.left -= dt) <= 0) { e.dead = true; this.emitters.splice(i, 1); continue; }
      const p = typeof e.at === 'function' ? e.at() : e.at;
      if (!p || e.strength <= 0 || !this.near(p.x, p.z, this.q.range * 1.5)) continue;
      e.acc += e.rate * e.strength * this.q.density * this.fx.load * dt;
      const n = Math.floor(e.acc);
      if (n > 0) { e.acc -= n; e.o.count = n; this.fx.emit(e.kind, p, e.o); }
    }
  }

  simulate(dt: number) {
    this.fx.soft.step(dt, this.wind);
    this.fx.chips.step(dt, this.wind);
  }
}

export const DECAL_LIFT = 0.03;

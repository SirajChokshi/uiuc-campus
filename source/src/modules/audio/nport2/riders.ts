
import type { Vehicle } from '../../vehicles/api.ts';
import { groundOf } from '../action/model.ts';
import type { Part, Stage } from '../action/stage.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { SOUNDS, type SoundDef, type Surface } from '../library.ts';
import type { Mixer, Voice } from '../mixer.ts';
import { RIDER_TICKS } from './riders-sound.ts';

export interface Kind {
  tire: number; tirePitch: number;
  chain: number; hub: number;
  motor: number; motorPitch: number;
}
const kind = (tire: number, tirePitch: number, chain: number, hub: number, motor = 0, motorPitch = 1): Kind => ({ tire, tirePitch, chain, hub, motor, motorPitch });
export const KINDS = {
  bike: kind(1, 1.05, 1, 1),
  mountain: kind(1.2, 0.92, 1, 1.1),
  fixie: kind(0.95, 1.1, 1, 0),
  ebike: kind(1.05, 1, 0.6, 0.8, 0.8, 1.25),
  cargo: kind(1.25, 0.88, 0.5, 0.6, 1, 0.88),
  veo: kind(1.2, 0.95, 0, 0, 1, 1),
  scooter: kind(1.15, 1.05, 0, 0, 1, 1.15),
};

export function kindOf(v: Vehicle): Kind | null {
  const e = v.object?.userData?.electric;
  if (v.kind === 'scooter') return e === false ? null : KINDS.scooter;
  if (v.kind !== 'bike') return null;
  const id = v.modelId ?? '';
  if (id.includes('veo')) return KINDS.veo;
  if (e === true) return /cargo|fat/.test(id) ? KINDS.cargo : KINDS.ebike;
  return /fix/.test(id) ? KINDS.fixie : /mountain|mtb/.test(id) ? KINDS.mountain : KINDS.bike;
}

export function tireOn(s: Surface, wet: number) {
  const g = groundOf(s);
  if (g === 'soft' || g === 'carpet') return 'passrider_grass';
  if (g === 'loose') return 'passrider_loose';
  if (g === 'water' || wet > 0.4) return 'passrider_wet';
  return s === 'brick' || s === 'wood' || s === 'metal' || s === 'stairs' ? 'passrider_joints' : 'passrider_paving';
}

export const REACH = 24;
const RANGE = 8;
export const fade = (d: number) => (2.5 / Math.max(d, 2)) ** 1.35 * (1 - smoothstep(REACH - 9, REACH - 1, d));
const panner = (d: number) => (d <= RANGE ? 1 : RANGE / (RANGE + 1.3 * (d - RANGE)));
export const shiftOf = (closing: number) => clamp(1 + closing / 130, 0.88, 1.12);
export const rushOf = (rel: number, d: number) => smoothstep(2.5, 10, rel) * (1 - smoothstep(1.5, 6, d));

const ease = (x: number, to: number, rate: number, dt: number) => x + (to - x) * (1 - Math.exp(-dt * rate));
const sound = (n: string) => SOUNDS.get(n)!;

export class Effort {
  drive = 0; coast = 0;
  brake = 0;
  private last = NaN; private accel = 0; private on = true; private clock: number; private glide = 0; private next: number; private seed: number;

  constructor(seed: number) { this.seed = seed; this.clock = 0; this.next = 2 + (seed % 5); }

  step(dt: number, v: number, throttle: number | undefined, braking: boolean, glides: boolean) {
    const first = Number.isNaN(this.last);
    if (first) this.last = v;
    const dv = (v - this.last) / Math.max(dt, 1e-3); this.last = v;
    if (Math.abs(dv) < 30) this.accel = ease(this.accel, dv, 5, dt);
    const told = typeof throttle === 'number' && throttle > 0 ? throttle : null;
    if (braking || this.accel < -0.6 || (told !== null && told < 0.12)) this.on = false;
    else if (this.accel > -0.25 && (told === null || told > 0.2)) this.on = true;
    if (glides && Math.abs(this.accel) < 0.4 && v > 3.5) {
      this.clock += dt;
      if (this.glide > 0) this.glide -= dt;
      else if (this.clock > this.next) { this.glide = 1.2 + (this.seed % 4) * 0.3; this.clock = 0; this.seed = (this.seed * 31 + 7) % 997; this.next = 4 + (this.seed % 6); }
    } else this.glide = 0;
    const on = this.on && this.glide <= 0;
    const want = on ? clamp(0.6 + 0.35 * this.accel, 0.4, 1) : 0, k = first ? 1e3 : on ? 7 : 9;
    this.drive = ease(this.drive, want, k, dt);
    this.coast = ease(this.coast, on ? 0 : 1, first ? 1e3 : 14, dt);
    this.brake = ease(this.brake, braking ? smoothstep(0.8, 4, -this.accel) : 0, 8, dt);
  }
}

class Layer {
  private v: Voice | null = null; private dead = false;
  constructor(m: Mixer, as: SoundDef, name: string, at: { x: number; y: number; z: number }, cheap: boolean) {
    m.load(sound(name), (x) => { if (!this.dead) this.v = m.start(as, x, { at, volume: 0, range: RANGE, cutoff: 6000, outside: true, cheap }, true); });
  }
  set(g: number, rate: number, cut: number, at: { x: number; y: number; z: number }) {
    const v = this.v;
    if (!v) return;
    v.setVolume(g < 0.004 ? 0 : g);
    if (g < 0.004) return;
    v.setPitch(rate); v.setCutoff(cut); v.setPosition(at);
  }
  stop() { this.dead = true; this.v?.stop(0.25); this.v = null; }
}

class Passer {
  readonly v: Vehicle; readonly k: Kind; readonly e: Effort; readonly quirk: number;
  readonly at = { x: 0, y: 0, z: 0 };
  private m: Mixer; private as: SoundDef;
  tire: Layer | null = null; tireName = '';
  chain: Layer | null = null; hub: Layer | null = null; motor: Layer | null = null; rush: Layer | null = null;
  d = 0; rel = 0; closing = 0; age = 0; look = 0; owed = 0; still = 0; private fresh = true;

  constructor(m: Mixer, v: Vehicle, k: Kind) {
    this.m = m; this.v = v; this.k = k;
    const seed = Math.abs(Math.imul((v.id || 0) + 1, 2654435761) >>> 12);
    this.e = new Effort(seed % 997); this.quirk = 0.95 + (seed % 11) / 100;
    this.as = sound(v.kind === 'bike' ? 'engine_bike' : 'engine_scooter');
    this.at.x = v.position.x; this.at.y = v.position.y + 0.6; this.at.z = v.position.z;
    if (k.motor) this.motor = this.layer('passrider_motor', false);
    if (k.chain) this.chain = this.layer('passrider_chain', !!k.motor);
  }
  layer(name: string, cheap: boolean) { return new Layer(this.m, this.as, name, this.at, cheap); }
  ground(name: string) {
    if (name === this.tireName) return;
    this.tire?.stop(); this.tireName = name; this.tire = this.layer(name, false);
  }
  place(vx: number, vz: number, dt: number) {
    const v = this.v, l = this.m.listener, sp = v.speed || 0, p = v.position;
    this.at.x = p.x; this.at.y = p.y + 0.6; this.at.z = p.z;
    const cx = p.x - l.x, cz = p.z - l.z, rx = -Math.sin(v.yaw) * sp - vx, rz = -Math.cos(v.yaw) * sp - vz, h = Math.hypot(cx, cz);
    this.d = Math.hypot(cx, (this.at.y - l.y) * 0.5, cz); this.rel = Math.hypot(rx, rz);
    const c = -(cx * rx + cz * rz) / Math.max(h, 2);
    this.closing = this.fresh ? c : ease(this.closing, c, 20, dt); this.fresh = false;
  }
  stop() { for (const l of [this.tire, this.chain, this.hub, this.motor, this.rush]) l?.stop(); }
}

export class Riders implements Part {
  readonly all = new Map<Vehicle, Passer>();
  private s: Stage; private m: Mixer;
  private best: Vehicle[] = []; private ranks: number[] = [];
  private pickT = 0; private share = 1; private vx = 0; private vz = 0; private lx = NaN; private lz = NaN;
  private warmed = false;

  constructor(s: Stage) { this.s = s; this.m = s.m; }

  update(dt: number) {
    if (!(dt > 0)) return;
    const S = this.s.ctx.services, me = S?.player, list = S?.vehicles?.all, l = this.m.listener;
    if (!me || !list || !l) return;
    if (this.s.e) this.s.e.elsewhere = voicesRider;
    const self = me.vehicle ?? null;
    if (self) { this.vx = -Math.sin(self.yaw) * (self.speed || 0); this.vz = -Math.cos(self.yaw) * (self.speed || 0); }
    else if (me.velocity) { this.vx = me.velocity.x || 0; this.vz = me.velocity.z || 0; }
    else {
      const dx = l.x - this.lx, dz = l.z - this.lz, ok = Math.abs(dx) + Math.abs(dz) < 3;
      this.vx = ease(this.vx, ok ? dx / dt : 0, 10, dt); this.vz = ease(this.vz, ok ? dz / dt : 0, 10, dt);
    }
    this.lx = l.x; this.lz = l.z;
    if ((this.pickT -= dt) <= 0) { this.pickT = 0.2; this.pick(list, self); }
    if (!this.all.size) return;
    const wet = S.env?.wetness || 0;
    for (const p of this.all.values()) {
      if (p.v === self) { p.stop(); this.all.delete(p.v); continue; }
      this.step(p, dt, wet);
    }
  }

  private pick(list: readonly Vehicle[], self: Vehicle | null) {
    const l = this.m.listener, best = this.best, ranks = this.ranks, most = this.m.maxVoices > 20 ? 3 : 1;
    best.length = ranks.length = 0;
    let crowd = 0;
    for (let j = 0; j < list.length; j++) {
      const v = list[j];
      if (!v || (v.kind !== 'bike' && v.kind !== 'scooter') || v === self || !v.position) continue;
      const sp = Math.abs(v.speed) || 0, had = this.all.has(v);
      if (sp < (had ? 0.3 : 0.8)) continue;
      const cx = v.position.x - l.x, cz = v.position.z - l.z;
      if (Math.abs(cx) > REACH || Math.abs(cz) > REACH || Math.abs(v.position.y - l.y) > 8) continue;
      const d = Math.hypot(cx, cz) || 0.1;
      if (d > REACH || !kindOf(v)) continue;
      if (d < 12) crowd++;
      const c = -(cx * (-Math.sin(v.yaw) * v.speed - this.vx) + cz * (-Math.cos(v.yaw) * v.speed - this.vz)) / d;
      const r = d - clamp(c, -10, 15) * 0.5 - (had ? 4 : 0);
      let i = best.length;
      if (i === most) { if (r >= ranks[i - 1]) continue; i--; }
      while (i > 0 && ranks[i - 1] > r) { best[i] = best[i - 1]; ranks[i] = ranks[i - 1]; i--; }
      best[i] = v; ranks[i] = r;
    }
    for (const [v, p] of this.all) if (!best.includes(v)) { p.stop(); this.all.delete(v); }
    this.share = crowd > 2 ? 1 / Math.sqrt(1 + (crowd - 2) * 0.8) : 1;
    if (best.length && !this.warmed) { this.warmed = true; this.m.prewarm(['passrider_freewheel', 'passrider_rush'].map(sound)); }
    for (const v of best) if (!this.all.has(v)) this.all.set(v, new Passer(this.m, v, kindOf(v)!));
  }

  private step(p: Passer, dt: number, wet: number) {
    p.owed += dt;
    if (p.d > 14 && p.owed < 0.06) return;
    dt = p.owed; p.owed = 0;
    const v = p.v, k = p.k, e = p.e, sp = Math.abs(v.speed) || 0, full = this.m.maxVoices > 20;
    p.place(this.vx, this.vz, dt);
    e.step(dt, sp, v.throttle, !!v.braking, k.hub > 0 && !k.motor);
    if ((p.look -= dt) <= 0) { p.look = 0.5; p.ground(tireOn(this.s.out?.ground?.(v) ?? 'asphalt', wet)); }
    p.age += dt;

    const g = (fade(p.d) / panner(this.m.dist(p.at))) * clamp(p.age / 0.3) * this.share;
    const sh = shiftOf(p.closing) * p.quirk, pace = clamp(sp / 6, 0, 2.2), moving = smoothstep(0.3, 2, sp);
    const cut = (2500 + 7000 * clamp(pace / 1.5)) * Math.exp(-Math.max(0, p.d - 3) / 14) * (1 + clamp(p.closing / 20, -0.3, 0.3)) + 600;
    const at = p.at;

    p.tire?.set(g * k.tire * moving * (0.25 + 0.75 * pace ** 0.9) * (1 + 0.25 * e.brake), k.tirePitch * (0.75 + 0.25 * Math.min(pace, 2)) * sh, cut, at);
    p.chain?.set(g * k.chain * moving * (k.hub ? e.drive * 1.5 : 0.6 + 0.6 * e.drive), clamp(0.8 + 0.2 * pace, 0.8, 1.3) * sh, cut, at);
    if (k.hub && full) {
      if (!p.hub && e.coast > 0.3 && p.d < 16) p.hub = p.layer('passrider_freewheel', true);
      p.hub?.set(g * k.hub * e.coast * smoothstep(0.6, 2.5, sp), clamp((sp * 7) / RIDER_TICKS, 0.6, 1.6) * sh, cut + 1500, at);
    }
    p.motor?.set(g * k.motor * smoothstep(0.3, 2.5, sp) * (0.25 + 1.1 * e.drive + 0.3 * e.brake) * lerp(0.8, 1.1, clamp(pace)), k.motorPitch * (0.45 + 0.6 * pace ** 0.85) * sh, cut * (0.5 + 0.6 * e.drive), at);
    if (full) {
      const r = rushOf(p.rel, p.d) * moving;
      if (!p.rush && r > 0.05) p.rush = p.layer('passrider_rush', true);
      if (p.rush) {
        p.rush.set(g * r, (0.8 + clamp(p.rel / 20) * 0.5) * sh, 1200 + 5000 * r, at);
        p.still = r > 0.02 ? 0 : p.still + dt;
        if (p.still > 1) { p.rush.stop(); p.rush = null; p.still = 0; }
      }
    }
  }
}

export const voicesRider = (v: Vehicle) => (v.kind === 'bike' || v.kind === 'scooter') && kindOf(v) !== null;

export function riders(s: Stage): Part | null {
  if (typeof s.m?.start !== 'function' || typeof s.m.ac?.createBuffer !== 'function') return null;
  return new Riders(s);
}

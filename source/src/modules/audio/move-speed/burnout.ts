
import type { Vehicle } from '../../vehicles/api.ts';
import { throughCabin } from '../action/model.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Tune } from '../engineaudio/classes.ts';

interface Layer { volume: number; pitch: number; cutoff: number }
interface Layers { squeal: Layer; scrub: Layer; howl: Layer; live: boolean }
export interface Burning { burnout?: number; driven?: 'front' | 'rear' | 'all' }

export const burnOf = (v: Vehicle) => clamp((v.handling as Burning | undefined)?.burnout || 0);

const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));
const wander = (t: number) => 0.55 * Math.sin(t * 1.9) + 0.3 * Math.sin(t * 4.3 + 2.1) + 0.15 * Math.sin(t * 9.7 + 0.7);

const WHEEL_SPEED = 14;

const AXLES = {
  rear: { gain: 1, pitch: 1, howl: 0.42 },
  front: { gain: 0.9, pitch: 1.07, howl: 0.3 },
  all: { gain: 1.06, pitch: 0.96, howl: 0.55 },
};

export class Burn {
  spin = 0;
  share = 0;
  heat = 0;
  held = 0;
  on = false;
  private car: Vehicle | null = null;
  private laid = false;
  private clock = 0;
  private sway = 0; private yaw = 0;

  private reset(v: Vehicle | null) { this.car = v; this.spin = this.share = this.heat = this.held = this.sway = 0; this.on = false; this.yaw = v?.yaw || 0; }

  get wheels() { return this.spin * WHEEL_SPEED; }

  follow(L: Layers, dt: number, v: Vehicle, gas: number, air: boolean, hard: boolean, wet: number, cabin: number) {
    this.step(dt, v, gas, air);
    this.voice(L, v, hard, wet, cabin);
  }

  step(dt: number, v: Vehicle, gas: number, air: boolean) {
    if (v !== this.car) this.reset(v);
    const b = air ? 0 : burnOf(v);
    const dyaw = Math.atan2(Math.sin((v.yaw || 0) - this.yaw), Math.cos((v.yaw || 0) - this.yaw));
    this.yaw = v.yaw || 0;
    if (b <= 0 && this.share <= 0) { this.heat = Math.max(0, this.heat - dt * 0.3); return; }
    this.clock += dt;
    this.on = b > 0 && !!v.braking && gas > 0.3;
    this.held = this.on ? this.held + dt : 0;
    this.spin = ease(this.spin, b, b > this.spin ? 5 : 9, dt);
    const away = smoothstep(1.5, 6, Math.abs(v.speed) || 0);
    this.share = this.on ? 1 : b > 0 ? lerp(1, smoothstep(0.2, 0.9, b), away) : 0;
    this.heat = clamp(this.heat + (this.on ? dt * 0.6 * b : -dt * 0.8));
    this.sway = ease(this.sway, clamp(Math.abs(dyaw) / Math.max(dt, 1e-3) / 0.8), 5, dt);
    if (b <= 0) this.spin = 0;
  }

  voice(L: Layers, v: Vehicle, hard: boolean, wet: number, cabin: number) {
    const k = this.share;
    if (k <= 0 && !this.laid) return;
    this.laid = k > 0;
    if (!L.live) L.squeal.volume = L.scrub.volume = L.howl.volume = 0;
    if (k <= 0) return;
    const A = AXLES[(v.handling as Burning).driven ?? 'rear'] ?? AXLES.rear;
    const s = this.spin, t = this.clock, w = wander(t), w2 = wander(t * 1.31 + 17);
    const grab = 0.07 * Math.sin(t * 13 + 1.5 * Math.sin(t * 2.7));
    const build = smoothstep(0.05, 0.9, s), Q = L.squeal, C = L.scrub, Y = L.howl;
    const mix = (l: Layer, volume: number, pitch: number, cutoff: number) => {
      const w = l.volume > 0.01 ? k : 1;
      l.volume = lerp(l.volume, volume, k); l.pitch = lerp(l.pitch, pitch, w); l.cutoff = lerp(l.cutoff, cutoff, w);
    };
    if (!hard) {
      mix(Q, 0.7 * build * (1 + 0.12 * w2 + grab), 0.9 + 0.15 * s + 0.04 * w, throughCabin(cabin, 5000 + 7000 * s, 1800));
      return;
    }
    const damp = 1 - wet * 0.55;
    const heavy = v.kind === 'van' || v.kind === 'ambulance' || v.kind === 'pickup' || v.kind === 'suv' ? 0.95 : v.kind === 'sports' || v.kind === 'hatchback' ? 1.03 : 1;
    const note = (0.9 + 0.2 * s - 0.05 * this.heat + 0.04 * this.sway + 0.035 * w) * A.pitch * heavy;
    mix(Q, 0.52 * A.gain * build * lerp(0.85, 1, this.heat) * (1 + 0.14 * w2 + grab) * damp, note, throughCabin(cabin, (3000 + 6500 * s) * (1 - wet * 0.55), 1500));
    mix(C, 0.44 * build * lerp(0.8, 1.1, this.heat) * (1 + 0.12 * w) * (1 - wet * 0.4), 0.92 + 0.14 * s + 0.02 * w2, throughCabin(cabin, (2000 + 3500 * s) * (1 - wet * 0.4), 1300));
    const howled = Y.volume > 0.01 ? k : 1;
    Y.volume = Math.max(Y.volume, k * A.howl * build * lerp(0.4, 1, this.heat) * (1 + 0.3 * this.sway) * (1 + 0.15 * w) * (1 - wet * 0.5));
    Y.pitch = lerp(Y.pitch, (0.82 + 0.16 * s - 0.03 * w) * A.pitch, howled);
  }
}

export class Flare {
  private spin = 0; private clock = 0; private chop = 0;
  load = 1;

  revs(dt: number, T: Tune, target: number, loose: number, burn: number, gas: number, holding: boolean) {
    this.load = 1;
    if (burn <= 0 && this.spin < 0.01) { this.spin = 0; return target + loose; }
    const R = T.range, span = R.top - R.idle;
    this.clock += dt;
    this.spin = ease(this.spin, burn * smoothstep(0.2, 0.6, gas), burn > this.spin ? lerp(7, 11, T.sport) : 5, dt);
    const at = lerp(R.easy, R.hard, lerp(0.75, 1, smoothstep(0.55, 1, burn))) + span * (0.03 * wander(this.clock * 1.2) + 0.02 * T.sport);
    let rpm = at;
    const keen = smoothstep(0.5, 0.9, T.sport) * smoothstep(0.9, 1, burn) * (holding ? 1 : 0);
    this.chop = keen > 0 ? (this.chop + dt * 7) % 1 : 0;
    if (keen > 0) { const cut = this.chop < 0.35 ? keen : 0; rpm -= span * 0.035 * cut; this.load = 1 - 0.35 * cut; }
    return Math.max(target + loose * (1 - this.spin), lerp(R.idle, Math.min(rpm, R.top - span * 0.02), this.spin));
  }
}

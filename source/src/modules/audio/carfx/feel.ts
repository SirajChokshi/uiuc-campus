import type { Vehicle } from '../../vehicles/api.ts';
import { groundOf, type Cue, type Stuff } from '../action/model.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Surface } from '../library.ts';

export const paved = (s: Surface) => s === 'asphalt' || s === 'concrete' || s === 'tile';
export const roarOf = (s: Surface, speed: number) => (paved(s) ? smoothstep(11, 34, speed) * 0.85 : 0);

export const strainOf = (load: number, speed: number) => smoothstep(0.7, 1.05, load || 0) * smoothstep(7, 16, speed) * 0.45;

export const breezeOf = (speed: number) => clamp((speed - 11) / 36) ** 1.4;

export function crossing(from: Surface, to: Surface, speed: number): Cue | null {
  const a = groundOf(from), b = groundOf(to), k = smoothstep(3, 22, speed);
  if (k <= 0.05 || a === b) return null;
  const volume = lerp(0.3, 0.75, k);
  if (b === 'water') return { name: 'puddle_hit', volume: volume + 0.2 };
  if (b === 'soft') return { name: 'turf_tear', volume: volume * 0.8 };
  if (b === 'loose' && to !== 'snow') return { name: 'tire_gravel_kick', volume: volume * 0.8 };
  if (b === 'hard' && (a === 'loose' || a === 'soft')) return { name: 'tire_gravel_kick', volume: volume * 0.45 };
  return null;
}

export const puddleIn = (x: number, z: number, wet: number) => {
  if (wet < 0.5) return false;
  const h = Math.sin(Math.floor(x / 7) * 269.5 + Math.floor(z / 7) * 183.3) * 43758.5453;
  return h - Math.floor(h) < (wet - 0.45) * 0.4;
};

export function aftermath(k: number, stuff: Stuff, heavy: boolean, glance: boolean, detail: boolean, rand: () => number): Cue[] {
  const out: Cue[] = [], low = heavy ? 0.9 : 1;
  if (stuff === 'hedge') return out;
  if (k > 0.25) out.push({ name: 'body_settle', volume: 0.45 + k * 0.55, pitch: low, delay: 0.25 + rand() * 0.1 });
  if (detail && k > 0.5 && !glance && rand() < 0.4 + (k - 0.5) * 2) out.push({ name: 'crash_settle', volume: 0.45 + k * 0.6, pitch: heavy ? 0.92 : 1, delay: 0.6 + rand() * 0.5 });
  return out;
}

const groundKick = (s: Surface, volume: number): Cue => (groundOf(s) === 'soft' ? { name: 'turf_tear', volume } : { name: 'tire_gravel_kick', volume });

export type Edge = 'start' | 'end' | null;
export class Latch {
  on = false; held = 0;
  private other = 0;
  step(dt: number, enter: boolean, leave: boolean, hold = 0.15): Edge {
    if (this.on) this.held += dt;
    this.other = (this.on ? leave : enter) ? this.other + dt : 0;
    if (this.other <= 0 || (this.on && this.other < hold)) return null;
    this.other = 0; this.on = !this.on;
    if (this.on) this.held = 0;
    return this.on ? 'start' : 'end';
  }
  reset() { this.on = false; this.held = this.other = 0; }
}

export const howlVolume = (drift: number, speed: number) => 0.7 * smoothstep(0.25, 1, drift) * smoothstep(5, 16, speed);
export const howlPitch = (angle: number, speed: number) => 0.8 + clamp(speed / 35) * 0.3 + clamp(Math.abs(angle)) * 0.15;

export function driftCue(edge: Edge, s: Surface, held: number, speed: number): Cue | null {
  const g = groundOf(s);
  if (g === 'water' || !edge) return null;
  if (edge === 'start') { const volume = 0.6 + clamp(speed / 30) * 0.5; return g === 'hard' ? { name: 'drift_bite', volume } : groundKick(s, volume); }
  return held > 0.6 && speed > 6 && g === 'hard' ? { name: 'drift_catch', volume: 0.9 } : null;
}

export function slamCues(s: Surface, force: number, air: number, heavy: boolean, cabin: number): Cue[] {
  const k = smoothstep(2, 9, force), g = groundOf(s), p = heavy ? 0.8 : 1, out: Cue[] = [];
  if (g === 'water') return out;
  if (force > 3.5 || air > 0.6) out.push({ name: 'chassis_slam', volume: (0.5 + k * 0.8) * 0.75 * (g === 'hard' ? 1 : 0.7), pitch: p });
  if (cabin > 0 && force > 3.5) out.push({ name: 'hit_cabin', volume: (0.3 + k * 0.5) * cabin, pitch: p, delay: 0.03 });
  if (g === 'soft' || g === 'loose') out.push(groundKick(s, 0.5 + k * 0.6));
  return out;
}

export interface BrakeIn {
  speed: number;
  braking: boolean; handbrake: boolean;
  emergency?: number;
}

export class Brakes {
  began = 0;
  harsh = 0;
  halted = 0;
  private on = false; private due = 0;
  private car: Vehicle | null = null;
  private b: BrakeIn = { speed: 0, braking: false, handbrake: false };

  follow(dt: number, v: Vehicle, handbrake: boolean, jumped: boolean) {
    if (jumped || v !== this.car) { this.reset(); this.car = v; }
    const b = this.b, h = v.handling;
    b.speed = v.speed || 0; b.braking = !!v.braking; b.handbrake = h?.handbrake ?? handbrake; b.emergency = h?.emergency;
    this.step(dt, b);
  }

  reset() { this.began = this.harsh = this.halted = this.due = 0; this.on = false; }

  step(dt: number, b: BrakeIn) {
    const sp = Math.abs(b.speed) || 0, e = b.emergency ?? 0;
    this.began = e > 0 && !this.on ? e : 0; this.on = e > 0; this.halted = 0;
    if (e > 0) this.harsh = e;
    else if (b.handbrake) { if (sp > 6) this.harsh = Math.max(this.harsh, 0.4 + smoothstep(8, 30, sp) * 0.4); }
    else if (!b.braking && sp > 2) this.harsh = Math.max(0, this.harsh - dt * 1.5);
    if (sp > 2) this.due = this.harsh;
    else if (sp <= 0.8) { this.halted = this.due; this.due = this.harsh = 0; }
  }
}

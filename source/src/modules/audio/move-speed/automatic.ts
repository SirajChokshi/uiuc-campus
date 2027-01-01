

import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Tune } from '../engineaudio/classes.ts';
import { STEPS, type Pull } from '../nfurn/pull.ts';

const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));
const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
const spread = (v: number, top: number) => clamp((Math.max(0, v) / top) ** 0.8 * 6.3, 0, 5.999);
const SIXTH = (5 / 6.3) ** 1.25;

const EARLY = 0.9, REACH = 1.3;
const KNEE = 0.7;

type Inner = Vehicle & { chassis?: { arcade?: { active?: boolean; motor?: { gear?: number } } | null } | null };
export function chooses(v: Vehicle) {
  const A = (v as Inner).chassis?.arcade;
  return !!A?.active && (A.motor?.gear ?? 0) > 0;
}

export const earlyBy = (x: number, duty: number) => EARLY * ramp(x, 0.5, 2) * (1 - ramp(duty, 0.45, 0.85));

export function heardAt(f: number, lead: number) {
  const u = f + lead, k = lerp(1, KNEE, clamp(lead / EARLY));
  if (u <= 0) return Math.max(-0.25, u * 0.25);
  if (f >= 1) return 1;
  return u <= 1 ? u * k : k + ((1 - k) * (u - 1)) / lead;
}

export class Automatic {
  known = false;
  lead = 0; roll = 0;
  surge = 0;
  private duty = 0; private since = 9; private gear = 0; private f = 0; private last = 0; private rolled = 0;

  watch(dt: number, told: boolean, gear: number, speed: number, top: number | undefined, gas: number, braking: boolean) {
    if (!top || !(gear >= 1 && gear <= 6)) { this.gear = 0; this.since = 9; this.surge = 0; return; }
    const x = spread(speed, top), f = (this.f = x - (gear - 1)), was = this.gear;
    this.gear = gear;
    const before = this.known;
    if (told || (gear > 1 && f < -0.15 && f > -REACH)) this.known = true;
    if (!this.known) return;
    const fresh = !was || !before || Math.abs(gear - was) > 1;
    this.duty = fresh ? gas : ease(this.duty, gas, gas > this.duty ? 3 : 1.5, dt);
    const by = fresh ? 0 : gear - was, kick = by < 0 && gas > 0.6 && !braking;
    this.since = kick ? 0 : this.since + dt;
    if (fresh || by) {
      const held = clamp(-f, 0, EARLY), easy = earlyBy(x, this.duty);
      if (kick) { this.lead = clamp(this.last + 0.4 - f, 0, 0.4); this.roll = 0; }
      else if (by < 0 && braking) { this.lead = 0; this.roll = clamp(this.rolled + 0.5 - f, 0, EARLY); }
      else if (by > 0) { this.lead = f > -0.05 ? 0 : Math.max(held, easy); this.roll = this.lead; }
      else { this.lead = Math.max(held, by < 0 ? easy * 0.6 : easy); this.roll = this.lead; }
    }
    this.surge = this.since < 1.2 ? smoothstep(0, 0.1, this.since) * (1 - smoothstep(0.3, 1.2, this.since)) * smoothstep(0.4, 0.8, gas) : 0;
  }

  revs(T: Tune, P: Pull, g: number, v: number, top: number, demand: number): number | null {
    if (!this.known || g !== this.gear || g < 2 || this.f < -REACH || this.f > 1.05 || (this.f >= 0 && !this.lead && !this.roll)) { this.last = this.rolled = clamp(this.f); return null; }
    const f = g === 6 && this.f >= 0 ? clamp((v / top - SIXTH) / (1.02 - SIXTH)) : this.f;
    const on = heardAt(f, this.lead), off = heardAt(f, this.roll);
    this.last = on; this.rolled = off;
    const R = T.range, hi = lerp(R.easy, R.hard, smoothstep(0.1, 0.9, demand)), mix = smoothstep(0, 0.45, demand);
    P.along = clamp(lerp(off, on, mix));
    const pull = lerp(hi * STEPS[g - 1], hi * (g === 6 ? 0.97 : 1), on);
    const coast = P.overrun(R.roll * lerp(0.97, 1.12, clamp(v / (top * 0.6))) * lerp(0.96, 1.04, off), off, g);
    return lerp(coast, Math.max(coast, pull), mix);
  }
}

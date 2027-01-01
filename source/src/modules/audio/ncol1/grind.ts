import type { Vehicle } from '../../vehicles/api.ts';
import { scrapeOf, throughCabin, type Stuff } from '../action/model.ts';
import type { Bed } from '../action/voicing.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';

const BRIDGE = 0.5;

export class Steady {
  private car: Vehicle | null = null;
  private level = 0; private pace = 0; private since = 9; private last = 0;
  private run = 0;
  private out = 0;

  step(dt: number, v: Vehicle, want: number, lean: number): number {
    if (v !== this.car) { this.car = v; this.level = this.out = this.run = this.last = 0; this.since = 9; }
    if (want <= 0 && this.out <= 0 && this.since > BRIDGE) { this.last = 0; return 0; }
    const sp = Math.abs(v.speed) || 0;
    this.since += dt;
    if (want > 0) {
      if (this.last <= 0 || want > this.last + 0.05) { this.run = this.since < BRIDGE ? this.run + 1 : 1; this.level = this.run > 1 ? Math.max(want, this.level * 0.85) : want; }
      else this.level = Math.max(want, this.level);
      this.since = 0; this.pace = sp;
    }
    this.last = want;
    const hold = lean > 0 ? BRIDGE : lean === 0 && this.run > 1 ? 0.35 : 0;
    let to = 0;
    if (want > 0 || (this.since < hold && sp > 3)) to = this.level * clamp(sp / Math.max(this.pace, 1), 0.5, 1.15);
    to = clamp(to);
    this.out = to > this.out ? this.out + (to - this.out) * (1 - Math.exp(-dt * 25)) : Math.max(to, this.out - dt * (to > 0 ? 1.5 : 3.5));
    return this.out;
  }
}

export function leaning(v: Vehicle, x: number) {
  const into = Math.abs(x) > 0.3 ? -(v.steer || 0) * Math.sign(x) : 0;
  return into > 0.02 ? 1 : into < -0.02 ? -1 : 0;
}

export const grindOf = (pace: number) => (pace > 0 ? 0.25 + 0.75 * smoothstep(2, 32, pace) : 0);

interface Grain { gain: number; pitch: number; cut: number;   every: number; bite: number; start: string; startPitch: number }
const g = (gain: number, pitch: number, cut: number, every: number, bite: number, start: string, startPitch = 1): Grain => ({ gain, pitch, cut, every, bite, start, startPitch });
const GRAIN: Record<Stuff, Grain> = {
  wall: g(1.05, 0.9, 4500, 0, 0, 'hit_sideswipe', 0.9),
  car: g(0.95, 1.25, 16000, 0, 0, 'scrape', 1.05),
  pole: g(0.9, 1.35, 16000, 0, 0, 'scrape', 1.2),
  hollow: g(1.05, 0.82, 3500, 1.6, 0.3, 'hit_hollow', 1),
  fence: g(1.15, 1.08, 16000, 3, 0.45, 'hit_fence', 1.1),
  wood: g(1.05, 0.8, 2000, 1.2, 0.35, 'hit_tree', 1.4),
  tree: g(1.1, 0.72, 1400, 0, 0, 'hit_tree', 1.1),
  hedge: g(1, 0.9, 9000, 0, 0, 'hit_hedge', 1),
};

export class Grind {
  private stuff: Stuff = 'wall';
  private along = 0; private clock = 0;
  name(stuff: Stuff) { this.stuff = stuff; return scrapeOf(stuff); }
  private grain(name: string) {
    if (name && scrapeOf(this.stuff) !== name) this.stuff = name === 'scrape_loop' ? 'car' : name === 'fence_rake' ? 'fence' : name === 'skid_grass' ? 'hedge' : 'wall';
    return GRAIN[this.stuff];
  }
  opening(name: string, sc: number, deep: number): [string, number, number] {
    const G = this.grain(name);
    return [G.start, (G.start === 'scrape' ? 0.3 : 0.4) + sc * 0.5, G.startPitch * deep];
  }
  set(bed: Bed, name: string, sc: number, sp: number, deep: number, cabin: number, dt: number) {
    if (sc <= 0.01 && !bed.loop) return;
    const G = this.grain(name);
    this.clock += dt; this.along += sp * dt;
    const catchAt = G.every ? Math.exp(-((this.along % G.every) / G.every) * 5) : 0;
    const grain = 1 - G.bite * 0.6 + G.bite * 1.6 * catchAt + 0.08 * Math.sin(this.clock * 7.3) * Math.sin(this.clock * 2.9);
    const pace = clamp(sp / 35);
    bed.set(name, sc * 0.8 * G.gain * grain, (0.75 + pace * 0.5) * G.pitch * deep, dt, throughCabin(cabin, G.cut * lerp(0.45, 1.2, clamp(sc)), 3000));
  }
}

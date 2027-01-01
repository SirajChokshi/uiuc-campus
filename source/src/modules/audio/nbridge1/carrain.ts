
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, lerp, smoothstep, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Loop, Mixer } from '../mixer.ts';
import { rainOf, windOf, type Surroundings } from '../model.ts';
import type { Cabin } from '../space/scene.ts';
import { Overhead } from './shelter.ts';

export const LAYERS = ['amb_car_drizzle', 'amb_roof_patter', 'amb_car_downpour', 'amb_car_driven_rain'] as const;
const SHOTS = ['car_rain_burst', 'car_rain_drip'];

export interface Fall { rain: number; speed: number; kind: string; inside: boolean; shelter: number; gust: number; leaves: number }

const BODY: Record<string, [pitch: number, gain: number]> = {
  sports: [1.08, 0.95], hatchback: [1.04, 1], suv: [0.95, 1.05], pickup: [0.94, 1.05], van: [0.86, 1.15],
  ambulance: [0.86, 1.1], truck: [0.84, 1.1], firetruck: [0.84, 1.05], bus: [0.82, 1],
};
export const bodyOf = (kind: string) => BODY[kind] ?? [1, 1];

export function fallMix(f: Fall, out: number[] = [0, 0, 0, 0]) {
  const r = clamp(f.rain * (1 + 0.25 * f.gust), 0, 1.15), drive = smoothstep(6, 32, f.speed);
  const k = bodyOf(f.kind)[1] * (f.inside ? 1.6 : 1) * (1 - f.shelter) * (1 + 0.2 * f.gust);
  out[0] = k * smoothstep(0.02, 0.2, r) * (1 - 0.6 * smoothstep(0.4, 0.9, r)) * (1 - 0.5 * drive) * (1 + 0.4 * f.leaves);
  out[1] = k * smoothstep(0.12, 0.65, r) * (1 - 0.45 * smoothstep(0.7, 1, r)) * (1 - 0.4 * drive);
  out[2] = k * smoothstep(0.6, 1, r) * (1 - 0.2 * drive);
  out[3] = k * smoothstep(0.1, 0.9, r) * drive;
  return out;
}

interface Layer { loop: Loop | null; level: number; idle: number }

export class CarRain {
  readonly layers: Layer[] = LAYERS.map(() => ({ loop: null, level: 0, idle: 0 }));
  readonly fall: Fall = { rain: 0, speed: 0, kind: 'sedan', inside: false, shelter: 0, gust: 0, leaves: 0 };
  private m: Mixer; private rng: Rng;
  private over: Pick<Overhead, 'shelter' | 'leaves' | 'look' | 'reset'>;
  private car: Vehicle | null = null;
  private want = [0, 0, 0, 0];
  private gustTo = 0; private gustIn = 0;
  private covered = false; private since = 9; private dripIn = 3;
  private warmed = false;

  constructor(m: Mixer, rng: Rng, over: Ctx | Pick<Overhead, 'shelter' | 'leaves' | 'look' | 'reset'>) {
    this.m = m; this.rng = rng;
    this.over = 'look' in over ? over : new Overhead(over);
  }

  update(dt: number, s: Surroundings, v: Vehicle | null, c: Cabin | null) {
    const rain = v && c ? s.rain ?? rainOf(s.weather) : 0;
    if (!v || !c || s.indoor || (rain <= 0.02 && !this.car)) { if (this.car) this.stop(); return; }
    const fresh = v !== this.car;
    if (fresh) {
      this.stop(); this.car = v; this.over.reset();
      if (!this.warmed) { this.warmed = true; this.m.prewarm([...LAYERS, ...SHOTS].map((n) => SOUNDS.get(n)!)); }
    }
    this.over.look(dt, v);
    const f = this.fall, wind = s.wind ?? windOf(s.weather);
    f.rain = rain; f.speed = c.speed; f.kind = c.kind; f.inside = c.inside; f.leaves = this.over.leaves;

    if ((this.gustIn -= dt) <= 0) {
      this.gustIn = 1.2 + this.rng() * 2.5;
      this.gustTo = (this.rng() * 2 - 0.8) * smoothstep(0.3, 1, wind);
    }
    f.gust += (this.gustTo - f.gust) * (1 - Math.exp(-dt * 1.8));

    const to = this.over.shelter;
    if (fresh) { f.shelter = to; this.covered = to > 0.6; this.since = 9; }
    this.since += dt;
    const [pitch] = bodyOf(c.kind), near = c.inside ? 1.4 : 0.95;
    if (!this.covered && to > 0.6) {
      this.covered = true; this.dripIn = 2 + this.rng() * 3;
      if (rain > 0.15 && this.since > 0.8) this.shot('car_rain_drip', near * (0.5 + 0.5 * rain), pitch, 0.15);
      this.since = 0;
    } else if (this.covered && to < 0.4 && this.since > 0.35) {
      this.covered = false;
      if (rain > 0.2 && c.speed > 4) this.shot('car_rain_burst', near * rain * (0.4 + 0.6 * smoothstep(4, 25, c.speed)), pitch);
      this.since = 0;
    }
    const dry = this.covered ? 1 : to;
    f.shelter += (dry - f.shelter) * (1 - Math.exp(-dt * 14));
    if ((this.dripIn -= dt) <= 0) {
      this.dripIn = 2.5 + this.rng() * 4;
      const under = this.covered ? rain : f.leaves > 0.5 && rain < 0.4 && c.speed < 8 ? 0.5 : 0;
      if (under > 0.1) this.shot('car_rain_drip', near * 0.6 * (0.5 + under * 0.5), pitch);
    }

    fallMix(f, this.want);
    const drive = smoothstep(6, 32, c.speed);
    const cut = c.inside ? 16000 : 7000;
    let any = false;
    for (let i = 0; i < LAYERS.length; i++) {
      const l = this.layers[i], w = this.want[i];
      l.level += (w - l.level) * (1 - Math.exp(-dt * (this.since < 0.6 ? 16 : 3)));
      if (w > 0.01 && !l.loop) l.loop = this.m.loop(SOUNDS.get(LAYERS[i])!, { volume: 0, bus: 'ambience', cutoff: cut, pitch });
      if (!l.loop) continue;
      any = true;
      l.loop.setVolume(l.level);
      l.loop.setPitch(i === 3 ? lerp(0.92, 1.1, drive) * lerp(1, pitch, 0.5) : pitch * (1 + 0.05 * drive));
      l.loop.setCutoff(cut);
      l.idle = w <= 0.01 && l.level < 0.01 ? l.idle + dt : 0;
      if (l.idle > 2) { l.loop.stop(0.3); l.loop = null; l.level = l.idle = 0; }
    }
    if (rain <= 0.02 && !any) this.stop();
  }

  outside(mix: Record<string, number>) {
    const k = 1 - 0.5 * this.fall.shelter;
    if (k < 1) { mix.amb_rain *= k; mix.amb_rain_heavy *= k; }
    return mix;
  }

  private shot(name: string, volume: number, pitch: number, delay?: number) {
    const def = SOUNDS.get(name)!, t = this.m.ac.currentTime;
    this.m.load(def, () => { if (this.car && this.m.ac.currentTime - t < 0.3) this.m.play(def, { volume, pitch, delay, bus: 'ambience' }); });
  }

  stop() {
    for (const l of this.layers) { l.loop?.stop(0.3); l.loop = null; l.level = l.idle = 0; }
    this.car = null; this.fall.gust = this.gustTo = this.fall.shelter = 0;
  }
}

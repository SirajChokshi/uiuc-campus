import { loopGroup } from '../catalog.ts';
import { TAU, loopFilter, type FilterKind, type Synth } from '../dsp.ts';
import { add, band, blank, filt, grit, modes, noise, resonate, shape, smear, tame, unit, upgrade, wander } from './kit.ts';

type Layer = readonly [f: number, shape: number | FilterKind, gain: number, rate?: number, depth?: number];
const refine = (b: Float32Array, r: number, k: FilterKind, f: number, loop: boolean) => (loop ? loopFilter(b, r, k, f) : filt(b, r, k, f));
function roll(s: Synth, layers: readonly Layer[]) {
  const out = blank(s);
  for (const [f, k, g, hz = 6, depth = 0.2] of layers) {
    const m = wander(s, hz, true), b = typeof k === 'number' ? band(s, f, k, 'bp', true) : band(s, f, 0.7, k, true);
    add(out, shape(b, s.rate, (t) => Math.max(0, 1 + depth * m(t))), g);
  }
  return out;
}
function crunch(s: Synth, perSec: number, f: number, q: number, len = 0.003, clump = 12, depth = 0.7) {
  const m = wander(s, clump, true);
  return unit(loopFilter(smear(s, grit(s, blank(s), perSec, (t) => Math.max(0.05, 1 + depth * m(t)), 2), len, true), s.rate, 'bp', f, q));
}
export function knocks(s: Synth, times: readonly number[], lo: number, hi: number, q: number, len = 0.004) {
  const x = blank(s);
  for (const t of times) x[Math.round(t * s.rate) % x.length] += s.rand(0.6, 1.2);
  return unit(resonate(smear(s, x, len, true), s.rate, modes(s, lo, hi, 6, q), true));
}
export const scatter = (s: Synth, n: number) => Array.from({ length: n }, () => s.rand(0, s.dur));
export const done = (s: Synth, b: Float32Array, crest = 3.5) => { s.buf.set(tame(loopFilter(b, s.rate, 'hp', 40), crest)); };

export function squeal(s: Synth, out: Float32Array, base: number, gain: number, loop: boolean, bend: (t: number) => number = () => 1) {
  const r = s.rate, n = out.length, swerve = wander(s, 5, loop), g1 = wander(s, 6.5, loop), g2 = wander(s, 6.5, loop);
  const jit = band(s, 70, 0.7, 'lp', loop), fast = band(s, 850, 0.7, 'lp', loop), am = band(s, 65, 0.7, 'lp', loop), air = band(s, base * 1.3, 1.1, 'bp', loop);
  const fr = new Float32Array(n); let total = 0;
  for (let i = 0; i < n; i++) { const t = i / r; fr[i] = (base * bend(t) * (1 + 0.07 * swerve(t) + 0.035 * jit[i] + 0.017 * fast[i])) / r; total += fr[i]; }
  const k = loop ? Math.round(total) / total : 1, y = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / r; ph += fr[i] * k;
    const a = TAU * ph, x = Math.sin(a) * (0.7 + 0.3 * g1(t)) + Math.sin(2 * a) * 0.4 * (0.55 + 0.45 * g2(t)) + Math.sin(3 * a) * 0.1;
    y[i] = Math.tanh(x * 2.5) * Math.max(0, 1 + 0.4 * am[i]) + air[i] * 0.15;
  }
  refine(y, r, 'lp', Math.max(2600, base * 2.7), loop);
  return add(out, y, gain);
}

export function grind(s: Synth, loop: boolean, bright = 1) {
  const r = s.rate, chatter = wander(s, 40, loop), push = wander(s, 6, loop), slip = wander(s, 4, loop);
  const contact = (t: number) => Math.max(0.3, 1 + 0.5 * chatter(t) + 0.35 * push(t));
  const x = add(smear(s, grit(s, blank(s), 8000, contact, 1.2), 0.002, loop), shape(noise(s), r, (t) => contact(t) * 0.25));
  const stick = blank(s), on = wander(s, 7, loop); let ph = 0;
  for (let i = 0; i < stick.length; i++) { const t = i / r; ph += ((420 + 150 * slip(t)) * (0.8 + 0.4 * s.rng())) / r; if (ph >= 1) { ph -= 1; stick[i] = Math.max(0, on(t) + 0.4) * s.rand(0.4, 1); } }
  const out = add(blank(s), unit(resonate(x, r, modes(s, 450 * bright, 5500 * bright, 18, 14, 0.2), loop)), 0.9);
  add(out, unit(resonate(smear(s, stick, 0.0006, loop), r, [[2300 * bright, 18, 1], [3150 * bright, 22, 0.8], [1650 * bright, 18, 0.6]], loop)), 0.3);
  add(out, shape(band(s, 1800 * bright, 0.6, 'bp', loop), r, contact), 0.45);
  add(out, unit(resonate(x, r, modes(s, 120, 400, 4, 3), loop)), 0.3);
  return shape(out, r, (t) => 0.85 + 0.2 * push(t));
}

const asphalt: Layer[] = [[100, 1.3, 1, 9, 0.35], [240, 1.4, 1, 12, 0.3], [800, 1.3, 0.45, 5, 0.15], [1500, 1.2, 0.1]];
upgrade('road_noise', (s) => done(s, add(roll(s, asphalt), crunch(s, 300, 1400, 1), 0.12)), { loop: 'exact' });
upgrade('road_wet', (s) => done(s, add(roll(s, [[300, 0.8, 0.4], [1400, 0.9, 0.9, 8, 0.4], [3600, 1, 0.5, 11, 0.45]]), crunch(s, 500, 2400, 1.2, 0.003), 1)), { loop: 'exact' });
upgrade('road_rough', (s) => done(s, add(add(roll(s, [[90, 1.2, 1, 9, 0.6], [220, 1, 0.8, 13, 0.6], [700, 0.8, 0.3, 8, 0.4]]), crunch(s, 350, 1300, 0.9), 0.35), knocks(s, scatter(s, 14), 70, 300, 3, 0.01), 0.4)), { loop: 'exact', rate: 16000 });
upgrade('skid', (s) => done(s, squeal(s, squeal(s, blank(s), 1000, 1, true), 1430, 0.4, true), 4), { loop: 'exact', dur: 3 });
upgrade('skid_dirt', (s) => done(s, add(add(roll(s, [[180, 0.9, 0.7, 10, 0.5], [650, 0.7, 0.8, 12, 0.5]]), crunch(s, 4000, 1500, 0.8, 0.004, 16), 1), crunch(s, 1500, 2600, 1, 0.002, 9), 0.4)), { loop: 'exact' });
upgrade('scrape_loop', (s) => done(s, grind(s, true), 3.5), { loop: 'exact', dur: 2.5, level: 0.07 });

const def = loopGroup('Tires and wind (loops)', { range: 8, level: 0.04, rate: 16000 });
def('road_concrete', 'Tires humming over concrete slabs', 3, (s) => {
  const b = roll(s, [[120, 1.2, 0.8, 10, 0.25], [420, 3, 0.8, 4, 0.2], [640, 4, 0.5, 3, 0.25], [1100, 1, 0.5]]);
  done(s, add(b, crunch(s, 200, 2000, 1), 0.15));
}, 'exact', { level: 0.038 });
def('road_pavers', 'Tires drumming over brick pavers', 3, (s) => {
  const b = roll(s, [[100, 1, 0.8, 12, 0.4], [300, 1, 0.6, 15, 0.4], [900, 1, 0.25]]);
  add(b, knocks(s, Array.from({ length: 150 }, (_, i) => i / 50 + s.rand(0, 0.012)), 110, 700, 3, 0.004), 1);
  done(s, add(b, crunch(s, 400, 1500, 1), 0.2));
}, 'exact', { level: 0.045 });
def('road_gravel', 'Gravel crunching under tires and pinging off the arches', 3, (s) => {
  const b = roll(s, [[130, 1, 0.9, 10, 0.4], [500, 0.8, 0.6, 10, 0.4]]);
  add(b, crunch(s, 1400, 1500, 0.8, 0.0025, 10, 0.5), 1);
  add(b, crunch(s, 500, 700, 1, 0.005), 0.6);
  done(s, add(b, knocks(s, scatter(s, 22), 700, 2600, 8, 0.002), 0.35), 4);
}, 'exact', { level: 0.05, rate: 24000 });
def('road_grass', 'Tires brushing through grass', 3, (s) => {
  const b = roll(s, [[90, 1.1, 0.8, 7, 0.6], [230, 1, 0.5, 9, 0.5], [2400, 0.7, 0.35, 10, 0.6]]);
  done(s, add(b, crunch(s, 700, 3000, 0.7, 0.004, 9, 0.8), 0.45));
}, 'exact', { level: 0.04 });
def('road_sand', 'Soft drag of tires in sand', 3, (s) => done(s, add(roll(s, [[120, 0.8, 0.7, 5, 0.4], [700, 0.6, 0.8, 6, 0.4], [1800, 0.7, 0.4, 6, 0.5]]), crunch(s, 2500, 1200, 0.7, 0.002), 0.4)), 'exact', { level: 0.04 });
def('road_snow', 'Packed snow crunching under tires', 3, (s) => {
  const b = roll(s, [[140, 1, 0.5, 8, 0.4], [600, 1.2, 0.4, 10, 0.5]]);
  done(s, add(add(b, crunch(s, 1600, 1100, 1.6, 0.003, 14, 0.9), 1), crunch(s, 800, 2300, 2, 0.002, 11, 0.9), 0.5));
}, 'exact', { level: 0.04 });
def('road_planks', 'Tires thumping over wooden planks', 2, (s) => done(s, add(roll(s, [[150, 1, 0.4]]), knocks(s, Array.from({ length: 56 }, (_, i) => i / 28 + s.rand(0, 0.01)), 90, 600, 6, 0.005), 1)), 'exact', { level: 0.045 });
def('road_wade', 'Driving through standing water', 3, (s) => done(s, add(add(roll(s, [[350, 0.8, 0.8, 7, 0.6], [1100, 0.7, 0.9, 9, 0.6], [3000, 0.7, 0.4, 10, 0.6]]), crunch(s, 500, 1500, 1.2, 0.006, 8, 0.9), 0.7), knocks(s, scatter(s, 90), 300, 1200, 12, 0.004), 0.5)), 'exact', { level: 0.06 });
def('tire_scrub', 'Tires scrubbing at the limit of grip', 2, (s) => done(s, squeal(s, roll(s, [[420, 1, 0.7, 20, 0.5], [900, 2, 0.6, 25, 0.6]]), 780, 0.25, true)), 'exact', { level: 0.05 });
def('skid_grass', 'Tires tearing across grass', 2, (s) => done(s, add(add(roll(s, [[200, 0.9, 0.8, 12, 0.6], [800, 0.7, 0.7, 14, 0.6]]), crunch(s, 1200, 2200, 0.7, 0.004, 15, 0.9), 0.8), crunch(s, 300, 500, 1, 0.008), 0.6)), 'exact', { level: 0.06, range: 10 });
def('skid_snow', 'Tires sliding on snow', 2, (s) => done(s, add(roll(s, [[300, 1, 0.5], [1400, 0.8, 0.6, 8, 0.5]]), crunch(s, 2500, 1000, 1.4, 0.003, 12), 1)), 'exact', { level: 0.05, range: 10 });

def('speed_wind', 'Wind rushing past a vehicle at speed', 4, (s) => {
  const b = roll(s, [[180, 'lp', 0.7, 5, 0.5], [550, 0.8, 0.8, 2.5, 0.4], [1300, 1, 0.5, 3, 0.45], [3000, 0.9, 0.2, 2, 0.5], [950, 8, 0.08, 1.5, 0.9]]);
  done(s, b);
}, 'exact', { stereo: true, level: 0.04 });
def('chassis_rattle', 'Loose trim and panels rattling', 2, (s) => done(s, add(add(blank(s), knocks(s, scatter(s, 70), 300, 2500, 7, 0.003), 0.8), crunch(s, 200, 1200, 1, 0.003, 8, 1), 0.5), 3), 'exact', { level: 0.025 });
def('grind_wall', 'Bodywork grinding along masonry', 2.5, (s) => done(s, add(add(roll(s, [[160, 0.8, 0.6, 20, 0.6], [700, 0.7, 0.6, 25, 0.6]]), crunch(s, 3000, 1500, 0.7, 0.002, 30, 0.9), 0.9), unit(grind(s, true, 0.7)), 0.5)), 'exact', { level: 0.065, rate: 24000, range: 10 });

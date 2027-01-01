import { add, band, blank, glue, grit, modes, resonate, shape, smear, swell, tame, taper, unit, upgrade, wander, type Mode } from '../action/kit.ts';
import { group, loopGroup } from '../catalog.ts';
import { loopFilter, type Synth } from '../dsp.ts';
import { Canvas } from '../space/gen.ts';

function drops(s: Synth, perSec: number, density: (t: number) => number = () => 1, tail = 2.5) {
  return grit(s, blank(s), perSec, density, tail);
}

const roof = (s: Synth): Mode[] => modes(s, 260, 1800, 14, 5, 0.35, 0.5);
const glass = (s: Synth): Mode[] => modes(s, 900, 4200, 10, 4, 0.4, 0.5);

function strike(s: Synth, x: Float32Array, bank: Mode[], tick: number, share: number, loop = true) {
  const body = unit(resonate(x, s.rate, bank, loop));
  const y = blank(s); y.set(x); smear(s, y, 0.0016, loop);
  const slap = band(s, tick, 0.8, 'bp', loop, y);
  return add(body, slap, share);
}

function heavy(s: Synth, perSec: number, lo: number, hi: number, loop = true, from = 0, to = s.dur) {
  const c = new Canvas(s, loop), n = Math.round(perSec * (to - from));
  for (let i = 0; i < n; i++) {
    const t = c.r(from, to), a = 0.25 + c.rng() ** 2, f = lo * (hi / lo) ** c.rng();
    c.burst(t, f, 3, a, c.r(0.006, 0.012), 0.0006);
    c.burst(t, f * 2.7, 2, a * 0.5, 0.003, 0.0004);
    c.ping(t, f * 0.55, a * 0.35, 0.012, f * 0.45, 0.02, 0.0008);
  }
  return c.b;
}

function finish(s: Synth, crest: number) {
  loopFilter(s.buf, s.rate, 'hp', 180, 0.7);
  tame(s.buf, crest);
}

const loop = loopGroup('Rain on a car (loops)', { bus: 'ambience', stereo: true, level: 0.026, range: 8, rate: 20000 });

loop('amb_car_drizzle', 'Separate raindrops tapping a car roof and windshield', 7.3, (s) => {
  const w = wander(s, 0.8, true), d = (t: number) => 0.75 + 0.3 * w(t);
  add(s.buf, strike(s, drops(s, 45, d, 2), roof(s), 2600, 0.5), 0.8);
  add(s.buf, strike(s, drops(s, 25, d, 2), glass(s), 4200, 0.7), 0.45);
  add(s.buf, unit(heavy(s, 5, 320, 900)), 0.9);
  finish(s, 9);
}, 'exact', { level: 0.007 });

upgrade('amb_roof_patter', (s) => {
  const w = wander(s, 1.2, true), d = (t: number) => 0.9 + 0.15 * w(t);
  add(s.buf, strike(s, drops(s, 260, d, 3), roof(s), 2400, 0.6), 1);
  add(s.buf, strike(s, drops(s, 160, d, 3), glass(s), 4000, 0.7), 0.5);
  add(s.buf, unit(heavy(s, 12, 350, 900)), 0.6);
  add(s.buf, band(s, 1800, 0.6, 'bp', true), 0.12);
  finish(s, 7);
}, { dur: 6.1, rate: 20000, level: 0.013 });

loop('amb_car_downpour', 'A downpour roaring on a car roof', 5.3, (s) => {
  const w = wander(s, 1.5, true), d = (t: number) => 0.85 + 0.2 * w(t);
  add(s.buf, strike(s, drops(s, 2200, d, 3), roof(s), 2000, 0.7), 1);
  add(s.buf, strike(s, drops(s, 1200, d, 3), glass(s), 3600, 0.8), 0.6);
  add(s.buf, unit(heavy(s, 22, 320, 800)), 0.5);
  add(s.buf, shape(band(s, 600, 0.7, 'bp', true), s.rate, d), 0.3);
  add(s.buf, shape(band(s, 3000, 0.6, 'bp', true), s.rate, d), 0.25);
  finish(s, 5);
}, 'exact', { level: 0.028 });

loop('amb_car_driven_rain', 'Rain driven hard against the windshield at speed', 4.7, (s) => {
  const w = wander(s, 3, true), d = (t: number) => 0.8 + 0.3 * w(t);
  add(s.buf, strike(s, drops(s, 900, d, 2.5), modes(s, 1300, 5200, 10, 3.5, 0.3), 4500, 1), 1);
  add(s.buf, strike(s, drops(s, 300, d, 2), roof(s), 2500, 0.5), 0.4);
  add(s.buf, shape(band(s, 3200, 0.7, 'bp', true), s.rate, d), 0.3);
  finish(s, 5);
}, 'exact', { level: 0.02 });

const shot = group('Rain on a car', { bus: 'ambience', vars: 3, jitter: 0.06, rate: 20000, gap: 0.3 });

shot('car_rain_burst', 'Rain hitting the windshield again as a car leaves cover', 0.9, (s) => {
  const env = (t: number) => swell(t / 0.85, 0.12, 1.4);
  add(s.buf, shape(strike(s, drops(s, 2500, env, 2), glass(s), 3800, 0.9, false), s.rate, env), 1);
  add(s.buf, shape(strike(s, drops(s, 1500, env, 2), roof(s), 2200, 0.6, false), s.rate, env), 0.8);
  add(s.buf, unit(heavy(s, 30, 300, 900, false, 0.02, 0.3)), 0.5);
  glue(s, 5); taper(s);
}, { level: 0.035 });

shot('car_rain_drip', 'Water dripping off a bridge or leaves onto a car roof', 1.6, (s) => {
  const c = new Canvas(s, false);
  let t = 0.02;
  for (let i = 0; i < 5 && t < 1.4; i++) {
    const a = (1 - i * 0.16) * c.r(0.6, 1), f = c.r(260, 620);
    c.burst(t, f, 3.5, a, 0.014, 0.0006);
    c.burst(t, f * 3.1, 2.5, a * 0.6, 0.005, 0.0004);
    c.ping(t, f * 0.6, a * 0.5, 0.018, f * 0.5, 0.03, 0.0008);
    c.burst(t + c.r(0.02, 0.05), 3000, 1.5, a * 0.2, 0.004, 0.0005);
    t += c.r(0.12, 0.4);
  }
  glue(s, 6); taper(s);
}, { level: 0.03 });

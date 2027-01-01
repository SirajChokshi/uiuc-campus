import { add, band, blank, grit, modes, resonate, smear, tame, unit, wander } from '../action/kit.ts';
import { loopGroup } from '../catalog.ts';
import { TAU, loopFilter, type Synth } from '../dsp.ts';

const RATE = 22050;
export const RIDER_CADENCE = 1.2, RIDER_TICKS = 40;

const close = (s: Synth, b: Float32Array, lo: number, hi: number, crest = 4) => { s.buf.set(tame(loopFilter(loopFilter(b, RATE, 'hp', lo), RATE, 'lp', hi), crest)); };
const wrap = (i: number, n: number) => ((Math.round(i) % n) + n) % n;

function paving(s: Synth) {
  const drift = wander(s, 7, true), turn = (t: number) => 1 + 0.12 * Math.sin(TAU * 2.5 * t) + 0.15 * drift(t);
  const hiss = band(s, 1100, 0.7, 'bp', true), body = band(s, 380, 1, 'bp', true), air = band(s, 3800, 0.8, 'bp', true);
  const x = grit(s, blank(s), 900, () => 1, 2.5);
  const grain = unit(loopFilter(smear(s, x, 0.0012, true), RATE, 'bp', 2600, 0.8));
  const out = add(add(add(add(blank(s), hiss, 1), body, 0.7), air, 0.25), grain, 0.5);
  for (let i = 0; i < out.length; i++) out[i] *= turn(i / RATE);
  close(s, out, 180, 7000);
}

function joints(s: Synth) {
  const x = blank(s), n = x.length, hits = 24;
  for (let i = 0; i < hits; i++) x[wrap(((i + s.rand(-0.2, 0.2)) / hits) * n, n)] += s.rand(0.5, 1.2);
  const hit = smear(s, x, 0.006, true);
  const knock = unit(resonate(hit, RATE, [[260, 2.5, 1], [480, 3, 0.9], [900, 3, 0.6], [1700, 3, 0.35]], true));
  close(s, add(add(add(blank(s), knock, 1), band(s, 1400, 0.7, 'bp', true), 0.6), unit(resonate(hit, RATE, modes(s, 1800, 4000, 5, 8), true)), 0.18), 120, 6000, 4.5);
}

function loose(s: Synth) {
  const drift = wander(s, 6, true), x = grit(s, blank(s), 2500, (t) => 0.7 + 0.4 * drift(t), 3);
  const hit = smear(s, x, 0.002, true);
  const crunch = unit(resonate(hit, RATE, modes(s, 500, 4500, 8, 2.5, 0.5), true));
  close(s, add(add(add(blank(s), crunch, 1), unit(loopFilter(hit, RATE, 'bp', 3000, 0.7)), 0.5), band(s, 500, 0.8, 'bp', true), 0.4), 200, 6500, 5);
}

function grass(s: Synth) {
  const drift = wander(s, 9, true), x = grit(s, blank(s), 1500, () => 1, 2);
  const out = add(add(add(blank(s), band(s, 2400, 0.6, 'bp', true), 1), unit(loopFilter(smear(s, x, 0.004, true), RATE, 'bp', 3500, 0.7)), 0.7), band(s, 600, 0.8, 'bp', true), 0.4);
  for (let i = 0; i < out.length; i++) out[i] *= 1 + 0.3 * drift(i / RATE);
  close(s, out, 300, 7000);
}

function wet(s: Synth) {
  const drift = wander(s, 8, true), x = grit(s, blank(s), 3000, () => 1, 2);
  const out = add(add(add(blank(s), band(s, 3200, 0.7, 'bp', true), 1), unit(loopFilter(smear(s, x, 0.001, true), RATE, 'bp', 4500, 0.8)), 0.6), band(s, 900, 0.8, 'bp', true), 0.4);
  for (let i = 0; i < out.length; i++) out[i] *= 1 + 0.2 * drift(i / RATE);
  close(s, out, 400, 8000);
}

function chain(s: Synth) {
  const x = blank(s), n = x.length, links = Math.round(60 * s.dur), beat = (t: number) => 0.7 + 0.3 * Math.cos(TAU * 2 * RIDER_CADENCE * t);
  for (let i = 0; i < links; i++) x[wrap(((i + s.rand(-0.15, 0.15)) / links) * n, n)] += s.rand(0.4, 1.2);
  const hit = smear(s, x, 0.002, true);
  const out = add(add(add(blank(s), unit(resonate(hit, RATE, modes(s, 1200, 4200, 7, 7, 0.6), true)), 1), unit(resonate(hit, RATE, [[600, 4, 1], [950, 5, 0.7]], true)), 0.35), band(s, 2200, 0.8, 'bp', true), 0.45);
  for (let i = 0; i < n; i++) out[i] *= beat(i / RATE);
  close(s, out, 350, 6500, 4.5);
}

function freewheel(s: Synth) {
  const x = blank(s), n = x.length, teeth = Array.from({ length: 10 }, () => s.rand(0.75, 1.15));
  for (let i = 0; i < RIDER_TICKS; i++) {
    const at = ((i + s.rand(-0.04, 0.04)) / RIDER_TICKS) * n, g = teeth[i % 10] * s.rand(0.85, 1.1);
    x[wrap(at, n)] += g; x[wrap(at + RATE * 0.004, n)] += g * 0.4;
  }
  const hit = smear(s, x, 0.0009, true);
  const shell = unit(resonate(hit, RATE, [[1300, 10, 0.35], [2400, 18, 0.7], [3300, 22, 1], [4200, 20, 0.9], [5300, 16, 0.55]], true));
  close(s, add(add(blank(s), shell, 1), unit(loopFilter(hit, RATE, 'bp', 4300, 0.9)), 0.5), 900, 7500, 7);
}

function motor(s: Synth) {
  const out = blank(s), n = out.length, hz = 220, waver = wander(s, 4, true), flutter = wander(s, 40, true), off = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / RATE; off[i] = t + 0.0015 * waver(t) + 0.00025 * flutter(t); }
  for (const [k, g] of [[0.5, 0.25], [1, 0.6], [1.5, 0.5], [2, 0.8], [3, 0.65], [4.5, 0.4], [6, 0.25]]) {
    const f = hz * k, ph = s.rand(0, TAU), own = wander(s, 6, true);
    for (let i = 0; i < n; i++) out[i] += g * (1 + 0.2 * own(i / RATE)) * Math.sin(TAU * f * off[i] + ph);
    if (g >= 0.5) add(out, band(s, f, 9, 'bp', true), g * 0.9);
  }
  const b = band(s, 1300, 0.9, 'bp', true);
  for (let i = 0; i < n; i++) { const u = (off[i] * (hz / 2)) % 1; out[i] += 0.45 * b[i] * (0.25 + Math.exp(-(u < 0 ? u + 1 : u) * 4)); }
  close(s, out, 100, 6000);
}

function rush(s: Synth) {
  const drift = wander(s, 5, true);
  const out = add(add(blank(s), band(s, 700, 0.7, 'bp', true), 1), band(s, 2000, 0.8, 'bp', true), 0.45);
  for (let i = 0; i < out.length; i++) out[i] *= 1 + 0.2 * drift(i / RATE);
  close(s, out, 200, 5000);
}

const def = loopGroup('Passing riders (loops)', { range: 4, rate: RATE, level: 0.016 });
def('passrider_paving', 'Tires of a passing bicycle or scooter on paving', 2, paving, 'exact');
def('passrider_joints', 'Tires of a passing bicycle or scooter over brick or boards', 2, joints, 'exact');
def('passrider_loose', 'Tires of a passing bicycle or scooter on gravel or dirt', 2, loose, 'exact');
def('passrider_grass', 'Tires of a passing bicycle or scooter through grass', 2, grass, 'exact');
def('passrider_wet', 'Tires of a passing bicycle or scooter on wet paving', 2, wet, 'exact');
def('passrider_chain', 'Chain of a passing bicycle, pulsing with the pedal strokes', 2.5, chain, 'exact', { level: 0.014 });
def('passrider_freewheel', 'Freewheel of a passing bicycle coasting', 1, freewheel, 'exact', { level: 0.011 });
def('passrider_motor', 'Motor of a passing electric bike or scooter', 1, motor, 'exact', { level: 0.015 });
def('passrider_rush', 'Air parting around a rider going close by', 1.5, rush, 'exact', { level: 0.012 });

import { add, band, blank, glue, lay, modes, resonate, shape, smear, swell, tame, taper, unit, wander } from '../action/kit.ts';
import { group, loopGroup } from '../catalog.ts';
import { TAU, loopFilter, type Synth } from '../dsp.ts';

export const RATE = 24000;
export const TICKS = [22, 44, 88];
export const CADENCE = 1.3;

const close = (s: Synth, b: Float32Array, lo: number, hi: number, crest: number) => { s.buf.set(tame(loopFilter(loopFilter(b, RATE, 'hp', lo), RATE, 'lp', hi), crest)); };
const end = (s: Synth) => { taper(glue(s, 5)); };

function freewheel(s: Synth, perSec: number) {
  const x = blank(s), n = x.length;
  const teeth = Array.from({ length: 11 }, () => s.rand(0.7, 1.15));
  for (let i = 0; i < perSec; i++) {
    const at = Math.round(((i + s.rand(-0.04, 0.04)) / perSec) * n + n) % n, g = teeth[i % 11] * s.rand(0.85, 1.1);
    x[at] += g;
    x[(at + Math.round(RATE * Math.min(0.004, 0.3 / perSec))) % n] += g * 0.4;
  }
  const hit = smear(s, x, 0.0009, true);
  const shell = unit(resonate(hit, RATE, [[2350, 18, 0.7], [3300, 22, 1], [4100, 20, 0.9], [5200, 16, 0.6], [6400, 12, 0.35], [1250, 10, 0.35]], true));
  const snap = unit(loopFilter(hit.slice(), RATE, 'bp', 4500, 0.9));
  close(s, add(add(blank(s), shell, 1), snap, 0.55), 900, 7500, perSec < 30 ? 9 : perSec < 60 ? 7 : 5.5);
}

function chain(s: Synth) {
  const x = blank(s), n = x.length, links = 78, drift = wander(s, 5, true);
  for (let i = 0; i < links; i++) x[Math.round(((i + s.rand(-0.12, 0.12)) / links) * n + n) % n] += s.rand(0.4, 1.2) * (1 + 0.25 * drift((i / links) * 1.5));
  const hit = smear(s, x, 0.0022, true);
  const mesh = unit(resonate(hit, RATE, modes(s, 1100, 4200, 7, 7, 0.6), true));
  const seat = unit(resonate(hit, RATE, [[520, 4, 1], [790, 5, 0.8], [1080, 5, 0.5]], true));
  const whir = shape(band(s, 1900, 0.8, 'bp', true), RATE, (t) => 1 + 0.2 * drift(t));
  const fine = band(s, 4800, 1.2, 'bp', true);
  close(s, add(add(add(add(blank(s), mesh, 1), seat, 0.35), whir, 0.5), fine, 0.22), 300, 6500, 4.5);
}

interface Winding {
  hz: number;
  body: readonly (readonly [number, number])[];
  load: readonly (readonly [number, number])[];
  rough: number;
}

function wound(s: Synth, w: Winding, parts: readonly (readonly [number, number])[], halo: number, grit: number) {
  const out = blank(s), n = out.length, waver = wander(s, 4, true), swellBy = wander(s, 3, true), flutter = wander(s, 40, true);
  const off = new Float32Array(n), amp = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / RATE; off[i] = 0.0016 * waver(t) + 0.00025 * flutter(t); amp[i] = 1 + 0.12 * swellBy(t); }
  for (const [k, g] of parts) {
    const hz = Math.round(w.hz * k), ph = s.rand(0, TAU), own = wander(s, 6, true);
    if (hz > RATE * 0.4) continue;
    for (let i = 0; i < n; i++) { const t = i / RATE; out[i] += g * amp[i] * (1 + 0.2 * own(t)) * Math.sin(TAU * hz * (t + off[i]) + ph); }
    if (g >= 0.3) add(out, band(s, hz, 9, 'bp', true), g * halo);
  }
  if (grit > 0) {
    const hz = Math.round(w.hz / 2), b = band(s, w.hz * 5, 0.9, 'bp', true);
    for (let i = 0; i < n; i++) { const u = ((i / RATE + off[i]) * hz) % 1; out[i] += grit * b[i] * (0.25 + Math.exp(-(u < 0 ? u + 1 : u) * 4)); }
  }
  return out;
}

function clicks(s: Synth, hits: readonly (readonly [number, number])[], lo: number, hi: number, knock: number) {
  const x = blank(s);
  for (const [t, g] of hits) x[Math.round(t * RATE)] += g;
  const hit = smear(s, x, 0.0015);
  lay(s, resonate(hit, RATE, modes(s, lo, hi, 6, 12)), 1);
  lay(s, resonate(hit, RATE, [[knock, 6, 1], [knock * 1.7, 7, 0.7], [knock * 2.6, 8, 0.4]]), 0.8);
  end(s);
}

function creak(s: Synth) {
  const x = blank(s), f = s.rand(650, 850);
  let t = 0.005, hz = s.rand(140, 200);
  while (t < 0.13) { x[Math.round(t * RATE)] = swell(t / 0.135, 0.4) * s.rand(0.7, 1); hz *= 1.012; t += (1 / hz) * s.rand(0.9, 1.1); }
  lay(s, resonate(smear(s, x, 0.0008), RATE, [[f, 9, 1], [1350, 10, 0.8], [2300, 8, 0.4]]), 1);
  end(s);
}

export type Family = 'assist' | 'hub' | 'light';
const WINDINGS: Record<Family, Winding> = {
  assist: { hz: 360, rough: 0.5, body: [[0.5, 0.35], [1, 0.8], [2, 0.7], [3, 0.45], [4.5, 0.2]], load: [[2, 0.4], [3, 0.7], [4, 0.6], [6, 0.3]] },
  hub: { hz: 280, rough: 1, body: [[0.5, 0.3], [1, 0.7], [1.5, 0.6], [2, 0.8], [3, 0.55], [4, 0.25]], load: [[3, 0.6], [4.5, 0.7], [6, 0.5], [8, 0.25]] },
  light: { hz: 520, rough: 0.7, body: [[0.5, 0.3], [1, 0.9], [1.5, 0.6], [2, 0.55], [3, 0.25]], load: [[1.5, 0.5], [2, 0.7], [3, 0.5], [4, 0.25]] },
};

const loops = loopGroup('Two-wheeler drivetrains (loops)', { range: 4, rate: RATE });
loops('drivetrain_chain', 'Bicycle chain running over its sprockets', 1.5, chain, 'exact', { level: 0.0155 });
export const HUBS = ['drivetrain_hub_slow', 'drivetrain_hub_mid', 'drivetrain_hub_fast'];
HUBS.forEach((n, i) => loops(n, `Bicycle freewheel ticking ${TICKS[i]} times a second`, 1, (s) => freewheel(s, TICKS[i]), 'exact', { level: 0.0068 }));
const WHAT: Record<Family, string> = { assist: 'E-bike pedal assist motor', hub: 'Hub motor of an electric bike or scooter', light: 'Small motor of an electric kick scooter' };
for (const f of Object.keys(WINDINGS) as Family[]) {
  loops(`drivetrain_${f}`, WHAT[f], 1, (s) => close(s, wound(s, WINDINGS[f], WINDINGS[f].body, 0.9, 0.3 * WINDINGS[f].rough), 90, 6000, 4), 'exact', { level: 0.02 });
  loops(`drivetrain_${f}_strain`, `${WHAT[f]} straining under load`, 1, (s) => close(s, wound(s, WINDINGS[f], WINDINGS[f].load, 0.9, 0.6 * WINDINGS[f].rough), 200, 6500, 4), 'exact', { level: 0.013 });
}

const def = group('Two-wheeler drivetrains', { vars: 3, jitter: 0.06, range: 4, gap: 0.1, rate: RATE });
def('drivetrain_catch', 'Freehub catching as pedalling resumes', 0.12, (s) => clicks(s, [[0.002, 1], [s.rand(0.012, 0.02), 0.45]], 1400, 4500, s.rand(360, 440)), { level: 0.024 });
def('drivetrain_shift', 'Bicycle chain shifting to the next sprocket', 0.16, (s) => clicks(s, [[0.002, 0.5], [s.rand(0.028, 0.038), 1], [s.rand(0.055, 0.065), 0.55], [0.078, 0.3]], 1800, 5000, s.rand(600, 700)), { level: 0.018 });
def('drivetrain_creak', 'Bicycle cranks creaking under a hard push', 0.16, creak, { level: 0.01, jitter: 0.1 });

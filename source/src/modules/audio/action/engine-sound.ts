
import { loopGroup } from '../catalog.ts';
import { TAU, clamp, lerp, loopFilter, mulberry, type Synth } from '../dsp.ts';
import { ENGINES, engineBaseRpm, type EngineSpec } from '../loops.ts';
import { add, band, modes, pipe, resonate, smear, tame, unit, upgrade, wander } from './kit.ts';

export interface Voice {
  order: string;
  pipe: number;
  cut: number;
  rasp: number; drive: number;
  uneven: number;
}
const V8 = 'LLRLRRRL', V6 = 'LRLRLR', I4 = 'LLLL', I6 = 'LLLLLL', F6 = 'LRRLRL';
export const VOICES: Record<string, Voice> = {
  sedan: { order: I4, pipe: 118, cut: 1500, rasp: 0.5, drive: 1.3, uneven: 0.12 },
  taxi: { order: I4, pipe: 104, cut: 1300, rasp: 0.6, drive: 1.5, uneven: 0.18 },
  hatchback: { order: 'LLRL', pipe: 150, cut: 2200, rasp: 0.7, drive: 1.8, uneven: 0.14 },
  suv: { order: V6, pipe: 100, cut: 1400, rasp: 0.5, drive: 1.5, uneven: 0.14 },
  van: { order: V6, pipe: 86, cut: 1100, rasp: 0.5, drive: 1.3, uneven: 0.16 },
  pickup: { order: V8, pipe: 78, cut: 1500, rasp: 0.7, drive: 2.2, uneven: 0.25 },
  police: { order: V8, pipe: 96, cut: 2100, rasp: 0.8, drive: 2.4, uneven: 0.2 },
  sports: { order: 'LRLRLRLR', pipe: 132, cut: 3200, rasp: 0.9, drive: 2.8, uneven: 0.15 },
  ambulance: { order: V8, pipe: 82, cut: 1800, rasp: 0.8, drive: 1.8, uneven: 0.18 },
  firetruck: { order: F6, pipe: 68, cut: 2000, rasp: 0.9, drive: 2.2, uneven: 0.2 },
  bus: { order: I6, pipe: 74, cut: 1300, rasp: 0.7, drive: 1.6, uneven: 0.18 },
  truck: { order: F6, pipe: 80, cut: 1800, rasp: 0.9, drive: 2, uneven: 0.2 },
};

export function renderEngine(s: Synth, kind: string, e: EngineSpec, rpm: number, load: number) {
  const v = VOICES[kind] ?? VOICES.sedan, n = s.buf.length, rate = s.rate, r = s.rng;
  const fixed = mulberry(11, kind), order = v.order.length === e.cyl ? v.order : 'L'.repeat(e.cyl);
  const cycles = Math.max(1, Math.round((rpm / 120) * s.dur)), per = n / (cycles * e.cyl);
  const rev = clamp((rpm - e.idle) / (e.redline - e.idle));
  const banks = [new Float32Array(n), new Float32Array(n)], flow = new Float32Array(n), knock = new Float32Array(n);
  const two = order.includes('R');
  const cg = Array.from({ length: e.cyl }, () => 1 + (fixed() * 2 - 1) * (v.uneven + e.lope * 0.4));
  const cs = Array.from({ length: e.cyl }, () => (fixed() - 0.5) * (0.08 + e.lope * 0.4));
  const rise = Math.max(3, rate * lerp(0.0014, 0.0004, load)), fall = rate * lerp(0.004, 0.0018, rev) * (e.clatter ? 1.3 : 1);
  const len = Math.min(n, Math.round(rise + fall * 6));
  const jitter = lerp(0.3, 0.1, load) + (1 - rev) * 0.05;
  for (let c = 0; c < cycles; c++) for (let k = 0; k < e.cyl; k++) {
    const at = Math.round((c * e.cyl + k + 1 + cs[k] + (r() - 0.5) * lerp(0.12, 0.03, load)) * per);
    const g = cg[k] * Math.max(0.1, 1 + (r() * 2 - 1) * jitter), b = banks[order[k] === 'R' ? 1 : 0];
    for (let i = 0; i < len; i++) {
      const env = i < rise ? 0.5 - 0.5 * Math.cos((Math.PI * i) / rise) : Math.exp(-(i - rise) / fall);
      const j = (at + i) % n;
      b[j] += g * env; flow[j] += g * env;
    }
    knock[(at + Math.round(per * 0.4)) % n] += 0.5 + r();
  }
  const out = new Float32Array(n);
  for (let k = 0; k < (two ? 2 : 1); k++) {
    const b = loopFilter(banks[k], rate, 'hp', 22);
    const head = pipe(b, rate, v.pipe * (k ? 3.7 : 3.4), 0.45, 0.6, true);
    add(out, pipe(head, rate, v.pipe * (k ? 1.07 : 1), 0.55, 0.45, true), k ? 0.85 : 1);
  }
  unit(out);
  for (let i = 0; i < n; i++) { const x = out[i] * 0.35 * lerp(0.8, v.drive * 1.6, load); out[i] = Math.tanh(x + 0.2 * x * x); }
  let mx = 1e-9; for (let i = 0; i < n; i++) if (flow[i] > mx) mx = flow[i];
  const turb = band(s, lerp(700, 2200, rev * load + 0.2), 0.6, 'bp', true), gust = wander(s, 9, true);
  for (let i = 0; i < n; i++) turb[i] *= (0.25 + flow[i] / mx) * (1 + 0.25 * gust(i / rate));
  unit(turb); unit(out);
  const ex = add(out, turb, v.rasp * lerp(0.45, 0.6, load) * (0.6 + 1.0 * rev));

  const cut = v.cut * lerp(0.5, 1.2, load) * lerp(0.7, 1.5, rev);
  const body = loopFilter(ex.slice(), rate, 'lp', cut, 0.8);
  const muff = unit(resonate(ex, rate, [[e.body * 0.42, 2, 0.8], [e.body, 1.8, 1], [e.body * 1.83, 2, 0.9 * lerp(0.5, 1.2, load)], [e.body * 3.1, 2.5, 0.8 * load], [e.body * 5.3, 2.5, 0.5 * load]], true));
  const mix = add(add(new Float32Array(n), unit(body), 1), muff, 0.7);
  add(mix, unit(loopFilter(loopFilter(ex.slice(), rate, 'hp', 900), rate, 'lp', 4500)), lerp(0.1, 0.36, load) * (0.6 + 0.7 * rev));

  const mech = unit(resonate(smear(s, knock, 0.0015, true), rate, modes(s, 1500, 5000, 7, 5), true));
  add(mix, mech, (0.09 + e.clatter * 0.3) * lerp(1.1, 0.9, rev));
  loopFilter(mix, rate, 'hp', e.clatter ? 55 : 50);
  s.buf.set(tame(mix, 3.2));
}

function renderIntake(s: Synth, fire: number, box: number) {
  const n = s.buf.length, F = Math.round(fire * s.dur) / s.dur, half = F / 2;
  const x = new Float32Array(n), g = wander(s, 14, true);
  for (let i = 0; i < n; i++) {
    const t = i / s.rate, p = (t * F) % 1, env = Math.sin(Math.PI * p) ** 3 * (1 + 0.25 * Math.sin(TAU * half * t));
    x[i] = ((s.rng() * 2 - 1) * env + Math.sin(TAU * F * t) * 0.5 + Math.sin(TAU * 2 * F * t + 1) * 0.4 + Math.sin(TAU * 3 * F * t + 2) * 0.3 + Math.sin(TAU * half * t) * 0.2) * (1 + 0.2 * g(t));
  }
  const m = add(unit(resonate(x, s.rate, [[box, 1.6, 1], [box * 1.7, 2, 0.7], [box * 3.2, 2, 0.35]], true)), unit(loopFilter(x, s.rate, 'bp', box * 2.4, 0.7)), 0.5);
  s.buf.set(tame(loopFilter(m, s.rate, 'lp', box * 6), 3));
}

export interface Band { name: string; rpm: number; off: boolean }
export const BANDS: Record<string, Band[]> = {};
const LEN = 1.5, snap = (r: number) => Math.max(1, Math.round(r / 80)) * 80;
export const INTAKE = { light: { name: 'intake_light', fire: 120 }, deep: { name: 'intake_deep', fire: 160 }, diesel: { name: 'intake_diesel', fire: 80 } };

const def = loopGroup('Engine layers (loops)', { range: 8, rate: 16000 });
for (const [kind, e] of Object.entries(ENGINES)) {
  if (!e.cyl) continue;
  const range = e.clatter > 0.7 ? 12 : 8, base = engineBaseRpm(e);
  upgrade(`engine_${kind}`, (s) => renderEngine(s, kind, e, base, 0.7), { dur: LEN, rate: 16000 });
  const at = (u: number) => snap(lerp(e.idle, e.redline, u));
  const list: Band[] = [
    { name: `engine_${kind}_idle`, rpm: snap(e.idle), off: false },
    { name: `engine_${kind}_low`, rpm: at(0.3), off: false },
    { name: `engine_${kind}_high`, rpm: at(0.82), off: false },
    { name: `engine_${kind}_overrun`, rpm: at(0.4), off: true },
    { name: `engine_${kind}_overrun_high`, rpm: at(0.8), off: true },
  ];
  BANDS[kind] = [...list, { name: `engine_${kind}`, rpm: base, off: false }];
  for (const b of list) def(b.name, `${e.desc}, ${b.name.endsWith('idle') ? 'idling' : b.off ? 'off throttle' : 'under load'} at ${b.rpm} rpm`, LEN, (s) => renderEngine(s, kind, e, b.rpm, b.rpm < e.idle * 1.1 ? 0.3 : b.off ? 0 : 1), 'exact', { level: e.level, range });
}
def('intake_light', 'Intake roar of a car engine under load', 1, (s) => renderIntake(s, INTAKE.light.fire, 330), 'exact', { level: 0.05 });
def('intake_deep', 'Intake growl of a large engine under load', 1, (s) => renderIntake(s, INTAKE.deep.fire, 240), 'exact', { level: 0.05 });
def('intake_diesel', 'Air intake of a diesel engine', 1, (s) => renderIntake(s, INTAKE.diesel.fire, 200), 'exact', { level: 0.05 });
def('turbo_spool', 'Turbocharger whistle', 2, (s) => {
  const w = wander(s, 5, true), air = band(s, 3200, 2.5, 'bp', true), n = s.buf.length;
  for (let i = 0; i < n; i++) { const t = i / s.rate, ph = TAU * 2600 * t + 6 * Math.sin(TAU * 1.5 * t) + 2 * Math.sin(TAU * 37 * t); s.buf[i] = (Math.sin(ph) * 0.5 + Math.sin(ph * 0.5) * 0.12 + air[i] * 0.45 + Math.sin(TAU * 3210 * t) * 0.15) * (1 + 0.15 * w(t)); }
}, 'exact', { level: 0.02, rate: 24000 });
def('reverse_whine', 'Straight-cut gear whine while reversing', 1, (s) => {
  for (let i = 0; i < s.buf.length; i++) { const t = i / s.rate; s.buf[i] = (Math.sin(TAU * 600 * t) + 0.4 * Math.sin(TAU * 1200 * t) + 0.2 * Math.sin(TAU * 1800 * t)) * (1 + 0.2 * Math.sin(TAU * 23 * t)); }
}, 'exact', { level: 0.012, rate: 8000 });

import { GENDERS } from '../characters/api.ts';
import type { VehicleKind } from '../vehicles/api.ts';
import { loopGroup } from './catalog.ts';
import { voiceHz } from './voice/synth.ts';
import { Biquad, Synth, TAU, crossfadeLoop, loopFilter, loopHz, type FilterKind } from './dsp.ts';
import { COIN, DRUMS, METAL, babble, chirp } from './instruments.ts';

function drift(s: Synth, every: number, lo: number, hi: number) {
  const pts = Array.from({ length: Math.ceil(s.dur / every) + 3 }, () => s.rand(lo, hi));
  return (t: number) => { const x = t / every, i = Math.floor(x), u = x - i, k = u * u * (3 - 2 * u); return pts[i] + (pts[i + 1] - pts[i]) * k; };
}
const modNoise = (s: Synth, f: number, amp: number, every: number, lo = 0.4, hi = 1, o: { q?: number; kind?: 'lp' | 'bp' | 'hp' } = {}) => {
  const m = drift(s, every, lo, hi);
  s.noise({ f, amp, a: 0.001, r: 0.001, q: o.q ?? 0.7, kind: o.kind ?? 'bp', mod: (_u, t) => m(t) });
};
function bed(s: Synth, dur: number, f: (b: Synth) => void, amp = 1) {
  const xf = 0.5, b = s.layer(dur + xf);
  f(b);
  const n = Math.round(dur * s.rate), x = Math.round(xf * s.rate);
  for (let i = 0; i < n; i++) s.buf[i] += amp * (i < x ? b.buf[i] * Math.sin((i / x) * 1.5708) + b.buf[n + i] * Math.cos((i / x) * 1.5708) : b.buf[i]);
}
function drops(s: Synth, dur: number, n: number, lo: number, hi: number, amp: number) {
  for (let i = 0; i < n; i++) { const f = s.rand(lo, hi); s.tone(f, { t: s.rand(0, dur), to: f * s.rand(1.3, 2), glide: 0.03, amp: amp * s.rng() ** 2, d: s.rand(0.005, 0.015) }); }
}
function crowd(s: Synth, dur: number, voices: number, amp: number, cutoff = 1800) {
  const l = s.layer();
  for (let v = 0; v < voices; v++) {
    const p = voiceHz(s.rng()), g = s.rand(0.3, 1) * amp;
    let t = s.rand(0, dur / 2);
    const end = t + dur;
    while (t < end - 0.6) { const d = Math.min(s.rand(0.8, 2.5), end - t); if (s.rng() < 0.8) babble(l, t, d, p, g, s.rand(3.5, 5.5)); t += d + s.rand(0.2, 1.2); }
  }
  s.mix(l.filter('lp', cutoff));
}
const any = (s: Synth, dur: number) => s.rand(0, dur);

let def = loopGroup('Ambience (loops)', { bus: 'ambience', stereo: true, level: 0.03, range: 20 });
def('amb_day', 'Daytime campus air with distant birds', 8, (s) => {
  bed(s, 8, (b) => { modNoise(b, 300, 0.5, 2, 0.7); modNoise(b, 3000, 0.05, 2, 0.3); });
  for (let i = 0; i < 6; i++) { const t = any(s, 8), f = s.rand(2500, 4500); for (let k = 0; k < 3; k++) chirp(s, t + k * 0.15, f, f * s.rand(0.8, 1.3), 0.09, 0.08); }
}, 'wrap');
def('amb_night', 'Night air with crickets', 8, (s) => {
  bed(s, 8, (b) => modNoise(b, 220, 0.4, 3, 0.7));
  for (let c = 0; c < 5; c++) {
    const f = s.rand(3800, 5200), period = 8 / Math.round(s.rand(10, 18)), o = s.rand(0, period), a = s.rand(0.04, 0.14);
    for (let t = o; t < 8 + o - 0.01; t += period) for (let k = 0; k < 3; k++) s.tone(f, { t: t + k * 0.035, dur: 0.022, amp: a, a: 0.008, r: 0.012 });
  }
}, 'wrap', { level: 0.02 });
def('amb_traffic', 'Distant city traffic rumble', 8, (s) => {
  modNoise(s, 250, 0.8, 2, 0.6, 1, { kind: 'lp' }); modNoise(s, 700, 0.35, 1.2, 0.3, 1);
  for (const f of [62, 93, 118]) s.tone(f, { wave: 'saw', amp: 0.05, lp: 300, vib: [0.25, 0.03] });
}, 'fade', { rate: 16000 });
def('amb_crowd', 'Murmur of many people talking', 8, (s) => { bed(s, 8, (b) => modNoise(b, 500, 0.15, 1)); crowd(s, 8, 9, 0.8); }, 'wrap', { rate: 16000, level: 0.035 });
def('amb_wind', 'Gusting wind', 8, (s) => {
  const g = drift(s, 1.5, 0.25, 1), h = drift(s, 2.5, 350, 900), flt = new Biquad('bp', 500, 2.5, s.rate);
  let i = 0;
  s.gen((_u, t) => { if ((i++ & 127) === 0) flt.set('bp', h(t), 2.5, s.rate); return flt.run(s.rng() * 2 - 1) * g(t) * 1.5; });
  s.noise({ kind: 'lp', f: 300, amp: 0.4, a: 0.001, mod: (_u, t) => g(t) });
}, 'fade', { rate: 16000, level: 0.04 });
def('amb_leaves', 'Leaves rustling in trees', 6, (s) => { modNoise(s, 4500, 0.3, 1, 0.2); s.grains(250, 0, s.dur, { f: 5000, amp: 0.2 }); }, 'fade', { level: 0.015 });
def('amb_rain', 'Steady rainfall', 6, (s) => {
  bed(s, 6, (b) => { modNoise(b, 3500, 0.35, 2, 0.85, 1, { q: 0.5 }); modNoise(b, 600, 0.25, 2, 0.8); });
  s.grains(2500, 0, 6, { f: 3000, spread: 1.5, len: 0.004, amp: 0.5 }); drops(s, 6, 120, 1500, 4000, 0.15);
}, 'wrap', { level: 0.04 });
def('amb_rain_heavy', 'Storm downpour', 6, (s) => { modNoise(s, 1800, 0.6, 1.5, 0.8, 1, { q: 0.4 }); modNoise(s, 250, 0.6, 1.5, 0.7, 1, { kind: 'lp' }); s.grains(2000, 0, s.dur, { f: 2500, spread: 1.5, amp: 0.4, len: 0.006 }); }, 'fade', { level: 0.05 });
def('amb_water', 'Lapping, trickling water', 6, (s) => {
  bed(s, 6, (b) => { modNoise(b, 500, 0.3, 0.7, 0.2); modNoise(b, 2500, 0.08, 0.5, 0.3); });
  drops(s, 6, 400, 300, 1500, 0.3);
}, 'wrap', { level: 0.03 });
def('amb_room', 'Quiet indoor room tone and HVAC', 6, (s) => {
  s.noise({ kind: 'lp', f: 350, amp: 0.6, brown: 0.5, a: 0.001 }); s.noise({ f: 1200, q: 0.5, amp: 0.06, a: 0.001 });
}, 'fade', { rate: 16000, level: 0.015 });
def('amb_office', 'Office or lab hum with occasional typing', 8, (s) => {
  bed(s, 8, (b) => { b.noise({ kind: 'lp', f: 500, amp: 0.4, a: 0.001 }); b.tone(120, { amp: 0.05 }); });
  for (let k = 0; k < 2; k++) { const t0 = any(s, 8); for (let i = 0; i < 10; i++) s.noise({ t: t0 + i * s.rand(0.1, 0.16), f: 2500, amp: 0.25, d: 0.005 }); }
  crowd(s, 8, 1, 0.25, 900);
}, 'wrap', { level: 0.018 });
def('amb_library', 'Hushed library with page turns', 8, (s) => {
  bed(s, 8, (b) => b.noise({ kind: 'lp', f: 300, amp: 0.5, a: 0.001 }));
  s.noise({ t: any(s, 8), dur: 0.4, f: 3500, amp: 0.15, a: 0.15, r: 0.2 });
  s.bell(200, [[1, 1, 0.04]], any(s, 8), 0.2);
}, 'wrap', { level: 0.012 });
def('amb_cafe', 'Cafe, restaurant or lobby chatter with dishes', 8, (s) => {
  bed(s, 8, (b) => b.noise({ kind: 'lp', f: 500, amp: 0.2, a: 0.001 }));
  crowd(s, 8, 7, 0.8, 2500);
  for (let i = 0; i < 7; i++) s.bell(s.rand(1800, 4000), COIN.map(([k, a, d]) => [k, a, d * 0.5] as const), any(s, 8), 0.12);
}, 'wrap', { level: 0.035 });
def('amb_bar', 'Lively bar with a muffled beat', 8, (s) => {
  crowd(s, 8, 10, 0.8, 1400);
  const l = s.layer();
  for (let i = 0; i < 16; i++) { DRUMS.kick(l, i * 0.5, 1); l.tone([55, 55, 65.4, 49][i >> 2], { t: i * 0.5 + 0.25, wave: 'saw', dur: 0.2, amp: 0.6 }); l.tone(261.6, { t: i * 0.5, wave: 'tri', amp: 0.3, d: 0.1 }); }
  s.mix(l.filter('lp', 500), 0, 0.8);
}, 'wrap', { level: 0.04, rate: 16000 });
def('amb_shop', 'Shop interior with refrigeration hum', 8, (s, bare) => {
  bed(s, 8, (b) => { b.noise({ kind: 'lp', f: 600, amp: 0.3, a: 0.001 }); b.tone(100, { wave: 'saw', amp: 0.08, lp: 400 }); });
  if (!bare) crowd(s, 8, 2, 0.4, 1500); s.tone(2400, { t: any(s, 8), dur: 0.08, amp: 0.06 });
}, 'wrap', { level: 0.018 });
def('amb_machine', 'Mechanical room, server room or garage drone', 6, (s) => {
  s.noise({ f: 400, q: 0.5, amp: 0.5, a: 0.001 }); for (const [f, a] of [[60, 0.3], [120, 0.3], [180, 0.15], [240, 0.08]]) s.tone(f, { amp: a });
}, 'fade', { rate: 16000, level: 0.03 });
def('amb_stadium', 'Large stadium crowd roar', 8, (s) => {
  bed(s, 8, (b) => { modNoise(b, 800, 0.8, 1.2, 0.6, 1, { q: 0.6 }); modNoise(b, 2000, 0.2, 0.8, 0.5); });
  crowd(s, 8, 12, 0.5, 1500);
}, 'wrap', { rate: 16000, level: 0.045, range: 60 });
def('amb_construction', 'Construction site machinery and hammering', 8, (s) => {
  bed(s, 8, (b) => { b.tone(48, { wave: 'saw', amp: 0.3, lp: 400 }); b.noise({ kind: 'lp', f: 500, amp: 0.3 }); });
  for (let i = 0; i < 6; i++) s.bell(380, METAL, 0.5 + i * 0.5, 0.4);
  for (let i = 0; i < 3; i++) s.tone(1100, { t: 4.5 + i, wave: 'square', dur: 0.45, amp: 0.08, lp: 2000 });
}, 'wrap', { level: 0.03, range: 30 });

function rotor(s: Synth) {
  const n = s.buf.length, white = Float32Array.from({ length: n }, () => s.rng() * 2 - 1);
  const shaped = (kind: FilterKind, f: number, q: number) => {
    const b = new Biquad(kind, f, q, s.rate), out = new Float32Array(n);
    for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) out[i] = b.run(white[i]);
    return out;
  };
  const low = shaped('lp', 300, 0.8), mid = shaped('bp', 800, 0.9), hiss = shaped('bp', 3200, 1.2);
  const blades = 16;
  for (let i = 0; i < n; i++) {
    const t = i / s.rate, ph = (t * blades) % 1, slap = Math.floor(t * blades) % 2 ? 0.85 : 1;
    const e = Math.min(1, ph / 0.06) * Math.exp(-ph * 5) * slap;
    const thump = Math.sin(TAU * 80 * t) * e * 0.35 + Math.sin(TAU * 160 * t) * e * 0.15;
    const tail = (Math.sin(TAU * 112 * t) + 0.5 * Math.sin(TAU * 224 * t) + 0.25 * Math.sin(TAU * 336 * t)) * 0.06;
    const turbine = Math.sin(TAU * 2350 * t) * 0.012 + Math.sin(TAU * 3525 * t) * 0.006;
    s.buf[i] = Math.tanh(1.6 * (low[i] * (1.2 + 5 * e) + mid[i] * (0.3 + 2.2 * e) + hiss[i] * 0.25 + thump + tail)) + turbine;
  }
}

def = loopGroup('Effects (loops)', { level: 0.05, range: 10 });

function periodic(s: Synth, f: (t: number) => number) { for (let i = 0; i < s.buf.length; i++) s.buf[i] += f(i / s.rate); }
const BUZZ = Float32Array.from({ length: 2049 }, (_, i) => { let v = 0; for (let k = 1; k <= 9; k++) v += (Math.sin((TAU * k * i) / 2048) / k) * (k % 2 ? 1 : 0.45); return v * 0.6; });
const sq = (ph: number) => BUZZ[((ph - Math.floor(ph)) * 2048) | 0];

function siren(s: Synth, f: (t: number) => number) {
  const n = s.buf.length; let total = 0;
  for (let i = 0; i < n; i++) total += f(i / s.rate) / s.rate;
  const k = Math.round(total) / total; let ph = 0;
  periodic(s, (t) => { const v = sq(ph) * 0.5; ph += (f(t) * k) / s.rate; return v; });
  loopFilter(s.buf, s.rate, 'lp', 3200); loopFilter(s.buf, s.rate, 'hp', 400);
}
def('siren', 'Police siren wail', 4, (s) => siren(s, (t) => 650 + 800 * (0.5 - 0.5 * Math.cos((TAU * t) / 4)) ** 0.7), 'exact', { range: 30, level: 0.08 });
def('siren_yelp', 'Fast police siren yelp', 1.2, (s) => siren(s, (t) => { const u = (t % 0.3) / 0.3; return 700 + 750 * u; }), 'exact', { range: 30, level: 0.075 });
def('siren_phaser', 'Rapid siren burst', 1, (s) => siren(s, (t) => 900 + 600 * ((t * 12) % 1)), 'exact', { range: 25, level: 0.07 });
def('siren_hilo', 'Two-tone hi-lo siren', 1.2, (s) => siren(s, (t) => (t < 0.6 ? 960 : 770)), 'exact', { range: 30, level: 0.07 });
def('siren_fire', 'Fire truck siren', 6, (s) => siren(s, (t) => 380 + 520 * Math.sin((Math.PI * t) / 6)), 'exact', { range: 35, level: 0.09 });

function hornLoop(s: Synth, fs: number[], cutoff: number) {
  const L = s.dur;
  periodic(s, (t) => { let v = 0; for (const f of fs) v += sq(loopHz(f, L) * t) + 0.5 * sq(loopHz(f + 2, L) * t); return Math.tanh(v * 0.6); });
  loopFilter(s.buf, s.rate, 'lp', cutoff); loopFilter(s.buf, s.rate, 'hp', fs[0] * 0.8);
}
def('horn_hold', 'Sustained car horn', 0.5, (s) => hornLoop(s, [414, 522], 2600), 'exact', { level: 0.11, range: 15 });
def('horn_truck_hold', 'Sustained air horn', 0.5, (s) => hornLoop(s, [186, 234, 278], 2200), 'exact', { level: 0.13, range: 20 });

def('skid', 'Tires skidding on pavement', 2, (s) => {
  const m = drift(s, 0.08, -1, 1), g = drift(s, 0.05, 0.5, 1);
  let p1 = 0, p2 = 0;
  s.gen((_u, t) => { const w = 1 + 0.05 * m(t); p1 += (1050 * w) / s.rate; p2 += (1580 * w) / s.rate; return (Math.sin(TAU * p1) * 0.3 + Math.sin(TAU * p2) * 0.12 + ((p1 % 1) - 0.5) * 0.15) * g(t); });
  s.filter('lp', 4000);
  s.noise({ f: 1100, q: 5, amp: 0.5, a: 0.001, mod: (_u, t) => g(t) }); s.noise({ f: 2400, q: 3, amp: 0.06, a: 0.001 });
}, 'fade', { level: 0.08, range: 12 });
def('skid_dirt', 'Tires sliding on dirt or gravel', 2, (s) => { s.noise({ f: 900, q: 0.6, amp: 0.5, a: 0.001 }); s.grains(300, 0, s.dur, { f: 2200, amp: 0.5 }); }, 'fade');
def('road_noise', 'Tire roll on dry road', 3, (s) => { s.noise({ kind: 'lp', f: 500, amp: 0.7, a: 0.001 }); s.noise({ f: 1200, q: 0.8, amp: 0.15, a: 0.001 }); }, 'fade', { level: 0.035, rate: 16000 });
def('road_wet', 'Tire spray on wet road', 3, (s) => { s.noise({ f: 2500, q: 0.6, amp: 0.6, a: 0.001 }); s.noise({ f: 600, amp: 0.3, a: 0.001 }); }, 'fade', { level: 0.04 });
def('road_rough', 'Driving over grass or gravel', 3, (s) => { modNoise(s, 300, 0.7, 0.08, 0.4, 1, { kind: 'lp' }); s.grains(300, 0, s.dur, { f: 1800, amp: 0.35 }); }, 'fade', { level: 0.045 });
def('scrape_loop', 'Continuous metal scraping', 2, (s) => { modNoise(s, 2200, 0.6, 0.04, 0.3, 1, { q: 3 }); s.tone(960, { amp: 0.1, vib: [11, 0.02] }); });
def('car_alarm', 'Car alarm cycling', 3, (s) => siren(s, (t) => (t < 1.5 ? 800 + 900 * ((t * 4) % 1) : (t * 3) % 1 < 0.5 ? 1400 : 1000)), 'exact', { range: 15, level: 0.06 });
def('reverse_beep', 'Reversing beeper', 1, (s) => s.tone(1100, { wave: 'square', dur: 0.5, amp: 0.4, a: 0.01, r: 0.02, lp: 3000 }), 'exact', { level: 0.05, range: 12 });
def('alarm', 'Building fire alarm', 3.5, (s) => { for (let i = 0; i < 3; i++) s.tone(3100, { t: i, wave: 'square', dur: 0.5, amp: 0.3, lp: 5000 }); }, 'exact', { level: 0.05, range: 15 });
def('phone_ring', 'Phone ringtone', 2.4, (s) => { [76, 79, 83, 79, 84, 83].forEach((m, i) => s.bell(440 * 2 ** ((m - 69) / 12), [[1, 1, 0.12], [4, 0.2, 0.03]], i * 0.14, 0.5)); }, 'wrap', { bus: 'ui', level: 0.05 });
def('fire', 'Crackling fire', 4, (s) => { bed(s, 4, (b) => modNoise(b, 350, 0.6, 0.3, 0.5, 1, { kind: 'lp' })); s.grains(80, 0, 4, { f: 2500, len: 0.006, amp: 0.8 }); }, 'wrap', { range: 6 });
def('steam', 'Escaping steam or a burst hydrant', 3, (s) => modNoise(s, 3500, 0.6, 0.5, 0.8, 1, { q: 0.5 }), 'fade', { level: 0.05 });
def('fountain', 'Splashing fountain', 4, (s) => { bed(s, 4, (b) => modNoise(b, 1800, 0.5, 0.3, 0.7, 1, { q: 0.5 })); drops(s, 4, 500, 500, 3000, 0.3); }, 'wrap', { level: 0.04, range: 5 });
def('faucet', 'Running tap or shower', 3, (s) => { s.noise({ f: 2500, q: 0.6, a: 0.001 }); s.grains(400, 0, s.dur, { f: 1500 }); }, 'fade', { level: 0.04, range: 3 });
def('sizzle', 'Food sizzling on a grill', 3, (s) => { s.noise({ kind: 'hp', f: 4000, amp: 0.3, a: 0.001 }); s.grains(500, 0, s.dur, { f: 5000, len: 0.003 }); }, 'fade', { level: 0.035, range: 3 });
def('hum', 'Electrical hum', 1, (s) => periodic(s, (t) => Math.sin(TAU * 120 * t) * 0.5 + Math.sin(TAU * 240 * t) * 0.3 + Math.sin(TAU * 360 * t) * 0.2 + Math.sin(TAU * 600 * t) * 0.08), 'exact', { level: 0.03, range: 4 });
def('radio_static', 'Radio static', 2, (s) => modNoise(s, 2500, 0.5, 0.1, 0.6, 1, { q: 0.5 }), 'fade', { level: 0.04, bus: 'music' });
def('helicopter', 'Helicopter rotor chop and turbine whine', 2, (s) => rotor(s), 'exact', { level: 0.065, range: 50 });
def('clock', 'Ticking clock', 2, (s) => { s.bell(2200, [[1, 1, 0.008]], 0); s.bell(1800, [[1, 1, 0.008]], 1); }, 'wrap', { level: 0.012, range: 2 });

export interface EngineSpec {
  desc: string;
  cyl: number;
  idle: number; redline: number;
  gears: number[];
  body: number;
  grit: number;
  lope: number;
  clatter: number;
  cvt?: boolean;
  level: number;
}
const car = (desc: string, o: Partial<EngineSpec>): EngineSpec => ({ desc, cyl: 4, idle: 800, redline: 6000, gears: [9, 15, 22, 30, 40, 52], body: 380, grit: 2, lope: 0.1, clatter: 0, level: 0.07, ...o });
export const ENGINES: Record<VehicleKind, EngineSpec> = {
  sedan: car('Four-cylinder sedan engine', {}),
  hatchback: car('Small buzzy hatchback engine', { idle: 900, redline: 6500, body: 520, grit: 2.4, level: 0.065 }),
  suv: car('V6 SUV engine', { cyl: 6, idle: 700, redline: 5800, body: 280, grit: 2.2 }),
  pickup: car('Loping V8 pickup engine', { cyl: 8, idle: 650, redline: 5500, body: 220, grit: 3, lope: 0.45, level: 0.08 }),
  van: car('V6 van engine', { cyl: 6, idle: 700, redline: 5200, gears: [8, 14, 20, 28, 38], body: 260 }),
  sports: car('High-revving sports car engine', { cyl: 8, idle: 1000, redline: 8000, gears: [14, 22, 30, 40, 52, 66], body: 550, grit: 4, lope: 0.2, level: 0.09 }),
  taxi: car('Taxi engine', { idle: 850, body: 420, grit: 2.2 }),
  police: car('Police interceptor V8', { cyl: 8, idle: 750, redline: 6500, gears: [11, 18, 26, 35, 46, 60], body: 320, grit: 3.2, lope: 0.3, level: 0.08 }),
  ambulance: car('Ambulance diesel V8', { cyl: 8, idle: 700, redline: 4000, gears: [8, 13, 19, 26, 35, 45], body: 200, grit: 2.5, clatter: 0.5, level: 0.08 }),
  firetruck: car('Fire engine diesel', { cyl: 6, idle: 650, redline: 2600, gears: [5, 9, 14, 20, 27, 35], body: 150, grit: 3, clatter: 0.9, level: 0.1 }),
  bus: car('Transit bus diesel', { cyl: 6, idle: 650, redline: 2400, gears: [6, 11, 17, 25], body: 170, grit: 2.6, clatter: 0.8, level: 0.09 }),
  truck: car('Box truck diesel', { cyl: 6, idle: 650, redline: 2600, gears: [5, 9, 13, 18, 24, 32], body: 180, grit: 2.8, clatter: 1, level: 0.09 }),
  bike: car('Bicycle freewheel ticks and tire hum', { cyl: 0, idle: 0, redline: 1, gears: [10], level: 0.03, grit: 0 }),
  scooter: car('E-scooter electric motor whine', { cyl: 0, idle: 0, redline: 1, gears: [9], level: 0.035, grit: 0 }),
};
export const MOPED = car('Single-cylinder moped engine', { cyl: 1, idle: 1600, redline: 7600, gears: [14], cvt: true, body: 700, grit: 3, level: 0.06 });
export const MOPED_BANDS: Record<string, number> = { engine_moped_idle: 1800, engine_moped: 5400 };

export const engineBaseRpm = (e: EngineSpec) => Math.max(4, Math.round((e.idle + e.redline * 0.6) / 240)) * 120;

function engine(s: Synth, e: EngineSpec, base: number) {
  const cycleHz = base / 120, cycles = Math.round(cycleHz * s.dur), L = s.dur;
  const gains = Array.from({ length: e.cyl }, (_, i) => 1 - e.lope * (i % 2 ? 1 : 0.3) * s.rand(0.5, 1));
  const shift = Array.from({ length: e.cyl }, () => (s.rng() - 0.5) * e.lope * 0.3);
  const n = s.buf.length, per = n / (cycles * e.cyl), imp = new Float32Array(n), clk = new Float32Array(n);
  const plen = Math.round(Math.min(per * 0.9, s.rate * 0.012));
  for (let c = 0; c < cycles; c++) for (let k = 0; k < e.cyl; k++) {
    const at = Math.round((c * e.cyl + k + shift[k] + 1) * per), g = gains[k] * s.rand(0.9, 1.1);
    for (let i = 0; i < plen; i++) {
      const u = i / plen, j = (at + i) % n;
      imp[j] += g * Math.exp(-u * 5) * (1 - u) * (0.8 + 0.4 * s.rng());
      if (e.clatter && i < 90) clk[j] += (s.rng() * 2 - 1) * (1 - i / 90);
    }
  }
  loopFilter(imp, s.rate, 'hp', 25);
  const body = loopFilter(imp.slice(), s.rate, 'bp', e.body, 1.5), low = loopFilter(imp.slice(), s.rate, 'lp', 900);
  if (e.clatter) loopFilter(clk, s.rate, 'bp', 2600, 1.2);
  const fire = loopHz((cycles * e.cyl) / L, L);
  let pk = 1e-9; for (const v of low) pk = Math.max(pk, Math.abs(v));
  for (let i = 0; i < n; i++) {
    const t = i / s.rate;
    const v = (low[i] / pk) * 1.0 + (body[i] / pk) * 2.2 + Math.sin(TAU * fire * 2 * t) * 0.12 + Math.sin(TAU * loopHz(fire / 2, L) * t) * 0.15;
    s.buf[i] = Math.tanh(v * e.grit) + clk[i] * e.clatter * 0.6;
  }
  loopFilter(s.buf, s.rate, 'lp', 3500);
}

function moped(s: Synth, rpm: number) {
  const n = s.buf.length, fires = rpm / 120, per = n / fires, idle = rpm < 3000;
  const imp = new Float32Array(n), gain = Array.from({ length: fires }, () => (idle ? s.rand(0.65, 1) : s.rand(0.92, 1)));
  for (let i = 0; i < n; i++) {
    const t = (i % per) / s.rate, g = gain[Math.floor(i / per)];
    const hiss = s.rng() * 2 - 1;
    imp[i] = g * (Math.exp(-t / 0.004) * Math.sin(TAU * (idle ? 140 : 190) * t) * 1.2 + Math.exp(-t / (idle ? 0.012 : 0.009)) * (Math.sin(TAU * 420 * t + 1) * 0.5 + hiss * (idle ? 0.5 : 0.45)));
  }
  const can = loopFilter(imp.slice(), s.rate, 'bp', MOPED.body, 2.5), tin = loopFilter(imp.slice(), s.rate, 'bp', 1600, 3);
  let pk = 1e-9; for (const v of imp) pk = Math.max(pk, Math.abs(v));
  for (let i = 0; i < n; i++) s.buf[i] = Math.tanh(((imp[i] + can[i] * 1.6 + tin[i] * 2) / pk) * MOPED.grit);
  loopFilter(s.buf, s.rate, 'hp', 60); loopFilter(s.buf, s.rate, 'lp', idle ? 3000 : 4500);
}

def = loopGroup('Engines (loops)', { range: 8 });
for (const [kind, e] of Object.entries(ENGINES) as [VehicleKind, EngineSpec][]) {
  if (e.cyl) {
    const base = engineBaseRpm(e);
    def(`engine_${kind}`, `${e.desc} (loop at ${base} rpm)`, 1, (s) => engine(s, e, base), 'exact', { level: e.level, range: e.clatter > 0.7 ? 12 : 8 });
  }
}
def('engine_bike', ENGINES.bike.desc, 1, (s) => {
  bed(s, 1, (b) => b.noise({ f: 700, q: 0.8, amp: 0.25, a: 0.001 }));
  for (let i = 0; i < 30; i++) s.noise({ t: i / 30, f: 4500, q: 3, amp: 0.5, d: 0.002, a: 0.0003 });
}, 'wrap', { level: 0.03, range: 4 });
def('engine_scooter', ENGINES.scooter.desc, 1, (s) => periodic(s, (t) => Math.sin(TAU * 480 * t) * 0.4 + Math.sin(TAU * 960 * t) * 0.25 + Math.sin(TAU * 1440 * t) * 0.15 + Math.sin(TAU * 160 * t) * 0.3 + Math.sin(TAU * 2880 * t) * 0.05), 'exact', { level: 0.035, range: 4 });

def('engine_bus_electric', 'Electric transit bus drive', 2, (s) => {
  periodic(s, (t) => Math.sin(TAU * 220 * t) * 0.35 + Math.sin(TAU * 330 * t) * 0.25 + Math.sin(TAU * 660 * t) * 0.12 + Math.sin(TAU * 990 * t) * 0.06 + Math.sin(TAU * 110 * t) * 0.3);
  const n = s.layer(2.5); n.noise({ f: 400, q: 0.7, amp: 0.25, a: 0.001 }); n.noise({ f: 2500, q: 2, amp: 0.03, a: 0.001 });
  s.mix(crossfadeLoop(n.buf, s.rate, 0.5));
}, 'exact', { level: 0.05, range: 10 });
for (const [name, rpm] of Object.entries(MOPED_BANDS)) def(name, `${MOPED.desc} (loop at ${rpm} rpm)`, 1, (s) => moped(s, rpm), 'exact', { level: MOPED.level, range: 8 });
const whine = (s: Synth, hz: number, mix: [number, number, number][], air: number) => {
  periodic(s, (t) => mix.reduce((a, [k, g, am]) => a + Math.sin(TAU * hz * k * t) * g * (1 + am * Math.sin(TAU * (hz / 8) * t)), 0));
  const n = s.layer(s.dur + 0.5); n.noise({ f: hz * 2, q: 0.8, amp: air, a: 0.001 });
  s.mix(crossfadeLoop(n.buf, s.rate, 0.5));
};
def('engine_car_electric', 'Electric car motor whine', 2, (s) => whine(s, 320, [[0.5, 0.3, 0], [1, 0.35, 0.1], [2, 0.18, 0], [3.5, 0.08, 0.3], [6, 0.03, 0]], 0.3), 'exact', { level: 0.035, range: 5 });
def('engine_cart_electric', 'Electric utility cart motor hum', 2, (s) => whine(s, 240, [[0.5, 0.25, 0.2], [1, 0.35, 0.35], [2, 0.25, 0.3], [3, 0.15, 0.2], [4.5, 0.06, 0]], 0.3), 'exact', { level: 0.04, range: 5 });
def('bike_chain', 'Bicycle chain while pedalling', 2, (s) => {
  bed(s, 2, (b) => b.noise({ f: 2400, q: 1, amp: 0.15, a: 0.001, mod: (_u, t) => 0.75 + 0.25 * Math.sin(TAU * 1.5 * t) }));
  for (let i = 0; i < 80; i++) s.noise({ t: i / 40, f: s.rand(2500, 3500), q: 3, amp: s.rand(0.15, 0.3), d: 0.003, a: 0.0005 });
}, 'wrap', { level: 0.032, range: 4 });

def = loopGroup('Signals (loops)', { level: 0.06, range: 15 });
def('crossing_bell', 'Railroad crossing bell', 2, (s) => { for (let i = 0; i < 5; i++) s.bell(880, METAL.map(([k, a, d]) => [k, a, d * 1.6] as const), i * 0.4, 0.5); }, 'wrap', { range: 25 });
def('train_pass', 'Rumble of a passing train', 4, (s) => { bed(s, 4, (b) => { b.noise({ kind: 'lp', f: 300, amp: 0.8, a: 0.001 }); modNoise(b, 900, 0.3, 0.4); }); for (let i = 0; i < 4; i++) for (const o of [0, 0.18]) s.noise({ t: i + o, f: 500, amp: 0.9, d: 0.04 }); }, 'wrap', { level: 0.1, range: 50 });
def('crosswalk_loop', 'Repeating crosswalk chirp', 1, (s) => { chirp(s, 0.05, 1800, 3400, 0.1, 0.6); }, 'exact', { level: 0.02, range: 4 });
def('crosswalk_tick', 'Rapid crosswalk tick', 1, (s) => { for (let i = 0; i < 8; i++) s.bell(880, [[1, 1, 0.01]], 0.02 + i * 0.125, 0.8); }, 'exact', { level: 0.02, range: 4 });

def = loopGroup('More ambience (loops)', { bus: 'ambience', stereo: true, level: 0.03, range: 20 });
def('amb_street', 'Busy commercial street', 8, (s) => { bed(s, 8, (b) => { modNoise(b, 300, 0.5, 2, 0.6, 1, { kind: 'lp' }); modNoise(b, 1200, 0.15, 1); }); crowd(s, 8, 6, 0.7, 2000); }, 'wrap', { rate: 16000 });
def('amb_winter_wind', 'Cold, hollow winter wind', 8, (s) => { modNoise(s, 700, 0.5, 1.5, 0.2, 1, { q: 5 }); modNoise(s, 250, 0.6, 2, 0.4, 1, { kind: 'lp' }); }, 'fade', { rate: 16000, level: 0.035 });
def('amb_cicadas', 'Summer cicadas', 6, (s) => { const g = drift(s, 1.5, 0.4, 1); s.noise({ f: 5200, q: 4, a: 0.001, mod: (_u, t) => g(t) * (0.6 + 0.4 * Math.sin(TAU * 90 * t)) }); }, 'fade', { level: 0.015 });
def('amb_hallway', 'Institutional hallway with passing voices and steps', 8, (s) => {
  bed(s, 8, (b) => b.noise({ kind: 'lp', f: 400, amp: 0.4, a: 0.001 }));
  crowd(s, 8, 3, 0.5, 1400);
  for (let i = 0; i < 14; i++) s.noise({ t: i * 0.55 + s.rand(0, 0.1), f: 1800, amp: 0.3, d: 0.015 });
}, 'wrap', { level: 0.02 });
def('amb_classroom', 'Low murmur before class', 8, (s) => { bed(s, 8, (b) => b.noise({ kind: 'lp', f: 400, amp: 0.3, a: 0.001 })); crowd(s, 8, 5, 0.6, 1300); }, 'wrap', { rate: 16000, level: 0.02 });
def('amb_gym', 'Gym with bouncing balls', 8, (s) => {
  bed(s, 8, (b) => b.noise({ kind: 'lp', f: 500, amp: 0.4, a: 0.001 }));
  for (let k = 0; k < 2; k++) { const t0 = any(s, 8); for (let i = 0; i < 6; i++) s.tone(170, { t: t0 + i * 0.5, to: 80, glide: 0.05, amp: 0.8, d: 0.06 }); }
  crowd(s, 8, 2, 0.4, 1200);
}, 'wrap', { rate: 16000 });

def = loopGroup('Home (loops)', { level: 0.025, range: 3, rate: 16000 });
def('typing_loop', 'Continuous keyboard typing', 6, (s) => { let t = 0; while (t < 6) { s.noise({ t, f: s.rand(2000, 3500), q: 2, amp: s.rand(0.4, 0.8), d: 0.005 }); s.bell(500, [[1, 0.15, 0.015]], t); t += s.rng() < 0.08 ? 0.6 : s.rand(0.07, 0.18); } }, 'wrap', { rate: 24000, level: 0.02 });
const tv = (s: Synth, f: (l: Synth) => void) => { const l = s.layer(); f(l); s.mix(l.filter('hp', 300).filter('lp', 3500)); };
def('tv_talk', 'Television talk or news', 8, (s) => tv(s, (l) => { for (let i = 0; i < 3; i++) babble(l, i * 2.7, 2.4, voiceHz(i / 3, GENDERS[(i + 1) % GENDERS.length]), 1, 4.5); }), 'wrap');
def('tv_sports', 'Televised sports commentary and crowd', 8, (s) => tv(s, (l) => { bed(l, 8, (b) => modNoise(b, 900, 0.5, 1, 0.4, 1.2)); babble(l, 0.2, 3.4, voiceHz(0.8, 'male'), 1, 7); babble(l, 4, 3.6, voiceHz(0.2, 'female'), 1, 7); }), 'wrap');
def('tv_nature', 'Television nature programme', 8, (s) => tv(s, (l) => { bed(l, 8, (b) => modNoise(b, 1200, 0.2, 1.5)); babble(l, 0.5, 3, voiceHz(0.3, 'male'), 1, 4); for (let i = 0; i < 4; i++) chirp(l, s.rand(3.6, 7.5), 2500, 3200, 0.12, 0.15); }), 'wrap');

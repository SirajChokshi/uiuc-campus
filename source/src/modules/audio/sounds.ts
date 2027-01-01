import { isHardwood } from './nsound/floors.ts';
import { group } from './catalog.ts';
import { breath, formants, shoutHz, voiceHz } from './voice/synth.ts';
import { Biquad, Synth, TAU, midiHz } from './dsp.ts';
import { COIN, DRUMS, GLASS, INSTS, METAL, TOWER, WOOD, babble, chirp, chord, run } from './instruments.ts';

const thud = (s: Synth, t: number, f = 120, amp = 0.8, d = 0.05) => s.tone(f * 1.6, { t, to: f * 0.7, glide: d, amp, d, a: 0.001 });
const tick = (s: Synth, t: number, f = 3000, amp = 0.5) => s.noise({ t, f, q: 2, amp, d: 0.004, a: 0.0003 });
const knock = (s: Synth, t: number, f = 180, amp = 0.6) => { s.bell(f, WOOD, t, amp, 0.001); s.noise({ t, f: f * 4, amp: amp * 0.4, d: 0.012 }); };
const clunk = (s: Synth, t: number, f = 300, amp = 0.6) => { thud(s, t, f * 0.4, amp, 0.05); s.bell(f, METAL.map(([k, a, d]) => [k, a, d * 0.4] as const), t, amp * 0.5, 0.001); s.noise({ t, f: 900, amp: amp * 0.6, d: 0.02 }); };
const whoosh = (s: Synth, t: number, dur: number, f = 500, to = 1800, amp = 0.6) => s.noise({ t, dur, f, to, q: 1.2, amp, a: dur * 0.45, r: dur * 0.5 });
const hiss = (s: Synth, t: number, dur: number, f = 4000, amp = 0.5) => s.noise({ t, kind: 'hp', f, amp, d: dur / 3, a: 0.005 });
const bubble = (s: Synth, t: number, f: number, amp: number) => s.tone(f, { t, to: f * 1.8, glide: 0.04, amp, d: 0.018 });

function creak(s: Synth, t: number, dur: number, f = 90, amp = 0.4) {
  const r1 = new Biquad('bp', 520, 8, s.rate), r2 = new Biquad('bp', 1150, 10, s.rate);
  let ph = 0;
  s.gen((u, tt) => {
    ph += (f * (1 + 0.5 * Math.sin(u * 3) + 0.1 * Math.sin(tt * 31))) / s.rate;
    let x = 0; if (ph >= 1) { ph -= 1 + (s.rng() - 0.5) * 0.15; x = 6; }
    return (r1.run(x) + r2.run(x) * 0.6) * amp * Math.sin(Math.PI * u);
  }, t, dur);
}

function horn(s: Synth, t: number, dur: number, fs: number[], amp = 0.5, cutoff = 2600) {
  const l = s.layer(dur);
  for (const f of fs) l.tone(f, { wave: 'saw', dur, amp: 0.5, a: 0.015, r: 0.04 }).tone(f * 1.004, { wave: 'square', dur, amp: 0.3, a: 0.015, r: 0.04 });
  l.drive(2).filter('hp', fs[0] * 0.8).filter('lp', cutoff);
  s.mix(l, t, amp);
}

function crash(s: Synth, k: number) {
  const l = s.layer();
  thud(l, 0, 70, 1, 0.08 + k * 0.08);
  l.noise({ f: 700, to: 200, q: 0.6, amp: 1, d: 0.06 + k * 0.12, a: 0.001 });
  l.noise({ f: 2500, q: 0.7, amp: 0.3 + k * 0.5, d: 0.04 + k * 0.08, a: 0.001 });
  for (let i = 0; i < 3 + k * 6; i++) l.bell(l.rand(140, 520), METAL, l.rand(0, 0.08 + k * 0.2), 0.18, 0.001);
  l.grains(Math.round(15 + k * 60), 0.01, 0.2 + k * 0.7, { f: 1500, len: 0.012, fall: 1.5, amp: 0.7, spread: 1.5 });
  l.drive(1.5 + k * 2);
  s.mix(l);
  if (k > 0.4) glass(s, 0.03, Math.round(k * 25), 0.25 * k);
}
function glass(s: Synth, t: number, n: number, amp: number) {
  s.noise({ t, kind: 'hp', f: 3500, amp: amp * 1.5, d: 0.08 });
  for (let i = 0; i < n; i++) s.bell(s.rand(2800, 7500), [[1, 1, 0.05], [1.63, 0.5, 0.03]], t + s.rng() ** 2 * 0.7, amp * s.rand(0.3, 1), 0.0005);
}
function punch(s: Synth, k = 1) {
  const l = s.layer();
  thud(l, 0, 95 * s.rand(0.9, 1.1), 1, 0.05 * k);
  l.noise({ f: 1200 * s.rand(0.85, 1.15), q: 0.8, amp: 0.8, d: 0.018, a: 0.0005 });
  l.noise({ kind: 'lp', f: 500, amp: 0.8, d: 0.04 * k });
  s.mix(l.drive(2.2 * k));
}
function coins(s: Synth, n: number, t = 0, span = 0.3) {
  for (let i = 0; i < n; i++) s.bell(s.rand(3200, 5200), COIN, t + (i ? s.rand(0, span) : 0), s.rand(0.2, 0.4), 0.0005);
}
function splash(s: Synth, k: number) {
  s.noise({ f: 1400, to: 600, q: 0.6, amp: 0.8, d: 0.06 + 0.15 * k, a: 0.005 });
  if (k > 0.5) thud(s, 0, 90, 0.6 * k, 0.08);
  for (let i = 0; i < 6 + k * 20; i++) bubble(s, s.rng() ** 1.5 * (0.15 + k * 0.7), s.rand(400, 1600), s.rand(0.05, 0.18));
  s.grains(Math.round(10 + k * 30), 0.05, 0.15 + k * 0.8, { f: 3500, fall: 1, amp: 0.25 });
}
function thunder(s: Synth, near: number) {
  if (near > 0.5) {
    s.noise({ f: 1800, to: 300, q: 0.5, amp: 1, d: 0.18, a: 0.002 });
    s.grains(40, 0, 0.6, { f: 1200, len: 0.02, fall: 1, amp: 0.8, spread: 1.5 });
  }
  const bumps = Array.from({ length: 9 }, (_, i) => [0.1 + i * 0.5 + s.rand(0, 0.4), s.rand(0.15, 0.5), s.rand(0.4, 1) * (1 - i * 0.08)]);
  const mod = (u: number, t: number) => { let e = 0.12; for (const [c, w, a] of bumps) e += a * Math.exp(-(((t - c) / w) ** 2)); return e * (1 - u); };
  s.noise({ kind: 'lp', f: 160 + near * 200, to: 90, brown: 0.6, amp: 1, a: near > 0.5 ? 0.05 : 0.5, r: 1.5, mod });
  s.noise({ f: 400 + near * 300, to: 150, q: 0.8, amp: 0.35, a: near > 0.5 ? 0.03 : 0.6, r: 1.5, mod });
}
function cheer(s: Synth, voices: number, dur: number) {
  for (let i = 0; i < voices; i++) {
    const f = shoutHz(voiceHz(s.rng())), t = s.rand(0, 0.25), d = (dur - t) * s.rand(0.6, 0.95);
    const l = s.layer(d);
    l.tone(f, { wave: 'saw', to: f * s.rand(1.1, 1.5), glide: 0.3, dur: d, a: 0.15, r: d * 0.5, vib: [s.rand(4, 7), 0.02] });
    s.mix(l.filter('bp', s.rand(700, 1100), 1.5), t, 0.5);
  }
  s.noise({ dur, f: 1100, q: 0.6, amp: 0.5, a: 0.3, r: dur * 0.6 });
  s.grains(Math.round(voices * 8), 0.1, dur * 0.8, { f: 1500, len: 0.006, amp: 0.5 });
}
function grunt(s: Synth, t: number, f: number, dur = 0.22, to = 0.8) {
  const l = s.layer(dur);
  l.tone(f, { wave: 'saw', to: f * to, dur, a: 0.02, r: dur * 0.5, vib: [28, 0.03] });
  l.noise({ f: 1000, dur, amp: 0.15, a: 0.02, r: dur * 0.5 });
  const up = formants(f);
  s.mix(l.layer(dur).mix(l).filter('bp', 650 * up, 2.5), t, 1.2);
  s.mix(l.filter('bp', 1150 * up, 3), t, 0.8);
}
function engineStart(s: Synth, f = 40) {
  for (let i = 0; i < 6; i++) {
    const t = i * 0.11;
    s.tone(110, { t, wave: 'saw', to: 150, dur: 0.1, amp: 0.4, a: 0.02, r: 0.04, lp: 900 });
    s.noise({ t, f: 500, amp: 0.4, d: 0.03 });
  }
  s.tone(f * 2.2, { t: 0.68, wave: 'saw', to: f, dur: 0.9, amp: 0.8, a: 0.05, r: 0.5, lp: 900 });
  s.tone(f * 4.4, { t: 0.68, wave: 'square', to: f * 2, dur: 0.9, amp: 0.3, a: 0.05, r: 0.5, lp: 700 });
  s.noise({ t: 0.66, f: 300, amp: 0.6, d: 0.2, a: 0.03 });
}
const blip = (s: Synth, t: number, f: number, to = f, d = 0.04, amp = 0.5) => { s.tone(f, { t, to, glide: d, amp, d, a: 0.002 }); s.tone(f * 2, { t, to: to * 2, glide: d, amp: amp * 0.15, d: d * 0.5 }); };
const beep = (s: Synth, t: number, f: number, dur = 0.1, amp = 0.4) => s.tone(f, { t, wave: 'square', dur, amp, a: 0.004, r: 0.01, lp: 5000 });

export const SURFACES = ['concrete', 'asphalt', 'brick', 'grass', 'dirt', 'gravel', 'sand', 'snow', 'wood', 'tile', 'carpet', 'metal', 'water', 'leaves', 'stairs'] as const;
export type Surface = (typeof SURFACES)[number];

export const STEPS: Record<Surface, [string, (s: Synth, amp?: number, t?: number) => void]> = {
  concrete: ['Footstep on concrete or sidewalk', (s, a = 1, t = 0) => { thud(s, t, 110, 0.4 * a, 0.02); s.noise({ t, f: 1600, q: 0.9, amp: 0.6 * a, d: 0.012, a: 0.001 }); s.noise({ t: t + 0.07, f: 2400, amp: 0.25 * a, d: 0.018, a: 0.008 }); }],
  asphalt: ['Footstep on asphalt', (s, a = 1, t = 0) => { thud(s, t, 100, 0.4 * a, 0.02); s.noise({ t, f: 1100, q: 0.8, amp: 0.6 * a, d: 0.016 }); s.grains(8, t, 0.1, { f: 3000, amp: 0.2 * a, len: 0.004 }); }],
  brick: ['Footstep on brick pavers', (s, a = 1, t = 0) => { thud(s, t, 140, 0.4 * a, 0.018); s.noise({ t, f: 2100, q: 1.4, amp: 0.6 * a, d: 0.01 }); s.noise({ t: t + 0.065, f: 1500, q: 1.5, amp: 0.3 * a, d: 0.012 }); }],
  grass: ['Footstep on grass', (s, a = 1, t = 0) => { thud(s, t, 90, 0.3 * a, 0.025); s.noise({ t, f: 2600, q: 0.7, amp: 0.3 * a, a: 0.025, d: 0.04 }); s.grains(14, t, 0.14, { f: 4000, amp: 0.2 * a, len: 0.006 }); }],
  dirt: ['Footstep on dirt or mulch', (s, a = 1, t = 0) => { thud(s, t, 85, 0.45 * a, 0.025); s.noise({ t, f: 800, amp: 0.4 * a, d: 0.025, a: 0.004 }); s.grains(10, t, 0.1, { f: 1800, amp: 0.2 * a }); }],
  gravel: ['Footstep on gravel', (s, a = 1, t = 0) => { thud(s, t, 90, 0.25 * a, 0.02); s.grains(45, t, 0.16, { f: 2600, amp: 0.5 * a, len: 0.005, spread: 1.2, q: 2 }); }],
  sand: ['Footstep in sand', (s, a = 1, t = 0) => { thud(s, t, 80, 0.25 * a, 0.03); s.noise({ t, f: 1300, to: 700, q: 0.7, amp: 0.5 * a, a: 0.03, d: 0.05 }); }],
  snow: ['Crunching footstep in snow', (s, a = 1, t = 0) => { s.grains(50, t, 0.18, { f: 1400, amp: 0.5 * a, len: 0.004, q: 3, spread: 0.8 }); s.noise({ t, f: 900, to: 1400, q: 2, amp: 0.2 * a, a: 0.05, d: 0.04 }); }],
  wood: ['Footstep on a wooden floor', (s, a = 1, t = 0) => { knock(s, t, 150 * s.rand(0.9, 1.1), 0.6 * a); thud(s, t, 90, 0.5 * a, 0.04); s.noise({ t: t + 0.06, f: 900, amp: 0.15 * a, d: 0.015 }); }],
  tile: ['Footstep on tile or terrazzo', (s, a = 1, t = 0) => { thud(s, t, 130, 0.3 * a, 0.015); s.noise({ t, f: 3000, q: 1.5, amp: 0.6 * a, d: 0.007, a: 0.0005 }); s.noise({ t: t + 0.06, f: 2200, q: 1.5, amp: 0.25 * a, d: 0.01 }); s.echo(0.023, 0.25); }],
  carpet: ['Muffled footstep on carpet', (s, a = 1, t = 0) => { thud(s, t, 85, 0.5 * a, 0.03); s.noise({ t, kind: 'lp', f: 600, amp: 0.4 * a, a: 0.008, d: 0.025 }); }],
  metal: ['Footstep on a metal grate or stairs', (s, a = 1, t = 0) => { thud(s, t, 120, 0.4 * a, 0.03); s.bell(260 * s.rand(0.9, 1.1), METAL.map(([k, v, d]) => [k, v, d * 0.4] as const), t, 0.35 * a); tick(s, t, 3000, 0.5 * a); }],
  water: ['Splashing footstep in water', (s, a = 1, t = 0) => { s.noise({ t, f: 1300, to: 700, q: 0.7, amp: 0.6 * a, a: 0.01, d: 0.05 }); for (let i = 0; i < 6; i++) bubble(s, t + s.rand(0.02, 0.2), s.rand(500, 1400), 0.15 * a); }],
  stairs: ['Footstep on stairs', (s, a = 1, t = 0) => { thud(s, t, 120, 0.6 * a, 0.035); s.noise({ t, f: 1300, q: 1, amp: 0.6 * a, d: 0.015 }); s.echo(0.031, 0.35); }],
  leaves: ['Rustling footstep in dry leaves', (s, a = 1, t = 0) => { thud(s, t, 90, 0.25 * a, 0.02); s.grains(35, t, 0.2, { f: 4500, amp: 0.4 * a, len: 0.007 }); }],
};

const SURFACE_WORDS: [RegExp, Surface][] = [
  [/stair/, 'stairs'],
  [/snow|ice/, 'snow'], [/water|puddle|creek|pond|shallow|wet/, 'water'], [/leaf|leaves|foliage|litter/, 'leaves'],
  [/carpet|rug|fabric|cork|tatami|mat\b/, 'carpet'], [/wood|parquet|plank|deck|laminate|floorboard|boardwalk|timber|maple|cherry|walnut|oak/, 'wood'],
  [/metal|steel|grate|iron|alumin|copper|grating/, 'metal'], [/tile|terrazzo|epoxy|marble|travertine|quarry|ceramic|lino|vinyl|polished|granite|limestone|slate/, 'tile'],
  [/gravel|pebble|ballast|crushed|rail/, 'gravel'], [/sand(?!stone)|beach/, 'sand'], [/dirt|mud|soil|earth|mulch|unpaved|clay|field/, 'dirt'],
  [/grass|turf|lawn|park|garden|meadow|moss/, 'grass'], [/brick|paver|paving|cobble|sett|stone|block/, 'brick'],
  [/asphalt|road|tarmac|street|track|rubber|parking/, 'asphalt'],
];
export function surfaceOf(name: string | undefined | null): Surface | null {
  if (!name) return null;
  const n = String(name).toLowerCase();
  if (isHardwood(n)) return 'wood';
  if (/^(concrete|sidewalk|pavement|cement|paved|curb|plaza|hard|default_hard)/.test(n)) return 'concrete';
  for (const [re, s] of SURFACE_WORDS) if (re.test(n)) return s;
  return /concrete|cement|stone|paved|stucco|hard/.test(n) ? 'concrete' : null;
}

let def = group('Movement', { level: 0.05, vars: 4, jitter: 0.06, range: 3 });
for (const k of SURFACES) def(`step_${k}`, STEPS[k][0], k === 'water' ? 0.35 : 0.28, (s) => STEPS[k][1](s), k === 'carpet' ? { level: 0.035 } : {});
def('step_wet', 'Splashy layer added to steps on wet ground', 0.25, (s) => { s.noise({ f: 2500, to: 1200, q: 0.8, amp: 0.5, a: 0.005, d: 0.03 }); for (let i = 0; i < 3; i++) bubble(s, s.rand(0.01, 0.12), s.rand(900, 2000), 0.15); }, { level: 0.025 });
def('jump', 'Clothing rustle and push-off on a jump', 0.3, (s) => { whoosh(s, 0, 0.25, 700, 1600); thud(s, 0, 100, 0.3, 0.02); }, { level: 0.04 });
def('land', 'Landing impact', 0.4, (s) => { thud(s, 0, 80, 1, 0.06); s.noise({ f: 900, q: 0.7, amp: 0.6, d: 0.03 }); s.noise({ t: 0.03, f: 1800, amp: 0.2, d: 0.05 }); }, { level: 0.08, vars: 2 });
def('cloth', 'Soft clothing movement', 0.4, (s) => { s.noise({ dur: 0.35, f: 1500, q: 0.6, a: 0.12, r: 0.2 }); }, { level: 0.03 });
def('body_fall', 'A body hitting the ground', 0.7, (s) => { thud(s, 0, 70, 1, 0.09); s.noise({ f: 500, q: 0.7, amp: 0.7, d: 0.05 }); thud(s, 0.16, 90, 0.5, 0.05); s.noise({ t: 0.15, f: 1200, amp: 0.3, d: 0.06 }); }, { level: 0.1, vars: 2 });
def('splash', 'Small splash', 0.6, (s) => splash(s, 0.2), { level: 0.07, vars: 3 });
def('splash_big', 'Large splash, e.g. falling into water', 1.4, (s) => splash(s, 1), { level: 0.13, vars: 1, range: 6 });
def('sit', 'Sitting down on furniture', 0.5, (s) => { thud(s, 0.02, 80, 0.6, 0.06); s.noise({ f: 700, amp: 0.4, a: 0.04, d: 0.07 }); }, { level: 0.05, vars: 1 });

def = group('Combat', { level: 0.14, vars: 3, jitter: 0.07, range: 6, gap: 0.06 });
def('swing', 'Punch or kick cutting the air', 0.28, (s) => { whoosh(s, 0, 0.24, s.rand(350, 500), s.rand(1300, 1900)); }, { level: 0.06 });
def('punch', 'Punch landing', 0.45, (s) => punch(s));
def('punch_heavy', 'Heavy punch or finisher', 0.7, (s) => { punch(s, 1.6); thud(s, 0, 55, 0.6, 0.1); }, { level: 0.18 });
def('kick', 'Kick landing', 0.5, (s) => { punch(s, 1.2); s.noise({ f: 600, amp: 0.4, d: 0.05 }); });
def('block', 'Blocked hit', 0.3, (s) => { thud(s, 0, 140, 0.6, 0.03); s.noise({ f: 700, amp: 0.6, d: 0.02 }); }, { level: 0.09 });
def('hurt', 'Player taking damage', 0.5, (s) => { punch(s, 0.8); grunt(s, 0.03, voiceHz(s.rng()), 0.22); }, { level: 0.12, gap: 0.25 });
def('grunt', 'Effort or pain grunt', 0.35, (s) => { grunt(s, 0, voiceHz(s.rng())); }, { level: 0.07 });
def('gasp', 'Sharp intake of breath', 0.35, (s) => { const up = breath(); s.noise({ dur: 0.3, f: 1300 * up, to: 1900 * up, q: 2, a: 0.08, r: 0.12 }); }, { level: 0.05 });
def('scream', 'Short startled shout', 0.7, (s) => { grunt(s, 0, shoutHz(voiceHz(s.rng())), 0.6, 1.15); }, { level: 0.07, range: 10, gap: 0.6 });
def('heartbeat', 'Single heartbeat for low health', 0.6, (s) => { thud(s, 0, 55, 1, 0.06); thud(s, 0.2, 50, 0.7, 0.06); s.filter('lp', 300); }, { level: 0.06, vars: 1, jitter: 0 });

def = group('Vehicles', { level: 0.12, range: 10, jitter: 0.04, gap: 0.08 });
def('horn', 'Car horn', 0.55, (s) => horn(s, 0, 0.5, [415, 523]), { range: 15 });
def('horn_double', 'Two quick horn taps', 0.5, (s) => { horn(s, 0, 0.12, [415, 523]); horn(s, 0.2, 0.25, [415, 523]); }, { range: 15 });
def('horn_long', 'Angry held car horn', 1.4, (s) => horn(s, 0, 1.35, [400, 500]), { range: 15 });
def('horn_truck', 'Truck or bus air horn', 1, (s) => horn(s, 0, 0.95, [185, 233, 277], 0.6, 2200), { range: 20, level: 0.14 });
def('horn_moped', 'Nasal moped horn', 0.5, (s) => { horn(s, 0, 0.14, [620], 1, 3200); horn(s, 0.22, 0.22, [620], 1, 3200); }, { level: 0.09, range: 10, gap: 0.2 });
def('horn_scooter', 'Electric scooter beeper', 0.45, (s) => { beep(s, 0, 1800, 0.15); beep(s, 0.22, 1800, 0.15); }, { level: 0.07, range: 6 });
def('bike_bell', 'Bicycle bell', 1, (s) => { for (const t of [0, 0.14]) s.bell(2300, [[1, 1, 0.25], [1.004, 0.6, 0.25], [2.71, 0.4, 0.12], [3.9, 0.2, 0.06]], t, 0.5); }, { level: 0.08, range: 6 });
def('crash_light', 'Light vehicle bump', 0.6, (s) => crash(s, 0.1), { level: 0.1, vars: 3, jitter: 0.08 });
def('crash', 'Medium vehicle crash', 1.2, (s) => crash(s, 0.55), { level: 0.16, vars: 3, range: 14, jitter: 0.07 });
def('crash_heavy', 'Heavy high-speed crash with breaking glass', 2, (s) => crash(s, 1), { level: 0.22, vars: 2, range: 20 });
def('crash_body', 'Vehicle striking a person', 0.6, (s) => { thud(s, 0, 75, 1, 0.08); s.noise({ f: 600, q: 0.7, amp: 0.8, d: 0.04 }); s.bell(190, METAL, 0.01, 0.15); }, { vars: 2 });
def('crash_bike', 'Bike or scooter clattering down', 0.9, (s) => { for (let i = 0; i < 6; i++) clunk(s, i * 0.08 + s.rand(0, 0.04), s.rand(400, 900), 0.6 / (1 + i * 0.5)); }, { level: 0.1 });
def('glass_break', 'Shattering glass', 1.1, (s) => { s.noise({ f: 2000, amp: 0.6, d: 0.03 }); glass(s, 0, 45, 0.4); }, { vars: 2, rate: 44100 });
def('explosion', 'Explosion', 4, (s) => { const l = s.layer(); thud(l, 0, 50, 1, 0.4); l.noise({ kind: 'lp', f: 3000, to: 100, dur: 3.5, amp: 1, d: 0.6, brown: 0.4 }); l.grains(80, 0.2, 2, { f: 1500, len: 0.015, fall: 1, amp: 0.3 }); s.mix(l.drive(3)); }, { level: 0.24, range: 40 });
def('scrape', 'Short metal scrape', 0.6, (s) => { s.noise({ dur: 0.55, f: 2200, to: 1500, q: 3, a: 0.03, r: 0.2, mod: () => 0.6 + s.rng() * 0.4 }); s.tone(970, { dur: 0.5, amp: 0.1, a: 0.05, r: 0.2, vib: [13, 0.02] }); }, { level: 0.08, vars: 2 });
def('screech', 'Long tire screech', 1.4, (s) => { s.tone(1100, { to: 900, dur: 1.35, a: 0.05, r: 0.4, amp: 0.4, vib: [13, 0.035] }); s.noise({ f: 1150, to: 950, q: 6, dur: 1.35, a: 0.05, r: 0.4 }); }, { level: 0.09, range: 12 });
def('tire_chirp', 'Brief tire squeal', 0.5, (s) => { s.tone(1050, { to: 950, dur: 0.45, a: 0.03, r: 0.25, amp: 0.4, vib: [17, 0.03] }); s.noise({ f: 1100, q: 6, dur: 0.45, a: 0.03, r: 0.25 }); }, { level: 0.08, vars: 2 });
def('car_door_open', 'Car door unlatching', 0.4, (s) => { tick(s, 0, 2500, 0.8); clunk(s, 0.04, 420, 0.4); whoosh(s, 0.06, 0.2, 400, 700, 0.12); }, { level: 0.08, range: 5 });
def('car_door', 'Car door shutting', 0.6, (s) => { tick(s, 0, 2000, 0.5); thud(s, 0.01, 85, 1, 0.06); s.noise({ t: 0.01, kind: 'lp', f: 900, amp: 0.9, d: 0.035 }); s.bell(310, METAL.map(([k, a, d]) => [k, a, d * 0.3] as const), 0.01, 0.2); }, { level: 0.1, range: 6 });
def('car_lock', 'Key-fob lock chirp', 0.35, (s) => { beep(s, 0, 2600, 0.07); beep(s, 0.14, 2600, 0.1); }, { level: 0.05, range: 6 });
def('engine_start', 'Car starter motor and engine catching', 1.6, (s) => engineStart(s), { level: 0.08, range: 6 });
def('engine_start_heavy', 'Diesel engine starting', 1.6, (s) => engineStart(s, 28), { level: 0.1, range: 8 });
def('engine_start_sport', 'Sports car engine starting', 1.6, (s) => engineStart(s, 60), { level: 0.1, range: 8 });
def('engine_stop_sport', 'Sports car engine shutting off', 0.8, (s) => { s.tone(65, { wave: 'saw', to: 20, dur: 0.7, amp: 0.8, r: 0.6, lp: 900 }); s.noise({ f: 300, amp: 0.4, d: 0.12 }); }, { level: 0.07, range: 6 });
def('engine_start_small', 'Moped starter and a small engine catching', 1.2, (s) => {
  for (let i = 0; i < 5; i++) s.tone(190, { t: i * 0.08, wave: 'saw', to: 250, dur: 0.075, amp: 0.3, a: 0.01, r: 0.03, lp: 1400 });
  for (let t = 0.4, i = 0; t < 1.1; i++, t += 0.03 + 0.04 * Math.min(1, (t - 0.4) / 0.5)) {
    const amp = 0.8 * Math.min(1, (1.15 - t) / 0.3);
    s.tone(220, { t, to: 130, amp, d: 0.008 }); s.noise({ t, f: 900, q: 1.5, amp: amp * 0.6, d: 0.008 });
  }
}, { level: 0.07, range: 6 });
def('engine_stop', 'Engine shutting off', 0.7, (s) => { s.tone(45, { wave: 'saw', to: 18, dur: 0.6, amp: 0.8, r: 0.5, lp: 500 }); s.noise({ f: 250, amp: 0.4, d: 0.1 }); }, { level: 0.06, range: 5 });
def('backfire', 'Exhaust pop', 0.35, (s) => { thud(s, 0, 120, 0.8, 0.03); s.noise({ f: 900, q: 0.6, amp: 0.8, d: 0.025 }); }, { level: 0.08, vars: 3 });
def('gear_shift', 'Gear change clunk', 0.2, (s) => { thud(s, 0, 120, 0.6, 0.02); tick(s, 0.01, 1500, 0.3); }, { level: 0.03, range: 4 });
def('handbrake', 'Handbrake ratchet', 0.3, (s) => { for (let i = 0; i < 6; i++) tick(s, i * 0.03, 2800, 0.6 - i * 0.05); }, { level: 0.04, range: 4 });
def('turn_signal', 'Indicator tick', 0.1, (s) => { s.bell(1400, [[1, 1, 0.01]], 0, 0.5); tick(s, 0); }, { level: 0.03, jitter: 0 });
def('pass_by', 'Vehicle whooshing past', 1.6, (s) => { s.noise({ f: 500, to: 1100, dur: 0.8, a: 0.75, r: 0.05, q: 0.7 }); s.noise({ t: 0.75, f: 1000, to: 300, dur: 0.85, a: 0.05, r: 0.8, q: 0.7 }); }, { level: 0.08, vars: 2 });
def('bus_brake', 'Bus air brakes releasing (pssht)', 1.3, (s) => { tick(s, 0, 1500, 0.6); s.noise({ f: 5500, to: 3000, q: 0.8, dur: 1.2, amp: 0.8, a: 0.01, d: 0.3 }); s.noise({ kind: 'hp', f: 2000, amp: 0.4, d: 0.12 }); thud(s, 0, 100, 0.3, 0.03); }, { level: 0.1, range: 12, vars: 2, gap: 1 });
def('brake_squeal', 'Squealing heavy brakes', 1.1, (s) => { s.tone(2700, { to: 2500, dur: 1, amp: 0.3, a: 0.2, r: 0.15, vib: [9, 0.01] }); s.tone(4100, { to: 3900, dur: 1, amp: 0.12, a: 0.3, r: 0.15 }); s.noise({ f: 2600, q: 8, dur: 1, amp: 0.3, a: 0.2, r: 0.15 }); }, { level: 0.045, gap: 1, range: 10 });
def('bus_door', 'Pneumatic bus doors', 1.3, (s) => { hiss(s, 0, 0.9, 2500, 0.6); s.noise({ t: 0.15, f: 400, dur: 0.6, amp: 0.3, a: 0.1, r: 0.2 }); clunk(s, 0.75, 260, 0.5); }, { level: 0.08, range: 8 });
def('bus_chime', 'Stop-requested chime', 1.3, (s) => { s.bell(1318.5, GLASS, 0, 0.5); s.bell(1046.5, GLASS, 0.28, 0.5); }, { level: 0.07, jitter: 0, range: 6 });
def('fare_beep', 'Fare card reader beep', 0.25, (s) => { beep(s, 0, 1760, 0.08); beep(s, 0.1, 2349, 0.1); }, { level: 0.05, jitter: 0, range: 4 });
def('scooter_on', 'E-scooter unlock chime', 0.6, (s) => run(s, 'synthpluck', [76, 83, 88], 0, 0.08), { level: 0.06, jitter: 0, range: 5 });
def('bike_mount', 'Getting on a bike', 0.5, (s) => { tick(s, 0, 3000); s.bell(600, METAL, 0.02, 0.15); for (let i = 0; i < 6; i++) tick(s, 0.1 + i * 0.04, 4000, 0.25); }, { level: 0.05, range: 4 });
def('train_horn', 'Distant train horn', 3.5, (s) => { horn(s, 0, 1.6, [277, 370, 440, 554], 0.5, 1200); s.filter('lp', 1200).echo(0.37, 0.35, 900); }, { level: 0.06, bus: 'ambience', range: 150 });
def('radio_tune', 'Static burst while changing station', 0.35, (s) => { s.noise({ dur: 0.3, f: 2500, to: 1200, q: 0.8, a: 0.01, r: 0.1 }); s.tone(2400, { to: 900, dur: 0.2, amp: 0.08, r: 0.05 }); }, { level: 0.05, bus: 'ui' });

def = group('Police', { level: 0.1, range: 20, jitter: 0.02, gap: 0.2 });
const sweep = (s: Synth, t: number, dur: number, f: (u: number) => number, amp = 0.4, cutoff = 3000) => {
  const l = s.layer(dur); let ph = 0;
  l.gen((u, tt) => { ph += (TAU * f(u)) / s.rate; return Math.tanh(Math.sin(ph) * 2.5 + Math.sin(ph * 2) * 0.4) * 0.8 * Math.min(1, tt / 0.01, (dur - tt) / 0.03); });
  s.mix(l.filter('lp', cutoff), t, amp);
};
def('siren_chirp', 'Police siren whoop', 0.7, (s) => sweep(s, 0, 0.6, (u) => 500 + 1100 * Math.sin((u * Math.PI) / 2)));
def('siren_blip', 'Double siren blip', 0.5, (s) => { for (const t of [0, 0.22]) sweep(s, t, 0.18, (u) => 600 + 900 * u); });
def('police_radio', 'Radio squelch and muffled dispatch chatter', 1.6, (s) => { const l = s.layer(); l.noise({ dur: 0.08, f: 2000, amp: 0.5 }); babble(l, 0.1, 1.1, voiceHz(s.rng()), 1, 6); l.noise({ t: 1.25, dur: 0.12, f: 2200, amp: 0.4 }); s.mix(l.drive(3).filter('bp', 1500, 1)); }, { level: 0.05, vars: 3, range: 6 });
def('handcuffs', 'Handcuffs ratcheting shut', 0.6, (s) => { for (const o of [0, 0.28]) { for (let i = 0; i < 7; i++) tick(s, o + i * 0.018, 4500); s.bell(3200, COIN, o + 0.13, 0.2); } }, { level: 0.07, range: 4 });
def('whistle', 'Referee or officer whistle', 0.7, (s) => { let ph = 0; s.gen((_u, t) => { ph += (TAU * (2900 + 200 * Math.sin(TAU * 35 * t))) / s.rate; return Math.sin(ph) * (0.7 + 0.3 * Math.sin(TAU * 35 * t)) * Math.min(1, t / 0.02, (0.6 - t) / 0.05) * 0.5; }, 0, 0.6); }, { level: 0.08, range: 12 });

def = group('Doors and objects', { level: 0.08, range: 5, jitter: 0.05, gap: 0.06 });
def('door', 'Standard door opening, then closing', 1.3, (s) => { tick(s, 0, 2500, 0.6); knock(s, 0.02, 300, 0.3); creak(s, 0.1, 0.4, 80, 0.15); thud(s, 0.75, 90, 1, 0.06); knock(s, 0.75, 140, 0.8); tick(s, 0.76, 2200, 0.5); }, { gap: 0.3 });
def('door_open', 'Door latch and swing open', 0.7, (s) => { tick(s, 0, 2500, 0.6); tick(s, 0.04, 1800, 0.4); knock(s, 0.05, 300, 0.3); creak(s, 0.12, 0.45, 85, 0.2); }, { gap: 0.2 });
def('door_close', 'Door closing', 0.5, (s) => { thud(s, 0, 90, 1, 0.06); knock(s, 0, 140, 0.8); tick(s, 0.01, 2200, 0.5); }, { level: 0.1, gap: 0.2 });
def('door_heavy', 'Heavy institutional door with push bar', 1.4, (s) => { clunk(s, 0, 350, 0.5); whoosh(s, 0.1, 0.5, 300, 500, 0.1); clunk(s, 0.8, 200, 0.8); }, { level: 0.09, gap: 0.3 });
def('door_auto', 'Automatic sliding door', 1.3, (s) => { s.tone(120, { wave: 'saw', dur: 1.1, amp: 0.3, a: 0.15, r: 0.2, lp: 600 }); s.noise({ f: 800, dur: 1.1, amp: 0.3, a: 0.15, r: 0.2 }); thud(s, 1.05, 100, 0.3, 0.03); }, { level: 0.06, gap: 0.3 });
def('door_metal', 'Metal door clang', 1, (s) => clunk(s, 0, 220, 0.8), { level: 0.1 });
def('door_locked', 'Rattling a locked handle', 0.5, (s) => { for (let i = 0; i < 4; i++) { tick(s, i * 0.09, 2000, 0.6); knock(s, i * 0.09, 400, 0.2); } });
def('knock', 'Knocking three times', 0.7, (s) => { for (let i = 0; i < 3; i++) knock(s, i * 0.17, 190); }, { level: 0.1 });
def('doorbell', 'Ding-dong doorbell', 2, (s) => { s.bell(659, GLASS.map(([k, a, d]) => [k, a, d * 1.5] as const), 0); s.bell(523, GLASS.map(([k, a, d]) => [k, a, d * 1.5] as const), 0.45); }, { jitter: 0 });
def('shop_bell', 'Bell over a shop door', 1.3, (s) => { for (let i = 0; i < 5; i++) s.bell(2600 + (i % 2) * 400, COIN.map(([k, a, d]) => [k, a, d * 1.8] as const), i * 0.09, 0.4 / (1 + i * 0.4)); }, { level: 0.06, gap: 0.5 });
def('unlock', 'Key turning in a lock', 0.4, (s) => { s.noise({ f: 4000, amp: 0.2, d: 0.03, a: 0.02 }); tick(s, 0.12, 3000, 0.8); clunk(s, 0.2, 700, 0.2); }, { level: 0.06 });
def('keycard', 'Keycard reader accepting', 0.4, (s) => { beep(s, 0, 2000, 0.12); tick(s, 0.18, 1500, 0.8); }, { level: 0.05, jitter: 0 });
def('elevator_ding', 'Elevator arrival ding', 1.6, (s) => s.bell(988, GLASS), { jitter: 0, level: 0.07 });
def('elevator_door', 'Elevator doors sliding', 2.2, (s) => { s.tone(110, { wave: 'saw', dur: 1.8, amp: 0.3, a: 0.2, r: 0.3, lp: 500 }); s.noise({ f: 600, dur: 1.8, amp: 0.4, a: 0.2, r: 0.3 }); thud(s, 1.8, 90, 0.4, 0.04); }, { level: 0.06 });
def('light_switch', 'Light switch', 0.1, (s) => { tick(s, 0, 2200, 0.8); knock(s, 0, 700, 0.3); }, { level: 0.05 });
def('drawer', 'Drawer sliding', 0.5, (s) => { s.noise({ f: 600, dur: 0.3, amp: 0.4, a: 0.05, r: 0.1 }); knock(s, 0.3, 200); }, { level: 0.06 });
def('pickup', 'Picking up an item', 0.35, (s) => { s.noise({ f: 2000, amp: 0.3, a: 0.02, d: 0.03 }); blip(s, 0.02, 600, 1000, 0.05, 0.3); }, { level: 0.07 });
def('drop', 'Setting an item down', 0.3, (s) => { knock(s, 0, 220); thud(s, 0, 110, 0.5, 0.03); }, { level: 0.07 });
def('paper', 'Paper rustle or page turn', 0.4, (s) => { s.noise({ f: 3000, to: 5000, dur: 0.35, amp: 0.4, a: 0.1, r: 0.2 }); s.grains(12, 0, 0.3, { f: 5000, amp: 0.3 }); }, { level: 0.05 });
def('eat', 'Taking a bite', 0.7, (s) => { for (let i = 0; i < 3; i++) s.grains(14, i * 0.2, 0.08, { f: 1800, amp: 0.6 - i * 0.15 }); }, { level: 0.06 });
def('drink', 'Gulping a drink', 0.8, (s) => { for (let i = 0; i < 3; i++) s.tone(180, { t: i * 0.25, to: 380, glide: 0.07, d: 0.035, amp: 0.6 }); }, { level: 0.06 });
def('can_open', 'Opening a soda can', 0.5, (s) => { tick(s, 0, 2500, 0.9); hiss(s, 0.01, 0.4, 4000, 0.5); }, { level: 0.06 });
def('glass_clink', 'Glasses clinking', 0.8, (s) => { s.bell(2400, [[1, 1, 0.15], [2.32, 0.5, 0.1], [4.25, 0.3, 0.05]], 0); s.bell(2700, [[1, 1, 0.12], [2.32, 0.4, 0.08]], 0.01, 0.3); }, { level: 0.06, vars: 2 });
def('dishes', 'Plates and cutlery clatter', 0.7, (s) => { for (let i = 0; i < 4; i++) s.bell(s.rand(1500, 3500), [[1, 1, 0.06], [1.8, 0.5, 0.04], [2.9, 0.3, 0.03]], s.rand(0, 0.35), 0.4); }, { level: 0.05, vars: 3 });
def('typing', 'A few keystrokes', 1.2, (s) => { let t = 0; while (t < 1.05) { tick(s, t, s.rand(2000, 3500), s.rand(0.4, 0.8)); knock(s, t, 500, 0.1); t += s.rand(0.06, 0.18); } }, { level: 0.04, vars: 3 });
def('vending', 'Vending machine dispensing', 1, (s) => { s.tone(90, { wave: 'saw', dur: 0.5, amp: 0.3, lp: 600, a: 0.05, r: 0.05 }); thud(s, 0.55, 90, 1, 0.06); clunk(s, 0.56, 300, 0.3); });
def('microwave', 'Microwave finishing beeps', 1, (s) => { for (let i = 0; i < 3; i++) beep(s, i * 0.3, 2000, 0.18); }, { level: 0.05, jitter: 0 });
def('shutter', 'Camera shutter', 0.25, (s) => { tick(s, 0, 3000, 1); s.noise({ t: 0.02, f: 1500, amp: 0.3, d: 0.02 }); tick(s, 0.09, 2000, 0.8); }, { level: 0.06 });
def('spray', 'Spray paint burst', 0.7, (s) => { for (let i = 0; i < 2; i++) s.bell(2500, COIN, i * 0.07, 0.15); s.noise({ t: 0.15, kind: 'hp', f: 4000, dur: 0.5, a: 0.02, r: 0.08 }); }, { level: 0.05 });
def('impact_wood', 'Wooden object impact', 0.4, (s) => { knock(s, 0, 160); thud(s, 0, 90, 0.6, 0.05); }, { vars: 2 });
def('impact_metal', 'Metal object impact', 1, (s) => { s.bell(240, METAL, 0, 0.6, 0.001); s.noise({ f: 1500, amp: 0.6, d: 0.02 }); thud(s, 0, 100, 0.5); }, { level: 0.1, vars: 3, jitter: 0.1, range: 7 });
def('impact_plastic', 'Hollow plastic impact (bin, cone)', 0.4, (s) => { s.bell(320, [[1, 1, 0.035], [1.7, 0.7, 0.03], [2.6, 0.4, 0.02]], 0); s.noise({ f: 1000, amp: 0.5, d: 0.02 }); }, { vars: 2, jitter: 0.1 });
def('wood_break', 'Wood splintering', 0.8, (s) => { knock(s, 0, 150, 0.8); s.grains(40, 0, 0.5, { f: 1200, len: 0.015, fall: 1.5, amp: 0.7 }); }, { level: 0.11 });
def('impact_soft', 'Soft generic impact', 0.3, (s) => { thud(s, 0, 90, 0.8, 0.04); s.noise({ kind: 'lp', f: 600, amp: 0.5, d: 0.03 }); });
def('crosswalk', 'Accessible crosswalk chirp', 0.6, (s) => { chirp(s, 0, 1800, 3400, 0.08, 0.6); chirp(s, 0.25, 1800, 3400, 0.08, 0.6); }, { level: 0.04, jitter: 0 });

def = group('Money', { level: 0.09, bus: 'ui', jitter: 0.01, gap: 0.15 });
def('cash', 'Cash register ka-ching (earning money)', 1.3, (s) => { clunk(s, 0, 500, 0.25); for (let i = 0; i < 4; i++) tick(s, i * 0.015, 3000, 0.3); s.bell(2637, [[1, 1, 0.35], [1.5, 0.6, 0.3], [2.76, 0.3, 0.15]], 0.08, 0.5); s.bell(3520, COIN, 0.14, 0.35); coins(s, 4, 0.1, 0.2); });
def('pay', 'Paying: card terminal beep and coins', 0.6, (s) => { blip(s, 0, 1320, 1320, 0.05); blip(s, 0.09, 990, 990, 0.07); coins(s, 3, 0.05, 0.15); }, { level: 0.07 });
def('coins', 'A handful of coins', 0.8, (s) => coins(s, 9, 0, 0.35), { level: 0.07, vars: 2 });
def('buy', 'Purchase confirmed', 0.9, (s) => run(s, 'marimba', [72, 76, 79, 84], 0, 0.06, 0.5), { level: 0.08 });
def('no_money', 'Insufficient funds', 0.45, (s) => { s.tone(180, { wave: 'square', dur: 0.15, lp: 1200 }); s.tone(140, { t: 0.18, wave: 'square', dur: 0.22, lp: 1200 }); }, { level: 0.06 });

def = group('Interface', { level: 0.06, bus: 'ui', jitter: 0, gap: 0.04 });
def('click', 'Button click', 0.08, (s) => { blip(s, 0, 1400, 1000, 0.012); tick(s, 0, 4000, 0.2); });
def('hover', 'Soft hover tick', 0.05, (s) => blip(s, 0, 2000, 1800, 0.007), { level: 0.025, gap: 0.05 });
def('select', 'Selection confirmed', 0.3, (s) => { blip(s, 0, 660, 660, 0.04); blip(s, 0.06, 990, 990, 0.06); });
def('back', 'Going back or cancelling', 0.3, (s) => { blip(s, 0, 880, 880, 0.04); blip(s, 0.06, 587, 587, 0.06); });
def('open', 'Panel opening', 0.3, (s) => { whoosh(s, 0, 0.18, 800, 2500, 0.25); blip(s, 0.05, 500, 750, 0.05); });
def('close', 'Panel closing', 0.3, (s) => { whoosh(s, 0, 0.18, 2200, 700, 0.25); blip(s, 0.03, 700, 450, 0.05); });
def('toggle', 'Switch toggled', 0.12, (s) => { blip(s, 0, 900, 1300, 0.02); });
def('tab', 'Switching tabs', 0.12, (s) => { whoosh(s, 0, 0.08, 1500, 3000, 0.3); blip(s, 0.02, 1100, 1100, 0.02, 0.3); }, { level: 0.045 });
def('slider', 'Slider step', 0.05, (s) => blip(s, 0, 1000, 1000, 0.008), { level: 0.03, gap: 0.03 });
def('type', 'Single text keystroke', 0.05, (s) => tick(s, 0, 3000), { level: 0.03, gap: 0.02, jitter: 0.1 });
def('error', 'Action refused', 0.35, (s) => { s.tone(220, { wave: 'tri', dur: 0.12, amp: 0.6 }); s.tone(208, { t: 0.14, wave: 'tri', dur: 0.16, amp: 0.6 }); });
def('notify', 'Gentle notification', 0.9, (s) => { s.bell(1047, GLASS.map(([k, a, d]) => [k, a, d * 0.4] as const), 0); s.bell(1568, GLASS.map(([k, a, d]) => [k, a, d * 0.4] as const), 0.1); }, { gap: 0.4 });
def('toast', 'Very soft cue for passing toasts', 0.3, (s) => blip(s, 0, 700, 900, 0.05), { level: 0.03, gap: 0.5 });
def('map_open', 'Map unfolding', 0.45, (s) => { whoosh(s, 0, 0.35, 500, 2200, 0.4); s.grains(8, 0.02, 0.2, { f: 4000, amp: 0.2 }); blip(s, 0.1, 440, 660, 0.06, 0.3); }, { gap: 0.2 });
def('map_close', 'Map folding away', 0.4, (s) => { whoosh(s, 0, 0.3, 2000, 500, 0.4); blip(s, 0.05, 660, 440, 0.06, 0.3); }, { gap: 0.2 });
def('phone_open', 'Phone coming up', 0.35, (s) => run(s, 'marimba', [79, 86], 0, 0.07), { gap: 0.2 });
def('phone_close', 'Phone put away', 0.3, (s) => run(s, 'marimba', [84, 79], 0, 0.06), { gap: 0.2, level: 0.05 });
def('message', 'Incoming text message', 0.7, (s) => run(s, 'marimba', [81, 88, 93], 0, 0.08), { gap: 0.3, level: 0.07 });
def('message_sent', 'Outgoing message', 0.3, (s) => { whoosh(s, 0, 0.15, 1000, 3500, 0.3); blip(s, 0.05, 800, 1400, 0.04); });
def('waypoint', 'Waypoint placed', 0.5, (s) => { blip(s, 0, 1200, 600, 0.03); s.bell(1319, [[1, 1, 0.12], [2, 0.3, 0.06]], 0.05); }, { gap: 0.15 });
def('pause', 'Game paused', 0.4, (s) => { blip(s, 0, 520, 390, 0.07); whoosh(s, 0, 0.25, 1500, 400, 0.2); }, { gap: 0.2 });
def('unpause', 'Game resumed', 0.4, (s) => { blip(s, 0, 390, 520, 0.07); }, { gap: 0.2 });
def('countdown', 'Countdown beep', 0.25, (s) => beep(s, 0, 660, 0.18), { level: 0.07, gap: 0.2 });
def('countdown_go', 'Final "go" beep', 0.7, (s) => { beep(s, 0, 1320, 0.6); }, { level: 0.08, gap: 0.2 });
def('timer_tick', 'Low-time warning tick', 0.1, (s) => s.bell(1800, [[1, 1, 0.015]], 0), { level: 0.045, gap: 0.2 });
def('camera', 'Camera view changed', 0.2, (s) => whoosh(s, 0, 0.15, 900, 1800), { level: 0.025 });
def('save', 'Game saved', 0.8, (s) => run(s, 'epiano', [72, 79], 0, 0.1, 0.4, 2));

def = group('Stingers', { level: 0.11, bus: 'stinger', jitter: 0, gap: 0.5 });
const st = (id: string, desc: string, dur: number, f: (s: Synth) => void) => def(id, desc, dur, (s) => { f(s); s.echo(0.19, 0.18, 2500); });
st('activity_start', 'Activity started: rising hopeful figure', 2.4, (s) => { run(s, 'synthpluck', [60, 64, 67, 72], 0, 0.09, 0.6); chord(s, 'strings', [48, 60, 64, 67, 74], 0.3, 1, 0.8); DRUMS.kick(s, 0.36, 0.5); });
st('activity_success', 'Activity complete: bright major fanfare', 3.6, (s) => { run(s, 'brass', [67, 72, 76], 0, 0.11, 0.4); chord(s, 'brass', [60, 67, 72, 76, 79], 0.36, 1.5, 1); chord(s, 'strings', [48, 55, 64], 0.36, 1.8, 0.7); run(s, 'vibes', [84, 88, 91, 96], 0.4, 0.07, 0.25); DRUMS.boom(s, 0.36, 0.6); DRUMS.crash(s, 0.36, 0.5); });
st('activity_fail', 'Activity failed: falling minor figure', 3, (s) => { run(s, 'brass', [63, 62, 61], 0, 0.28, 0.4, 0.9); chord(s, 'pad', [41, 48, 53, 56, 60], 0.84, 1.1, 1); INSTS.sub(s, midiHz(41), 0.84, 1.2, 0.5); });
st('objective', 'New objective or step completed', 1.4, (s) => { run(s, 'vibes', [74, 81], 0, 0.1, 0.5); });
def('checkpoint', 'Checkpoint passed', 0.8, (s) => run(s, 'synthpluck', [79, 84, 91], 0, 0.05), { level: 0.08, gap: 0.2 });
def('collect', 'Collectible picked up', 1, (s) => run(s, 'marimba', [84, 88, 91, 96], 0, 0.05), { level: 0.08, gap: 0.1 });
st('unlock_reward', 'Reward or area unlocked', 3, (s) => { run(s, 'vibes', [60, 64, 67, 71, 74, 79, 83], 0, 0.06, 0.4); chord(s, 'pad', [48, 55, 64, 71], 0.1, 1.4, 0.7); });
st('level_up', 'Rank up', 2.4, (s) => { run(s, 'lead', [60, 67, 72], 0, 0.1, 0.5); chord(s, 'lead', [72, 76, 79], 0.3, 0.9, 0.8); DRUMS.crash(s, 0.3, 0.4); });
st('wanted', 'Wanted level raised: tense stabs', 1.8, (s) => { for (const t of [0, 0.18]) { chord(s, 'brass', [45, 52, 57, 58], t, 0.12, 1); DRUMS.boom(s, t, 0.7); } chord(s, 'strings', [45, 51, 57], 0.4, 0.7, 0.7); });
st('wanted_clear', 'Escaped the police: tension resolving', 2.6, (s) => { chord(s, 'epiano', [50, 57, 62, 65], 0, 0.35, 0.8); chord(s, 'epiano', [48, 55, 60, 64, 67], 0.45, 1.4, 0.9, 0.02); chord(s, 'pad', [48, 55, 64], 0.45, 1.2, 0.5); });
st('busted', 'Arrested', 3.2, (s) => { chord(s, 'brass', [40, 47, 52, 55], 0, 0.25, 1); DRUMS.boom(s, 0, 0.8); chord(s, 'brass', [41, 48, 53, 56], 0.4, 1.6, 1); DRUMS.boom(s, 0.4, 0.8); });
st('death', 'Player down', 4, (s) => { DRUMS.boom(s, 0, 1); s.bell(110, TOWER.map(([k, a, d]) => [k, a, d * 0.5] as const), 0, 0.6); chord(s, 'strings', [40, 47, 55, 54], 0.1, 2.6, 0.8); s.tone(880, { to: 860, dur: 3.5, amp: 0.04, a: 0.5, r: 2 }); });
st('home', 'Arriving home: warm keys', 2.6, (s) => { chord(s, 'epiano', [53, 60, 64, 67, 69], 0, 1.6, 1, 0.07); });
st('sleep', 'Going to sleep: drifting lullaby', 4, (s) => { run(s, 'vibes', [79, 76, 72, 67, 72], 0, 0.35, 0.35); chord(s, 'pad', [48, 55, 64], 0, 2.6, 0.6); });
st('discover', 'Discovered a place of interest', 2.4, (s) => { run(s, 'marimba', [67, 74, 79, 83], 0, 0.1); chord(s, 'pad', [55, 62, 71], 0.2, 1, 0.5); });
def('heal', 'Health restored', 1.2, (s) => { run(s, 'epiano', [67, 71, 74, 79], 0, 0.07, 0.5, 6); }, { level: 0.07 });
st('race_start', 'Race begins', 2, (s) => { DRUMS.kick(s, 0, 0.8); DRUMS.snare(s, 0.25, 0.6); INSTS.drive(s, 110, 0, 0.2, 1); INSTS.drive(s, 110, 0.25, 1, 1); DRUMS.crash(s, 0.25, 0.5); });

def = group('Sports and crowds', { level: 0.1, range: 10, jitter: 0.04 });
def('cheer', 'Crowd cheering', 3, (s) => cheer(s, 14, 3), { range: 25 });
def('applause', 'Applause', 3, (s) => { s.grains(500, 0, 2.8, { f: 1500, len: 0.006, amp: 0.6, spread: 0.8, fall: 0.4 }); });
def('ooh', 'Crowd "ooh"', 1.6, (s) => { for (let i = 0; i < 10; i++) { const f = voiceHz(s.rng()); s.tone(f, { t: s.rand(0, 0.1), wave: 'saw', to: f * 0.8, dur: 1.4, a: 0.25, r: 0.8, amp: 0.3, lp: 700 }); } s.filter('lp', 900); });
def('clap', 'Single clap', 0.4, (s) => DRUMS.clap(s, 0, 1), { level: 0.07 });
def('ball_bounce', 'Basketball bounce', 0.4, (s) => { thud(s, 0, 110, 1, 0.05); s.tone(620, { amp: 0.06, d: 0.04 }); s.noise({ f: 800, amp: 0.4, d: 0.012 }); }, { level: 0.08 });
def('ball_kick', 'Kicking a ball', 0.3, (s) => { thud(s, 0, 130, 1, 0.035); s.noise({ f: 1000, amp: 0.5, d: 0.01 }); }, { level: 0.08 });
def('swish', 'Ball through the net', 0.5, (s) => { s.grains(40, 0, 0.25, { f: 3500, amp: 0.5, fall: 0.5 }); whoosh(s, 0, 0.3, 2500, 1500, 0.4); }, { level: 0.07 });
def('buzzer', 'Shot-clock buzzer', 1.2, (s) => horn(s, 0, 1.1, [196, 247], 0.6), { range: 20, jitter: 0 });
def('dice', 'Dice rolling', 0.8, (s) => { let t = 0; for (let i = 0; i < 9; i++) { knock(s, t, s.rand(900, 1500), 0.6 / (1 + i * 0.3)); t += 0.03 + i * 0.012; } }, { level: 0.06, range: 4 });
def('chatter', 'A snippet of unintelligible speech', 1.2, (s) => babble(s, 0, 1.15, voiceHz(s.rng()), 1), { level: 0.05, vars: 4, range: 4, gap: 0.15 });

def = group('Nature and city', { level: 0.05, bus: 'ambience', range: 15, vars: 4, jitter: 0.06 });
def('bird', 'Songbird phrase', 1.4, (s) => { const f = s.rand(2500, 4000), n = 3 + Math.floor(s.rng() * 5); let t = 0; for (let i = 0; i < n && t < 1.1; i++) { const d = s.rand(0.05, 0.14); chirp(s, t, f * s.rand(0.9, 1.3), f * s.rand(0.7, 1.4), d, 0.5, s.rng() < 0.4 ? 40 : 0); t += d + s.rand(0.02, 0.1); } });
def('bird_cardinal', 'Cardinal "cheer-cheer" whistles', 1.8, (s) => { for (let i = 0; i < 5; i++) chirp(s, i * 0.3 * (1 - i * 0.06), 3800, 1900, 0.2 - i * 0.02, 0.5); }, { vars: 2 });
def('crow', 'Crow cawing', 1.4, (s) => { for (let i = 0; i < 2; i++) { const l = s.layer(0.35); l.tone(520, { wave: 'saw', to: 430, dur: 0.33, a: 0.04, r: 0.15, vib: [70, 0.06] }); s.mix(l.drive(2).filter('bp', 1300, 1.5), i * 0.55); } }, { vars: 2, range: 20 });
def('dove', 'Mourning dove coo', 3, (s) => { [[0, 0.7, 1.15], [0.9, 0.5, 1], [1.6, 0.5, 0.97], [2.3, 0.6, 0.95]].forEach(([t, d, k]) => { s.tone(480 * k, { t, to: 450, dur: d, a: 0.12, r: d * 0.5 }); s.tone(960 * k, { t, to: 900, dur: d, a: 0.12, r: d * 0.5, amp: 0.06 }); }); }, { vars: 1 });
def('duck', 'Duck quacks', 1, (s) => { for (let i = 0; i < 2; i++) { const l = s.layer(0.22); l.tone(260, { wave: 'saw', to: 220, dur: 0.2, a: 0.02, r: 0.08 }); s.mix(l.filter('bp', 1100, 3), i * 0.3); } }, { vars: 2 });
def('wings', 'Flapping wings', 0.8, (s) => { for (let i = 0; i < 7; i++) s.noise({ t: i * 0.09, f: 600, amp: 0.6 * (1 - i / 8), a: 0.02, d: 0.02 }); }, { vars: 1, range: 6 });
def('owl', 'Owl hooting at night', 3, (s) => { [[0, 0.25], [0.4, 0.15], [0.6, 0.15], [1, 0.6], [1.8, 0.6]].forEach(([t, d]) => s.tone(340, { t, to: 320, dur: d, a: 0.06, r: d * 0.5 })); }, { vars: 1, range: 30 });
def('frog', 'Frogs near water', 1.2, (s) => { for (let i = 0; i < 3; i++) s.tone(1400, { t: i * 0.07, wave: 'saw', to: 900, dur: 0.06, a: 0.01, r: 0.03, lp: 2000 }); for (let i = 0; i < 3; i++) s.tone(1400, { t: 0.6 + i * 0.07, to: 1000, dur: 0.06, a: 0.01, r: 0.03 }); }, { vars: 1, range: 15 });
def('dog_bark', 'Dog barking in the distance', 1.5, (s) => { grunt(s, 0, 330, 0.16, 0.7); grunt(s, 0.35, 350, 0.18, 0.7); s.filter('lp', 1800); }, { vars: 3, range: 25 });
def('squirrel', 'Squirrel chittering', 0.8, (s) => { for (let i = 0; i < 8; i++) chirp(s, i * 0.08, 5000, 3500, 0.03, 0.4); }, { vars: 1, level: 0.03, range: 8 });
def('thunder', 'Rolling thunder', 7, (s) => thunder(s, 0.4), { level: 0.14, range: 400, vars: 2, rate: 16000, gap: 2 });
def('thunder_close', 'Sharp nearby thunderclap', 7, (s) => thunder(s, 1), { level: 0.2, range: 400, vars: 2, rate: 22050, gap: 2 });
def('thunder_far', 'Far-off rumble of thunder', 7, (s) => thunder(s, 0), { level: 0.09, range: 400, vars: 2, rate: 12000, gap: 2 });
def('gust', 'A gust of wind', 4, (s) => s.noise({ f: 300, to: 800, q: 1.5, a: 1.6, r: 2.2 }), { vars: 2, level: 0.05, rate: 16000 });
def('drip', 'Single water drip', 0.2, (s) => bubble(s, 0.01, s.rand(800, 1600), 0.6), { level: 0.03, range: 4 });
def('distant_horn', 'Muffled horn far away', 2, (s) => { horn(s, 0, 0.4, [410, 510]); s.filter('lp', 900).echo(0.23, 0.4, 700); }, { vars: 1, level: 0.03, range: 80 });
def('distant_siren', 'Faint siren across town', 6, (s) => { sweep(s, 0, 5, (u) => 700 + 500 * (0.5 - 0.5 * Math.cos(u * TAU * 2)), 0.4, 1200); const n = s.buf.length; for (let i = 0; i < n; i++) s.buf[i] *= Math.sin((Math.PI * i) / n); s.echo(0.31, 0.35, 900); }, { vars: 1, level: 0.025, range: 150, rate: 16000 });
def('hammer', 'Distant construction hammering', 2.5, (s) => { for (let i = 0; i < 4; i++) s.bell(420, METAL, i * 0.45, 0.5); s.filter('lp', 2000).echo(0.17, 0.3); }, { vars: 1, level: 0.04, range: 30 });
def('bell', 'Single bronze tower bell (D)', 6, (s) => { s.bell(293.66, TOWER, 0, 0.5); s.noise({ f: 1500, amp: 0.15, d: 0.01 }); }, { vars: 1, jitter: 0, level: 0.09, range: 120, rate: 22050 });

def = group('Transit extras', { level: 0.08, range: 10, jitter: 0.02, gap: 0.5 });
def('bus_door_close', 'Pneumatic bus doors closing', 1.2, (s) => { s.noise({ f: 450, dur: 0.6, amp: 0.3, a: 0.1, r: 0.15 }); clunk(s, 0.6, 230, 0.7); hiss(s, 0.62, 0.5, 3000, 0.4); });
def('bus_kneel', 'Bus kneeling at the curb', 2.2, (s) => { s.noise({ f: 3000, to: 1500, dur: 2, amp: 0.6, a: 0.1, r: 0.8 }); s.tone(300, { dur: 2, wave: 'saw', amp: 0.3, lp: 800, a: 0.1, r: 0.8 }); }, { level: 0.06 });
def('bus_ramp', 'Bus wheelchair ramp deploying', 3, (s) => { beep(s, 0, 1500, 0.2); beep(s, 0.4, 1500, 0.2); s.tone(180, { t: 0.6, wave: 'saw', to: 220, dur: 1.8, lp: 900, a: 0.1, r: 0.1 }); clunk(s, 2.4, 250, 0.6); });
def('bike_brake', 'Bicycle brake squeak', 0.8, (s) => { s.tone(3200, { to: 2900, dur: 0.7, amp: 0.25, a: 0.1, r: 0.2, vib: [22, 0.01] }); s.noise({ f: 1800, dur: 0.7, amp: 0.3, a: 0.05, r: 0.2 }); }, { level: 0.04, range: 5 });

def = group('Landmarks and trains', { level: 0.09, range: 160, vars: 1, jitter: 0, rate: 16000, gap: 5, bus: 'ambience' });
const HAIL: [number, number][] = [
  [-5, 1], [0, 0.75], [-3, 0.25], [-1, 1], [-3, 1], [-5, 1], [0, 0.75], [-3, 0.25], [-1, 2],
  [4, 1], [5, 0.75], [4, 0.25], [2, 0.5], [-3, 1.5], [-3, 1], [-1, 0.75], [0, 0.25], [2, 2],
  [-5, 1], [0, 0.75], [-3, 0.25], [-1, 1], [-3, 0.75], [-5, 0.25], [-5, 0.75], [-5, 0.25], [0, 0.75], [-3, 0.25], [-1, 2],
  [4, 1], [5, 0.75], [4, 0.25], [2, 0.5], [0, 0.5], [-3, 1], [4, 1], [-1, 1], [0, 2],
];
def('chimes_concert', 'Tower-bell concert: "Hail to the Orange"', 30, (s) => {
  const bells = new Map<number, Synth>(), partials = TOWER.map(([k, a, d]) => [k, a, d * 0.3] as const);
  let beat = 0;
  for (const [semi, len] of HAIL) {
    let b = bells.get(semi);
    if (!b) bells.set(semi, (b = s.layer(5).bell(midiHz(67 + semi), partials, 0, 0.5)));
    s.mix(b, beat * 0.8, beat % 2 === 0 ? 1 : beat % 1 === 0 ? 0.85 : 0.7);
    beat += len;
  }
  s.echo(0.23, 0.2, 2000);
}, { vars: 1, level: 0.09, jitter: 0, range: 160, rate: 16000, gap: 5 });
def('train_horn_crossing', 'Train horn crossing pattern (long, long, short, long)', 8, (s) => {
  for (const [t, d] of [[0, 1.6], [2, 1.6], [4, 0.5], [4.9, 1.8]]) horn(s, t, d, [277, 370, 440, 554], 0.5, 1200);
  s.filter('lp', 1400).echo(0.37, 0.3, 900);
}, { vars: 1, level: 0.06, jitter: 0.01, range: 150, rate: 16000, gap: 5 });

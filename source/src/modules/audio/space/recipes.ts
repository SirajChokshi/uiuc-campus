import { group, loopGroup } from '../catalog.ts';
import { shoutHz, voiceHz } from '../voice/synth.ts';
import { TAU, midiHz, pick, type Synth } from '../dsp.ts';
import { Canvas, babbleCrowd, bird, call, laugh, mass, somePitch, speak, step, voice, VOWELS, type Bird } from './gen.ts';

const L = (s: Synth) => new Canvas(s, true);
const O = (s: Synth) => new Canvas(s, false);
const SONGBIRDS: Bird[] = ['robin', 'sparrow', 'wren', 'chickadee', 'chirps', 'robin'];

function walkers(c: Canvas, n: number, amp = 1, hard = 1) {
  for (let k = 0; k < n; k++) {
    const steps = Math.round(c.dur / c.r(0.48, 0.62)), o = c.r(0, 1), g = amp * c.r(0.35, 1);
    for (let i = 0; i < steps; i++) step(c, o + (i * c.dur) / steps + c.r(-0.02, 0.02), g * c.r(0.7, 1), hard);
  }
  return c;
}
function hum(c: Canvas, f: number, amp: number, parts = [1, 0.6, 0.35, 0.2]) {
  const hz = Math.round(f * c.dur) / c.dur;
  parts.forEach((a, h) => { const w = (TAU * hz * (h + 1)) / c.rate, p = c.r(0, TAU); for (let i = 0; i < c.n; i++) c.b[i] += Math.sin(w * i + p) * a * amp; });
  return c;
}
function kick(c: Canvas, t: number, amp: number) { c.ping(t, 140, amp, 0.11, 52, 0.07, 0.002); }
function snare(c: Canvas, t: number, amp: number) { c.burst(t, 2600, 0.7, amp * 0.7, 0.045); c.ping(t, 330, amp * 0.5, 0.03, 260, 0.03); }
function pass(c: Canvas, t: number, dur: number, amp: number, f = 500) {
  for (let k = 0; k < 12; k++) { const u = (k + 0.5) / 12; c.burst(t + (k * dur) / 12, f * (1.25 - 0.5 * u), 0.8, amp * Math.sin(Math.PI * u) ** 2, dur / 14, dur / 14); }
}
function drone(c: Canvas, level: number) {
  c.air('lp', 220, 0.7, level, c.curve(5, 0.75, 1));
  c.air('bp', 520, 0.8, level * 0.4, c.curve(7, 0.5, 1));
  return c;
}
function chorus(c: Canvas, birds: number, kinds: Bird[], level: number) {
  const b = c.child();
  for (let i = 0; i < birds; i++) bird(b, pick(c.rng, kinds), ((i + c.rng() * 0.6) / birds) * c.dur, c.r(0.25, 1));
  return c.add(b.verb(0.6, 0.35, 0.3), level);
}

let def = loopGroup('District soundscapes (loops)', { bus: 'ambience', stereo: true, level: 0.026, range: 20, rate: 20000 });
const D = 12;

def('amb_quad', 'Open quad: wide airy breeze and songbirds around the lawn', D, (s, bare) => {
  const c = L(s), g = c.curve(6, 0.5, 1);
  c.air('lp', 300, 0.6, 0.5, g).air('bp', 900, 0.6, 0.22, g).air('bp', 3200, 0.7, 0.07, c.curve(9, 0.3, 1));
  if (!bare) chorus(c, 6, SONGBIRDS, 0.32);
}, 'exact');

def('amb_downtown', 'Downtown wash: deep city drone between buildings and traffic a few blocks off', D, (s) => {
  const c = L(s), h = c.child();
  drone(c, 0.6);
  c.air('bp', 1100, 0.7, 0.1, c.curve(8, 0.5, 1));
  hum(h, 118, 1, [0.5, 0.5, 0.25, 0.1]); c.add(h, 0.05);
  const p = c.child();
  for (let i = 0; i < 4; i++) pass(p, i * 3 + c.r(0, 1.5), c.r(2.5, 4), c.r(0.5, 1), c.r(350, 800));
  c.add(p.verb(1.4, 0.6), 0.35);
}, 'exact', { rate: 12000, level: 0.028 });

def('amb_highstreet', 'Busy college high street: lively talk, footsteps and kitchen fans', D, (s, bare) => {
  const c = L(s);
  if (bare) mass(c, 0.3, 0.8); else {
    c.add(babbleCrowd(c.child(), 9, { exc: 0.6, spread: 0.7 }).filter('lp', 2600).filter('hp', 160), 0.5);
    mass(c, 0.16, 1);
  }
  c.add(walkers(c.child(), 6).filter('lp', 3000), 0.16);
  c.air('bp', 260, 0.8, 0.18);
  c.verb(0.8, 0.2);
}, 'exact', { rate: 14000 });

def('amb_dorms', 'Dorm courtyard: window units humming and loose talk from residents', D, (s) => {
  const c = L(s), h = c.child(), v = babbleCrowd(c.child(), 4, { exc: 0.5, duty: 0.6, spread: 0.6 });
  c.air('bp', 340, 0.9, 0.4, c.curve(4, 0.85, 1)).air('bp', 1300, 0.8, 0.08);
  hum(h, 120, 1, [1, 0.4, 0.2]); c.add(h, 0.1);
  laugh(v, c.r(0, D), somePitch(c), 0.8);
  c.add(v.filter('lp', 1700).verb(1, 0.4), 0.32);
}, 'exact', { rate: 14000, level: 0.02 });

def('amb_suburb', 'Quiet residential street: still air and sparse yard birds', D, (s) => {
  const c = L(s);
  c.air('lp', 260, 0.6, 0.5, c.curve(4, 0.8, 1)).air('bp', 1800, 0.6, 0.05);
  chorus(c, 3, ['cardinal', 'chirps', 'chickadee'], 0.2);
}, 'exact', { level: 0.018 });

def('amb_throng', 'Murmur of a crowd filling the area', D, (s) => {
  const c = L(s);
  c.add(babbleCrowd(c.child(), 12, { spread: 0.7 }).filter('lp', 2000).filter('hp', 140), 0.5);
  mass(c, 0.2, 0.8, c.curve(6, 0.8, 1));
}, 'exact', { rate: 12000, level: 0.028 });

def('amb_footfall', 'Footsteps of many people walking past', 6, (s) => { const c = L(s); walkers(c, 10).filter('lp', 3500); }, 'exact', { rate: 12000, level: 0.016 });

def('amb_overpass', 'Hollow drone under a bridge or in a passage', 6, (s) => {
  const c = L(s);
  c.air('bp', 95, 3, 0.6, c.curve(4, 0.7, 1)).air('bp', 190, 4, 0.35, c.curve(5, 0.6, 1)).air('bp', 420, 3, 0.15, c.curve(6, 0.5, 1)).air('bp', 1500, 1, 0.04);
}, 'exact', { rate: 8000, level: 0.022 });

def('amb_cabin', 'Road rumble and wind as heard inside a moving car', 4, (s) => {
  const c = L(s);
  c.air('lp', 140, 0.8, 0.8, c.curve(8, 0.85, 1)).air('bp', 600, 0.6, 0.25, c.curve(6, 0.75, 1)).air('bp', 2400, 1, 0.04, c.curve(9, 0.6, 1));
}, 'exact', { rate: 10000, level: 0.026 });

def('amb_roof_patter', 'Rain drumming on a car roof', 4, (s) => {
  const c = L(s), d = c.child();
  for (let i = 0; i < 1400; i++) d.burst(c.r(0, 4), c.r(500, 1600), 2.5, c.rng() ** 2, c.r(0.004, 0.01), 0.0007);
  for (let i = 0; i < 160; i++) d.ping(c.r(0, 4), c.r(180, 320), c.rng() * 0.6, 0.02);
  c.add(d, 0.6).air('bp', 2200, 0.8, 0.12);
}, 'exact', { rate: 12000, level: 0.026 });

def = loopGroup('Placed soundscape sources (loops)', { bus: 'ambience', level: 0.03, range: 6, rate: 14000 });

def('amb_group', 'A few people in conversation nearby', 10, (s) => {
  const c = L(s), who = [voiceHz(c.rng(), 'male'), voiceHz(c.rng(), 'female'), somePitch(c), somePitch(c)];
  let t = 0;
  while (t < 9) { const d = Math.min(c.r(1.2, 2.8), 9.8 - t); speak(c, t, d, { pitch: pick(c.rng, who), amp: c.r(0.7, 1), rate: c.r(4.5, 5.8), exc: 0.4 }); if (t > 1 && c.rng() < 0.5) speak(c, t + d * 0.6, 1, { pitch: pick(c.rng, who), amp: 0.5 }); t += d + c.r(-0.1, 0.35); }
  c.filter('lp', 3200);
}, 'exact', { vars: 2, range: 4, level: 0.03 });

def('amb_crowd_group', 'A knot of people talking over each other', 10, (s) => {
  const c = L(s);
  babbleCrowd(c, 7, { exc: 0.45, duty: 0.85, spread: 0.5 });
  c.filter('lp', 2600); mass(c, c.rms() * 0.25);
}, 'exact', { rate: 12000, level: 0.032 });

def('amb_brook', 'Creek running over stones', 8, (s) => {
  const c = L(s), swell = c.curve(14, 0.6, 1), b = c.child();
  for (let i = 0; i < 2600; i++) {
    const t = c.r(0, 8), f = 500 * 2 ** (c.rng() * 3.4);
    b.bubble(t, f, (c.rng() ** 3) * swell(t / 8), c.r(0.05, 0.2));
  }
  for (let i = 0; i < 90; i++) b.bubble(c.r(0, 8), c.r(250, 550), c.r(0.3, 0.9), 0.15);
  for (let i = 0; i < 70; i++) b.burst(c.r(0, 8), c.r(900, 3000), 1.5, c.r(0.1, 0.3), 0.03, 0.02);
  c.add(b, 0.6);
  c.air('bp', 1800, 0.6, 0.25, swell).air('bp', 4500, 0.8, 0.1, c.curve(20, 0.6, 1)).air('bp', 350, 1, 0.15, c.curve(10, 0.6, 1));
}, 'exact', { rate: 22050, range: 7, level: 0.035 });

def('amb_pond', 'Still water lapping at a bank', 8, (s) => {
  const c = L(s);
  for (let i = 0; i < 7; i++) {
    const t = i * 1.14 + c.r(0, 0.4), g = c.r(0.5, 1);
    c.burst(t, c.r(500, 900), 0.9, g * 0.4, 0.18, 0.15);
    for (let k = 0; k < 14; k++) c.bubble(t + c.r(0, 0.4), c.r(300, 1400), g * c.rng() * 0.5, 0.2);
  }
  c.air('bp', 600, 0.8, c.rms() * 0.3);
}, 'exact', { rate: 16000, range: 6, level: 0.02 });

def('amb_nightlife', 'Bass and chatter leaking out of a bar', 8, (s) => {
  const c = L(s), m = c.child(), prog = [45, 45, 41, 43];
  for (let i = 0; i < 16; i++) {
    const t = i * 0.5, root = midiHz(prog[i >> 2]);
    kick(m, t, 1); m.reed(t + 0.25, 0.2, root * 2, root * 2, 0.5, 300, 1, 0.01, 0.05);
    if (i % 2) snare(m, t, 0.5);
    if (i % 4 === 0) for (const k of [12, i < 8 ? 15 : 16, 19]) { const f = midiHz(prog[i >> 2] + k); m.reed(t + 0.75, 0.6, f, f, 0.2, 900, 1, 0.02, 0.2); }
  }
  c.add(m.filter('lp', 650), 0.5);
  c.add(babbleCrowd(c.child(), 6, { exc: 0.8 }).filter('lp', 1100), 0.4);
}, 'exact', { rate: 10000, level: 0.035 });

def('amb_neighbour', 'Music muffled through a dorm window', 8, (s) => {
  const c = L(s), beat = 8 / 12;
  for (let i = 0; i < 12; i++) {
    const t = i * beat, root = [40, 43, 45][i >> 2];
    if (i % 4 === 0 || i % 4 === 1) c.ping(i % 4 ? t + beat / 2 : t, 110, 1, 0.25, midiHz(root), 0.08);
    if (i % 2) snare(c, t, 0.6);
    c.burst(t + beat / 2, 3000, 1, 0.12, 0.02);
    if (i % 4 === 0) for (const k of [12, 15, 19]) { const f = midiHz(root + 12 + k); c.reed(t, beat * 3.6, f, f, 0.12, 700, 0.8, 0.1, 0.5); }
  }
  c.filter('lp', 700).filter('lp', 900).filter('hp', 50);
}, 'exact', { rate: 8000, level: 0.025 });

def('amb_exhaust', 'Exhaust fan on the back of a building', 4, (s) => {
  const c = L(s);
  c.air('bp', 420, 0.8, 0.6, (u) => 0.9 + 0.1 * Math.sin(TAU * u * 96)).air('bp', 1600, 1, 0.12).air('lp', 150, 0.7, 0.4);
  c.add(hum(c.child(), 96, 1, [1, 0.7, 0.4, 0.3, 0.15]), 0.22);
}, 'exact', { rate: 10000, range: 4, level: 0.025 });

def('amb_sizzle_vent', 'Kitchen vent with faint frying and pans', 6, (s) => {
  const c = L(s), z = c.child();
  c.air('bp', 500, 0.7, 0.5).air('bp', 4000, 0.8, 0.1, c.curve(12, 0.6, 1));
  for (let i = 0; i < 500; i++) z.burst(c.r(0, 6), c.r(3000, 6000), 1.5, c.rng(), 0.002, 0.0005);
  for (let i = 0; i < 5; i++) { const t = c.r(0, 6), f = c.r(700, 1500); z.ping(t, f, 0.5, 0.08); z.ping(t, f * 1.47, 0.3, 0.06); }
  c.add(z, 0.15);
}, 'exact', { rate: 16000, range: 4, level: 0.02 });

def('amb_flag', 'Flag flapping and halyard tapping a pole', 6, (s) => {
  const c = L(s), g = c.curve(5, 0.3, 1), f = c.child();
  let t = 0;
  while (t < 6) { const a = g(t / 6); f.burst(t, c.r(500, 1100), 1.2, a * c.r(0.5, 1), 0.025, 0.01); t += c.r(0.07, 0.13); }
  for (let i = 0; i < 5; i++) { const at = c.r(0, 6); for (const k of [1, 1.58, 2.71]) f.ping(at, 1650 * k, 0.15 / k, 0.25 / k); }
  c.add(f, 0.5).air('bp', 700, 1, 0.1, g);
}, 'exact', { range: 5, level: 0.02 });

def('amb_drumline', 'Marching drumline cadence heard across the lots', 8, (s) => {
  const c = L(s), e = 8 / 64;
  const pat = 'x..x..x.x.x.xx..x..x..x.xxx.x.x.', bass = 'x...x...x...x.x.';
  for (let i = 0; i < 64; i++) {
    const t = i * e;
    if (pat[i % 32] === 'x') for (let p = 0; p < 3; p++) snare(c, t + c.r(0, 0.012), i % 4 ? 1.2 : 1.8);
    if (i % 32 >= 28) snare(c, t + e / 2, 1);
    if (bass[i % 16] === 'x') kick(c, t, 0.7);
    if (i % 8 === 4 || i % 8 === 7 || i % 16 === 10) c.ping(t, i % 3 ? 240 : 300, 0.6, 0.07, 200, 0.05);
  }
  c.filter('lp', 2400).verb(1.5, 0.35);
}, 'exact', { rate: 12000, range: 30, level: 0.03 });

def('amb_bowl', 'Wide, restless murmur of a packed stadium', D, (s) => {
  const c = L(s), sw = c.curve(5, 0.7, 1.2), v = babbleCrowd(c.child(), 10, { exc: 0.9, spread: 0.5 });
  mass(c, 0.5, 1.2, sw);
  for (let i = 0; i < 4; i++) call(v, c.r(0, D), somePitch(c), 1, pick(c.rng, [['e', 'ih'], ['o'], ['a', 'uh']]), 0.3);
  c.add(v.verb(2, 0.6), 0.3).verb(2, 0.5);
}, 'exact', { rate: 11000, range: 60, level: 0.04 });

const one = group('Soundscape details', { bus: 'ambience', level: 0.04, range: 10, vars: 3, jitter: 0.06, rate: 22050, gap: 0.4 });

one('life_talk', 'A passer-by talking', 2.2, (s) => { const c = O(s); speak(c, 0.05, c.r(1.2, 1.7), { pitch: somePitch(c), amp: 1, rate: c.r(4.5, 5.6), exc: 0.4 }); }, { vars: 8, range: 4, rate: 16000, level: 0.035 });
one('life_laugh', 'Someone laughing nearby', 1.8, (s) => { const c = O(s); laugh(c, 0.02, somePitch(c), 1); c.verb(0.6, 0.15); }, { vars: 5, range: 6, rate: 14000, level: 0.035 });
one('life_call', 'A friendly shout across the lawn', 1.4, (s) => { const c = O(s); call(c, 0.02, somePitch(c), 1, pick(c.rng, [['e', 'ih'], ['e'], ['o', 'u'], ['a', 'ih']]), c.r(0.2, 0.3)); c.verb(1, 0.3); }, { vars: 4, range: 12, rate: 14000, level: 0.035 });
one('life_whoop', 'A small group cheering together', 2, (s) => { const c = O(s); for (let i = 0; i < 5; i++) call(c, c.r(0, 0.25), somePitch(c), 0.7, pick(c.rng, [['e'], ['u'], ['a', 'e']]), 0.45); for (let i = 0; i < 12; i++) c.burst(c.r(0.4, 1.5), 1300, 1, 0.08, 0.02); c.verb(1, 0.3); }, { range: 10, rate: 14000 });
one('life_passer', 'Someone walking by', 3, (s) => { const c = O(s); for (let i = 0; i < 5; i++) step(c, 0.1 + i * 0.54 + c.r(0, 0.03), 0.5 + 0.5 * Math.sin((i / 4) * Math.PI)); }, { range: 3, rate: 16000, level: 0.025 });

one('campus_robin', 'American robin caroling', 2, (s) => { bird(O(s), 'robin', 0.02, 1); }, { range: 14, level: 0.035 });
one('campus_song', 'Sparrow or wren song', 1.8, (s) => { const c = O(s); bird(c, c.rng() < 0.5 ? 'sparrow' : 'wren', 0.02, 1); }, { range: 12, level: 0.03 });
one('campus_chickadee', 'Chickadee whistle', 1.2, (s) => { bird(O(s), 'chickadee', 0.02, 1); }, { range: 12, level: 0.03, vars: 2 });
one('campus_sparrows', 'House sparrows chirping', 2.4, (s) => { bird(O(s), 'chirps', 0.02, 1); }, { range: 10, level: 0.028 });
one('campus_blackbird', 'Red-winged blackbird by the water', 1.2, (s) => { bird(O(s), 'blackbird', 0.02, 1); }, { range: 14, level: 0.032, vars: 2 });
one('campus_geese', 'Canada geese honking overhead', 3, (s) => {
  const c = O(s);
  for (let i = 0; i < 6; i++) { const t = c.r(0, 2.2), f = c.r(280, 420), a = c.r(0.5, 1); c.reed(t, 0.07, f * 0.8, f, a * 0.6, 900, 2); c.reed(t + 0.06, c.r(0.18, 0.28), f * 1.2, f * 1.1, a, 1100, 2.5, 0.02, 0.1, 0.02, 30); }
  c.verb(1.2, 0.3);
}, { range: 30, rate: 16000, level: 0.03, vars: 2 });
one('campus_pigeon', 'Pigeon cooing', 1.8, (s) => { const c = O(s); for (const [t, d, f] of [[0.02, 0.25, 320], [0.35, 0.5, 360], [0.95, 0.4, 310]]) c.reed(t, d, f, f * 0.9, 1, 450, 2, 0.06, 0.15, 0.06, 28); c.filter('lp', 900); }, { range: 6, rate: 12000, level: 0.03, vars: 2 });
one('campus_peepers', 'Frogs chorusing at night by water', 3, (s) => {
  const c = O(s);
  for (let k = 0; k < 4; k++) { const f = c.r(2400, 3200), a = c.r(0.3, 1); for (let t = c.r(0, 0.6); t < 2.6; t += c.r(0.6, 0.9)) c.whistle(t, 0.12, a, (u) => f * (0.9 + 0.15 * u)); }
}, { range: 15, rate: 16000, level: 0.022 });

one('bowl_roar', 'Stadium crowd roaring', 5, (s) => {
  const c = O(s), env = (u: number) => Math.min(1, u / 0.15) * (1 - u) ** 1.2;
  mass(c, 0.5, 1.5, env);
  const v = c.child();
  for (let i = 0; i < 12; i++) call(v, c.r(0, 0.6), somePitch(c), c.r(0.5, 1), [pick(c.rng, ['e', 'a', 'ae'])], c.r(1.2, 2));
  c.add(v, 0.35).verb(2, 0.6);
}, { range: 60, rate: 11000, level: 0.06, vars: 2, gap: 3 });
one('bowl_chant', 'Call and response chant between two stands', 5, (s) => {
  const c = O(s), syl = (t: number, v: string, end: string, len: number) => {
    for (let i = 0; i < 8; i++) voice(c, t + c.r(0, 0.06), [{ d: len * 0.6, f: VOWELS[v], v: 1, n: 0, nf: 3000, nq: 1 }, { d: len * 0.4, f: VOWELS[end], v: 0.8, n: 0, nf: 3000, nq: 1 }], { pitch: shoutHz(somePitch(c)), amp: 0.5, exc: 1, rise: -0.04 });
  };
  const chant: [number, string, string][] = [[0.05, 'a', 'i'], [0.6, 'e', 'er'], [1.15, 'e', 'er'], [2.3, 'a', 'i'], [2.85, 'e', 'e'], [3.4, 'a', 'i']];
  for (const [t, a, b] of chant) syl(t, a, b, 0.4);
  c.verb(2, 0.7).filter('lp', 3000);
}, { range: 60, rate: 11000, level: 0.05, vars: 1, gap: 5 });
one('bowl_brass', 'Short brass fanfare from the stands', 3.6, (s) => {
  const c = O(s);
  [[0, 0.2, 67], [0.25, 0.2, 67], [0.5, 0.45, 72], [1, 0.2, 71], [1.25, 0.2, 72], [1.5, 1.1, 76]].forEach(([t, d, m]) => {
    for (const k of [0, -5, -12]) for (let p = 0; p < 2; p++) { const f = midiHz(m + k) * c.r(0.996, 1.004); c.reed(t + c.r(0, 0.015), d, f, f, k ? 0.5 : 0.8, 1100, 1.2, 0.03, 0.08, 0.004); }
  });
  kick(c, 1.5, 1.5); c.filter('lp', 2500).verb(2, 0.6);
}, { range: 50, rate: 12000, level: 0.045, vars: 1, jitter: 0, gap: 5 });
one('sport_calls', 'Players and a whistle on a nearby field', 3, (s, bare) => {
  const c = O(s);
  c.whistle(0.02, 0.4, 0.12, (u) => 2900 + 120 * Math.sin(u * 90), 0);
  if (!bare) { call(c, 0.6, somePitch(c), 0.6, ['e', 'i'], 0.2); call(c, 1.5, somePitch(c), 0.5, ['o'], 0.35); }
  c.ping(1.2, 160, 0.6, 0.04, 90, 0.04); c.verb(1.4, 0.4);
}, { range: 20, rate: 14000, level: 0.03, vars: 2, gap: 3 });
one('sport_dribble', 'Basketball dribbling on an outdoor court', 3, (s) => {
  const c = O(s);
  for (let i = 0; i < 5; i++) { const t = 0.02 + i * 0.52 + c.r(0, 0.02); c.ping(t, 190, 0.7, 0.035, 120, 0.04); c.ping(t, 640, 0.3, 0.04); c.ping(t, 1050, 0.15, 0.025); c.burst(t, 1100, 1, 0.8, 0.012); }
  c.verb(0.8, 0.2);
}, { range: 12, rate: 12000, level: 0.035, vars: 2, gap: 3 });
one('sport_rally', 'Tennis rally on a nearby court', 3.4, (s) => {
  const c = O(s);
  for (let i = 0; i < 3; i++) { const t = 0.05 + i * 1.15; c.ping(t, 480, 1, 0.025, 400, 0.03); c.burst(t, 1400, 1.5, 0.8, 0.01); c.ping(t + 0.75, 260, 0.4, 0.03, 200, 0.03); }
  c.verb(0.8, 0.2);
}, { range: 12, rate: 14000, level: 0.035, vars: 2, gap: 3 });
one('sport_bat', 'Crack of a bat and a small crowd', 3, (s, bare) => {
  const c = O(s);
  c.ping(0.02, 1500, 1, 0.015); c.ping(0.02, 2300, 0.5, 0.01); c.burst(0.02, 2000, 0.8, 1, 0.008);
  for (let i = 0; i < (bare ? 0 : 5); i++) call(c, 0.6 + c.r(0, 0.3), somePitch(c), 0.12, ['o', 'u'], 0.5);
  c.verb(1.2, 0.3);
}, { range: 20, rate: 14000, vars: 1, gap: 5 });

one('city_pass', 'Car passing a block away', 4, (s) => { const c = O(s); const f = c.r(400, 800); c.air('bp', f, 0.8, 1, (u) => Math.sin(Math.PI * u) ** 3, (u) => f * (0.8 + 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.1))) * (u > 0.5 ? 0.9 : 1)); c.verb(1.2, 0.4); }, { range: 40, rate: 10000, level: 0.03, vars: 2 });
one('city_manhole', 'Tire clunking over a loose manhole cover', 0.8, (s) => { const c = O(s); for (const t of [0.01, 0.24]) { c.ping(t, 140, 0.7, 0.05, 90, 0.04); c.ping(t, 410, 0.6, 0.08); c.ping(t, 730, 0.4, 0.05); c.ping(t, 1170, 0.2, 0.04); } }, { range: 15, rate: 12000, level: 0.035, vars: 2 });
one('city_back_beeper', 'Truck reversing somewhere behind the buildings', 4, (s) => { const c = O(s); for (let i = 0; i < 4; i++) c.reed(0.05 + i, 0.45, 1150, 1150, 1, 1150, 2, 0.01, 0.02); c.filter('lp', 1800).verb(1.5, 0.5); }, { range: 40, rate: 11000, level: 0.018, vars: 1, gap: 10 });
one('city_clatter', 'Plates and glasses on a patio', 1, (s) => { const c = O(s); for (let i = 0; i < 3; i++) { const f = c.r(1800, 3500), t = c.r(0, 0.5); for (const [k, a, d] of [[1, 1, 0.1], [1.52, 0.6, 0.07], [2.31, 0.4, 0.04]]) c.ping(t, f * k, a * 0.5, d); c.burst(t, 1500, 1, 0.4, 0.01); } }, { range: 6, level: 0.03 });
one('city_rolling', 'Skateboard or suitcase rolling over paving joints', 3, (s) => { const c = O(s); c.air('bp', 450, 1, 0.5, (u) => Math.sin(Math.PI * u)); for (let t = 0.2; t < 2.7; t += 0.33) for (const o of [0, 0.08]) c.burst(t + o, 900, 1.5, Math.sin((t / 3) * 3) * 1.5, 0.015); }, { range: 8, rate: 12000, level: 0.028, vars: 2 });
one('yard_windchime', 'Wind chimes on a porch', 3.5, (s) => { const c = O(s); for (let i = 0; i < 6; i++) { const f = midiHz(pick(c.rng, [84, 86, 88, 91, 93])), t = c.r(0, 1.8); c.ping(t, f, 0.6, 0.3); c.ping(t, f * 2.76, 0.35, 0.2); } }, { range: 10, level: 0.018, vars: 2, gap: 5 });
one('yard_mower', 'Lawnmower a few yards away', 6, (s) => { const c = O(s); c.reed(0, 5.8, 52, 54, 1, 420, 0.7, 2, 2.5, 0.02, 0.4); c.filter('lp', 900); }, { range: 35, rate: 8000, level: 0.02, vars: 1, gap: 10 });
one('quad_strum', 'Someone strumming a guitar on the grass', 4, (s) => {
  const chords = pick(s.rng, [[[55, 59, 62, 67], [52, 55, 59, 64]], [[48, 52, 55, 60], [53, 57, 60, 65]]]);
  chords.forEach((ch, i) => [0, 0.6, 0.9, 1.2].forEach((o, k) => ch.forEach((m, n) => s.pluck(midiHz(m), i * 1.6 + o + n * 0.018, 1, k ? 0.25 : 0.4, 0.4))));
}, { range: 8, rate: 16000, level: 0.03, vars: 2, jitter: 0, gap: 6 });
one('passage_drip', 'Water dripping in an underpass', 1.2, (s) => { const c = O(s); c.bubble(0.01, c.r(700, 1300), 1, 0.3); c.burst(0.005, 2500, 1, 0.15, 0.005); c.verb(1.2, 0.5); }, { range: 5, rate: 14000, level: 0.02 });

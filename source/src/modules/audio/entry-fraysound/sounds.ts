
import type { Gender } from '../../characters/api.ts';
import { formants, voiceHz, inVoice } from '../voice/synth.ts';
import { renderSound, type SoundDef } from '../catalog.ts';
import { Biquad, Synth, TAU, clamp, loopFilter, loopHz, loudness, mulberry, normalize, peakOf, type Pcm } from '../dsp.ts';
import { hiss, strike } from '../action/impact-sound.ts';
import { add, band, blank, burst, decay, filt, glue, lay, modes, resonate, shape, swell, wander } from '../action/kit.ts';
import { arc, body, contact, done, roll, rustle, texture } from '../action/strokes.ts';
import { holdSounds } from './holds.ts';

export const RATE = 24000;

export const PARTS = {
  brace: ['melee_brace'],
  rush: ['melee_slip', 'melee_heave'],
  jingle: ['stride_rattle'],
  links: ['prop_chain', 'foley_chain_down'],
  cloth: ['stride_cloth', 'body_rustle'],
  knock: ['melee_knock', 'punch'],
  pad: ['melee_body'],
  weight: ['melee_weight'],
  slam: ['melee_floor'],
  guard: ['melee_guard'],
} as const;
export type Ingredient = keyof typeof PARTS;
export type Takes = Partial<Record<Ingredient, Float32Array[]>>;

export function onset(x: Float32Array, rate = RATE) {
  const w = Math.max(1, Math.round(rate * 0.01)), n = Math.floor(x.length / w), env = new Float32Array(n);
  let top = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * w; j < (i + 1) * w; j++) s += x[j] * x[j];
    env[i] = s; if (s > top) top = s;
  }
  let i = 0;
  while (i < n && env[i] < top * 0.1) i++;
  return (Math.max(0, i - 1) * w) / rate;
}

interface Put { speed?: number; dur?: number; hp?: number; lp?: number; back?: boolean; env?: (u: number) => number }

export function put(s: Synth, src: Float32Array, t: number, g: number, o: Put = {}) {
  const speed = o.speed ?? 1, from = Math.round(onset(src, s.rate) * s.rate), have = (src.length - from) / s.rate / speed;
  const dur = Math.min(o.dur ?? have, have), n = Math.max(1, Math.floor(dur * s.rate) - 1), b = new Float32Array(n);
  const hp = o.hp ? new Biquad('hp', o.hp, 0.7, s.rate) : null, lp = o.lp ? new Biquad('lp', o.lp, 0.7, s.rate) : null;
  for (let i = 0; i < n; i++) {
    const at = from + (o.back ? n - 1 - i : i) * speed, k = Math.min(src.length - 2, Math.floor(at)), f = at - k;
    let v = src[k] + (src[k + 1] - src[k]) * f;
    if (hp) v = hp.run(v);
    if (lp) v = lp.run(v);
    const u = i / n, edge = Math.min(1, i / (s.rate * 0.003), (n - i) / (s.rate * Math.min(0.04, dur / 3)));
    b[i] = v * edge * (o.env ? o.env(u) : 1);
  }
  lay(s, b, g, t);
}
const one = (l: Float32Array[] | undefined, i: number) => (l?.length ? l[i % l.length] : undefined);

function air(s: Synth, t: number, d: number, f0: number, f1: number, g: number, at = 0.5, q = 1.2) {
  const l = s.layer(d); l.noise({ f: f0, to: f1, q, a: 0.001, mod: (u) => swell(u, at, 1.4) }); lay(s, l.buf, g, t);
}
function warn(s: Synth, k: Takes, i: number) {
  const brace = one(k.brace, i), rush = one(k.rush, i);
  body(s, 0, 130, 0.03, 0.7); contact(s, 0, 900, 0.012, 0.6, 1);
  contact(s, 0.004, 2600, 0.008, 0.35, 1.2);
  if (brace) put(s, brace, 0.005, 0.9, { speed: 1.08, hp: 250, dur: 0.32 }); else rustle(s, 0, 0.3, 0.8, 1300);
  if (rush) put(s, rush, 0.03, 0.7, { back: true, dur: 0.3, hp: 400, env: (u) => swell(u, 0.85, 1.2) });
  air(s, 0.01, 0.36, 700, 2400, 0.75, 0.75, 1.6);
  air(s, 0.0, 0.22, 3200, 4200, 0.25, 0.3, 2);
  glue(s, 5);
}

function creak(s: Synth, t: number, d: number, g: number) {
  const x = blank(s), w = wander(s, 30);
  for (let u = 0; u < d; u += 1 / (70 + 90 * Math.sin((u / d) * Math.PI) + 30 * w(t + u))) {
    const j = Math.round((t + u) * s.rate);
    if (j < x.length) x[j] += swell(u / d, 0.4) * s.rand(0.5, 1);
  }
  lay(s, resonate(x, s.rate, modes(s, 500, 2200, 6, 9)), g);
}

function gear(s: Synth, k: Takes, i: number, hard: boolean) {
  const span = hard ? 0.42 : 0.24, jingle = one(k.jingle, i), links = one(k.links, i), cloth = one(k.cloth, i);
  if (jingle) put(s, jingle, 0.005, 0.8, { speed: s.rand(0.78, 0.9), hp: 1200 });
  if (links) put(s, links, hard ? 0.01 : 0.02, hard ? 0.55 : 0.3, { speed: s.rand(1.25, 1.45), hp: 1800, lp: 8000, dur: span, env: (u) => (1 - u) ** 1.5 });
  const n = hard ? 9 : 5;
  for (let j = 0; j < n; j++) {
    const u = j / n, t = 0.005 + u * span * s.rand(0.7, 1.1);
    s.bell(s.rand(2800, 5200), [[1, 1, 0.018], [1.52, 0.6, 0.012], [2.31, 0.35, 0.008]], t, (jingle ? 0.025 : 0.06) * (1 - u * 0.7) * s.rand(0.5, 1), 0.0005);
  }
  const knocks: [number, number][] = hard ? [[0, 1], [0.06 + s.rand(0, 0.03), 0.7], [0.15 + s.rand(0, 0.05), 0.45], [0.27, 0.25]] : [[0.005, 0.8], [0.07 + s.rand(0, 0.04), 0.5]];
  strike(s, knocks, 700, 2600, 7, hard ? 0.6 : 0.45, 0.002, 7);
  body(s, 0, 180, 0.02, hard ? 0.6 : 0.3);
  if (cloth) put(s, cloth, 0, 0.45, { speed: 0.9, hp: 500 }); else rustle(s, 0, span, 0.4, 1600);
  creak(s, 0.02, hard ? 0.16 : 0.11, 0.18);
  glue(s, 6);
}

function echo(s: Synth, k: Takes, i: number) {
  const src = s.layer(0.12), knock = one(k.knock, i);
  if (knock) put(src, knock, 0, 1, { dur: 0.1, lp: 3000 }); else { contact(src, 0, 500, 0.02, 1); contact(src, 0, 1400, 0.01, 0.5); }
  for (let j = 0; j < 9; j++) s.mix(src, 0.012 + j * 0.017 + s.rand(0, 0.012), 0.8 * 0.72 ** j * (j % 2 ? -1 : 1));
  hiss(s, 700, 0.6, 0.5, decay(0.02, 0.09, 0.03));
  s.filter('lp', 2400).filter('hp', 180);
}

function tone(s: Synth) {
  const b = roll(s, [[150, 'lp', 1, 0.5, 0.12], [450, 0.8, 0.35, 0.7, 0.15], [1400, 0.6, 0.06, 0.5, 0.2]]);
  add(b, band(s, s.rand(95, 130), 6, 'bp', true), 0.3); add(b, band(s, s.rand(190, 260), 7, 'bp', true), 0.2);
  const L = s.dur, h1 = loopHz(120, L), h2 = loopHz(240, L), ph = s.rand(0, TAU);
  for (let i = 0; i < b.length; i++) { const t = i / s.rate; b[i] += 0.1 * Math.sin(TAU * h1 * t + ph) + 0.04 * Math.sin(TAU * h2 * t); }
  done(s, loopFilter(b, s.rate, 'hp', 55));
}

function breath(s: Synth, t: number, d: number, g: number, f = 1100) {
  const e = arc(t, d, 0.25, 1.3);
  hiss(s, f, 1.4, g, e); hiss(s, f * 2.3, 2, g * 0.45, e);
  texture(s, f * 1.5, 1, 1500, g * 0.15, e, 0.004, 0.3);
}

const H = holdSounds(put);

export type Sound = keyof typeof H | 'fray_warn' | 'fray_gear' | 'fray_gear_hard' | 'fray_echo' | 'fray_room';
export type Kit = 'group' | 'police' | 'holds' | 'room';
interface Recipe { kit: Kit; desc: string; dur: number; level: number; vars: number; needs: Ingredient[]; make: (s: Synth, k: Takes, i: number) => void; loop?: boolean; stereo?: boolean }

export const RECIPES: Record<Sound, Recipe> = {
  fray_warn: { kit: 'group', desc: 'Warning of a blow wound up out of view', dur: 0.42, level: 0.085, vars: 3, needs: ['brace', 'rush'], make: warn },
  fray_gear: { kit: 'police', desc: "Officer's belt gear rattling", dur: 0.36, level: 0.04, vars: 4, needs: ['jingle', 'links', 'cloth'], make: (s, k, i) => gear(s, k, i, false) },
  fray_gear_hard: { kit: 'police', desc: "Officer's belt gear jolted hard", dur: 0.6, level: 0.055, vars: 3, needs: ['jingle', 'links', 'cloth'], make: (s, k, i) => gear(s, k, i, true) },
  fray_bump: { kit: 'group', desc: 'Two opponents knocked into each other', dur: 0.5, level: 0.13, vars: 3, needs: ['pad', 'weight', 'cloth'], make: H.fray_bump },
  fray_shove: { kit: 'holds', desc: 'Two palms shoving someone back', dur: 0.5, level: 0.13, vars: 3, needs: ['pad', 'weight', 'cloth'], make: H.fray_shove },
  fray_grab: { kit: 'holds', desc: 'A collar grabbed and hauled', dur: 0.65, level: 0.1, vars: 3, needs: ['pad', 'cloth'], make: H.fray_grab },
  fray_takedown: { kit: 'holds', desc: 'A tackle driving someone back', dur: 0.8, level: 0.14, vars: 3, needs: ['pad', 'weight', 'slam', 'cloth'], make: H.fray_takedown },
  fray_reach: { kit: 'holds', desc: 'Arms reaching out to shove or grab', dur: 0.25, level: 0.04, vars: 3, needs: ['cloth'], make: H.fray_reach },
  fray_lunge: { kit: 'holds', desc: 'A body lunging into a tackle', dur: 0.34, level: 0.06, vars: 2, needs: ['cloth'], make: H.fray_lunge },
  fray_fend: { kit: 'holds', desc: 'Reaching hands fended off', dur: 0.35, level: 0.08, vars: 2, needs: ['guard', 'cloth'], make: H.fray_fend },
  fray_echo: { kit: 'room', desc: 'A blow thrown back by nearby walls', dur: 0.45, level: 0.03, vars: 2, needs: ['knock'], make: echo, stereo: true },
  fray_room: { kit: 'room', desc: 'Close room tone under an indoor fight', dur: 4, level: 0.016, vars: 1, needs: [], make: tone, loop: true, stereo: true },
};

export const defOf = (name: string, desc: string, dur: number, level: number, o: Partial<SoundDef> = {}): SoundDef =>
  ({ name, group: 'Fray', desc, dur, make: () => {}, level, bus: 'sfx', vars: 1, jitter: 0.04, range: 6, gap: 0.05, rate: RATE, ...o });

export function render(name: Sound, k: Takes, i: number, ch = 0): Pcm {
  const r = RECIPES[name];
  return renderSound(defOf(name, r.desc, r.dur, r.level, { make: (s) => r.make(s, k, i), ...(r.loop ? { loop: 'exact' as const, rate: 8000 } : {}) }), i + ch * 16);
}


export type Cry = 'effort' | 'hurt' | 'heavy';
export const CRY_LEVEL: Record<Cry, number> = { effort: 0.07, hurt: 0.075, heavy: 0.09 };

export interface Timbre { pitch: number;   colour: readonly [number, number];   top: number;   floor: number;   grit: number;   lean: number }

export const TIMBRES: readonly Timbre[] = [
  { pitch: 0.86, colour: [260, 1.1], top: 4200, floor: 80, grit: 1.6, lean: 0 },
  { pitch: 1.15, colour: [1500, 1.0], top: 8000, floor: 260, grit: 0, lean: 1 },
  { pitch: 1.0, colour: [900, 1.3], top: 6000, floor: 160, grit: 2.4, lean: 0.5 },
  { pitch: 0.93, colour: [600, 0.9], top: 3200, floor: 110, grit: 0, lean: 0.25 },
  { pitch: 1.08, colour: [2400, 1.1], top: 9000, floor: 200, grit: 1.8, lean: 0.75 },
];
export const DRILL: readonly Timbre[] = [
  { pitch: 0.88, colour: [320, 1.2], top: 3800, floor: 100, grit: 2.2, lean: 0.1 },
  { pitch: 0.98, colour: [750, 1.2], top: 4500, floor: 140, grit: 2.6, lean: 0.6 },
  { pitch: 0.82, colour: [240, 1.3], top: 3200, floor: 90, grit: 1.8, lean: 0 },
];

export const within = (v: Timbre, g: Gender): Timbre => ({ ...v, pitch: g === 'female' ? Math.max(0.95, v.pitch) : Math.min(1.08, v.pitch) });

export function brightness(x: Float32Array) {
  let d = 0, e = 1e-9;
  for (let i = 1; i < x.length; i++) { const v = x[i] - x[i - 1]; d += v * v; e += x[i] * x[i]; }
  return d / e;
}

export function plainCry(cry: Cry, g: Gender, i: number): Float32Array {
  const rng = mulberry(i, cry), high = g === 'female';
  const dur = cry === 'effort' ? 0.16 : cry === 'hurt' ? 0.24 : 0.4, s = new Synth(dur, rng, RATE), f = inVoice(g, () => voiceHz(high ? 0.3 + s.rng() * 0.7 : s.rng() * 0.8));
  const l = s.layer(dur);
  l.tone(f, { wave: 'saw', to: f * (cry === 'effort' ? 0.97 : high ? 0.95 : 0.85), dur, a: 0.02, r: dur * 0.5, vib: [28, 0.03] });
  l.noise({ f: 1000, dur, amp: 0.15, a: 0.02, r: dur * 0.5 });
  const up = formants(f);
  s.mix(s.layer(dur).mix(l).filter('bp', 650 * up, 2.5), 0, 1.2);
  s.mix(l.filter('bp', 1150 * up, 3), 0, 0.8);
  return s.buf;
}

export function colour(src: Float32Array, cry: Cry, v: Timbre, drill = false, i = 0): Pcm {
  const from = Math.round(onset(src) * RATE), have = (src.length - from) / RATE / v.pitch;
  const most = drill ? (cry === 'effort' ? 0.17 : cry === 'hurt' ? 0.24 : 0.42) : 1.2, dur = Math.min(have, most);
  const s = new Synth(dur + (drill ? 0.14 : 0.01), mulberry(i, cry), RATE);
  const len = Math.max(2, Math.floor(dur * RATE) - 1), b = new Float32Array(len);
  const hp = new Biquad('hp', v.floor, 0.7, RATE), lp = new Biquad('lp', v.top, 0.7, RATE), bp = new Biquad('bp', v.colour[0], 1.1, RATE);
  const tail = Math.min(len >> 1, Math.round((drill ? 0.06 : 0.03) * RATE));
  for (let j = 0; j < len; j++) {
    const at = from + j * v.pitch, k = Math.min(src.length - 2, Math.floor(at)), x = hp.run(src[k] + (src[k + 1] - src[k]) * (at - k));
    b[j] = lp.run(x + bp.run(x) * v.colour[1]);
  }
  if (v.grit) { const p = peakOf(b) || 1; for (let j = 0; j < len; j++) b[j] = Math.tanh((b[j] / p) * v.grit); }
  for (let j = 0; j < len; j++) b[j] *= clamp(Math.min(j / (RATE * 0.005), (len - j) / tail));
  lay(s, b, 1);
  if (drill) breath(s, dur * 0.6, dur * 0.4 + 0.13, cry === 'effort' ? 0.4 : 0.25, 900 + v.colour[0]);
  shape(s.buf, RATE, (t) => clamp((s.dur - t) / 0.01));
  return normalize({ rate: RATE, ch: [s.buf] }, CRY_LEVEL[cry]);
}

export const leveled = (x: Float32Array) => (loudness({ rate: RATE, ch: [x] }) > 1e-4 ? normalize({ rate: RATE, ch: [x] }, 0.1).ch[0] : null);

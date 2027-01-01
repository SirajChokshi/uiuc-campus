import { SOUNDS, type SoundDef } from '../catalog.ts';
import { Synth, fadeEdges, loudness, midiHz, mulberry, normalize, peakOf, type Pcm, type Rng } from '../dsp.ts';
import type { Clip, ClipSource, Mixer } from '../mixer.ts';
import { withChannel } from '../samples.ts';
import { packed } from '../hillclimb/mem-sfx-pack.ts';
import { Track, mixdown } from './studio.ts';
import { RATE } from './synth.ts';
import type { Voice } from './voices.ts';

export type Spending = 'general' | 'cafe' | 'food' | 'store' | 'garage' | 'big';

const D5 = 74;

class Take {
  readonly dry: Synth; readonly music = new Track();
  constructor(dur: number, r: Rng) { this.dry = new Synth(dur, r, RATE); this.music.ch({ verb: 0.22, echo: 0.08 }); }
  r(a: number, b: number) { return this.dry.rand(a, b); }

  click(t: number, f = 2600, a = 0.25) { this.dry.noise({ t, f, q: 1.6, amp: a, d: 0.005, a: 0.0004 }); }
  thump(t: number, f = 140, a = 0.5) { this.dry.tone(f * 1.8, { t, to: f, glide: 0.03, amp: a, d: 0.035, a: 0.001 }); this.dry.noise({ t, kind: 'lp', f: 900, amp: a * 0.5, d: 0.015 }); }
  coin(t: number, a = 0.16, bounces = 0) {
    const f = this.r(3000, 4300), k = this.r(1.42, 1.6);
    const p = [[1, 1, 0.07], [k, 0.7, 0.05], [2.2, 0.35, 0.03]] as const;
    let gap = this.r(0.06, 0.09);
    for (let i = 0; i <= bounces; i++) { this.dry.bell(f, p, t, a, 0.0006); this.click(t, 5000, a * 0.6); t += gap; gap *= 0.62; a *= 0.55; }
  }
  coins(t: number, n: number, span: number, a = 0.14) { for (let i = 0; i < n; i++) this.coin(t + (span * (i + this.r(0, 0.8))) / n, a * this.r(0.5, 1), i % 3 ? 0 : 2); }
  rustle(t: number, dur: number, a = 0.16, f = 2600) {
    this.dry.grains(Math.round(dur * 160), t, dur, { f, len: 0.004, spread: 0.8, amp: a, fall: 0.6 });
    this.dry.noise({ t, dur, f: f * 0.6, q: 0.8, amp: a * 0.7, a: dur * 0.25, r: dur * 0.6 });
  }
  beep(t: number, f: number, dur = 0.07, a = 0.16) { this.dry.tone(f, { t, dur, amp: a, a: 0.006, r: 0.02, wave: 'tri', lp: 4500 }); this.dry.tone(f * 2, { t, dur, amp: a * 0.15, a: 0.006, r: 0.02 }); }
  printer(t: number, dur: number, a = 0.1) {
    this.dry.noise({ t, dur, f: 3200, q: 2.5, amp: a, a: 0.01, r: 0.03, mod: (_u, x) => 0.55 + 0.45 * Math.sin(x * 2 * 3.1416 * 55) });
    this.dry.tone(920, { t, dur, amp: a * 0.4, wave: 'saw', lp: 2400, a: 0.01, r: 0.03, vib: [55, 0.05] });
  }
  cup(t: number, f = 1750, a = 0.3) { this.dry.bell(f, [[1, 1, 0.06], [1.72, 0.6, 0.05], [2.6, 0.4, 0.03], [3.4, 0.2, 0.02]], t, a, 0.0008); this.thump(t, 260, a * 0.6); }
  drawer(t: number, a = 0.4) {
    this.dry.noise({ t, dur: 0.09, f: 700, to: 1400, q: 1.2, amp: a * 0.4, a: 0.03, r: 0.02 });
    this.thump(t + 0.08, 170, a);
    this.dry.bell(620, [[1, 0.6, 0.05], [1.47, 0.5, 0.04], [2.09, 0.4, 0.03], [2.83, 0.3, 0.02]], t + 0.08, a * 0.5, 0.001);
    this.coins(t + 0.09, 3, 0.06, a * 0.3);
  }
  bell(t: number, n: number, a = 0.22) { this.dry.bell(midiHz(D5 + n), [[1, 1, 0.28], [1.5, 0.35, 0.2], [2.76, 0.25, 0.1], [5.4, 0.08, 0.04]], t, a, 0.001); }
  wrench(t: number, clicks: number, a = 0.3) {
    for (let i = 0; i < clicks; i++) { const at = t + i * 0.032 + this.r(0, 0.004); this.click(at, 3400, a); this.dry.bell(2300 + (i % 2) * 180, [[1, 1, 0.012], [1.6, 0.6, 0.01]], at, a * 0.35, 0.0004); }
  }
  hiss(t: number, dur: number, a = 0.12) { this.click(t, 2500, a); this.dry.noise({ t: t + 0.01, dur, kind: 'hp', f: 4500, amp: a, a: 0.02, r: 0.06 }); }
  keys(t: number, a = 0.12) { for (let i = 0; i < 7; i++) this.dry.bell(this.r(3800, 6200), [[1, 1, 0.04], [1.37, 0.6, 0.03]], t + this.r(0, 0.22), a * this.r(0.4, 1), 0.0005); }

  arp(v: Voice, t: number, notes: readonly number[], gap = 0.07, vel = 0.7) { notes.forEach((n, i) => this.music.note(v, D5 + n, t + i * gap, 0.6, vel * (0.85 + 0.15 * (i / notes.length)), (i / Math.max(1, notes.length - 1) - 0.5) * 0.6)); }
  chord(v: Voice, t: number, notes: readonly number[], vel = 0.5) { for (const n of notes) this.music.note(v, D5 + n, t, 0.7, vel); }
}

type Recipe = [kind: Spending, dur: number, f: (c: Take) => void];

export const TAKES: Recipe[] = [
  ['general', 0.9, (c) => { c.click(0, 2200, 0.2); c.arp('marimba', 0.02, [2, 9], 0.08); c.coin(0.16, 0.1, 2); }],
  ['general', 1, (c) => { c.arp('marimba', 0, [-5, 0, 4, 7], 0.06); c.arp('glock', 0.18, [12], 0, 0.35); }],
  ['general', 0.9, (c) => { c.coins(0, 3, 0.1); c.arp('kalimba', 0.1, [4, 12], 0.09); }],
  ['general', 1, (c) => { c.beep(0, 1175, 0.05, 0.1); c.arp('vibes', 0.07, [7, 14], 0.1, 0.7); c.coin(0.2, 0.08, 1); }],
  ['general', 0.9, (c) => { c.thump(0, 200, 0.35); c.arp('pizz', 0.03, [0, 7, 12], 0.065, 0.9); }],
  ['cafe', 0.9, (c) => { c.cup(0, 1700); c.arp('kalimba', 0.1, [9, 12], 0.09, 0.7); }],
  ['cafe', 1, (c) => { c.beep(0, 1480, 0.06, 0.12); c.cup(0.12, 2100, 0.25); c.coins(0.16, 2, 0.06, 0.1); c.arp('celesta', 0.18, [4, 9], 0.08, 0.5); }],
  ['cafe', 1, (c) => { c.rustle(0, 0.16, 0.14); c.arp('rhodes', 0.08, [-5, 2, 9], 0.06, 0.8); c.cup(0.3, 1500, 0.18); }],
  ['food', 1, (c) => { c.rustle(0, 0.2, 0.2, 2000); c.thump(0.02, 150, 0.3); c.arp('marimba', 0.1, [4, 7, 12], 0.07); }],
  ['food', 1.1, (c) => { c.thump(0, 120, 0.3); c.bell(0.01, 12, 0.2); c.coin(0.15, 0.08, 2); }],
  ['food', 1, (c) => { c.beep(0, 1319, 0.05, 0.11); c.beep(0.08, 1760, 0.07, 0.11); c.rustle(0.16, 0.18, 0.16, 2200); c.arp('pizz', 0.2, [0, 7], 0.08, 0.8); }],
  ['store', 0.9, (c) => { c.beep(0, 1976, 0.09, 0.14); c.printer(0.14, 0.22, 0.08); c.arp('pluck', 0.36, [7, 12], 0.07, 0.6); }],
  ['store', 1.1, (c) => { c.drawer(0, 0.4); c.bell(0.1, 16, 0.16); c.bell(0.16, 21, 0.1); }],
  ['store', 0.9, (c) => { c.click(0, 1800); c.arp('fmbell', 0.03, [12, 16, 19], 0.06, 0.4); c.rustle(0.2, 0.15, 0.1, 3500); }],
  ['garage', 1, (c) => { c.wrench(0, 6); c.thump(0.22, 110, 0.4); c.arp('marimba', 0.24, [-5, 2], 0.09, 0.8); }],
  ['garage', 1, (c) => { c.hiss(0, 0.12); c.hiss(0.17, 0.16); c.arp('pluck', 0.36, [0, 7], 0.08, 0.7); }],
  ['garage', 1, (c) => { c.keys(0); c.thump(0.05, 120, 0.35); c.arp('vibes', 0.15, [-5, 4, 7], 0.07, 0.8); }],
  ['big', 1.6, (c) => { c.drawer(0, 0.45); c.arp('vibes', 0.1, [-5, 0, 4, 7, 12], 0.055, 0.7); c.chord('rhodes', 0.32, [-12, -5, 4], 0.6); c.coins(0.3, 6, 0.3, 0.08); }],
  ['big', 1.6, (c) => { c.keys(0, 0.1); c.arp('harp', 0.08, [-12, -5, 0, 4, 9, 12], 0.04, 0.7); c.arp('glock', 0.32, [16], 0, 0.4); c.chord('marimba', 0.32, [-5, 4, 7], 0.5); }],
  ['big', 1.6, (c) => { c.printer(0, 0.2, 0.08); c.chord('rhodes', 0.2, [-7, 0, 4, 11], 0.6); c.chord('vibes', 0.38, [-12, -5, 2, 4, 7], 0.5); c.bell(0.38, 12, 0.1); }],
];

const DUR = 1.6, LEVEL = 0.065;

function render(i: number) {
  const [, dur, f] = TAKES[i], c = new Take(dur, mulberry(i, 'checkout'));
  f(c);
  const notes = c.music.evs.length ? mixdown(c.music.evs, 0, { gain: 0.5, room: 0.3, tone: 10000, pump: 0, delay: 0.11, fb: 0.2, wet: 0.8 }, dur) : null;
  const gd = 0.1 / Math.max(1e-6, loudness({ rate: RATE, ch: [c.dry.buf] })), gn = notes ? 0.13 / Math.max(1e-6, loudness(notes)) : 0;
  const out = [0, 1].map((ch) => {
    const b = new Float32Array(c.dry.buf.length), n = notes?.ch[ch];
    for (let k = 0; k < b.length; k++) b[k] = Math.tanh(c.dry.buf[k] * gd + (n?.[k] ?? 0) * gn);
    return fadeEdges(b, RATE, 0.0005, 0.2);
  });
  return normalize({ rate: RATE, ch: out }, LEVEL);
}

export function spendingOf(amount: number, reason: string, shop = ''): Spending {
  if (/\b(repair|respray|tune|nitro|frame|recovery|tires?|engine|paint)\b/i.test(reason)) return 'garage';
  if (amount >= 250) return 'big';
  switch (shop) {
    case '': return amount >= 100 ? 'store' : 'general';
    case 'coffee': case 'tea': case 'bakery': case 'dessert': case 'bar': return 'cafe';
    case 'grocery': case 'convenience': case 'pharmacy': case 'clinic': case 'books': case 'apparel': case 'sports': case 'electronics': case 'gym': case 'salon': case 'general': return amount < 4 ? 'general' : 'store';
    default: return 'food';
  }
}

export function installCheckout() {
  for (const name of ['pay', 'buy']) {
    const d = SOUNDS.get(name);
    if (!d) continue;
    const seeds = new Map(TAKES.map((_, i) => [mulberry(i * 7919 + 17, name)(), i]));
    let right: Float32Array | null = null;
    const make = (s: Synth) => {
      if (right) { s.buf.set(right); right = null; return; }
      const [l, r] = render(seeds.get(s.rng()) ?? 0).ch;
      s.buf.set(l); right = r;
    };
    Object.assign(d, { desc: name === 'pay' ? 'Paying, in takes that suit what was bought' : 'Purchase confirmed, in several takes', dur: DUR, make, rate: RATE, stereo: true, vars: TAKES.length, level: LEVEL, jitter: 0.008 });
  }
}

export function tillHead(x: Float32Array, rate: number, len = 0.8): Float32Array | null {
  const peak = peakOf(x);
  if (peak < 1e-3) return null;
  const from = x.findIndex((v) => Math.abs(v) > peak * 0.25);
  const b = x.slice(Math.max(0, from - Math.round(rate * 0.01)), from + Math.round(rate * len));
  return b.length < rate * 0.2 ? null : fadeEdges(b, rate, 0.005, 0.35);
}

const SERVES = new Set(['pay', 'buy']);

export class Checkout implements ClipSource {
  last = '';
  private m: Mixer;
  private inner: ClipSource | null;
  private rng: Rng;
  private clips: (Clip | undefined)[] = [];
  private extra: { clip: Clip; id: string; kind: Spending }[] = [];
  private kind: Spending = 'general';
  private kindAt = -Infinity;
  private recent: string[] = [];

  constructor(m: Mixer, inner: ClipSource | null, rng: Rng) {
    this.m = m; this.inner = inner; this.rng = rng;
    TAKES.forEach((_, i) => { m.job({ kind: 'sound', name: 'pay', variant: i }, (d) => { this.clips[i] = this.trim(d.pcm, i); }, false); });
    const def = SOUNDS.get('buy');
    if (def && inner?.has('buy')) {
      const add = (list: Clip[] | null) => {
        for (const [i, c] of (list ?? []).entries()) {
          if (list!.length > 2) { this.extra.push({ clip: c, id: `clip${i}`, kind: 'general' }, { clip: c, id: `clip${i}`, kind: 'store' }); continue; }
          const x = withChannel(c.buffer, 0, (s) => tillHead(s, c.buffer.sampleRate));
          if (x) this.extra.push({ clip: { buffer: m.buffer({ rate: c.buffer.sampleRate, ch: [x] }), gain: c.gain }, id: `till${i}`, kind: 'store' });
        }
      };
      const now = inner.get(def, () => add(inner.get(def)));
      if (now) add(now);
    }
  }

  private trim(p: Pcm, i: number): Clip { return { buffer: packed(this.m.ac, this.m.buffer({ rate: p.rate, ch: p.ch.map((c) => c.subarray(0, Math.round(TAKES[i][1] * p.rate))) })), gain: 1 }; }
  spent(kind: Spending) { this.kind = kind; this.kindAt = this.m.ac.currentTime; }

  has(name: string) { return SERVES.has(name) || !!this.inner?.has(name); }

  get(def: SoundDef, ready?: () => void): Clip[] | null {
    if (!SERVES.has(def.name)) return this.inner ? this.inner.get(def, ready) : [];
    const kind = this.m.ac.currentTime - this.kindAt < 1 ? this.kind : 'general';
    const all = [...this.extra.filter((e) => e.kind === kind)];
    this.clips.forEach((clip, i) => { if (clip && TAKES[i][0] === kind) all.push({ clip, id: `${kind}${i}`, kind }); });
    if (!all.length) { const i = this.clips.findIndex(Boolean); if (i < 0) return []; all.push({ clip: this.clips[i]!, id: `any${i}`, kind }); }
    let fresh = all.filter((e) => !this.recent.includes(e.id));
    if (!fresh.length) fresh = all.filter((e) => e.id !== this.recent[this.recent.length - 1]);
    if (!fresh.length) fresh = all;
    const pick = fresh[Math.floor(this.rng() * fresh.length) % fresh.length];
    this.recent.push(pick.id); if (this.recent.length > 4) this.recent.shift();
    this.last = pick.id;
    return [pick.clip];
  }
}

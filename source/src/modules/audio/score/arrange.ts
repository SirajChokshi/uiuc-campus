import { clamp, mulberry, pick, type Pcm, type Rng } from '../dsp.ts';
import { GENRES, type Groove, type Kit } from './genres.ts';
import { Track, mixdown, type Ev, type Mix } from './studio.ts';
import { deg, fold, hits, hook, line, near, palette, phrase, prog, snap, voicing, type Chord, type MNote } from './theory.ts';
import type { Drum, Voice } from './voices.ts';

type Sec = 'intro' | 'a' | 'pre' | 'b' | 'brk' | 'build' | 'out';
type Form = [Sec, number][];
const FORMS: Record<NonNullable<Groove['form']>, Form[]> = {
  song: [[['intro', 4], ['a', 8], ['pre', 4], ['b', 8], ['a', 4], ['brk', 4], ['b', 8]], [['intro', 4], ['a', 8], ['b', 8], ['a', 4], ['pre', 4], ['b', 8], ['out', 4]], [['b', 4], ['a', 8], ['b', 8], ['brk', 8], ['b', 8], ['out', 4]]],
  club: [[['intro', 4], ['a', 8], ['build', 4], ['b', 8], ['brk', 4], ['build', 4], ['b', 8]], [['intro', 4], ['a', 8], ['b', 8], ['brk', 8], ['build', 4], ['b', 8]]],
  jazz: [[['intro', 4], ['a', 8], ['a', 8], ['b', 8], ['a', 8], ['out', 4]], [['intro', 4], ['a', 8], ['b', 8], ['a', 8], ['b', 8], ['out', 4]]],
  loop: [[['intro', 4], ['a', 8], ['b', 8], ['a', 8], ['b', 8], ['out', 4]], [['intro', 4], ['b', 8], ['a', 8], ['brk', 4], ['b', 8], ['a', 4], ['out', 4]], [['intro', 2], ['a', 8], ['b', 8], ['brk', 4], ['a', 8], ['b', 8], ['out', 2]]],
};
export const BODY_BARS = 40;

export interface Song {
  title: string; g: Groove; bpm: number; key: number; scale: number[];
  form: Form; A: Chord[]; B: Chord[]; pre: Chord[]; vA: number[][]; vB: number[][]; vPre: number[][];
  chord: Voice; bass: Voice; lead: Voice; leadB: Voice; arp?: Voice; counter?: Voice;
  comp: string; compB: string; line: string; lineB: string; arpP: string;
  kit: [Drum, string][]; kitB: [Drum, string][];
  mA: MNote[]; mA2: MNote[]; mB: MNote[]; mB2: MNote[]; mSolo: MNote[];
}

const choose = (r: Rng, kit: Kit = {}): [Drum, string][] => Object.entries(kit).map(([d, p]) => [d as Drum, pick(r, p!)]);
function chain(p: Chord[], key: number, rootless: boolean, lo = 54, hi = 72) {
  let prev: number[] | null = null;
  for (let n = 0; n < 2; n++) { const out = p.map((c) => (prev = voicing(c, key, prev, lo, hi, 4, rootless))); if (n) return out; }
  return [];
}
const other = <T>(r: Rng, list: T[], not: T) => { const o = list.filter((x) => x !== not); return pick(r, o.length ? o : list); };

function grooveFor(id: string, seed: number, i: number) {
  const list = GENRES[id], n = list.length;
  const ring = [...list], q = mulberry(seed * 13, id);
  for (let j = 0; j < n; j++) { const k = j + Math.floor(q() * (n - j)); [ring[j], ring[k]] = [ring[k], ring[j]]; }
  return ring[((i % n) + n) % n];
}

export function writeSong(id: string, words: [string[], string[]], seed: number, i: number): Song {
  const g = grooveFor(id, seed, i), r = mulberry(seed * 31 + i * 7, id);
  const K = pick(r, g.keys), a = pick(r, K.a), b = K.b === K.a && K.b.length > 1 ? other(r, K.b, a) : pick(r, K.b);
  const A = prog(a), B = prog(b), key = 43 + Math.floor(r() * 11);
  const minor = K.scale[2] === 3;
  const pre = prog(minor ? pick(r, ['8 8 10 10', '5m 5m 7 7', '8 10 8 10']) : pick(r, ['5 5 7 7', '2m 4m 5 7', '9m 5 2m 7']));
  if (K.scale[6] === 10 && !minor) for (const c of pre) if (c.root === 4) Object.assign(c, { root: 10, tones: [0, 4, 7] });
  const lead = pick(r, g.lead), feel = pick(r, g.feel), feelB = g.feel.find((f) => f !== feel) ?? feel;
  const start = 2 + Math.floor(r() * 3);
  const comp = pick(r, g.comp.length ? g.comp : ['']), ln = pick(r, g.line.length ? g.line : ['']);
  const rl = !!g.rootless;
  return {
    g, title: `${pick(r, words[0])} ${pick(r, words[1])}`, bpm: Math.round(g.bpm[0] + r() * (g.bpm[1] - g.bpm[0])), key, scale: K.scale,
    form: pick(r, FORMS[g.form ?? 'song']), A, B, pre, vA: chain(A, key, rl), vB: chain(B, key, rl), vPre: chain(pre, key, rl),
    chord: pick(r, g.chords), bass: pick(r, g.bass), lead, leadB: g.leadB ? other(r, g.leadB, lead) : lead,
    arp: g.arp && pick(r, g.arp.v), counter: g.counter && (r() < 0.7 || g.form === 'club') ? pick(r, g.counter) : undefined,
    comp, compB: g.compB ? pick(r, g.compB) : comp, line: ln, lineB: g.lineB ? pick(r, g.lineB) : ln, arpP: g.arp ? pick(r, g.arp.p) : '',
    kit: choose(r, g.kit), kitB: choose(r, g.kitB),
    mA: g.hooky ? hook(r, feel, start) : phrase(r, feel, start), mA2: phrase(r, feel, start, true),
    mB: g.hooky && r() < 0.6 ? hook(r, feelB === 'long' ? 'mid' : feelB, start + 3) : phrase(r, feelB, start + 2), mB2: phrase(r, feelB, start + 2, true),
    mSolo: phrase(r, g.form === 'jazz' ? 'swing' : feelB === 'sparse' ? 'mid' : feelB, start + 1),
  };
}

const VEL: Record<string, number> = { X: 1, x: 0.82, o: 0.6, g: 0.36 };
const PAN: Partial<Record<Drum, number>> = { hat: 0.45, hatsoft: 0.45, open: 0.45, pedal: 0.38, shaker: -0.6, tamb: -0.52, ride: -0.52, crash: 0.45, conga: 0.6, congalo: 0.3, cowbell: -0.3, tomhi: 0.52, tomlo: -0.52, rim: -0.22, clap: 0.08 };
const SUSTAINED = new Set<Voice>(['strings', 'pad', 'glasspad', 'darkpad', 'choir', 'organ', 'accordion', 'supersaw', 'fiddle', 'brass', 'horn', 'flute', 'sax', 'muted', 'lead', 'square', 'whistle', 'leadgtr']);
const HANDS_OFF = new Set(['garage', 'indie']);
const REGISTER: Partial<Record<Voice, [number, number]>> = { sax: [60, 72], jazzgtr: [60, 72], muted: [62, 74], brass: [62, 74], leadgtr: [62, 74], organ: [62, 74], celesta: [72, 84], flute: [72, 84], clean: [62, 74] };
const CYMBAL = /^(hat|open|ride|shaker|tamb|pedal)/;

function bassNote(c: string, ch: Chord, next: Chord, key: number, root: number) {
  const iv = { '0': 0, '3': ch.tones[1], '5': ch.tones.includes(6) ? 6 : 7, '7': ch.tones.find((t) => t === 10 || t === 11 || t === 9) ?? 10, '8': 12 }[c];
  if (c === 'a') { const t = near(key + next.root, root + 2); return t === root ? root + 7 : t - 1 === root ? t + 1 : t > root ? t - 1 : t + 1 === root ? t - 1 : t + 1; }
  if (iv === undefined) return root;
  return iv === 7 && root + 7 > 50 ? root - 5 : root + iv;
}

export function arrange(s: Song, index: number, seed: number): { evs: Ev[]; length: number; sec: Sec | 'gap'; tone: number } {
  const g = s.g, step = 15 / s.bpm, L = step * 16, t = new Track();
  if (index >= BODY_BARS) return { evs: [], length: L, sec: 'gap', tone: g.mix.tone };
  let b = index, at = 0;
  while (b >= s.form[at][1]) b -= s.form[at++][1];
  const [sec, len] = s.form[at], nextSec = s.form[at + 1]?.[0], nth = s.form.slice(0, at).filter((f) => f[0] === sec).length;
  const r = mulberry(seed + index * 101 + s.bpm, g.name);
  const jazz = g.form === 'jazz', club = g.form === 'club', last = b === len - 1, final = index === BODY_BARS - 1;
  const sw = g.swing ?? 0;
  const T = (i: number) => {
    if (!g.swing8) return (i + (i % 2 ? sw : 0)) * step;
    const q = i % 4;
    return (i + (q < 2 ? (q / 2) * sw : (1 - (q - 2) / 2) * sw)) * step;
  };
  const P = sec === 'b' ? s.B : sec === 'pre' ? s.pre : s.A, V = sec === 'b' ? s.vB : sec === 'pre' ? s.vPre : s.vA;
  const hold = sec === 'pre' ? 1 : g.hold ?? 1, ci = Math.floor(b / hold) % P.length, fresh = b % hold === 0;
  const c = final ? prog(s.scale[2] === 3 ? (jazz || g.rootless ? '0m9' : '0m') : jazz || g.rootless ? '0M9' : '0add9')[0] : P[ci];
  const v = final ? voicing(c, s.key, V[ci], 54, 72, 4) : V[ci];
  let nc = P[(ci + 1) % P.length];
  if (last && nextSec) nc = (nextSec === 'b' ? s.B : nextSec === 'pre' ? s.pre : s.A)[0];
  const root = fold(s.key + c.root, s.bass === 'b808' ? 31 : 33);
  const energy = sec === 'b' ? 1 : sec === 'a' ? 0.88 : sec === 'pre' || sec === 'build' ? 0.8 + (0.2 * b) / len : sec === 'out' ? 0.9 - (0.3 * b) / len : 0.78;
  const verb = g.mix.verb ?? 0.2;
  const human = (x = 0.006) => x * r();
  const hum = (x: number) => x * (0.92 + r() * 0.12);

  if (final) {
    t.ch({ verb: verb * 1.8 });
    if (g.how === 'power') { t.note('crunch', fold(s.key + c.root, 40), 0, L, 0.6, -0.5); t.note('crunch', fold(s.key + c.root, 40), 0.012, L, 0.6, 0.5); }
    else v.forEach((m, i) => t.note(s.chord === 'stab' ? 'supersaw' : s.chord, m, i * 0.04, L, 0.4, (i - 1.5) * 0.3));
    if (g.pad) for (const m of v) t.note(g.pad, m + 12, 0, L * 0.8, 0.2);
    t.ch({ verb: 0 }); t.note(s.bass, root, 0, L * 0.9, 0.9);
    const kk = s.kit.find(([d]) => d.startsWith('kick')); if (kk && g.fill !== 'soft') { t.hit(kk[0], 0, 0.9); t.ch({ verb: 0.3 }); t.hit(jazz ? 'ride' : 'crash', 0, 0.8); }
    return { evs: t.evs, length: L * 1.5, sec, tone: g.mix.tone };
  }

  if (g.pad && (!g.padB || sec === 'b' || sec === 'brk' || sec === 'build')) {
    t.ch({ verb: 0.35, pump: true, wide: 14 });
    const pv = (sec === 'b' ? 0.3 : 0.27) * (g.pad === 'organ' ? 0.7 : 1);
    if (fresh || b === 0) v.forEach((m, i) => t.note(g.pad!, m, 0, Math.min(3.6, L * (hold - (b % hold))) * 0.95, pv, (i / (v.length - 1) - 0.5) * 1.7));
  }

  const cv = (g.chordVel ?? 0.62) * 0.72 * (0.75 + energy * 0.25), each = cv / Math.sqrt(v.length / 2.2);
  let comp = sec === 'b' ? s.compB : s.comp;
  const introBare = sec === 'intro' && b < len / 2;
  if (sec === 'brk' && comp) comp = g.how === 'pick' ? comp : g.how === 'power' ? 'x...............' : 'x.......x.......';
  if (sec === 'build') comp = b < len / 2 ? 'x...x...x...x...' : last ? 'x.x.x.x.xxxx....' : 'x.x.x.x.x.x.x.x.';
  if (sec === 'pre') comp = g.how === 'pick' ? comp : g.how === 'power' ? 'x.......x.......' : b % 2 ? g.compB?.[0] ?? 'x...x...x...x...' : 'x.......x.......';
  if (club && sec === 'intro' && !g.pad && b < 2) comp = '';
  if (club && sec === 'intro' && g.pad && !g.padB) comp = '';
  t.ch({ verb, pump: true, echo: s.chord === 'stab' ? 0.5 : 0.1, wide: g.how === 'power' ? 0 : 9 });
  const gapLen = (l: number) => Math.min(l, g.gate ?? 16) * step;
  switch (g.how ?? 'block') {
    case 'block':
      hits(comp, (i, l) => {
        const dur = SUSTAINED.has(s.chord) && l === 16 ? Math.min(3.6, L * (hold - (b % hold))) * 0.95 : sec === 'build' ? step * 1.2 : gapLen(l) * 0.95;
        if (!fresh && l === 16 && b > 0) return;
        v.forEach((m, n) => t.note(s.chord, m, T(i) + n * (g.strum ?? 0.003) + human(), dur, hum(each * (i % 4 ? 0.88 : 1)), (n / (v.length - 1) - 0.6) * 1.1));
      });
      break;
    case 'strum': {
      const low = fold(s.key + c.root, 40 + (s.chord === 'guitar' ? 0 : 5)), shape = s.chord === 'guitar' ? [low, low + 7, ...v.slice(0, 4)] : v;
      hits(comp, (i, l) => {
        const up = i % 4 !== 0 && (i % 2 === 1 || i % 4 === 2), notes = up ? shape.slice(-3).reverse() : shape;
        notes.forEach((m, n) => t.note(s.chord, m, T(i) + n * (g.strum ?? 0.01) * (up ? 0.7 : 1) + human(0.004), Math.max(gapLen(l), step) * (g.gate ? 1 : 1.3), hum((up ? 0.7 : 1) * cv / Math.sqrt(shape.length / 2.5)), -0.6 + (n / shape.length) * 0.6));
      });
      if (sec === 'b' && s.chord === 'guitar') { t.ch({ verb, cents: 8 }); hits('x.......x.x.....', (i, l) => v.forEach((m, n) => t.note('guitar', m + 12, T(i) + 0.015 + n * 0.01, l * step, 0.2, 0.7))); }
      break;
    }
    case 'pick': {
      const low = fold(s.key + c.root, 40), shape = [low, low + 7, ...v.slice(-3)];
      hits(comp, (i, _l, ch) => t.note(s.chord, shape[Number(ch)], T(i) + human(0.01), 1.6, hum(ch === '0' ? 0.6 : 0.45) * energy * 1.1, (Number(ch) - 2) * 0.25));
      break;
    }
    case 'power': {
      const pr = fold(s.key + c.root, 40);
      if (introBare) hits('x.......x.......', (i, l) => t.note('clean', pr + 12 + (i ? 7 : 0), T(i), l * step, 0.6, 0.2));
      else hits(comp, (i, l, ch) => {
        const d: Voice = ch === 'c' ? 'chug' : 'crunch', vel = (ch === 'c' ? 0.6 : 0.55) * (i % 4 ? 0.85 : 1) * energy;
        t.ch({ verb }); t.note(d, pr, T(i), l * step * 0.92, vel * 0.85, -0.8);
        t.ch({ verb, cents: 11 }); t.note(d, pr, T(i) + 0.013, l * step * 0.92, vel * (sec === 'b' || sec === 'pre' ? 0.85 : 0.6), 0.8);
      });
      break;
    }
  }
  if (g.stabs && sec === 'b') {
    t.ch({ verb: 0.25, pan: 0.4 });
    if (g.stabs === 'crunch') for (const side of [-0.8, 0.8]) t.ch({ verb: 0.2, cents: side * 12 }).note('crunch', fold(s.key + c.root, 40), side > 0 ? 0.012 : 0, L * 0.9, 0.38, side);
    else if (b % 2 === 1) hits(b % 4 === 3 ? '......x.x.x.....' : '......x...x.....', (i, l) => v.slice(-3).forEach((m) => t.note('brass', m, T(i), Math.min(l, 3) * step * 0.8, 0.28)));
  }

  if (s.arp && g.arp && !(sec === 'build' && last) && !(!club && (g.arp.vel ?? 0.4) <= 0.35 && sec === 'intro')) {
    t.ch({ verb: 0.25, echo: (g.mix.echo ?? 0) * 1.2, pump: true, pan: 0.6 });
    const notes = [v[0], v[1], v[2], v[0] + 12, v[1] + 12];
    const pat = sec === 'intro' || sec === 'brk' ? s.arpP.replace(/./g, (ch, i: number) => (i % 2 && s.arpP[i - 1] !== '.' ? '.' : ch)) : s.arpP;
    hits(pat, (i, l, ch) => t.note(s.arp!, notes[Number(ch)], T(i), Math.min(l, 4) * step, (g.arp!.vel ?? 0.4) * 0.75 * (i % 4 ? 0.8 : 1) * energy * 1.1));
  }

  const bassOn = sec === 'intro' ? jazz || (!club && last) : sec === 'brk' ? !club && (g.form !== 'loop' || last) : sec !== 'build';
  if (bassOn && !(last && nextSec === 'b' && club)) {
    t.ch({ verb: 0, pump: !club });
    const bv = (g.bassVel ?? 0.95) * (s.bass === 'bass' || s.bass === 'synthbass' || g.walk ? 0.72 : 0.9);
    if (g.walk) {
      const tgt = near(s.key + nc.root, root), app = tgt + (tgt > root ? -1 : 1), third = root + c.tones[1], fifth = root + c.tones[2];
      const scale = palette(s.scale, c).map((p) => fold(s.key + p, root)).sort((x, y) => x - y);
      const opt = r(), two = g.walk === 'two' || (sec === 'intro' && s.key % 2 === 0);
      const walk = two ? null : [root, opt < 0.4 ? third : opt < 0.75 ? scale[1] : fifth, opt < 0.4 ? fifth : opt < 0.75 ? third : fifth + (app > fifth ? 2 : -2), app];
      if (walk) walk.forEach((m, i) => t.note(s.bass, m < 31 ? m + 12 : m, T(i * 4) + human(0.005), step * 3.7, hum(bv) * (i % 2 ? 1 : 0.92)));
      else { t.note(s.bass, root, 0, step * 7.5, bv); t.note(s.bass, r() < 0.6 ? (fifth > 49 ? fifth - 12 : fifth) : app, T(8), step * 7.5, bv * 0.9); }
    } else {
      let ln = sec === 'b' ? s.lineB : s.line;
      if (sec === 'brk' || sec === 'pre' && b < 2) ln = '0...............';
      else if (sec === 'pre') ln = '0...0...0...0...';
      else if (last && !ln.includes('a') && s.bass !== 'b808' && (g.bassGate ?? 8) >= 3 && g.fill !== 'build') ln = `${ln.slice(0, 14)}a.`;
      hits(ln, (i, l, ch) => t.note(s.bass, bassNote(ch, c, nc, s.key, root), T(i), (Math.min(l, g.bassGate ?? 16) - 0.15) * step, hum(bv) * (i === 0 ? 1.05 : 0.95)));
    }
  }

  const drumsOn = sec !== 'brk' && !(sec === 'intro' && (b < Math.ceil(len / 2) && !club));
  if (drumsOn) {
    t.ch({ verb: verb * 0.5 });
    const filling = last && nextSec !== undefined && nextSec !== 'out' && sec !== 'build', half = !filling && b % 4 === 3 && !club;
    const fStart = g.fill === 'soft' ? 14 : g.fill === 'build' ? 12 : nextSec === 'b' ? (g.fill === 'kit' ? 8 + (s.key % 2) * 2 : 12) : 12;
    const cut = filling ? fStart : 16;
    const extra = sec === 'b' ? s.kitB : [];
    const kit = [...s.kit.filter(([d]) => !extra.some(([e]) => e === d) && !(HANDS_OFF.has(g.name) && extra.length && d === 'hat')), ...extra];
    if (sec === 'build') {
      t.ch({ verb: 0.3 });
      const rate = b === len - 1 ? 1 : b >= len - 2 ? 2 : 4;
      for (let i = 0; i < (last ? 12 : 16); i += rate) t.hit(b === 0 ? 'clap' : 'snare', T(i), 0.35 + 0.5 * ((b + i / 16) / len));
      if (b < len - 2) for (let i = 0; i < 16; i += 4) t.hit('kick', T(i), 0.7);
      if (last) t.into('riser', 2, L, 0.9);
    } else {
      for (const [d, p] of kit) {
        if (sec === 'intro' && club && b < 2 && !d.startsWith('kick') && !CYMBAL.test(d)) continue;
        if (sec === 'out' && b >= len / 2 && !d.startsWith('kick') && !CYMBAL.test(d)) continue;
        if (sec === 'pre' && CYMBAL.test(d) && d !== 'shaker') continue;
        let pat = p;
        if (d.startsWith('kick') && b % 2 === 1 && !club && !jazz && g.fill !== 'soft' && p[14] === '.' && p[15] === '.' && r() < 0.6) pat = `${p.slice(0, 14)}o.`;
        for (let i = 0; i < 16; i++) {
          if (pat[i] === '.' || (i >= cut && !d.startsWith('kick'))) continue;
          t.hit(d, T(i) + (club ? 0 : human(0.004)), hum(VEL[pat[i]] ?? 0.8) * (0.8 + energy * 0.2) * (CYMBAL.test(d) ? 0.8 : 1), PAN[d] ?? 0);
        }
      }
      if (sec === 'pre') for (let i = 0; i < cut; i += 4) t.hit(g.fill === 'kit' ? 'tomlo' : 'snaresoft', T(i), 0.45 + (0.3 * b) / len, -0.2);
      if (g.rolls) {
        const where = pick(r, [-1, 4, 6, 12, 14]);
        if (where >= 0 && where < cut) { const div = pick(r, [3, 4, 6]); for (let j = 1; j < div; j++) t.hit('hat', where * step + (j * step * 2) / div, 0.35 + (0.3 * j) / div, 0.3); }
      }
      if (half && !jazz) {
        const d: Drum = g.fill === 'soft' ? 'shaker' : g.fill === 'hand' ? 'brush' : g.fill === 'roll' ? 'clap' : g.fill === 'build' ? 'clap' : 'snare';
        if (g.fill !== 'soft') { t.hit(d, T(14), 0.4); t.hit(d, T(15), 0.55, 0.1); }
      }
      if (half && jazz) t.hit('snaresoft', T(14), 0.6);
      if (filling) {
        const run = (ds: Drum[]) => { for (let i = cut; i < 16; i++) t.hit(ds[i - cut], T(i), 0.55 + (0.4 * (i - cut)) / (16 - cut), PAN[ds[i - cut]] ?? 0); };
        switch (g.fill) {
          case 'kit': if (jazz) { t.hit('snaresoft', T(12), 0.6); t.hit('tommid', T(14), 0.6); t.hit('tomlo', T(15), 0.5); } else run((['snare', 'snare', 'tomhi', 'tomhi', 'tommid', 'tommid', 'tomlo', 'tomlo'] as Drum[]).slice(8 - (16 - cut))); break;
          case 'snare': case 'build': run(['snare', 'clap', 'snare', 'clap']); break;
          case 'roll': run(['snaretrap', 'hat', 'snaretrap', 'snaretrap']); break;
          case 'hand': run(['conga', 'conga', 'congalo', 'tomlo']); break;
          case 'soft': run(['rim', 'rim']); break;
          default: { const never: never = g.fill; throw new Error(never); }
        }
        if (club && nextSec === 'b') t.into('riser', 2, L, 0.8);
      }
    }
  }
  if (b === 0 && at > 0 && (sec === 'b' || sec === 'brk' || (sec === 'a' && nth > 0 && club)) && g.fill !== 'soft') {
    t.ch({ verb: 0.3 });
    if (sec === 'brk') t.hit(club ? 'downer' : 'crash', 0, club ? 0.8 : 0.4, 0.2);
    else { t.hit('crash', 0, jazz || g.fill === 'hand' ? 0.45 : 0.8, 0.3); if (club) t.hit('impact', 0, 0.45); }
  }
  if (g.crackle) { t.ch({ verb: 0 }); t.hit('crackle', 0, 0.8, b % 2 ? 0.3 : -0.3); }

  if (s.counter && (sec === 'b' || (sec === 'a' && b >= 4))) {
    t.ch({ verb: 0.4, pan: -0.6, pump: true });
    const top = near(s.key + c.root + (b % 2 ? c.tones[1] : c.tones[2]), s.counter === 'glock' || s.counter === 'celesta' ? 86 : 74);
    if (SUSTAINED.has(s.counter)) { if (fresh) t.note(s.counter, top, 0, Math.min(2.4, L * hold * 0.9), 0.28); }
    else for (const [i, o] of [[6, 0], [10, 1], [14, 2]] as const) if (b % 2) t.note(s.counter, fold(s.key + c.root + c.tones[(o + 1) % 3], top - 5), T(i), step * 2, 0.4);
  }

  let ph: MNote[] | null = null, inst = s.lead, lv = (g.leadVel ?? 0.62) * 1.3, pb = b % 4;
  const second = b >= 4;
  if (sec === 'a') {
    if (club && g.arp && !second && nth === 0) ph = null;
    else if (jazz && nth % 2 === 1) { ph = second ? s.mB2 : s.mSolo; inst = s.leadB; }
    else if (g.hooky) ph = nth && second ? s.mA2 : s.mA;
    else if (nth && second) { ph = s.mSolo; inst = s.leadB; }
    else ph = second ? s.mA2 : s.mA;
  } else if (sec === 'b') { ph = second && (!g.hooky || nth) ? s.mB2 : s.mB; inst = jazz ? s.lead : s.leadB; lv *= 1.1; }
  else if (sec === 'brk' && (club || b < 2)) { ph = club ? s.mA : s.mB; inst = club ? s.lead : s.leadB; lv *= 0.85; }
  else if (sec === 'out' && b < 2) { ph = s.mB; lv *= 0.75; }
  else if (sec === 'intro' && g.hooky && !club && b >= len - 2) { ph = s.mA; lv *= 0.7; pb = b % 2; }
  if (ph) {
        const reg = g.range ?? REGISTER[inst] ?? [66, 78];
    t.ch({ verb: verb * 1.4, echo: g.mix.echo ?? 0.1, pan: 0.1 });
    const notes = line(ph, pb, s.scale, c, s.key, reg[0], reg[1]);
    const lay = g.lay ?? 0.004;
    for (const n of notes) {
      const dur = n.len * step * (SUSTAINED.has(inst) ? 0.95 : 1.1), time = T(n.step) + (club ? 0 : lay * r());
      t.note(inst, n.midi, time, dur, hum(lv * n.vel) * (SUSTAINED.has(inst) ? 1 : inst === 'piano' ? 1.1 : 1.45));
      if (sec === 'b' && g.double && nth > 0) {
        const set = palette(s.scale, c), d3 = deg(set, snap(set, n.d - 2, c, s.key), s.key);
        let h3 = d3; while (h3 < n.midi - 9) h3 += 12; while (h3 > n.midi) h3 -= 12;
        if (h3 !== n.midi && n.len >= 3) t.note(inst, h3, time + 0.008, dur, lv * 0.45, -0.35);
      }
    }
  }

  let tone = g.mix.tone;
  if (club && sec === 'brk') tone = Math.min(tone, 3000 + b * 300);
  if (club && sec === 'intro') tone = 1800 + b * 1800;
  return { evs: t.evs, length: L, sec, tone: clamp(tone, 800, 11000) };
}

export function renderSongBar(s: Song, index: number, seed: number): { pcm: Pcm; length: number } {
  const a = arrange(s, index, seed), m = s.g.mix;
  if (!a.evs.length) return { pcm: { rate: 24000, ch: [new Float32Array(240), new Float32Array(240)] }, length: a.length };
  const mix: Mix = { gain: m.gain, room: m.room, tone: a.tone, pump: m.pump ?? 0, delay: (15 / s.bpm) * 3, fb: m.fb ?? 0.32, wow: m.wow };
  return { pcm: mixdown(a.evs, a.length, mix, 3), length: a.length };
}

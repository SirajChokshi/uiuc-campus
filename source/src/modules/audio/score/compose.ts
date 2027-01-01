
import { clamp, mulberry, pick, type Pcm, type Rng } from '../dsp.ts';
import type { Mood } from './director.ts';
import { Track, mixdown, type Ev, type Mix } from './studio.ts';
import { DORIAN, MAJOR, MINOR, MIXO, PHRYG, fold, hits, hook, line, near, phrase, prog, voicing, type Chord, type MNote } from './theory.ts';
import type { Drum, Voice } from './voices.ts';

export type ScoreMood = Exclude<Mood, 'silent'>;
export interface ScoreReq {
  mood: ScoreMood;
  tier: number;
  prev: number;
  bar: number;
  variant: number;
  night: boolean;
  lite?: boolean;
}

export const tierOf = (v: number) => (v < 0.27 ? 0 : v < 0.42 ? 1 : v < 0.6 ? 2 : v < 0.78 ? 3 : 4);
export const BPM: Record<ScoreMood, number> = { explore: 72, quest: 96, drive: 128, chase: 138 };
export const barSeconds = (m: ScoreMood) => 240 / BPM[m];

const D = 50;
const velOf = (c: string) => (c === 'X' ? 1 : c === 'x' ? 0.8 : c === 'o' ? 0.6 : 0.35);

interface Kit { t: Track; req: ScoreReq; r: Rng; step: number; L: number; tier: number; b: number; T: (i: number) => number; enter: boolean; rise: boolean; end: boolean }

function drums(k: Kit, d: Drum, p: string, g = 1, pan?: number, until = 16) {
  for (let i = 0; i < until; i++) if (p[i] && p[i] !== '.') k.t.hit(d, k.T(i), velOf(p[i]) * g * (0.92 + k.r() * 0.16), pan);
}
function chords(k: Kit, v: Voice, notes: readonly number[], at: number, dur: number, vel: number, strum = 0, spread = 0.5) {
  const each = vel / Math.sqrt(notes.length / 2.5);
  notes.forEach((m, i) => k.t.note(v, m, at + i * strum, dur, each, ((i / Math.max(1, notes.length - 1)) - 0.5) * 2 * spread));
}
function ostinato(k: Kit, v: Voice, p: string, notes: readonly number[], vel: number, gate = 1, until = 16) {
  hits(p.slice(0, until).padEnd(16, '.'), (i, l, c) => {
    const n = '0123456789'.indexOf(c);
    if (n >= 0) k.t.note(v, notes[n % notes.length] + 12 * Math.floor(n / notes.length), k.T(i), Math.min(l, 4) * k.step * gate, vel * (i % 4 === 0 ? 1 : 0.78));
  });
}
function sing(k: Kit, v: Voice, ph: MNote[], key: number[], chordAt: (step: number) => Chord, base: number, lo: number, hi: number, vel: number, shift = 0, gate = 0.95) {
  const bar = k.b % 4;
  const seen = new Set<Chord>();
  for (const s of [0, 8]) {
    const c = chordAt(s);
    if (seen.has(c)) continue; seen.add(c);
    for (const n of line(ph, bar, key, c, base, lo, hi)) if (chordAt(n.step) === c) k.t.note(v, n.midi + shift, k.T(n.step), n.len * k.step * gate, vel * n.vel);
  }
}

interface Theme { progs: Chord[][]; scale: number[]; a: MNote[]; b: MNote[]; c: MNote[]; lead: Voice; alt: Voice; ost: string; groove: number }
const themes = new Map<string, Theme>();

const CHASE_P = ['0m 0m 1 0m 0m 0m 8 7', '0m 8 0m 10 0m 8 1 7', '0m 0m 5m 5m 8 8 7 7', '0m 3 1 0m 0m 8 7 7'];
const DRIVE_P = ['0m 8 3 10', '0m 10 8 10', '8 10 0m 0m', '5 7 9m 0', '0 7 9m 5', '0m 3 10 5'];
const DRIVE_P2 = ['8 10 7m 0m', '5m 8 3 10', '3 10 0m 8', '5 4m 2m 7', '9m 5 0 7', '8 10 0m 7m'];
const QUEST_P = ['0add9 10add9 5add9 0add9', '9m7 5add9 0add9 7sus', '0add9 4m7 5add9 5m', '0 9m 5 7'];
const DAY_P = ['5M9 0add9 7add9 9m7', '0add9 4m7 5M9 5m6', '0M9 9m9 5M9 7sus', '9m9 5M9 0add9 7add9'];
const NIGHT_P = ['9m9 5M9 0M9 7add9', '0madd9 3M9 8M9 10add9', '0m9 5:9 0m9 8M9', '0madd9 8M9 3add9 7m7'];

function theme(req: ScoreReq): Theme {
  const key = `${req.mood}${req.variant}${req.mood === 'explore' && req.night}`, got = themes.get(key);
  if (got) return got;
  const r = mulberry(req.variant, req.mood), i = Math.floor(r() * 997);
  let th: Theme;
  switch (req.mood) {
    case 'chase': th = { progs: [prog(CHASE_P[i % 4])], scale: i % 4 === 1 || i % 4 === 2 ? MINOR : PHRYG, a: hook(r, 'sync', 2), b: phrase(r, 'long', 4), c: hook(r, 'mid', 0), lead: pick<Voice>(r, ['horn', 'brass']), alt: 'strings', ost: pick(r, ['0010020000100210', '0.010.010.010.02', '0010020000100302']), groove: i % 3 }; break;
    case 'drive': {
      const n = i % DRIVE_P.length, minor = n < 3 || n === 5;
      th = { progs: [prog(DRIVE_P[n]), prog(DRIVE_P2[n])], scale: minor ? MINOR : MAJOR, a: hook(r, pick(r, ['sync', 'mid'] as const), 3), b: phrase(r, pick(r, ['mid', 'sparse'] as const), 5), c: phrase(r, 'busy', 2), lead: pick<Voice>(r, n === 3 || n === 4 ? ['brass', 'lead'] : ['lead', 'leadgtr', 'square']), alt: minor ? 'chug' : 'supersaw', ost: pick(r, ['0123012301230321', '0213021302130312', '0.120.120.120.23', '0102010301020302']), groove: i % 3 }; break;
    }
    case 'quest': th = { progs: [prog(QUEST_P[i % 4])], scale: i % 4 === 0 ? MIXO : MAJOR, a: phrase(r, 'sparse', 3), b: phrase(r, 'mid', 4, true), c: hook(r, 'sparse', 2), lead: pick<Voice>(r, ['guitar', 'fiddle', 'piano', 'whistle']), alt: (['pizz', 'marimba', 'harp', 'kalimba'] as Voice[])[(i >> 2) % 4], ost: pick(r, ['0.2.1.3.0.2.1.4.', '0.12..3.0.12..4.', '0..2..1...3...2.', '0.1.2.3.4.3.2.1.']), groove: i % 2 }; break;
    case 'explore': {
      const n = i % 4, minor = req.night && n > 0;
      th = { progs: [prog((req.night ? NIGHT_P : DAY_P)[n])], scale: minor ? (n === 2 ? DORIAN : MINOR) : MAJOR, a: phrase(r, 'sparse', 4), b: phrase(r, 'sparse', 5, true), c: phrase(r, 'long', 3),
        lead: req.night ? pick<Voice>(r, ['felt', 'rhodes', 'vibes', 'felt']) : pick<Voice>(r, ['piano', 'nylon', 'harp', 'piano']),
        alt: req.night ? pick<Voice>(r, ['celesta', 'strings', 'muted']) : pick<Voice>(r, ['flute', 'strings', 'horn', 'celesta']),
        ost: pick(r, ['0...1...2...3...', '0.....1...2.....', '0..1..2.....3...', '0.....2.1.....3.']), groove: i % 2 }; break;
    }
    default: { const never: never = req.mood; throw new Error(`mood ${never}`); }
  }
  if (themes.size > 12) themes.clear();
  themes.set(key, th);
  return th;
}

function chase(k: Kit, th: Theme) {
  const { t, tier, b, L, step } = k, P = th.progs[0], c = P[b % P.length];
  const root = fold(D + c.root, 36), low = fold(D + c.root, 45);
  const iv = c.tones[1] === 4 ? 4 : 3;
  const v = voicing(c, D, null, 55, 70, 3);
  const tense = [low, low + 7, low + 12, low + 12 + iv];

  t.ch({ verb: 0.3, wide: 12 });
  t.note('darkpad', tier >= 2 ? low : root, 0, L * 0.85, 0.5);
  if (tier <= 2) t.note('strings', 86, 0, L * 0.85, tier === 0 ? 0.16 : 0.2, 0.4);

  t.ch({ verb: 0.05 });
  if (tier === 0) { t.note('sub', root, 0, step * 6, 0.7); t.note('upright', root, k.T(10), step * 3, 0.6); }
  else if (tier === 1) ostinato(k, 'synthbass', '0..0..0...0..0..', [root], 0.75, 1.5);
  else ostinato(k, 'synthbass', th.groove === 1 ? '00.000.000.000.1' : '0.000.000.0000.1', [root, root + 12], 0.55 + tier * 0.03, 1.6);
  if (tier === 4) t.note('reese', root, 0, L * 0.9, 0.35);

  if (tier >= 1) {
    t.ch({ verb: 0.25, pan: -0.45 });
    const pat = tier === 1 ? th.ost.replace(/./g, (ch, i: number) => (i % 2 ? '.' : ch)) : th.ost;
    ostinato(k, 'stacc', pat, tense, 0.4 + tier * 0.03);
    if (tier >= 3 && !k.req.lite) { t.ch({ verb: 0.25, pan: 0.4 }); ostinato(k, 'stacc', '2.3.2.1.2.3.2.1.', [low + 12, low + 19, low + 24, low + 24 + iv], 0.32); }
  } else if (b % 2) { t.ch({ verb: 0.4, pan: -0.45 }); t.note('pizz', low + 12, k.T(6), 0.3, 0.6); t.note('pizz', low + 12 + iv, k.T(12), 0.3, 0.5); }

  t.ch({ verb: 0.08 });
  drums(k, 'tick', tier >= 3 ? 'xgogxgogxgogxgog' : 'x.o.x.o.x.o.x.o.', 0.8, 0.35);
  const cut = k.end && tier >= 2 ? 12 : 16;
  if (tier === 0) drums(k, 'heart', 'x..o............', 0.8);
  else if (tier === 1) { t.ch({ verb: 0.25 }); drums(k, 'taiko', 'x.....o.........', 0.75); drums(k, 'taikohi', '..........o.g.o.', 0.6, -0.3); }
  else {
    t.ch({ verb: 0.06 });
    drums(k, 'kick', ['x.....x.x.......', 'x.....x...x.....', 'x..x..x...x..x..'][th.groove], 0.8, 0, cut);
    drums(k, 'snare', tier >= 3 ? '....X.......X..g' : '....x.......x...', 0.8, 0, cut);
    if (tier >= 3) drums(k, 'hat', 'x.xgx.xgx.xgx.xg', 0.9, -0.3, cut);
    t.ch({ verb: 0.3 });
    drums(k, 'taiko', 'x.......o.x.....', 0.7, 0.15, cut);
    drums(k, 'taikohi', '..o..o.......o.o', 0.6, -0.35, cut);
    if (tier >= 4) drums(k, 'anvil', '...o......o.....', 0.5, 0.45, cut);
    if (k.end) for (let i = 12; i < 16; i++) t.hit((['snare', 'taikohi', 'tommid', 'tomlo'] as Drum[])[i - 12], k.T(i), 0.6 + (i - 12) * 0.1, (i - 13.5) * 0.2);
  }
  if (k.enter || k.rise) { t.ch({ verb: 0.3 }); t.hit(tier >= 2 ? 'impact' : 'taiko', 0, k.enter ? 0.8 : 0.65); }
  if (k.end && tier >= 2 && b % 8 === 7) { t.ch({ verb: 0.2 }); t.into('risershort', 1, L, 0.8); }
  if (tier >= 3 && b % 8 === 0) t.hit('crash', 0, 0.8, 0.3);

  if (tier >= 2) {
    t.ch({ verb: 0.35, wide: 12 });
    if (b % 4 === 0 || k.rise) t.note('braam', root < 40 ? root + 12 : root, 0, L * 0.8, 0.8 + (tier - 2) * 0.1);
    chords(k, 'strings', v, 0, L * 0.9, 0.3 + tier * 0.06);
  }
  if (tier >= 3) {
    t.ch({ verb: 0.3, pan: 0.15 });
    if (b % 2 === 1) hits('x..x..x.........', (i, l) => chords(k, 'brass', v.map((m) => m - 12), k.T(i), Math.min(l, 2) * step * 0.8, 0.3, 0, 0.5));
    const sec = Math.floor(b / 8) % 2;
    if (tier === 4 || b % 8 < 4) sing(k, sec ? th.lead : 'horn', sec ? th.a : th.b, th.scale, () => c, D, 50, 64, 1.2);
    if (tier === 4 && b % 16 >= 8) { t.ch({ verb: 0.4, pan: -0.2 }); sing(k, 'strings', th.c, th.scale, () => c, D + 24, 72, 84, 0.7); }
  }
}

function drive(k: Kit, th: Theme) {
  const { t, tier, b, L, step } = k;
  const sec = Math.floor(b / 16) % 4;
  const brk = sec === 2 && b % 16 < 8 && tier >= 1;
  const lv = brk ? Math.max(1, tier - 2) : tier;
  const P = th.progs[sec % 2], c = P[Math.floor(b / 2) % P.length], pc2 = P[(Math.floor(b / 2) + 3) % P.length];
  const root = fold(D + c.root, 36), v = voicing(c, D, voicing(pc2, D, null, 56, 72, 3), 56, 72, 3);
  const arp = [v[0], v[1], v[2], v[0] + 12, v[1] + 12];

  t.ch({ verb: 0.25, pump: true, wide: 14 });
  if (b % 2 === 0 || k.enter) chords(k, lv >= 3 ? 'strings' : 'pad', v, 0, L * (b % 2 ? 0.9 : 1.85), 0.4 + lv * 0.06, 0, 0.7);

  t.ch({ verb: 0.2, echo: 0.3, pump: true, pan: -0.5 });
  const arpPat = lv === 0 ? '0.1.2.3.0.1.2.3.' : th.ost;
  ostinato(k, th.groove === 2 ? 'blip' : 'pluck', arpPat, arp, 0.34 + lv * 0.03);

  t.ch({ verb: 0, pump: true });
  if (lv === 0) ostinato(k, 'sub', '0.......0.......', [root], 0.6, 0.3);
  else ostinato(k, 'synthbass', lv === 1 ? '0...0...0...0...' : ['0.0.0.1.0.0.0.1.', '0001000100010001', '0.00.00.0.00.011'][th.groove], [root, root + 12], 0.6, 0.85);

  t.ch({ verb: 0.08 });
  const cut = k.end && lv >= 2 ? 12 : 16;
  if (lv === 0) { drums(k, 'kick', 'x.......x.......', 0.7); drums(k, 'clap', '........o.......', 0.6); }
  else if (lv === 1) { drums(k, 'kick', 'x.......x.o.....', 0.8); drums(k, 'hat', 'x.x.x.x.x.x.x.x.', 0.8, 0.3); }
  else {
    drums(k, 'kick', lv >= 3 ? 'X...x...X...x...' : 'x.....x.x.......', 0.85, 0, 16);
    drums(k, th.groove === 1 ? 'snaregated' : 'snare', '....x.......x...', 0.85, 0, cut);
    if (lv >= 3) drums(k, 'clap', '....x.......x...', 0.7, 0.1, cut);
    drums(k, 'open', '..o...o...o...o.', 0.7, 0.3, cut);
    if (lv >= 3) drums(k, 'hat', 'xgxgxgxgxgxgxgxg', 0.7, -0.3, cut);
    if (k.end) {
      if (b % 8 === 7) for (let i = 12; i < 16; i += lv >= 4 ? 0.5 : 1) t.hit('snare', k.T(Math.floor(i)) + (i % 1) * step, 0.45 + (i - 12) * 0.12);
      else (['tomhi', 'tomhi', 'tommid', 'tomlo'] as Drum[]).forEach((d, j) => t.hit(d, k.T(12 + j), 0.7, 0.4 - j * 0.25));
    }
    if (b % 8 === 0 || k.rise || k.enter) t.hit(k.enter || k.rise ? 'impact' : 'crash', 0, k.enter || k.rise ? 0.6 : 0.8, 0.2);
    if (b % 8 === 7) t.into('risershort', 1, L, 0.8);
  }

  const at = () => c;
  if (lv >= 3) {
    if (th.alt === 'chug') { t.ch({ verb: 0.08, pan: 0.7 }); ostinato(k, 'chug', '0.000.000.0.0000', [fold(D + c.root, 40)], 0.5); if (!k.req.lite) { t.ch({ verb: 0.08, pan: -0.7, cents: 10 }); ostinato(k, 'chug', '0.000.000.0.0000', [fold(D + c.root, 40)], 0.45); } }
    else if (lv >= 4 || sec % 2) { t.ch({ verb: 0.2, pump: true, wide: 12 }); hits('x.....x...x.....', (i, l) => chords(k, 'supersaw', v, k.T(i), l * step * 0.8, 0.35, 0, 0.8)); }
  }
  t.ch({ verb: 0.3, echo: 0.25, pan: 0.1 });
  if (lv >= 4 || (lv === 3 && b % 16 >= 4)) sing(k, th.lead, sec % 2 ? th.b : th.a, th.scale, at, D + 12, 64, 78, 0.85, 0, 0.9);
  else if (brk) sing(k, 'pluck', th.a, th.scale, at, D + 12, 70, 82, 0.6);
  if (lv === 4 && sec % 2 && !k.req.lite) { t.ch({ verb: 0.4, wide: 12 }); sing(k, 'strings', th.b, th.scale, at, D + 12, 64, 78, 0.45, 12); }
}

function quest(k: Kit, th: Theme) {
  const { t, tier, b, L } = k, P = th.progs[0], c = P[b % 8 >> 1];
  const root = fold(D + c.root, 38), v = voicing(c, D, null, 55, 71, 4), arp = [fold(D + c.root, 52), ...v.slice(0, 3), v[1] + 12];
  t.ch({ verb: 0.4, wide: 12 });
  if (b % 2 === 0 || k.enter) chords(k, 'strings', v, 0, L * (b % 2 ? 0.9 : 1.5), 0.38);
  t.ch({ verb: 0.3, pan: -0.3, echo: 0.1 });
  ostinato(k, th.alt, tier === 0 ? th.ost.replace(/./g, (ch, i: number) => (i % 4 ? '.' : ch)) : th.ost, arp, 0.55);
  t.ch({ verb: 0.05 });
  ostinato(k, 'upright', '0.....1.0.......', [root, near(root + 7, root + 2)], 0.65, 0.8);
  t.ch({ verb: 0.12 });
  if (tier >= 1) { drums(k, 'shaker', 'o.x.o.x.o.x.o.xg', 0.8, 0.35); drums(k, 'kicksoft', 'x.......o.o.....', 0.7); if (tier >= 2) drums(k, th.groove ? 'snap' : 'rim', '....o.......o...', 0.7, 0.1); }
  const ph = Math.floor(b / 4) % 4;
  if (ph > 0 && tier >= 1) { t.ch({ verb: 0.35, pan: 0.2, echo: 0.1 }); sing(k, th.lead, [th.a, th.a, th.c, th.b][ph], th.scale, () => c, D + 12, 67, 79, 0.55); }
  if (ph === 3 && !k.req.lite) { t.ch({ verb: 0.5, pan: 0.4 }); t.note('glock', near(D + c.root + c.tones[1], 84), k.T(0), 1, 0.35); }
}

function explore(k: Kit, th: Theme) {
  const { t, b, L, r } = k, night = k.req.night, P = th.progs[0], idx = (b >> 1) % 4, c = P[idx];
  const root = fold(D + c.root, 38), v = voicing(c, D, voicing(P[(idx + 3) % 4], D, null, 53, 70, 4), 53, 70, 4);
  const cycle = Math.floor(b / 8), lt = night ? 0.85 : 1;
  t.ch({ verb: 0.6, wide: 12 });
  if (b % 2 === 0) {
    chords(k, night || cycle === 0 ? 'glasspad' : 'strings', v, 0, Math.min(3.3, L * 1.0), 0.42, 0, 0.8);
    t.ch({ verb: 0.3 }); t.note(night ? 'felt' : 'piano', root, 0.01, 3, 0.45, -0.1);
    t.ch({ verb: 0.1 }); t.note('sub', root, 0, L, 0.22);
  } else { t.ch({ verb: 0.6, wide: 12 }); chords(k, night || cycle === 0 ? 'glasspad' : 'strings', v, 0, L * 0.8, 0.34, 0, 0.8); }
  t.ch({ verb: 0.5, echo: 0.12 });
  if (b >= 2 || night) {
    const notes = [root + 12, ...v];
    hits(th.ost, (i, _l, ch) => { if (r() > 0.12 || i === 0) t.note(th.lead === 'vibes' ? 'rhodes' : th.lead, notes[Number(ch)] + (i > 8 && !night ? 12 : 0), k.T(i) + r() * 0.02, 2.5, 0.42 * lt * (0.85 + r() * 0.3), (r() - 0.5) * 0.6); });
  }
  if (cycle >= 1 || (b >= 4 && cycle === 0)) {
    const inst = cycle % 2 ? th.alt : th.lead;
    t.ch({ verb: 0.55, echo: inst === 'celesta' ? 0.3 : 0.15, pan: 0.15 });
    const blown = inst === 'strings' || inst === 'horn' || inst === 'flute' || inst === 'muted';
    sing(k, inst, blown ? th.c : (b >> 2) % 2 ? th.b : th.a, th.scale, () => c, D + 12, inst === 'horn' ? 58 : inst === 'celesta' ? 74 : 69, inst === 'horn' ? 68 : inst === 'celesta' ? 84 : 80, (blown ? 0.4 : 0.55) * lt);
  }
}

const MIX: Record<ScoreMood, Mix> = {
  explore: { gain: 0.4, room: 1, delay: (240 / 72 / 16) * 3, fb: 0.35, tone: 7000, pump: 0 },
  quest: { gain: 0.45, room: 0.6, delay: (240 / 96 / 16) * 3, fb: 0.25, tone: 9000, pump: 0 },
  drive: { gain: 0.41, room: 0.5, delay: (240 / 128 / 16) * 3, fb: 0.3, tone: 10000, pump: 0.35 },
  chase: { gain: 0.36, room: 0.7, delay: (240 / 138 / 16) * 3, fb: 0.25, tone: 9000, pump: 0.2 },
};

export function compose(req: ScoreReq): { evs: Ev[]; length: number } {
  const L = barSeconds(req.mood), step = L / 16, t = new Track();
  const k: Kit = { t, req, r: mulberry(req.variant * 131 + req.bar, req.mood), step, L, tier: req.tier, b: req.bar, T: (i) => i * step, enter: req.prev < 0, rise: req.prev >= 0 && req.tier > req.prev, end: req.bar % 4 === 3 };
  const th = theme(req);
  ({ chase, drive, quest, explore })[req.mood](k, th);
  return { evs: t.evs, length: L };
}

export function renderScore(req: ScoreReq) {
  const { evs, length } = compose(req), m = MIX[req.mood];
  const lift = req.mood === 'chase' || req.mood === 'drive' ? [1.4, 1.3, 1.15, 1.1, 1.1][clamp(req.tier, 0, 4)] : 1;
  const pcm: Pcm = mixdown(evs, length, { ...m, gain: m.gain * lift, tone: req.mood === 'chase' ? 4500 + req.tier * 1500 : m.tone }, req.lite ? 2 : 3.5);
  return { pcm, length };
}

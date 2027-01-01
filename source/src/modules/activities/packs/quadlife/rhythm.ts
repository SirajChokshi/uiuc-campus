import { clamp, type Ladder } from './score.ts';

export const FULL = 10000;
export const DRUMS: Ladder = { bronze: 4500, silver: 6500, gold: 8300 };
export const CAPTAIN = 'Captain Deja';
export const VERDICTS = ['', 'We’ve all heard worse. I haven’t, personally.', 'Not bad. My ears only twitched twice.', 'Somebody find this kid a uniform.'];
export const CALLS = ['Copy this.', 'Still with me?', 'Now with feeling.', 'Bet you can’t.'];
export const WINDOW = { perfect: 0.055, great: 0.1, good: 0.15 };
export type Grade = 'perfect' | 'great' | 'good' | 'miss';
const VALUE: Record<Grade, number> = { perfect: 1, great: 0.8, good: 0.6, miss: 0 };
export const multFor = (combo: number) => Math.min(4, 1 + Math.floor(combo / 10));
const worth = (mult: number) => 1 + (mult - 1) * 0.1;

export type Lane = 0 | 1;
export interface Note { t: number; lane: Lane; grade?: Grade; chord: boolean }
export interface Beat { t: number; v: 'call0' | 'call1' | 'kick' | 'hat' | 'tenor' | 'crash' | 'click' | 'brass' | 'tuba' | 'snare'; gain: number; hz?: number; step: number }
export type Mode = 'count' | 'call' | 'echo' | 'play' | 'end';
export interface Bar { t: number; mode: Mode; name: string; level: number }
export interface Chart { title: string; bpm: number; beat: number; notes: Note[]; backing: Beat[]; bars: Bar[]; length: number; weight: number }

const SHAPES = [
  { title: 'Sixth Street Shuffle', bpm: 104, root: 116.54, prog: [0, 0, 5, 7], minor: false,
    intro: ['b...b...', 's...s...', 'b.s.b.s.', 'b.s.s.s.'],
    calls: ['bss.b.s.', 'b.b.ss..', 'sb.sb.x.', 'bss.bss.', 'b.ssb.s.'],
    groove: ['b.s.bbs.', 'b.s.bssx', 'b.s.s.bx', 'bbs.b.s.'],
    peak: ['bsbsbbss', 'b.ssbssx', 'ssb.ssb.', 'bsbbsbsx'] },
  { title: 'Lot Nine Strut', bpm: 112, root: 103.83, prog: [0, 8, 10, 7], minor: true,
    intro: ['b.b.....', 's.s.....', 'b.s...s.', 'bb..s.s.'],
    calls: ['bb.s..s.', 's.sb.bb.', 'b..bs.s.', 'bsbs....', 'b.b..ssx'],
    groove: ['b..bs.b.', 'bb.ss.s.', 'b.sb.ss.', 's.b.s.bx'],
    peak: ['bbs.bbs.', 'b.ssbsbs', 'sbbs.bbs', 'bbsbbsbx'] },
  { title: 'Last Light Cadence', bpm: 118, root: 98, prog: [0, 5, 3, 7], minor: true,
    intro: ['b...s...', 'b.s.b...', '..s...s.', 'b.b.s.x.'],
    calls: ['s.s.b.b.', 'b.ssb...', '.s.sb.s.', 'bbs..bs.', 's.bbs.x.'],
    groove: ['b.ss.bs.', '.bsb.bs.', 'bs..bss.', 'sbs.b.bx'],
    peak: ['bsbs.bsx', 'ssbs.bsb', 'b.bsbsbs', 'sbsbsbx.'] },
];
const semis = (root: number, n: number) => root * 2 ** (n / 12);

export function chartFor(attempt: number): Chart {
  const S = SHAPES[((attempt % SHAPES.length) + SHAPES.length) % SHAPES.length];
  const beat = 60 / S.bpm, e = beat / 2;
  const notes: Note[] = [], backing: Beat[] = [], bars: Bar[] = [];
  let n = 0;
  const back = (v: Beat['v'], t: number, step: number, gain = 1, hz?: number) => backing.push({ t, v, gain, hz, step });
  const add = (mode: Mode, name: string, shape = '', level = 0) => {
    const t0 = n * 8 * e, chord = S.prog[n % 4];
    bars.push({ t: t0, mode, name, level });
    n++;
    for (let i = 0; i < 8; i++) {
      const t = t0 + i * e, c = shape[i] ?? '.';
      if (mode === 'count') { if (i % 2 === 0) back('click', t, i, 0.9); continue; }
      if (mode === 'end') { if (i === 0) { back('crash', t, i); back('kick', t, i); back('snare', t, i); back('tuba', t, i, 0.8, S.root); for (const k of [24, 28, 31]) back('brass', t, i, 0.4, semis(S.root, k)); } continue; }
      if (i % 2 === 0) back('hat', t, i, mode === 'call' || mode === 'echo' ? 0.5 : 0.7); else if (level >= 1) back('hat', t, i, 0.35);
      if (mode === 'call') {
        if (c === 's' || c === 'x') back('call0', t, i); if (c === 'b' || c === 'x') back('call1', t, i);
      } else {
        if (c === 's' || c === 'x') notes.push({ t, lane: 0, chord: c === 'x' });
        if (c === 'b' || c === 'x') notes.push({ t, lane: 1, chord: c === 'x' });
      }
      if (i === 0 || i === 4) back('tuba', t, i, level ? 0.7 : 0.5, semis(S.root, chord > 6 ? chord - 12 : chord));
      if (level >= 1 && mode === 'play' && (i === 2 || i === 5 || i === 7)) back('tenor', t, i, 0.4, [330, 294, 247, 196][(i + n) % 4]);
      if (level >= 1 && mode === 'play' && (i === 0 || (level >= 2 && (i === 3 || i === 6)) || (level === 1 && i === 3)))
        for (const k of [24, S.minor && (chord === 0 || chord === 5) ? 27 : 28]) back('brass', t, i, 0.28, semis(S.root, chord + k - (chord > 5 ? 12 : 0)));
      if (mode === 'play' && i === 0 && level >= 1 && n % 4 === 0) back('crash', t, i, 0.5);
    }
  };
  add('count', 'Count-in');
  for (const s of S.intro) add('play', 'Warm-up', s, 0);
  const c = S.calls, shift = Math.floor(attempt / SHAPES.length) % c.length;
  for (let i = 0; i < 3; i++) { const s = c[(i + shift) % c.length]; add('call', 'Call and response', s, 1); add('echo', 'Call and response', s, 1); }
  for (const s of S.groove) add('play', 'Groove', s, 1);
  const s4 = c[(3 + shift) % c.length]; add('call', 'Call and response', s4, 2); add('echo', 'Call and response', s4, 2);
  for (const s of [...S.peak, S.peak[0], S.peak[1], S.peak[2], 'bsbs.x..']) add('play', 'Finale', s, 2);
  add('end', 'Finale', '', 2);
  backing.sort((a, b) => a.t - b.t);
  const weight = notes.reduce((w, _, i) => w + worth(multFor(i)), 0);
  return { title: S.title, bpm: S.bpm, beat, notes, backing, bars, length: n * 8 * e, weight };
}

export function gradeOf(err: number): Grade | null {
  const a = Math.abs(err);
  return a <= WINDOW.perfect ? 'perfect' : a <= WINDOW.great ? 'great' : a <= WINDOW.good ? 'good' : null;
}

export class Performance {
  chart: Chart;
  combo = 0; best = 0; hype = 0.6;
  tally: Record<Grade, number> = { perfect: 0, great: 0, good: 0, miss: 0 };
  private points = 0; private next = 0;
  private slipped = new Set<Bar>();
  constructor(chart: Chart) { this.chart = chart; }
  get score() { return Math.round(clamp(this.points / this.chart.weight, 0, 1) * FULL); }
  get mult() { return multFor(this.combo); }
  get accuracy() { const k = this.tally, all = k.perfect + k.great + k.good + k.miss; return all ? (k.perfect + k.great * VALUE.great + k.good * VALUE.good) / all : 1; }
  get flopped() { return this.hype <= 0; }
  upcoming(lane?: Lane) {
    for (let i = this.next; i < this.chart.notes.length; i++) { const q = this.chart.notes[i]; if (!q.grade && (lane === undefined || q.lane === lane)) return q; }
    return undefined;
  }
  press(lane: Lane, t: number, frame = 0): { note: Note; grade: Grade; err: number } | null {
    const q = this.upcoming(lane), err = q ? t - frame / 2 - q.t : 0;
    const g = q ? gradeOf(err) : null;
    if (!q || !g) { this.slipped.add(this.barAt(q && err < -WINDOW.good && err > -0.4 ? q.t : t)); this.combo = 0; this.points = Math.max(0, this.points - 0.5); this.hype = clamp(this.hype - 0.02, 0, 1); return null; }
    this.points += VALUE[g] * worth(this.mult);
    q.grade = g; this.tally[g]++;
    this.combo++; this.best = Math.max(this.best, this.combo);
    this.hype = clamp(this.hype + (g === 'good' ? 0.02 : 0.05), 0, 1);
    return { note: q, grade: g, err };
  }
  sweep(t: number, frame = 0): Note[] {
    const gone: Note[] = [], ns = this.chart.notes;
    for (; this.next < ns.length; this.next++) {
      const q = ns[this.next];
      if (q.grade) continue;
      if (t - frame / 2 - q.t <= WINDOW.good) break;
      q.grade = 'miss'; this.tally.miss++; this.combo = 0; this.hype = clamp(this.hype - 0.065, 0, 1); gone.push(q);
    }
    return gone;
  }
  barAt(t: number) { return this.chart.bars[clamp(Math.floor(t / (this.chart.beat * 4) + 1e-6), 0, this.chart.bars.length - 1)]; }
  echoed(b: Bar) {
    const end = b.t + this.chart.beat * 4 - 1e-6;
    return b.mode === 'echo' && !this.slipped.has(b) && this.chart.notes.every((n) => n.t < b.t - 1e-6 || n.t >= end || (!!n.grade && n.grade !== 'miss'));
  }
}

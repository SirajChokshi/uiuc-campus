import { clamp, pick, type Rng } from '../dsp.ts';

export const pc = (n: number) => ((n % 12) + 12) % 12;
export const fold = (n: number, lo: number) => lo + pc(n - lo);
export const near = (n: number, ref: number) => fold(n, ref - 5);

export interface Chord { root: number; tones: number[] }

const Q: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  M7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  M9: [0, 4, 7, 11, 14],
  '9': [0, 4, 7, 10, 14],
  '13': [0, 4, 10, 14, 21],
  b9: [0, 4, 7, 10, 13],
  '6': [0, 4, 7, 9],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  sus: [0, 5, 7],
  m7b5: [0, 3, 6, 10],
  m6: [0, 3, 7, 9],
};

export function prog(s: string): Chord[] {
  return s.trim().split(/\s+/).map((w) => {
    const m = /^(\d+):?(.*)$/.exec(w), def = m && Q[m[2]];
    if (!m || !def) throw new Error(`chord ${w}`);
    return { root: Number(m[1]), tones: def };
  });
}

export function palette(key: number[], c: Chord): number[] {
  const ct = c.tones.slice(0, 5).map((t) => pc(c.root + t)), foreign = ct.filter((t) => !key.includes(t));
  if (!foreign.length) return key;
  const out = [...key];
  for (const t of foreign) {
    const own = pc(t - c.root);
    const up = own === 4 || own === 11 || own === 9 ? -1 : 1;
    const slot = [pc(t + up), pc(t - up)].map((x) => out.indexOf(x)).find((i) => i >= 0 && !ct.includes(out[i]));
    if (slot !== undefined) out[slot] = t;
    else out.push(t);
  }
  return out.sort((a, b) => a - b);
}
export const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], MIXO = [0, 2, 4, 5, 7, 9, 10], PHRYG = [0, 1, 3, 5, 7, 8, 10];

export function deg(set: readonly number[], d: number, base: number) {
  const n = set.length, o = Math.floor(d / n);
  return base + set[d - o * n] + 12 * o;
}
export function snap(set: readonly number[], d: number, c: Chord, base: number) {
  const ct = c.tones.slice(0, 4).map((t) => pc(c.root + t));
  for (const k of [0, 1, -1, 2, -2, 3, -3]) if (ct.includes(pc(deg(set, d + k, base) - base))) return d + k;
  return d;
}

export function voicing(c: Chord, key: number, prev: readonly number[] | null, lo = 53, hi = 72, max = 4, rootless = false): number[] {
  let ts = c.tones;
  if (rootless && ts.length >= 4) ts = ts.filter((t) => t !== 0);
  if (ts.length > max) ts = ts.filter((t) => t !== 7).slice(-max);
  const center = prev?.length ? prev.reduce((a, b) => a + b, 0) / prev.length : (lo + hi) / 2;
  let best: number[] = [], cost = Infinity;
  for (let inv = 0; inv < ts.length; inv++) {
    const order = [...ts.slice(inv), ...ts.slice(0, inv)];
    for (let start = fold(key + c.root + order[0], lo); start < lo + 14; start += 12) {
      const v = [start];
      for (let i = 1; i < order.length; i++) v.push(fold(key + c.root + order[i], v[i - 1] + 1));
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const pen = Math.abs(mean - (center * 0.6 + ((lo + hi) / 2) * 0.4)) + (v[v.length - 1] > hi + 4 ? 20 : 0);
      if (pen < cost) { cost = pen; best = v; }
    }
  }
  return best;
}

 
export type Cell = readonly (readonly [number, number])[];
export const CELLS: Record<'sparse' | 'mid' | 'busy' | 'sync' | 'end' | 'long' | 'swing', Cell[]> = {
  long: [[[0, 12]], [[0, 8], [8, 8]], [[2, 12]], [[0, 12], [12, 4]], [[4, 10]]],
  sparse: [[[0, 6], [6, 6]], [[0, 8], [10, 4]], [[4, 4], [8, 8]], [[0, 4], [6, 2], [8, 6]], [[2, 6], [8, 6]], [[0, 10], [12, 4]]],
  mid: [[[0, 4], [4, 2], [6, 4], [10, 4]], [[0, 3], [3, 3], [6, 6]], [[2, 2], [4, 4], [8, 2], [10, 6]], [[0, 2], [2, 2], [4, 4], [8, 6]], [[0, 6], [6, 2], [8, 4], [12, 4]], [[4, 2], [6, 2], [8, 4], [12, 4]], [[0, 3], [3, 3], [6, 4], [12, 2], [14, 2]]],
  busy: [[[0, 2], [2, 2], [4, 2], [6, 2], [8, 4], [12, 4]], [[0, 3], [3, 3], [6, 2], [8, 2], [10, 2], [12, 4]], [[2, 2], [4, 2], [6, 2], [8, 3], [11, 3], [14, 2]], [[0, 2], [3, 3], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]], [[0, 4], [4, 1], [5, 1], [6, 2], [8, 2], [10, 4]]],
  sync: [[[3, 3], [6, 3], [10, 4]], [[0, 3], [3, 3], [6, 2], [10, 4]], [[2, 4], [7, 3], [10, 4]], [[0, 2], [3, 3], [7, 3], [12, 3]], [[6, 2], [8, 3], [11, 3]], [[0, 3], [3, 4], [10, 2], [12, 4]]],
  swing: [[[2, 2], [4, 2], [6, 4], [10, 2], [12, 4]], [[0, 4], [4, 2], [6, 4], [14, 2]], [[4, 2], [6, 2], [8, 2], [10, 2], [12, 4]], [[2, 4], [6, 6], [14, 2]], [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 4]]],
  end: [[[0, 8]], [[0, 2], [2, 8]], [[0, 3], [3, 9]], [[2, 8]], [[0, 4], [4, 6]]],
};

export interface MNote { step: number; len: number; d: number; vel: number }

const SHAPES = [[0, 1, 2, 1, 0, -1, 0, 1], [0, 2, 1, 0, -1, 0, 1, 2], [0, -1, -2, -1, 1, 0, -1, -2], [0, 0, 2, 1, 0, 0, -1, 0], [0, 3, 2, 1, 0, 1, 0, -1], [0, 1, 3, 2, 1, 2, 1, 0], [0, -2, -1, 0, 1, 0, -1, 0], [0, 1, 0, -1, -3, -2, -1, 0], [0, 0, 0, 2, 1, 0, -1, 0]];

export function phrase(r: Rng, kind: keyof typeof CELLS, start: number, answer = false): MNote[] {
  const cells = CELLS[kind], a = pick(r, cells), b = r() < 0.55 ? a : pick(r, cells), c = pick(r, kind === 'long' ? CELLS.sparse : kind === 'sparse' ? CELLS.mid : cells), e = pick(r, CELLS.end);
  const shape = pick(r, SHAPES), shape2 = pick(r, SHAPES), lift = pick(r, [1, -1, 2, 0]);
  const out: MNote[] = [];
  let last = start;
  const put = (bar: number, cell: Cell, at: number, sh: readonly number[]) => cell.forEach(([s, l], i) => {
    last = clamp(at + sh[i], start - 5, start + 6);
    out.push({ step: bar * 16 + s, len: l, d: last, vel: (s % 8 === 0 ? 1 : s % 4 === 0 ? 0.92 : 0.84) * (0.92 + 0.08 * ((i * 3) % 4) / 3) });
  });
  const inv = shape.map((x) => -x);
  put(0, a, start, answer ? inv : shape);
  put(1, b, start + lift, b === a && r() < 0.7 ? shape : shape2);
  put(2, c, start + (answer ? -1 : 2), pick(r, [shape, shape2, inv]));
  put(3, e, last > start ? start + 1 : start - 1, last > start ? [1, 0] : [-1, 0]);
  return out;
}

export function hook(r: Rng, kind: keyof typeof CELLS, start: number): MNote[] {
  const a = pick(r, CELLS[kind]), b = pick(r, CELLS.end), sh = pick(r, SHAPES);
  const out: MNote[] = [];
  for (let rep = 0; rep < 2; rep++) {
    a.forEach(([s, l], i) => out.push({ step: rep * 32 + s, len: l, d: start + sh[i], vel: s % 4 === 0 ? 1 : 0.85 }));
    b.forEach(([s, l], i) => out.push({ step: rep * 32 + 16 + s, len: l, d: start + (rep ? (i === b.length - 1 ? -1 : 0) : sh[(i + 2) % 8] + 1), vel: 0.9 }));
  }
  return out;
}

export function line(ph: readonly MNote[], bar: number, key: number[], c: Chord, base: number, lo: number, hi: number) {
  const set = palette(key, c), raw = ph.filter((n) => n.step >> 4 === bar);
  const mid = (lo + hi) / 2;
  const shift = Math.round((mid - deg(key, ph[0]?.d ?? 0, base)) / 12) * 12;
  return raw.map((n, i) => {
    const s = n.step & 15, strong = s % 8 === 0 || n.len >= 6 || (i === raw.length - 1 && n.len >= 4);
    const d = strong ? snap(set, n.d, c, base) : n.d;
    let m = deg(set, d, base) + shift;
    while (m > hi + 5) m -= 12; while (m < lo - 5) m += 12;
    return { step: s, len: n.len, midi: m, vel: n.vel, d };
  });
}

export function hits(p: string, fn: (i: number, len: number, c: string) => void) {
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '.') continue;
    let l = 1; while (i + l < p.length && p[i + l] === '.') l++;
    fn(i, l, p[i]);
  }
}

import type { Path } from '../../graph.ts';
import { grade } from '../../missions/career.ts';
import { turnsOf } from './rules.ts';

export function drivePar(p: Path, rush = true) {
  return p.length / 22 + Math.min(4, turnsOf(p).length) * 1.5 + (rush ? 3 : 6);
}
export const footPar = (metres: number, start = 1) => metres / 7 + start;

export const allowanceFor = (par: number) => Math.ceil(par * 1.85 + 5);

export const LONG = 240;

export function stopsAlong(p: Path, first = Math.min(110, p.length * 0.28), last = Math.min(90, p.length * 0.25), every = 170, least = LONG): number[] {
  const end = p.length - last, span = end - first;
  if (p.length < least || span < 0) return [];
  if (span < 100) return [first + span / 2];
  const turns = turnsOf(p), n = Math.max(2, Math.round(span / every) + 1), gap = span / (n - 1), out: number[] = [];
  const clear = (s: number) => turns.every((t) => s < t.s - 24 || s > t.s + 22);
  for (let i = 0; i < n; i++) {
    const want = first + gap * i, prev = out[out.length - 1] ?? first - 60;
    const s = [0, 12, -12, 24, -24, 36, -36].map((o) => want + o).find((q) => q >= first - 20 && q <= end + 20 && q - prev > 60 && clear(q)) ?? want;
    if (s - prev > 50) out.push(s);
  }
  return out;
}

export const settle = (p: Path, s: number) => {
  const t = turnsOf(p).find((q) => s > q.s && s < q.s + 70);
  return t && t.s + 70 < p.length - 60 ? t.s + 70 : s;
};

export type Trick = 'swag' | 'surge' | 'crawl';
export function tricksAlong(p: Path): [number, Trick][] {
  const spots = stopsAlong(p, 150, 130, 150);
  if (!spots.length) return [];
  const ends = [0, ...turnsOf(p).map((t) => t.s), p.length];
  const straights = ends.slice(1).map((b, i) => [ends[i], b]);
  const pick = (want: number, room: number, at: (a: number, b: number) => number, clear?: number) => straights
    .filter(([a, b]) => b - a >= room).map(([a, b]) => at(a, b))
    .filter((s) => s > 100 && s < p.length - 250 && (clear === undefined || Math.abs(s - clear) > 180))
    .sort((m, n) => Math.abs(m - want) - Math.abs(n - want))[0];
  const surge = pick(p.length * 0.35, 150, (a, b) => (a ? a + 30 : Math.max(140, (b - 140) / 2)));
  const crawl = pick(p.length * 0.6, 130, (a, b) => (a + b) / 2 - 30, surge);
  const out: [number, Trick][] = [];
  if (surge !== undefined) out.push([surge, 'surge']);
  if (crawl !== undefined) out.push([crawl, 'crawl']);
  const paces = out.map(([s]) => s);
  for (const s of spots) if (out.length < 5 && paces.every((q) => s < q - 60 || s > q + 100)) out.push([s, 'swag']);
  return out.sort((m, n) => m[0] - n[0]);
}

export const paceMark = (took: number, par: number) => grade(par / Math.max(0.1, took), 0.68, 1);

export const tallyMark = (got: number, of: number) => grade(got / Math.max(1, of), 0.6, 0.9);

export interface Mark { v: number; w: number }
export function overall(marks: readonly Mark[]) {
  const w = marks.reduce((t, m) => t + m.w, 0);
  return w ? marks.reduce((t, m) => t + m.v * m.w, 0) / w : undefined;
}

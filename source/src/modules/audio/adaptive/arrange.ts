import { clamp } from '../dsp.ts';
import type { Flavor } from './kinds.ts';
import type { Genre, Part, Piece } from './pack.ts';

export const isHot = (g: Genre) => g === 'chase' || g === 'drive';

const MARGIN = 0.07;
const DWELL: Record<Genre, number> = { chase: 3, drive: 4, search: 3, mission: 5, roam: 8, roam_night: 8 };

export class Layers {
  readonly on: boolean[] = [];
  private below: number[] = [];
  private from: number[] = [];

  reset(from: number[], keep?: boolean[]) {
    this.from = from.slice();
    this.on.length = this.below.length = 0;
    from.forEach((_, i) => { this.on.push(keep?.[i] ?? false); this.below.push(0); });
  }

  open(v: number) { this.from.forEach((f, i) => { this.on[i] = i === 0 || v >= f; this.below[i] = 0; }); }

  update(dt: number, v: number, genre: Genre, atOnce = false): { i: number; on: boolean }[] {
    const out: { i: number; on: boolean }[] = [];
    for (let i = 1; i < this.from.length; i++) {
      const f = this.from[i], off = Math.max(f - MARGIN, f * 0.5);
      if (!this.on[i]) { if (v >= f) { this.on[i] = true; this.below[i] = 0; out.push({ i, on: true }); } continue; }
      if (v >= off) { this.below[i] = 0; continue; }
      this.below[i] += dt;
      if (atOnce || this.below[i] >= DWELL[genre]) { this.on[i] = false; this.below[i] = 0; out.push({ i, on: false }); }
    }
    return out;
  }

  get count() { return this.on.reduce((n, o) => n + (o ? 1 : 0), 0); }
}

export const nextLine = (t: number, step: number) => Math.ceil(t / step - 1e-6) * step;

export function swell(genre: Genre, bar: number, on: boolean, surge = false) {
  if (surge) return 0.03;
  if (isHot(genre)) return on ? Math.min(0.35, bar / 4) : clamp(bar * 1.25, 1.5, 3);
  if (genre === 'roam' || genre === 'roam_night') return clamp(bar * (on ? 2 : 2.5), 3, 8);
  return clamp(bar * (on ? 1 : 2), 1.5, 6);
}

export interface Handoff {
  at: number; rise: number; fall: number;
  fallAt: number;
  parts: number;
}

export function handoff(now: number, origin: number, bar: number, beats: number, to: Genre, locked: boolean): Handoff {
  let at = origin + nextLine(now - origin, bar), parts = 1;
  const hot = isHot(to);
  if (hot && !locked && at - now > 2 && beats % 2 === 0) { parts = 2; at = origin + nextLine(now - origin, bar / 2); }
  if (locked) { const len = clamp(bar / 2, 0.4, 1.5); return { at, rise: len, fall: len, fallAt: at, parts }; }
  if (hot) {
    const fall = Math.min(clamp(bar / 4, 0.3, 0.8), at - now + 0.3);
    return { at, rise: 0.01, fall, fallAt: at + 0.3 - fall, parts };
  }
  const len = clamp(bar, 1.2, 4);
  return { at, rise: len, fall: len, fallAt: at, parts };
}

export const sameGrid = (a: Piece, b: Piece) => a.bpm === b.bpm && a.beats === b.beats && a.bars === b.bars;

export const STAND_IN: Record<Genre, Genre[]> = {
  chase: ['chase', 'drive'], search: ['search', 'chase', 'drive'], drive: ['drive', 'mission', 'chase'], mission: ['mission', 'drive'], roam: ['roam'], roam_night: ['roam_night', 'roam'],
};
export const hushedSearch = (g: Genre, c: Piece) => g === 'search' && c.genre !== 'search';

export function choose(cues: readonly Piece[], genre: Genre, usable: (c: Piece) => boolean, variant: number, last: Partial<Record<Genre, string>>, flavor?: Flavor, now?: Piece | null): Piece | null {
  for (const g of STAND_IN[genre]) {
    let pool = cues.filter((c) => c.genre === g && usable(c));
    if (!pool.length) continue;
    if (genre === 'search' && now) { const fit = pool.find((c) => c === now) ?? pool.find((c) => sameGrid(c, now)); if (fit) return fit; }
    if (now && (genre === 'chase' || g !== genre) && pool.includes(now)) return now;
    if (genre === 'chase' && now?.genre === 'search') { const fit = pool.find((c) => c.id === last.chase) ?? pool.find((c) => sameGrid(c, now)); if (fit) return fit; }
    const suited = flavor ? pool.filter((c) => c.flavor === flavor) : [];
    const plain = pool.filter((c) => !c.flavor), first = suited.length ? suited : plain;
    if (first.some((c) => c.id !== last[g])) pool = first;
    const fresh = pool.length > 1 ? pool.filter((c) => c.id !== last[g]) : pool;
    return fresh[Math.abs(Math.floor(variant)) % fresh.length];
  }
  return null;
}

export function pickShot(list: readonly Part[], has: (p: Part) => boolean, v: number, turn: number): Part | null {
  let pool = list.filter(has);
  if (!pool.length) return null;
  const fits = pool.filter((p) => p.from <= v);
  const top = fits.length ? Math.max(...fits.map((p) => p.from)) : Math.min(...pool.map((p) => p.from));
  pool = pool.filter((p) => p.from === top);
  return pool[turn % pool.length];
}

export const OPEN = 20000;
const SHADE: Record<Genre, [open: number, hz: number, dip: number]> = {
  chase: [0.6, 900, 5], drive: [0.62, 700, 5], mission: [0.6, 1800, 3.5], search: [1, 2400, 3], roam: [0.55, 5000, 2], roam_night: [0.55, 5000, 2],
};

export function shade(genre: Genre, v: number, depth: number, lost: boolean, stems: number): { gain: number; hz: number } {
  const [open, hz, dip] = SHADE[genre];
  const k = lost ? 1 - 0.35 * clamp((v - 0.3) / 0.6) : 1 - clamp(v / open);
  const d = lost ? (stems === 1 ? 1 : Math.max(depth, stems === 2 ? 0.5 : 0)) : depth;
  const low = lost ? 800 : hz, drop = lost ? 6 : dip, x = k * d;
  return { gain: 10 ** ((-drop * x) / 20), hz: x <= 0 ? OPEN : OPEN * (low / OPEN) ** x };
}

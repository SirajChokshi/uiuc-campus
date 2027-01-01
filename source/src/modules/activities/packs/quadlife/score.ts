import { grouped } from '../../slim/gather-tables.ts';
export interface Ladder { bronze: number; silver: number; gold: number }
export const MEDAL_NAMES = ['', 'Bronze', 'Silver', 'Gold'] as const;
export const MEDAL_TINTS = ['#f4f6f9', '#e39a62', '#c9d3df', '#f7bb45'] as const;
export const GOOD = '#6fe0a0', BAD = '#ff7b82', GOLDTXT = '#f7bb45';

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const ease = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export const rankOf = (n: number, l: Ladder) => (n >= l.gold ? 3 : n >= l.silver ? 2 : n >= l.bronze ? 1 : 0);
export const fmt = (n: number) => grouped(Math.round(n));

export function standing(n: number, l: Ladder) {
  if (n >= l.gold) return clamp(0.8 + (0.2 * (n - l.gold)) / (l.gold - l.silver), 0.8, 1);
  if (n >= l.silver) return Math.min(0.799, 0.5 + (0.3 * (n - l.silver)) / (l.gold - l.silver));
  return clamp(0.15 + (0.35 * (n - l.bronze)) / (l.silver - l.bronze), 0, 0.499);
}

export function chase(n: number, l: Ladder, best: number) {
  const r = rankOf(n, l);
  if (r < 3) return `${MEDAL_NAMES[r + 1]} at ${fmt([l.bronze, l.silver, l.gold][r])}`;
  return best >= l.gold ? (n > best ? 'New best!' : `Beat ${fmt(best)}`) : 'Gold secured';
}
export const nextMark = (n: number, l: Ladder, best: number) => [l.bronze, l.silver, l.gold, Math.max(best, l.gold)][rankOf(n, l)];

export class Buffer {
  private left = 0;
  keep: number;
  constructor(keep = 0.2) { this.keep = keep; }
  push() { this.left = this.keep; }
  tick(dt: number) { this.left = Math.max(0, this.left - dt); }
  get on() { return this.left > 0; }
  take() { const was = this.left > 0; this.left = 0; return was; }
  clear() { this.left = 0; }
}

export function flicker(seed = 12345) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

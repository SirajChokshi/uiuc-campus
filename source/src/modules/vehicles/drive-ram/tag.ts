import type { Blow } from '../wreck/api.ts';
import type { Wreck } from '../wreck/state.ts';

export type RamBlow = Blow & { ram: number };
export const colourOfMark = (b: Blow): number | undefined => (b as Partial<RamBlow>).ram;

interface Marked { wreck: Wreck | null; holds?: () => boolean; any(): boolean; follow(h: number, worn?: boolean): void; held?: boolean }

export const rammed = (d: { wreck: Wreck | null }) => !!d.wreck?.own.ram;

export function keeps(d: Marked, h: number, was: number) {
  const w = d.wreck;
  if (!w?.own.ram) return false;
  if (h < was || was >= 99.5) return true;
  return !!d.holds?.() && !d.any() && w.blows.every((b) => colourOfMark(b) !== undefined);
}
export function hold(d: Marked) {
  if (d.held) return;
  d.held = true;
  const follow = d.follow, o = d as unknown as { health: number };
  d.follow = (health, worn) => {
    const h = Math.min(100, Math.max(0, health));
    if (h >= 99.5 && h !== o.health && keeps(d, h, o.health)) { o.health = h; return; }
    follow.call(d, health, worn);
  };
}

export const savedRam = (b: Blow): number[] => { const c = colourOfMark(b); return c === undefined ? [] : [c + 1]; };
export const readRam = (x: unknown): number[] => (typeof x === 'number' && x >= 1 && x <= 4096 ? [Math.floor(x)] : []);

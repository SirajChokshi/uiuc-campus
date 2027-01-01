
import { withRolled } from '../../drive-rollover/saved.ts';
import type { Vehicle } from '../../api.ts';
import { PARTS, type PartName } from '../api.ts';
import { readRam } from '../../drive-ram/tag.ts';

export interface SavedDamage {
  v: 1;
  health: number;
  size: [number, number, number];
  seed: number;
  zones: number[];
  lamps: number[];
  wheels: number[];
  tyres: number[];
  glass: number[];
  engine: number;
  parts: Partial<Record<PartName, 'loose' | 'gone'>>;
  blows: number[][];
  rolled?: number[];
}

export const BLOW_FIELDS = 9;
const MOST_BLOWS = 8;

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const lim = (x: unknown, lo: number, hi: number, d = 0) => (num(x) ? Math.min(hi, Math.max(lo, x)) : d);
const list = (x: unknown, n: number) => Array.from({ length: n }, (_, i) => lim(Array.isArray(x) ? x[i] : 0, 0, 1));

export function readDamage(raw: unknown): SavedDamage | undefined {
  const o = raw as Partial<SavedDamage> | null | undefined;
  if (!o || typeof o !== 'object' || o.v !== 1 || !num(o.health) || !Array.isArray(o.size) || !o.size.slice(0, 3).every((s) => num(s) && s > 0.3 && s < 40) || o.size.length < 3) return undefined;
  const parts: SavedDamage['parts'] = {};
  for (const p of PARTS) { const s = o.parts?.[p]; if (s === 'loose' || s === 'gone') parts[p] = s; }
  const blows: number[][] = [];
  for (const b of Array.isArray(o.blows) ? o.blows.slice(-MOST_BLOWS) : []) {
    if (!Array.isArray(b) || b.length < BLOW_FIELDS || !b.slice(0, BLOW_FIELDS).every(num) || !(b[6] > 0)) continue;
    const n = Math.hypot(b[3], b[4]);
    if (n < 0.1) continue;
    blows.push([lim(b[0], -25, 25), lim(b[1], 0, 10), lim(b[2], -25, 25), b[3] / n, b[4] / n, lim(b[5], 0, 10), lim(b[6], 0, 1), lim(b[7], 0, 100), lim(b[8], 0, 100), ...readRam(b[9])]);
  }
  return {
    v: 1, health: lim(o.health, 0, 100), size: [o.size[0], o.size[1], o.size[2]], seed: Math.floor(lim(o.seed, 0, 1e9)),
    zones: list(o.zones, 8), lamps: list(o.lamps, 4), wheels: list(o.wheels, 4), tyres: list(o.tyres, 4), glass: list(o.glass, 6),
    engine: lim(o.engine, 0, 1), parts, blows, ...withRolled(o.rolled),
  };
}

export interface Keeper {
  save(v: Vehicle): SavedDamage | undefined;
  load(v: Vehicle, s: SavedDamage): boolean;
  hidden(v: Vehicle): boolean;
}
let keeper: Keeper | null = null;
export const hostKeeper = (k: Keeper | null) => { keeper = k; };

export const saveDamage = (v: Vehicle, had?: SavedDamage) => (keeper ? keeper.save(v) : had);
export const loadDamage = (v: Vehicle, s: SavedDamage | undefined) => !!s && !!keeper && keeper.load(v, s);
export const hiddenDamage = (v: Vehicle) => keeper?.hidden(v) ?? false;

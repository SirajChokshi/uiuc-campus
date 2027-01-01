
import type { XZ } from '../../../core/data.ts';
import { shows, type Order, type Patch } from '../ewperf/inslice-rooms.ts';

type Piece = Patch['items'][number] & { h?: number };

export const CORE = 7;

export interface Bound {
  mb: number;
  models: number;
  cost(key: string): number;
}

export interface Chosen extends Order {
  later: Patch[];
  keys: string[];
  mb: number;
}

const sizeOf = (it: Piece) => Math.max(it.w, it.d, it.h ?? 1);

export function rank(p: Patch, eye: XZ, look: XZ, direct: boolean) {
  let near = Infinity, big = 0;
  for (const it of p.items) { near = Math.min(near, Math.hypot(it.x - eye[0], it.z - eye[1])); big = Math.max(big, sizeOf(it)); }
  const dx = p.x - eye[0], dz = p.z - eye[1], d = Math.hypot(dx, dz) || 1, ahead = (dx * look[0] + dz * look[1]) / d;
  return near * (direct ? 1 : 1.6) * (1.25 - 0.25 * ahead) * (1 + 0.6 / Math.max(0.4, big));
}

export function bound(o: Order, eyes: XZ[], look: XZ, far: number, b: Bound): Chosen {
  const eye = eyes[0];
  const ranked = o.entry.map((p) => {
    let near = Infinity;
    for (const it of p.items) near = Math.min(near, Math.hypot(it.x - eye[0], it.z - eye[1]));
    return { p, core: near < CORE, r: rank(p, eye, look, shows(o.lines, p, eyes, far)) };
  }).sort((a, c) => +c.core - +a.core || a.r - c.r);
  const keys = new Set<string>(), entry: Patch[] = [], later: Patch[] = [];
  let mb = 0;
  for (const { p, core } of ranked) {
    const add = [...p.keys].filter((k) => !keys.has(k)), cost = add.reduce((s, k) => s + b.cost(k), 0);
    if (!core && add.length && (mb + cost > b.mb || keys.size + add.length > b.models)) { later.push(p); continue; }
    for (const k of add) keys.add(k);
    mb += cost; entry.push(p);
  }
  const rest = later.filter((p) => { if ([...p.keys].every((k) => keys.has(k))) { entry.push(p); return false; } return true; });
  return { lines: o.lines, of: o.of, entry, rest: [...rest, ...o.rest], later: rest, keys: [...keys], mb };
}

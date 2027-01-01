import type { Floor } from '../../core/shadow-reach.ts';

const LEAST = 30;

interface V { x: number; y: number; z: number }

export function endsBefore(e: ArrayLike<number>, d: V, floor: Floor, x: number, y: number, z: number, hx: number, hy: number, hz: number, limit: number, least: number, most: number) {
  const base = -(e[2] * x + e[10] * z + e[14]) + Math.abs(e[2]) * hx + Math.abs(e[10]) * hz;
  const lo = base - e[6] * (y - hy), hi = base - e[6] * (y + hy);
  if (Math.max(lo, hi) >= limit) return false;
  const along = -(e[2] * d.x + e[6] * d.y + e[10] * d.z);
  if (along <= 0) return true;
  const fall = Math.max(0.1, -d.y);
  if (reachOf(lo, hi, y - hy - floor.all, y + hy - floor.all, fall, along, least, most) < limit) return true;
  const len = Math.min(most, Math.max(0, (y + hy - floor.all) / fall)), ox = d.x * len, oz = d.z * len;
  const F = floor.under(x - hx + Math.min(0, ox), z - hz + Math.min(0, oz), x + hx + Math.max(0, ox), z + hz + Math.max(0, oz));
  return reachOf(lo, hi, y - hy - F, y + hy - F, fall, along, least, most) < limit;
}

function reachOf(lo: number, hi: number, below: number, above: number, fall: number, along: number, least: number, most: number) {
  if (above / fall > most) return Math.max(lo, hi) + along * most;
  return Math.max(lo + along * Math.min(most, Math.max(least, below / fall)), hi + along * Math.min(most, Math.max(least, above / fall)));
}

export const leastShadow = (r: number, d: V) => Math.min(LEAST, (2 * r + 1) / Math.max(0.12, -d.y));


import type { XZ } from '../../../core/data.ts';
import type { Lines, Patch } from '../ewperf/inslice-rooms.ts';

type Piece = { x: number; z: number; w: number; d: number; h?: number; model?: string; room?: number };

export const CLOSE = 5, VIEW = 40;
const APPARENT = 0.02;
const CONE = 0.25;
const AHEAD = 2.5;
export const LEAST = 10;

const bulk = (it: Piece) => Math.max(it.w, it.d, it.h ?? 0.8);

function seen(lines: Pick<Lines, 'clear'>, it: Piece, ex: number, ez: number, s: number) {
  const dx = it.x - ex, dz = it.z - ez, d = Math.hypot(dx, dz) || 1, r = Math.min(s / 2, 3) / d, slack = s / 2 + 0.5;
  return lines.clear(ex, ez, it.x, it.z, slack) || lines.clear(ex, ez, it.x - dz * r, it.z + dx * r, slack) || lines.clear(ex, ez, it.x + dz * r, it.z - dx * r, slack);
}

export function weight(lines: Pick<Lines, 'clear'>, it: Piece, eye: XZ, look: XZ, room = -1): number {
  const dx = it.x - eye[0], dz = it.z - eye[1], d = Math.hypot(dx, dz), s = bulk(it), gap = Math.max(0, d - s / 2);
  if (gap > VIEW) return 0;
  const facing = d > 0.01 ? (dx * look[0] + dz * look[1]) / d : 1;
  if (gap > 2.5 && facing + s / 2 / Math.max(d, 1) < CONE) return 0;
  const size = s / Math.max(1, d);
  if (gap > CLOSE && size < APPARENT) return 0;
  if (gap > 1.5 && !(room >= 0 && it.room === room) && !seen(lines, it, eye[0], eye[1], s)) {
    const ax = eye[0] + look[0] * AHEAD, az = eye[1] + look[1] * AHEAD;
    if (!lines.clear(eye[0], eye[1], ax, az, 0) || !seen(lines, it, ax, az, s)) return 0;
  }
  return size * (0.6 + 0.4 * Math.max(0, facing)) + (gap < CLOSE ? 1 : 0);
}

export function firstView(lines: Pick<Lines, 'clear'>, entry: readonly Patch[], eye: XZ, look: XZ, has: (k: string) => boolean = () => false, room = -1) {
  const best = new Map<string, number>();
  for (const p of entry) {
    if (Math.hypot(p.x - eye[0], p.z - eye[1]) - p.r > VIEW) continue;
    for (const it of p.items as Piece[]) {
      if (!it.model) continue;
      const w = weight(lines, it, eye, look, room);
      if (w > (best.get(it.model) ?? 0)) best.set(it.model, w);
    }
  }
  const ranked = [...best.keys()].sort((a, b) => best.get(b)! - best.get(a)!);
  const must = ranked.filter((k) => !has(k));
  if (must.length < LEAST) {
    const gap = new Map<string, number>(), had = new Set(must);
    for (const p of entry) for (const it of p.items) if (it.model && !had.has(it.model) && !has(it.model)) gap.set(it.model, Math.min(gap.get(it.model) ?? Infinity, Math.hypot(it.x - eye[0], it.z - eye[1])));
    must.push(...[...gap.keys()].sort((a, b) => gap.get(a)! - gap.get(b)!).slice(0, LEAST - must.length));
  }
  return { ranked, must };
}

export function byModel(patches: readonly Patch[], from: number): Patch[] {
  const out: Patch[] = [];
  for (const p of patches) {
    const by = new Map<string, Patch>();
    for (const it of p.items) {
      let q = by.get(it.model!);
      if (!q) { by.set(it.model!, (q = { i: from + out.length, room: p.room, x: it.x, z: it.z, r: 0, keys: new Set([it.model!]), items: [] })); out.push(q); }
      q.items.push(it);
      q.r = Math.max(q.r, Math.hypot(it.x - q.x, it.z - q.z) + Math.max(it.w, it.d) / 2);
    }
  }
  return out;
}

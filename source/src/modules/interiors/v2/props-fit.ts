import type { XZ } from '../../../core/data.ts';
import type { Item, Npc } from '../furnish.ts';
import { clamp, edgeDist, inPoly } from '../geom.ts';
import type { Choice } from '../match.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';

export type Model = NonNullable<ReturnType<Floor['exact']>> & Partial<Pick<Choice, 'e'>>;
type Spot = { x: number; z: number; yaw: number };
type Box = Spot & { w: number; d: number };

export function beside(it: Spot, side: number, fwd: number): XZ {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  return [it.x + side * c - fwd * s, it.z - side * s - fwd * c];
}
export function within(it: Spot, x: number, z: number): XZ {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = x - it.x, dz = z - it.z;
  return [dx * c - dz * s, -(dx * s + dz * c)];
}
export function gapTo(it: Box, x: number, z: number) {
  const [u, v] = within(it, x, z);
  return Math.hypot(Math.max(0, Math.abs(u) - it.w / 2), Math.max(0, Math.abs(v) - it.d / 2));
}
export function clash(a: Box, b: Box, slack = 0.02) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > Math.hypot(a.w, a.d) / 2 + Math.hypot(b.w, b.d) / 2) return false;
  for (const [p, q] of [[a, b], [b, a]]) {
    const [u, v] = within(p, q.x, q.z), t = q.yaw - p.yaw, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
    const hu = (c * q.w + s * q.d) / 2, hv = (s * q.w + c * q.d) / 2;
    if (Math.abs(u) >= p.w / 2 + hu - slack || Math.abs(v) >= p.d / 2 + hv - slack) return false;
  }
  return true;
}
const corners = (b: Box): XZ[] => [-1, 1].flatMap((i) => [-1, 1].map((j) => beside(b, (i * b.w) / 2, (j * b.d) / 2)));
export function behind(r: PRoom, it: Box) { const [x, z] = beside(it, 0, -it.d / 2); return edgeDist(r.poly, x, z); }

export function swapIn(it: Item, m: Model, [w, h, d]: [number, number, number], side = 0, y = it.y): Item {
  const [x, z] = beside(it, side, (d - it.d) / 2);
  return { ...it, x, z, y, w, h, d, model: m.key, seat: m.def.seat ?? it.seat, parts: w === m.def.size[0] ? m.def.parts : undefined };
}

export interface Here { r: PRoom; items: Item[]; npcs: Npc[]; keep: XZ[];   rug?: string }

export function roomFor(H: Here, was: Item, now: Item) {
  if (now.y + now.h > H.r.h - 0.05) return false;
  if (now.w <= was.w + 0.05 && now.d <= was.d + 0.05) return true;
  const [u, v] = within(was, now.x, now.z);
  if (Math.abs(u) + now.w / 2 <= was.w / 2 + 0.05 && Math.abs(v) + now.d / 2 <= was.d / 2 + 0.05) return true;
  for (const [x, z] of corners(now)) if (!inPoly(H.r.poly, x, z) || edgeDist(H.r.poly, x, z) < 0.08) return false;
  if (H.items.some((o) => o !== was && (o.solid || o.seat) && clash(now, o) && !clash(was, o, 0.1))) return false;
  if (H.npcs.some((n) => gapTo(now, n.x, n.z) < 0.35 && gapTo(now, n.x, n.z) < gapTo(was, n.x, n.z))) return false;
  if (H.keep.some(([x, z]) => gapTo(now, x, z) < 0.6)) return false;
  return !H.r.doors.some((q) => gapTo(now, q.at[0], q.at[1]) < q.w / 2 + 0.9);
}

const SQUEEZE = 0.85, STRETCH = 1.12;

export function stand(H: Here, it: Item, m: Model, row = false): Item[] | null {
  const [w, h, d] = m.def.size;
  const n = row ? Math.max(1, Math.floor(it.w / (w * SQUEEZE))) : 1;
  let across = 1;
  if (it.w < n * w) across = Math.max(SQUEEZE, it.w / (n * w));
  else if (row && n > 1) across = clamp(it.w / (n * w), 1, STRETCH);
  const deep = d > it.d ? Math.max(d * 0.9, it.d) : d;
  const out = Array.from({ length: n }, (_, i) => swapIn(it, m, [w * across, h, deep], (i - (n - 1) / 2) * w * across));
  return out.every((o) => roomFor(H, it, o)) ? out : null;
}

export function hang(H: Here, it: Item, m: Model, lo: number, hi: number, lift = it.y): Item[] | null {
  const [w, h, d] = m.def.size, top = H.r.h - 0.1, floor = Math.min(it.y, 0.8);
  const k = Math.min(hi, it.w / w, (top - floor) / h);
  if (k < lo) return null;
  const y = Math.max(floor, Math.min(lift, top - h * k));
  return [swapIn(it, m, [w * k, h * k, d * k], 0, y)];
}

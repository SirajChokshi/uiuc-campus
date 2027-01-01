import type { Polygon, XZ } from '../../../core/data.ts';
import { inPoly, inRect, inRing } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { HALF, type Plan, type Wall } from '../plan.ts';
import { authoredOn, baseOn, lidClear, lidTop } from './walkstair-lid.ts';
import { cutWells, laidOn, lowCuts, type Laid } from './walkstair-plan.ts';
import { aheadOf, beyond, sideOf } from './walkstair-spec.ts';

const LEAST = 0.005;
const LAP = 0.03, BACK = 0.03;
const STRIP = 0.05;

export interface HeadStrip { s0: number; s1: number; a0: number; a1: number; y0: number; y1: number; room: number }
export interface WalkHead { id: string; at: XZ; n: XZ; opening: number; ceiling: number; strips: HeadStrip[] }

const on = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];

function crossing(p: Plan, l: Laid, s: number) {
  let best: { ahead: number; wall: Wall; t: number; room: number } | null = null, bd = Infinity;
  for (const wall of p.walls) {
    const a = aheadOf(l, ...wall.a), b = aheadOf(l, ...wall.b), s0 = sideOf(l, ...wall.a), s1 = sideOf(l, ...wall.b);
    if (Math.abs(s1 - s0) < 0.01 || s < Math.min(s0, s1) - 1e-6 || s > Math.max(s0, s1) + 1e-6) continue;
    const t = ((s - s0) / (s1 - s0)) * wall.len, mid = a + ((b - a) * t) / wall.len;
    if (l.w.level ? mid < -0.3 || mid > 0.8 || Math.abs(b - a) > Math.abs(s1 - s0) : Math.abs(a) > 0.3 || Math.abs(b) > 0.3) continue;
    const sg = -wall.dz * l.n[0] + wall.dx * l.n[1] > 0 ? 1 : -1, room = sg > 0 ? wall.left : wall.right;
    if (room < 0 || Math.abs(mid) >= bd) continue;
    bd = Math.abs(mid);
    best = { ahead: aheadOf(l, ...on(wall, t, wall.left < 0 || wall.right < 0 ? 0 : sg * HALF)), wall, t, room };
  }
  return best;
}

export function walkHeads(p: Plan): WalkHead[] {
  const list = laidOn(p);
  if (!list.length) return [];
  const lows = lowCuts(p), y = baseOn(p.floor) + p.floor.y, out: WalkHead[] = [];
  const above = authoredOn(p.floor).filter((a) => !a.void && !a.flight && a.top === undefined && a.lo > y + 1.8).map((a) => ({ poly: p.frame.polyToLocal(a.poly), y: a.lo - y }));
  const roofs = new Map<number, Polygon[]>();
  const roofed = (room: number, x: number, z: number) => {
    if (room < 0) return false;
    let r = roofs.get(room);
    if (!r) roofs.set(room, (r = cutWells(p, p.rooms[room].poly, true)));
    return r.some((q) => inPoly(q, x, z));
  };
  for (const l of list) {
    const half = l.w.width / 2 + (l.w.level ? 0.1 : 0) + LAP, n = Math.ceil((2 * half) / STRIP), d = (2 * half) / n, strips: HeadStrip[] = [];
    let ceiling = Infinity;
    const mid = crossing(p, l, 0), own = mid?.room ?? p.roomAt(...beyond(l, 0.3, 0));
    for (let i = 0; i < n; i++) {
      const s0 = -half + i * d, s = s0 + d / 2, c = crossing(p, l, s), inside = Math.abs(s) < l.w.width / 2 + d / 2;
      if (!c && !inside) continue;
      if (c && !inside && !c.wall.cuts.some((q) => q.y0 < 0.1 && c.t >= q.t0 - LAP && c.t <= q.t1 + LAP)) continue;
      const w = c ?? mid, a1 = Math.max(0.1, w ? w.ahead + 0.005 : 0), [x, z] = beyond(l, a1 + 0.1, s);
      let room = c?.room ?? p.roomAt(x, z);
      if (!roofed(room, x, z) || list.some((q) => q !== l && !q.w.level && inRing(q.well, x, z))) {
        if (!inside || !roofed(own, ...beyond(l, a1 + 0.1, 0))) continue;
        room = own;
      }
      const low = lows.filter((q) => inRect(q.r, x, z));
      const y0 = Math.min(lidClear(p.floor, p.rooms[room].h), ...low.map((q) => q.clear));
      if (l.w.height - y0 < LEAST) continue;
      const top = Math.min(lidTop(p.floor), ...low.map((q) => q.top), ...above.filter((q) => inPoly(q.poly, x, z)).map((q) => q.y));
      const y1 = Math.min(l.w.height + LAP, top);
      if (y1 - y0 < LEAST) continue;
      ceiling = Math.min(ceiling, y0);
      const last = strips[strips.length - 1];
      if (last && last.room === room && Math.abs(last.s1 - s0) < 1e-6 && Math.abs(last.y0 - y0) < 1e-3 && Math.abs(last.y1 - y1) < 1e-3 && Math.abs(last.a1 - a1) < 0.01) {
        last.s1 = s0 + d; last.a1 = Math.max(last.a1, a1);
      } else strips.push({ s0, s1: s0 + d, a0: -BACK, a1, y0, y1, room });
    }
    if (strips.length) out.push({ id: l.w.id, at: l.at, n: l.n, opening: l.w.height, ceiling, strips });
  }
  return out;
}

const drawn = new WeakMap<Plan, WalkHead[]>();
export const headsOn = (p: Plan): readonly WalkHead[] => drawn.get(p) ?? [];

export function drawWalkHeads(p: Plan, M: Mesher, fin: readonly { wall: Mat; wc: number }[]) {
  const list = walkHeads(p);
  drawn.set(p, list);
  for (const h of list) for (const q of h.strips) {
    const f = fin[q.room] ?? fin[0], w = q.s1 - q.s0, d = q.a1 - q.a0;
    M.place(h.at[0], 0, h.at[1], Math.atan2(h.n[0], h.n[1]));
    const x = -(q.s0 + q.s1) / 2, z = (q.a0 + q.a1) / 2;
    M.box(f.wall, f.wc, x, q.y0, z, w, q.y1 - q.y0, d, 'b');
    M.quad(f.wall, shade(f.wc, 0.85), [x - w / 2, q.y0, q.a0], [w, 0, 0], [0, 0, d]);
  }
  M.place();
}

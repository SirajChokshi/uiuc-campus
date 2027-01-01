import type { Door, Model } from '../model.ts';
import { panesNear } from './clearance.ts';

interface Rect { s0: number; s1: number; y0: number; y1: number }
export interface Board { s: number; y: number; w: number; h: number }

const AIR = 0.08;
const near = <R extends Rect & { lip: number }>(l: R[]): Rect[] => l.map((p) => ({ s0: p.s0 - AIR, s1: p.s1 + AIR, y0: p.y0 - p.lip - AIR, y1: p.y1 + AIR }));
const free = (l: Rect[], b: Board) => !l.some((p) => p.s0 < b.s + b.w / 2 - 0.01 && p.s1 > b.s - b.w / 2 + 0.01 && p.y0 < b.y + b.h / 2 - 0.01 && p.y1 > b.y - b.h / 2 + 0.01);

const kept = new WeakMap<Door, Map<string, Board | null>>();
function once(o: Door, key: string, f: () => Board | null) {
  let m = kept.get(o);
  if (!m) kept.set(o, (m = new Map()));
  if (!m.has(key)) m.set(key, f());
  return m.get(key)!;
}
const plainDoor = (o: Door) => !o.wall.arc && !o.seat;

export function boardOver(model: Model, o: Door, b: Board, lo: number, hi: number, least: number): Board | null {
  if (!plainDoor(o)) return b;
  return once(o, `o${b.y}|${b.w}|${b.h}`, () => {
    const bottom = Math.min(lo, b.y - b.h / 2), top = Math.max(Math.min(hi, b.y + b.h / 2 + 1), b.y + b.h / 2);
    const found = panesNear(model, o, { s0: o.s - b.w / 2, s1: o.s + b.w / 2, y0: bottom, y1: top }), l = near(found);
    if (free(found, b)) return b;
    let best: Board | null = null, cost = Infinity;
    const w0 = Math.min(b.w, Math.max(least, 1.6, b.w * 0.55)), h0 = Math.min(b.h, 0.32);
    const widths = [b.w, ...l.map((p) => 2 * Math.max(p.s0 - o.s, o.s - p.s1))].filter((w) => w <= b.w && w >= w0 - 1e-6);
    for (const w of widths) {
      const col = l.filter((p) => p.s0 < o.s + w / 2 - 0.01 && p.s1 > o.s - w / 2 + 0.01).sort((p, q) => p.y0 - q.y0);
      let a = bottom;
      for (let k = 0; k <= col.length; k++) {
        const end = Math.min(top, col[k]?.y0 ?? top), room = end - a;
        if (k < col.length && col[k].y1 <= a) continue;
        if (room >= h0) {
          const h = Math.min(b.h, room), c = { s: o.s, y: Math.max(a + h / 2, Math.min(end - h / 2, b.y)), w, h };
          const price = (b.w - w) * 0.4 + (b.h - h) * 2 + Math.abs(c.y - b.y);
          if (price < cost) { best = c; cost = price; }
        }
        if (k < col.length) a = col[k].y1;
      }
    }
    return best;
  });
}

export function plaqueBeside(model: Model, o: Door, b: Board, gap: number, len: number, keep: number): Board | null {
  if (!plainDoor(o)) return b;
  return once(o, `p${b.s}|${b.y}`, () => {
    const found = panesNear(model, o, { s0: o.s - o.w / 2 - gap - 2, s1: o.s + o.w / 2 + gap + 2, y0: b.y - 0.6, y1: b.y + 0.6 }), l = near(found);
    if (free(found, b)) return b;
    const first = b.s > o.s ? 1 : -1;
    for (const [w, h] of [[b.w, b.h], [1.2, 0.5]]) for (const side of [first, -first]) {
      const edge = o.s + side * (o.w / 2);
      const at = side > 0 ? edge : -edge;
      for (const off of [gap, keep + 0.05 + w / 2, ...l.map((p) => (side > 0 ? p.s1 : -p.s0) - at + w / 2)]) {
        if (off < keep + w / 2 || off > gap + 1.5) continue;
        const c = { s: edge + side * off, y: b.y, w, h };
        if (c.s - w / 2 > 0.15 && c.s + w / 2 < len - 0.15 && free(l, c) && !model.doors!.some((d) => d !== o && d.wall === o.wall && Math.abs(d.s - c.s) < d.w / 2 + w / 2 + 0.2)) return c;
      }
    }
    return null;
  });
}

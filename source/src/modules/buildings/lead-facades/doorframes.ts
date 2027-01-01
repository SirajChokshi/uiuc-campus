import type { Door } from '../model.ts';

interface Rect { s0: number; s1: number; y0: number; y1: number }
interface Pane extends Rect { fixed: boolean }

const LEAST = 0.12;
const frames = new WeakMap<Door, number>();

const stock = (o: Door) => (o.wall.style.arch === 'house' ? 0.2 : 0.35);
export const framed = (o: Door) => o.kind === 'recess';
export const frameWidth = (o: Door) => frames.get(o) ?? stock(o);

export function frameBox(o: Door): Rect {
  const y = o.ground + o.rise, w = stock(o);
  return { s0: o.s - o.w / 2 - w, s1: o.s + o.w / 2 + w, y0: y, y1: y + o.h + w };
}

const room = (o: Door, p: Rect) => Math.max(Math.max(p.s0 - o.s, o.s - p.s1) - o.w / 2, p.y0 - (o.ground + o.rise + o.h));

export function fitFrame<T extends Pane>(o: Door, panes: T[]): T[] {
  const w = stock(o), least = Math.min(w, LEAST);
  const near = panes.filter((p) => p.y1 > o.ground + o.rise + 0.05 && room(o, p) < w);
  if (!near.length) return [];
  const gone = near.filter((p) => !p.fixed && room(o, p) < least);
  const left = Math.min(w, ...near.filter((p) => !gone.includes(p)).map((p) => room(o, p)));
  if (left < w) frames.set(o, Math.max(least, left));
  return gone;
}

import { beyond, type WalkStair } from './walkstair-spec.ts';

const SINK = 0.1, TOP = 2.5;

export function gateOf(w: Pick<WalkStair, 'at' | 'n' | 'y' | 'width' | 'height'>, side = 1) {
  const [x, z] = beyond(w, 0.15 * side), top = Math.min(TOP, w.height);
  return { c: { x, y: w.y + (top - SINK) / 2, z }, s: { x: w.width + 0.4, y: top + SINK, z: 0.1 } };
}


import { craftDoor } from '../realism/mf-craft-doors.ts';
import { window as glaze } from '../realism/mf-craft-windows.ts';
import { paint, part, type Brush } from '../realism/mf-parts-core.ts';
import type { KitWall, Surf } from '../realism/mf-site-kit.ts';

const ANY: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0], OVER = { over: true };
const alu = paint(0xc9cece), infill = paint(0x74787a), back = paint(0x262b2e);
const FOOT = 0.12, SILL = 0.85, FACE = 0.52;

const GROUPS: [number, number][] = [[0.6, 3.6], [4.3, 7.3]];
const ENTRY: [number, number] = [8.0, 10.23], LEAF = 9.11;
export const DOOR = (LEAF + ENTRY[1]) / 2;

function block(g: Brush, s0: number, s1: number, y0: number, y1: number, o1: number) {
  g.front(s0, s1, y0, y1, o1);
  if (g.lod > 0) return;
  g.q([s0, y1, 0], [s1, y1, 0], [s1, y1, o1], [s0, y1, o1], [0, 1, 0]);
  g.q([s0, y0, 0], [s1, y0, 0], [s1, y0, o1], [s0, y0, o1], [0, -1, 0], 0.7);
  g.q([s0, y0, 0], [s0, y0, o1], [s0, y1, o1], [s0, y1, 0], [-1, 0, 0], 0.85);
  g.q([s1, y0, 0], [s1, y0, o1], [s1, y1, o1], [s1, y1, 0], [1, 0, 0], 0.85);
}

function group(w: KitWall, a: number, b: number, n: number, head: number, out: number, skin: Surf) {
  const panel = { kind: 'fixed' as const, fill: 'panel' as const, fillSurf: infill };
  glaze(w, { s0: a, s1: b, y0: FOOT, y1: head }, { kind: 'fixed', lights: n, low: { size: SILL - FOOT - 0.1, across: Array.from({ length: n }, () => panel) }, frame: alu, frameW: 0.07, mullion: 0.08, depth: out - FACE, sill: false, reveal: skin, mount: 'open', o: out, over: true, lit: 0.9 });
  part(w, ANY, OVER, (g) => {
    g.use(back).front(a, b, FOOT, head, FACE - 0.12);
    g.use(alu).front(a, b, -0.3, FOOT + 0.01, FACE - 0.02);
  });
}

export function frontWall(w: KitWall, skin: Surf, out: number, top: number, service: [number, number], foot: number) {
  const head = top - 0.04;
  const holes: [number, number, number][] = [...GROUPS, ENTRY].map(([a, b]): [number, number, number] => [a, b, head]);
  holes.push([service[0], service[1], 2.34]);
  const blocks: [number, number, number, number][] = [];
  let t = 0;
  for (const [a, b, h] of holes) { blocks.push([t, a, -0.5, top], [a, b, h, top]); t = b; }
  blocks.push([t, w.length, -0.5, top]);
  part(w, ANY, OVER, (g) => {
    g.use(skin);
    for (const [a, b, y0, y1] of blocks) block(g, a, b, y0, y1, out);
    if (g.lod > 0) for (const x of [0, w.length]) g.q([x, -0.5, 0], [x, -0.5, out], [x, top, out], [x, top, 0], [x ? 1 : -1, 0, 0]);
    g.use(back).front(LEAF, ENTRY[1], -0.3, head, FACE - 0.12);
  }, (g) => {
    for (const [a, b, y0, y1] of blocks) if (y0 < 0) g.solid(a, b, y0, y1, 0, out);
    for (const [a, b] of [...GROUPS, [ENTRY[0], LEAF]]) g.solid(a, b, -0.5, 0.8, 0, out);
  });
  for (const [a, b] of GROUPS) group(w, a, b, 2, head, out, skin);
  group(w, ENTRY[0], LEAF, 1, head, out, skin);
  craftDoor(w, { s0: LEAF, s1: ENTRY[1], y0: foot, y1: head }, { kind: 'storefront', leaves: 1, transom: Math.max(0.15, head - foot - 2.15), mid: 1.0, color: alu, frame: alu, inside: true, o: FACE - 0.06, over: true, solid: false, closer: true });
}


import type { XZ } from '../../../core/data.ts';
import type { Shop } from '../fittings.ts';
import { SURF, at, edgeAB, pt2, shade, type P3, type Surf } from '../mesh.ts';
import type { Hollow } from '../place.ts';
import type { Edge } from '../poly.ts';

const CORNER: XZ = [-404.65, -645.35];

const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dim = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });
const CEIL = surf(0xc8c4ba, SURF.concrete), BEAM = surf(0xa8a49a, SURF.concrete), STOP = surf(0xc9a227, SURF.concrete);
const LINING = surf(0xd8d0c0, SURF.stucco), DADO = surf(0x8a867e, SURF.concrete);
const LINE = surf(0xe0dcd0), DARK = surf(0x34363a, SURF.metal), STEEL = surf(0x9a9c9a, SURF.metal);
const LAMP = surf(0xfff0d8, SURF.lamp), DIAL = surf(0xe2e2da), DOOR = surf(0x5c6a72), FRAME = surf(0xe4e0d6);
const CARTS = [surf(0x2f62aa), surf(0x3d7048), surf(0x2f62aa)];

export const isCarport = (h: Hollow) => h.kind === 'tuck_under' && h.sides.length === 2 && h.posts.length === 2 && h.posts.some(([x, z]) => Math.hypot(x - CORNER[0], z - CORNER[1]) < 0.5);

export function dressCarport(k: Shop, h: Hollow) {
  if (k.lod > 1 || !isCarport(h)) return;
  const facade = k.m.facade;
  k.m.facade = null;
  try { dress(k, h); } finally { k.m.facade = facade; }
}

function dress(k: Shop, h: Hollow) {
  const [short, long] = h.sides[0].s1 - h.sides[0].s0 < h.sides[1].s1 - h.sides[1].s0 ? h.sides : [h.sides[1], h.sides[0]];
  const e = edgeAB(pt2(long.e, long.s0), pt2(long.e, long.s1)), L = e.len, D = short.s1 - short.s0, top = h.top;
  const sOf = ([x, z]: XZ) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
  const oOf = ([x, z]: XZ) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
  const floor = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return h.ground(x, z) + 0.06; };
  const posts = h.posts.map((p) => [sOf(p), oOf(p)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const mid = posts[1][0], line = posts[1][1];
  const edges = [0.2, mid / 2, mid, L - 2.75];
  const carts = [L - 2.3, L - 1.62, L - 0.94];

  if (k.col) {
    const y = floor(L - 1.6, 0.5);
    k.col.ebox(e, L - 2.6, L - 0.64, y - 0.2, y + 1.05, 0.15, 0.85, 1);
    return;
  }
  const m = k.m, near = k.lod === 0;
  const flat = (s0: number, s1: number, o0: number, o1: number, y: number, up: number) =>
    m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
  const box = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 1) => m.ebox(e, s0, s1, y0, y1, o0, o1, open);
  const f = edgeAB(pt2(e, L, 0), pt2(e, L, D));

  for (const w of [e, f]) {
    const y = floor(L / 2, 0.2) + 0.9;
    m.paint(DADO).wall(w, 0, w.len - 0.01, y - 1.6, y, 0, 0, 0.015);
    m.paint(LINING).wall(w, 0, w.len - 0.01, y, top, 0, 0, 0.015);
  }

  m.paint(CEIL); flat(0.02, L, 0, D - 0.02, top - 0.02, -1);
  m.paint(BEAM);
  box(0.02, L, top - 0.3, top - 0.02, line - 0.2, line + 0.2, 2);
  box(posts[0][0] - 0.2, posts[0][0] + 0.2, top - 0.28, top - 0.02, 0, line - 0.2, 2);
  if (near) box(mid - 0.16, mid + 0.16, top - 0.24, top - 0.02, 0, line - 0.2, 2);

  const pack = (w: Edge, s: number, y: number) => {
    m.paint(DARK).ebox(w, s - 0.2, s + 0.2, y + 0.08, y + 0.2, 0, 0.22);
    m.paint(LAMP).ebox(w, s - 0.16, s + 0.16, y - 0.1, y + 0.08, 0.02, 0.19, 2);
  };

  for (let i = 0; i < 3; i++) {
    const c = (edges[i] + edges[i + 1]) / 2, s = edges[i + 1], y = floor(c, 1.3), o = 3.2;
    if (near) { m.paint(DARK); box(c - 0.14, c + 0.14, top - 0.08, top - 0.02, o - 0.66, o + 0.66, 2); }
    m.paint(LAMP); box(c - 0.1, c + 0.1, top - 0.14, top - (near ? 0.08 : 0.02), o - 0.6, o + 0.6, 2);
    if (i !== 1) pack(e, c, top - 0.55);
    m.paint(LINE);
    for (let a = 0.3; a < D - 0.5; a += 1.4) {
      const b = Math.min(a + 1.4, D - 0.1), P = (u: number, v: number): P3 => at(e, u, floor(u, v) + 0.025, v);
      m.faceTo([P(s - 0.05, a), P(s + 0.05, a), P(s + 0.05, b), P(s - 0.05, b)], 0, 1, 0);
    }
    m.paint(STOP); box(c - 0.9, c + 0.9, y - 0.1, y + 0.14, 1.18, 1.42);
  }

  carts.forEach((c, i) => {
    const y = floor(c, 0.5);
    m.paint(CARTS[i]); box(c - 0.28, c + 0.28, y + 0.06, y + 0.98, 0.2, 0.82, 3);
    m.paint(dim(CARTS[i], 0.72)); box(c - 0.31, c + 0.31, y + 0.98, y + 1.06, 0.16, 0.86, 0);
    if (near) { m.paint(DARK); box(c - 0.3, c + 0.3, y - 0.03, y + 0.2, 0.18, 0.38); }
  });

  const g = floor(L - 1.6, 0.2), mc = L - 1.6;
  m.paint(STEEL); box(mc - 0.75, mc + 0.75, g + 1.3, g + 2.05, 0, 0.15, 0);
  if (near) {
    box(mc - 0.05, mc + 0.05, g + 2.05, top - 0.02, 0, 0.1, 3);
    box(0.3, mc - 0.75, top - 0.2, top - 0.15, 0, 0.06, 0);
    m.paint(DIAL);
    for (const d of [-0.54, -0.18, 0.18, 0.54]) for (const y of [1.5, 1.85]) box(mc + d - 0.08, mc + d + 0.08, g + y - 0.08, g + y + 0.08, 0.15, 0.21, 0);
  }

  const c = 3.0, b = floor(L - 0.2, c);
  m.paint(DOOR).wall(f, c - 0.47, c + 0.47, b - 0.1, b + 2.1, 0, 0, 0.04);
  if (near) {
    m.paint(FRAME);
    m.ebox(f, c - 0.57, c - 0.47, b - 0.1, b + 2.2, 0, 0.08, 1);
    m.ebox(f, c + 0.47, c + 0.57, b - 0.1, b + 2.2, 0, 0.08, 1);
    m.ebox(f, c - 0.47, c + 0.47, b + 2.1, b + 2.2, 0, 0.08, 0);
    m.paint(STEEL).ebox(f, c + 0.3, c + 0.4, b + 1.0, b + 1.05, 0.04, 0.11);
  }
  pack(f, c + 1.0, b + 2.0);
}

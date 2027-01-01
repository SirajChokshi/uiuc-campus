import { ROOM, SURF, type Door, type Edge } from './_api.ts';
import { ALL, BAY, BOT, CX, CZ, L, MAT, R, RECESS, SOFFIT, TOP, edge, tone, type Draw } from './_scott-hall-kit.ts';
import { glazing } from './_scott-hall-wall.ts';

const GREY = tone(0x9a9c9a), LIGHT = tone(0xc4c6c4);

type Line = number[][];
const O: Line = [[0.3, 0], [0.7, 0], [1, 0.25], [1, 0.75], [0.7, 1], [0.3, 1], [0, 0.75], [0, 0.25], [0.3, 0]];
const GLYPH: Record<string, Line[]> = {
  S: [[[0.95, 0.85], [0.75, 1], [0.25, 1], [0.05, 0.85], [0.05, 0.65], [0.25, 0.52], [0.75, 0.48], [0.95, 0.35], [0.95, 0.15], [0.75, 0], [0.25, 0], [0.05, 0.15]]],
  C: [[[1, 0.8], [0.75, 1], [0.3, 1], [0, 0.75], [0, 0.25], [0.3, 0], [0.75, 0], [1, 0.2]]],
  O: [O],
  T: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]],
  H: [[[0.05, 0], [0.05, 1]], [[0.95, 0], [0.95, 1]], [[0.05, 0.5], [0.95, 0.5]]],
  A: [[[0, 0], [0.5, 1], [1, 0]], [[0.2, 0.38], [0.8, 0.38]]],
  L: [[[0.15, 1], [0.15, 0], [0.9, 0]]],
  F: [[[0.9, 1], [0.1, 1], [0.1, 0]], [[0.1, 0.5], [0.75, 0.5]]],
  D: [[[0.05, 0], [0.05, 1], [0.55, 1], [0.95, 0.75], [0.95, 0.25], [0.55, 0], [0.05, 0]]],
};

function letters(d: Draw, text: string, s: number, y: number, gap: number, h: number, o: number, depth: number) {
  const w = h * 0.72, r = h * 0.09;
  [...text].forEach((c, i) => {
    const x0 = s + (i - (text.length - 1) / 2) * gap - w / 2, y0 = d.y0 + y - h / 2;
    for (const line of GLYPH[c] ?? []) for (let j = 1; j < line.length; j++) {
      const ax = x0 + line[j - 1][0] * w, ay = y0 + line[j - 1][1] * h, bx = x0 + line[j][0] * w, by = y0 + line[j][1] * h;
      const l = Math.hypot(bx - ax, by - ay), ux = ((bx - ax) / l) * r, uy = ((by - ay) / l) * r;
      const A: [number, number] = [ax - ux * 0.7 + uy, ay - uy * 0.7 - ux], B: [number, number] = [bx + ux * 0.7 + uy, by + uy * 0.7 - ux];
      const C: [number, number] = [bx + ux * 0.7 - uy, by + uy * 0.7 + ux], D: [number, number] = [ax - ux * 0.7 - uy, ay - uy * 0.7 + ux];
      d.p.poly([A, B, C, D], o);
      if (depth && d.q === 3) {
        d.p.quad([...A, o, ...B, o, ...B, o - depth, ...A, o - depth], uy, -ux, 0, 0.9, 0.7);
        d.p.quad([...D, o, ...C, o, ...C, o - depth, ...D, o - depth], -uy, ux, 0, 0.9, 0.7);
      }
    }
  });
}

function name(d: Draw, e: Edge, s: number) {
  d.on(e);
  const text = 'SCOTT HALL', gap = 0.34, half = (text.length * gap) / 2, y = SOFFIT + 0.3;
  d.use(MAT.door);
  for (const dy of [-0.04, 0.04]) d.box(s - half - 0.05, s + half + 0.05, y + dy - 0.008, y + dy + 0.008, 0.02, 0.06, TOP | BOT);
  d.use(MAT.dark);
  if (d.q >= 2) letters(d, text, s, y, gap, 0.14, 0.09, 0.03);
  else d.face(s - half, s + half, y - 0.05, y + 0.05, 0.07);
  d.use(tone(0x45423f)).box(s - 0.2, s + 0.2, y + 0.16, y + 0.54, 0, 0.22);
  d.use(tone(0xb8b4a8, SURF.lamp)).face(s - 0.16, s + 0.16, y + 0.2, y + 0.4, 0.226);
  d.use(MAT.lamp).quad([s - 0.16, y + 0.155, 0.05, s + 0.16, y + 0.155, 0.05, s + 0.16, y + 0.155, 0.2, s - 0.16, y + 0.155, 0.2], 0, -1, 0);
}

export function names(d: Draw) {
  if (d.q === 0) return;
  const east = edge(8.88, 3, 8.88, -3), west = edge(-8.88, -3, -8.88, 3), south = edge(-8.67, 6.1, 8.67, 6.1);
  name(d, east, 4 * BAY);
  name(d, west, 2 * BAY);
  name(d, south, 9.67 * BAY);
  d.on(east);
  const s = 4.7 * BAY, y = SOFFIT + 0.85;
  d.use(tone(0xf0f0ec)).box(s - 0.22, s + 0.22, y - 0.3, y + 0.3, 0, 0.04);
  d.use(tone(0xc8201c)).face(s - 0.2, s + 0.2, y - 0.28, y + 0.28, 0.046);
  d.use(tone(0xf4f4f0));
  d.face(s - 0.035, s + 0.035, y - 0.12, y + 0.0, 0.052);
  d.p.poly([[s - 0.11, d.y0 + y - 0.11], [s, d.y0 + y - 0.23], [s + 0.11, d.y0 + y - 0.11]], 0.052);
  if (d.q >= 2) letters(d, 'FDC', s, y + 0.14, 0.12, 0.13, 0.052, 0);
}

export const JAMB = 0.07;
const BLUE = tone(0x1f4e9a), PAPER = tone(0xe4e2da);

export function doorway(d: Draw, o: Door) {
  if (d.q === 0) return;
  d.on(o.wall.e);
  const y = o.ground + o.rise - d.y0, a = o.s - o.w / 2, b = o.s + o.w / 2, top = y + o.h, g = d.q >= 2 ? -0.18 : 0.02, f = g + 0.05;
  const glazed = o.leaf === 'glass', pair = o.w >= 1.5, n = pair ? 2 : 1, lw = o.w / n;
  if (glazed) {
    const G = glazing(d, 'door', { bay: 3.6, w: 1.9, h: 2.3, sill: 0.05, pitch: 3.0, room: ROOM.hall, lit: 0.9, cols: 1 });
    d.glass(G.id, G.bay, a, b, y, top, g, o.s - 1.8, y - G.sill);
  } else d.use(tone(0x8d8a82)).face(a, b, y, top, g, 0.9);
  d.use(glazed ? MAT.door : tone(0x5d5a55));
  d.box(a - JAMB, a, y - 0.1, top + JAMB, g, f + 0.02, R);
  d.box(b, b + JAMB, y - 0.1, top + JAMB, g, f + 0.02, L);
  d.box(a, b, top, top + JAMB, g, f + 0.02, BOT);
  if (d.q < 2) return;
  d.use(MAT.paving).box(a - JAMB, b + JAMB, y - 0.5, y + 0.06, g, 0.02, TOP);
  for (let i = 0; i < n; i++) {
    const p = a + i * lw, q = p + lw, pull = i % 2 ? p + 0.16 : q - 0.16, mid = (p + q) / 2;
    if (glazed) {
      d.use(MAT.door);
      d.frame(p, q, y, top, 0.1, f, g, ALL, 0.26);
      d.rail(y + 1.0, 0.09, p + 0.1, q - 0.1, f - 0.006, g);
      d.use(tone(0xd4d6d6));
      d.box(pull - 0.015, pull + 0.015, y + 0.82, y + 1.28, f + 0.04, f + 0.07);
      for (const k of [0.86, 1.22]) d.box(pull - 0.012, pull + 0.012, y + k, y + k + 0.025, f, f + 0.05, L | R);
      if (i) d.use(BLUE).face(mid - 0.06, mid + 0.06, y + 1.42, y + 1.54, g + 0.012);
      else d.use(PAPER).face(mid - 0.11, mid + 0.11, y + 1.42, y + 1.54, g + 0.012);
    } else {
      d.use(tone(0x2c3438, SURF.glass)).face(mid - 0.12, mid + 0.12, y + 1.2, y + 1.9, g + 0.01);
      d.use(MAT.steel).box(pull - 0.06, pull + 0.06, y + 0.98, y + 1.02, g, g + 0.07);
      d.use(GREY).face(p + 0.03, q - 0.03, y + 0.08, y + 0.33, g + 0.008);
    }
  }
  if (pair) d.use(MAT.dark).face(o.s - 0.008, o.s + 0.008, y, top, glazed ? f + 0.004 : g + 0.01);
  if (!glazed) return;
  const flip = b + 0.6 < o.wall.e.len ? 1 : -1, side = flip > 0 ? b + 0.35 : a - 0.35, other = flip > 0 ? a - 0.55 : b + 0.55;
  d.use(MAT.dark).box(side - 0.05, side + 0.05, y + 1.12, y + 1.27, 0, 0.04);
  d.use(tone(0xd23a2a, SURF.lamp)).face(side - 0.015, side + 0.015, y + 1.23, y + 1.25, 0.045);
  d.use(MAT.door).box(side - 0.075, side + 0.075, y + 0.9, y + 1.05, 0, 0.025);
  d.use(BLUE).face(side - 0.045, side + 0.045, y + 0.93, y + 1.02, 0.03);
  if (other < 0.3 || other > o.wall.e.len - 0.3) return;
  d.use(MAT.dark).box(other - 0.18, other + 0.18, y + 1.32, y + 1.74, 0, 0.02);
  d.use(PAPER).face(other - 0.16, other + 0.16, y + 1.34, y + 1.72, 0.025);
  d.use(tone(0x1f2a4a)).face(other - 0.16, other + 0.16, y + 1.63, y + 1.72, 0.03);
  d.use(tone(0x8a8a88));
  for (let i = 0; i < 5; i++) d.face(other - 0.12, other + 0.12 - (i % 2) * 0.07, y + 1.57 - i * 0.045, y + 1.585 - i * 0.045, 0.03);
}

function louver(d: Draw, s: number, y: number, w: number, h: number) {
  d.use(GREY).box(s - w / 2, s + w / 2, y, y + h, 0, 0.05);
  d.use(tone(0x55585a, SURF.louver)).face(s - w / 2 + 0.06, s + w / 2 - 0.06, y + 0.06, y + h - 0.06, 0.056);
}

function cabinet(d: Draw, s: number, y: number, w: number, h: number, deep = 0.18, c = GREY) {
  d.use(c).box(s - w / 2, s + w / 2, y, y + h, 0, deep);
  if (d.q === 3) d.use(tone(0x6a6c6c)).face(s + w / 2 - 0.08, s + w / 2 - 0.05, y + h / 2 - 0.05, y + h / 2 + 0.05, deep + 0.005);
}

function conduit(d: Draw, s: number, y0: number, y1: number) { d.use(GREY).post(s, 0.04, y0, y1, 0.06, 0.02); }

const here = (d: Draw, x: number, z: number) => {
  const b = d.k.mass.box, X = CX + x * BAY, Z = CZ + z * BAY;
  return X > b.minX && X < b.maxX && Z > b.minZ && Z < b.maxZ;
};

function stairExit(d: Draw, e: Edge, x: number) {
  d.on(e);
  const s = d.s(x, 3), y = d.ground(s) + 0.05;
  d.use(tone(0x4a4d50)).box(s - 0.56, s + 0.56, y - 0.3, y + 2.2, 0, 0.06, L | R | TOP);
  d.use(tone(0x7d807e)).face(s - 0.48, s + 0.48, y, y + 2.12, 0.066, 0.9);
  d.use(tone(0x2c3438, SURF.glass)).face(s - 0.1, s + 0.1, y + 1.2, y + 1.9, 0.072);
  d.use(MAT.steel).box(s + 0.3, s + 0.42, y + 1.0, y + 1.04, 0.066, 0.12);
}

export function fittings(d: Draw) {
  if (d.q < 2) return;
  if (here(d, 0, -4)) {
    d.on(edge(7.45, -1.6, 7.45, -3)); louver(d, 2.6, 1.75, 1.0, 0.85);
    d.on(edge(-7.45, -3, -7.45, -1.6)); louver(d, 2.5, 1.75, 1.0, 0.85);
    d.on(edge(8.67, -4, 8.67, -6.1));
    cabinet(d, 5.6, 1.0, 0.6, 1.1, 0.22, LIGHT); cabinet(d, 6.3, 1.4, 0.4, 0.5); conduit(d, 5.6, -0.2, 1.0); conduit(d, 6.3, -0.2, 1.4);
    d.on(edge(8.88, -3, 7.45, -3));
    d.use(tone(0xb08a3c, SURF.metal));
    d.box(1.2, 1.6, 0.7, 1.0, 0, 0.12); d.box(1.22, 1.36, 0.78, 0.92, 0.12, 0.3); d.box(1.44, 1.58, 0.78, 0.92, 0.12, 0.3);
    d.on(edge(8.5, -6.1 + RECESS / BAY, -8.5, -6.1 + RECESS / BAY));
    const s = d.s(6, 0), g = d.ground(s, 2);
    d.use(MAT.dark).box(s - 0.15, s + 0.15, g + 2.38, g + 2.55, 0, 0.18);
    d.use(MAT.lamp).face(s - 0.12, s + 0.12, g + 2.4, g + 2.48, 0.186);
    louver(d, d.s(7.5, 0), 1.5, 1.0, 0.7);
    for (const k of [-1.4, 1.4]) { const [x, , z] = d.at(s + k, 0, 1.4); d.m.paint(tone(0xc8a020)); d.m.cyl(x, d.y0 + g - 0.2, z, 0.08, 0.08, 1.1, 8); }
  }
  if (here(d, 5, 4.5)) {
    d.on(edge(9.15, 4, 9.15, 3));
    cabinet(d, 2.2, 1.6, 0.45, 1.4, 0.16, LIGHT); cabinet(d, 1.4, 1.9, 0.4, 0.5); cabinet(d, 1.6, 0.9, 0.7, 0.4); conduit(d, 1.4, 1.3, 1.9); conduit(d, 2.2, -0.2, 1.6);
    cabinet(d, 1.3, 0.5, 0.3, 0.3, 0.1, LIGHT);
    d.on(edge(7.45, 3, 7.45, 1.6)); louver(d, 2.5, 1.75, 0.9, 0.8);
    stairExit(d, edge(7.45, 3, 9.15, 3), 8);
  }
  if (here(d, -5, 4.5)) {
    d.on(edge(-7.45, 1.6, -7.45, 3)); louver(d, 2.6, 1.75, 0.9, 0.8);
    stairExit(d, edge(-9.15, 3, -7.45, 3), -8);
    d.on(edge(-8.67, 4, -8.67, 6.1));
    cabinet(d, 3, 1.0, 0.6, 1.0); conduit(d, 3, -0.4, 1.0);
  }
}

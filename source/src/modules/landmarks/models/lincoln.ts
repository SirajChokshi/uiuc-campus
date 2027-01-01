import { Edge, M, edgesOf, mat, rect, sides, tint, type Kit, type Mat, type P2, type SignSpec, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const CX = -83.5, CZ = 98.8, YAW = Math.PI / 180;
const C = Math.cos(YAW), S = Math.sin(YAW);
const toW = (x: number, z: number): P2 => [CX + x * C + z * S, CZ - x * S + z * C];
const toL = (x: number, z: number): P2 => { x -= CX; z -= CZ; return [x * C - z * S, x * S + z * C]; };

const brick = mat('brick', 0x91503f);
const brickLow = mat('brick', 0x8a4b3c);
const brickArch = mat('brick', 0x7d4234);
const brickD = mat('brick', 0x6a3a2f);
const tc = mat('plain', 0xddd5c2);
const tcField = mat('plain', 0xcfc6b1);
const tcDark = mat('plain', 0xa89d86);
const stone = mat('concrete', 0xcfc8b8);
const slate = mat('slate', 0x6f7075);
const copper = mat('plain', 0x557d6c, { r: 0.55, m: 0.25 });
const copperD = mat('plain', 0x3a5249, { r: 0.6, m: 0.2 });
const bronze = mat('plain', 0x2f3a33, { r: 0.5, m: 0.4 });
const doorCu = mat('plain', 0x9a5a44, { r: 0.45, m: 0.35 });
const doorCuD = mat('plain', 0x6b3a2e, { r: 0.5, m: 0.3 });
const frame = mat('plain', 0xd8d2c2, { r: 0.5 });
const redFrame = mat('plain', 0x6e332b, { r: 0.5 });
const oak = mat('wood', 0x7a5232);
const glass = mat('glass', 0x3a444c);
const bulb = mat('plain', 0xffe6b8, { glow: 3 });
const flatRoof = mat('concrete', 0x55575a);

const WX = 30.5, WZ = 35.5, OVER = 1.6, REC = 17.5, RIN = 1;
const PL = 1.1, B0 = 4.45, B1 = 5.2, EAVE = 15.5, GUT = 16.1, RUN = 9.5, PITCH = 0.41, RIDGE = GUT + RUN * PITCH;
const LOW = 3.5, PORCH = 3.5;

const carved = (text: string): SignSpec => ({ text, fg: 0x5c5038, font: 'serif' });
const NAME = carved('LINCOLN HALL');

const QUOTES: Record<number, string> = {
  1: 'LET EVERY MAN REMEMBER\nTHAT TO VIOLATE THE LAW IS TO\nTRAMPLE ON THE BLOOD OF HIS FATHER\nAND TO TEAR THE CHARTER OF HIS OWN\nAND HIS CHILDRENS LIBERTY',
  2: 'FREE LABOR\nINSISTS ON UNIVERSAL EDUCATION',
};

const oval = (cx: number, cy: number, rx: number, ry: number, n = 10): P2[] =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 2 * Math.PI) * rx, cy + Math.sin((i / n) * 2 * Math.PI) * ry]);
const disc = (k: Kit, m: Mat, cx: number, cy: number, rx: number, ry: number, z: number, n = 10) =>
  k.poly(m, oval(cx, cy, rx, ry, n).map(([x, y]): V3 => [x, y, z]));

const ground = (k: Kit, x: number, z: number) => { const g = k.terrain(x, z); return Number.isFinite(g) ? Math.max(-2, Math.min(0.8, g)) : 0; };

function flight(k: Kit, cx: number, w: number, top: number, d0: number) {
  k.box(stone, cx - w / 2, -3, 0, cx + w / 2, top, d0, 'bn');
  k.solid(cx - w / 2, -3, 0, cx + w / 2, top, d0);
  let end = d0;
  k.at(0, 0, d0, 0, () => { end = d0 + k.steps(stone, cx, w, top, 0, 0.34, 'ground'); });
  return end;
}

type Span = [u0: number, u1: number];

function sash(k: Kit, g: Mat, fr: Mat, a: number, y0: number, b: number, y1: number, z: number) {
  k.panel(g, a, y0, b, y1, z + 0.04);
  const y = (y0 + y1) / 2;
  if (k.mid) k.panel(fr, a, y - 0.05, b, y + 0.05, z + 0.08);
  if (!k.hi) return;
  const f = 0.07, q = z + 0.08;
  k.panel(fr, a, y0 + f, a + f, y1 - f, q); k.panel(fr, b - f, y0 + f, b, y1 - f, q);
  k.panel(fr, a, y1 - f, b, y1, q); k.panel(fr, a, y0, b, y0 + f, q);
}

function trio(k: Kit, u: number, y0: number, y1: number, z: number) {
  const g = k.glassFor({ glass, lit: 0.3 });
  if (k.lo) return k.panel(tint(g, 1.25), u - 1.58, y0, u + 1.58, y1, z + 0.05);
  for (const i of [-1, 0, 1]) { const c = u + i * 1.12; sash(k, g, frame, c - 0.46, y0, c + 0.46, y1, z); }
}

function lowWin(k: Kit, u: number, n: number, spans: Span[], y0 = PL, y1 = LOW, sw = 0.92) {
  const g = k.glassFor({ glass, lit: 0.3 }), p = sw + 0.2, h = (n * p) / 2 + 0.05;
  spans.push([u - h - 0.2, u + h + 0.2]);
  if (k.lo) return k.panel(g, u - h, y0, u + h, y1, 0.06);
  k.panel(redFrame, u - h, y0, u + h, y1, 0.04);
  for (let i = 0; i < n; i++) {
    const c = u + (i - (n - 1) / 2) * p;
    sash(k, g, tint(frame, 0.9), c - sw / 2, y0, c + sw / 2, y1 - 0.08, 0.04);
  }
  if (k.lo) return;
  if (k.hi) for (const s of [-1, 1]) k.relief(brickLow, u + s * h, y0, u + s * (h + 0.2), y1, 0.18);
  if (n < 3) { k.relief(brickArch, u - h - 0.2, y1, u + h + 0.2, y1 + 0.3, 0.18); return; }
  const t = B0, o = h + 0.2;
  if (!k.hi) { k.relief(brickArch, u - h - 0.2, y1, u + h + 0.2, t, 0.18); return; }
  k.extrude(tint(brickArch, 0.85), [[u - h - 0.2, y1], [u + h + 0.2, y1], [u + o + 0.2, t], [u - o - 0.2, t]], 0, 0.18);
  for (let i = 0; i < 9; i++) {
    const at = (f: number, w: number) => u + (f * 2 - 1) * w, f0 = i / 9 + 0.004, f1 = (i + 1) / 9 - 0.004;
    k.poly(tint(brick, i % 2 ? 0.9 : 0.98), [[at(f0, h + 0.2), y1, 0.21], [at(f1, h + 0.2), y1, 0.21], [at(f1, o + 0.2), t, 0.21], [at(f0, o + 0.2), t, 0.21]]);
  }
}

function scene(k: Kit, u: number, seed: number) {
  let s = (seed + 3) * 7919;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const back = mat('plain', 0xb5ab96);
  k.panel(back, u - 1.15, 8.95, u + 1.15, 10.08, 0.13);
  k.relief(tc, u - 1.15, 8.9, u + 1.15, 9.02, 0.1, 0.09);
  if (seed % 3 === 0) for (const x of [-0.95, 0.95]) k.relief(tcField, u + x - 0.08, 9.02, u + x + 0.08, 9.98, 0.04, 0.1);
  const n = 4 + (seed % 2);
  for (let i = 0; i < n; i++) {
    const x = u - 0.8 + (1.6 * (i + 0.5)) / n + (rnd() - 0.5) * 0.15, seated = rnd() < 0.3, h = seated ? 0.58 : 0.74 + rnd() * 0.1;
    k.at(x, 9.02, 0.13, 0, () => k.rotZ((rnd() - 0.5) * 0.3, () => {
      k.ball(tc, 0, h * 0.48, 0, seated ? 0.22 : 0.14, h * 0.5, 0.04, 8);
      k.ball(tc, 0, h * 0.74, 0.005, 0.17, 0.13, 0.04, 8);
      k.ball(tc, 0.01, h - 0.01, 0.01, 0.075, 0.095, 0.045, 8);
    }));
  }
}

function dormer(k: Kit, x: number, z: number, s: number, y: number) {
  k.face(x, z, 0, -s, () => {
    k.box(mat('plain', 0x8e8c88), -2, y - 0.4, -5, 2, y + 1.5, 0, 'bnt');
    k.quad(slate, [-2.15, y + 1.5, 0.15], [2.15, y + 1.5, 0.15], [2.15, y + 2.2, -5.2], [-2.15, y + 2.2, -5.2]);
    k.polyTo(slate, [[2, y + 1.5, 0], [2, y + 1.5, -5], [2, y + 2.17, -5]], [1, 0, 0]);
    k.polyTo(slate, [[-2, y + 1.5, 0], [-2, y + 1.5, -5], [-2, y + 2.17, -5]], [-1, 0, 0]);
    if (k.hi) for (const c of [-1.2, 0, 1.2]) k.win(c, y + 0.3, { w: 0.95, h: 1, trim: null, frame, cols: 1, rows: 2 });
    else k.panel(glass, -1.7, y + 0.3, 1.7, y + 1.3, 0.04);
  });
}

type Fill = number | string | null;

function bay(k: Kit, u: number, fill: Fill, spans: Span[] | null) {
  const w = 1.88;
  k.panel(tcField, u - w, B1, u + w, 13.8, 0.05);
  trio(k, u, 5.3, 8.5, 0.05);
  trio(k, u, 10.4, 13.45, 0.05);
  if (spans) lowWin(k, u, 3, spans);
  if (k.lo) return;
  k.relief(tc, u - w - 0.05, 13.62, u + w + 0.05, 13.9, 0.2);
  k.relief(tc, u - 1.75, 10.2, u + 1.75, 10.4, 0.22);
  for (const g of [-1, 1]) k.relief(tc, u + g * w, B1, u + g * (w - 0.24), 13.62, 0.18);
  if (!k.hi) {
    for (const g of [-0.56, 0.56]) { k.panel(tc, u + g - 0.1, 5.3, u + g + 0.1, 8.5, 0.17); k.panel(tc, u + g - 0.1, 10.4, u + g + 0.1, 13.45, 0.17); }
    if (typeof fill === 'number') k.panel(tcDark, u - 1.15, 8.95, u + 1.15, 10.05, 0.09);
    else for (const g of [-1, 1]) disc(k, tc, u + g * 1.42, 9.5, 0.2, 0.42, 0.09, 6);
    return;
  }
  k.relief(tc, u - 1.64, B1, u + 1.64, 5.3, 0.16);
  k.relief(tc, u - 1.64, 8.8, u + 1.64, 10.2, 0.09);
  k.relief(tc, u - 1.64, 8.5, u + 1.64, 8.6, 0.12);
  k.relief(tc, u - 1.64, 8.6, u + 1.64, 8.8, 0.14);
  if (typeof fill !== 'number') for (let i = 0; i < 10; i++) {
    const x = u - 1.2 + i * 0.24;
    k.poly(tcDark, [[x - 0.12, 8.63, 0.18], [x + 0.02, 8.63, 0.18], [x + 0.16, 8.77, 0.18], [x + 0.02, 8.77, 0.18]]);
  }
  k.relief(tc, u - 1.64, 13.45, u + 1.64, 13.62, 0.15);
  for (const g of [-0.56, 0.56]) {
    k.relief(tc, u + g - 0.09, 5.3, u + g + 0.09, 8.5, 0.15); k.relief(tc, u + g - 0.09, 10.4, u + g + 0.09, 13.45, 0.15);
    for (const y of [8.3, 13.25]) k.relief(tc, u + g - 0.14, y, u + g + 0.14, y + 0.18, 0.2);
  }
  for (const g of [-1, 1]) {
    const x = u + g * 1.41;
    k.extrude(tcDark, oval(x, 9.52, 0.22, 0.52, 10), 0.09, 0.15);
    k.extrude(tc, oval(x, 9.52, 0.15, 0.42, 10), 0.15, 0.21);
  }
  if (typeof fill === 'number') { scene(k, u, fill); return; }
  k.relief(tc, u - 1.17, 8.98, u + 1.17, 10.08, 0.05, 0.09);
  if (fill) k.sign(carved(fill), u, 9.53, 2.2, 1, 0.18);
  else {
    const ink = mat('plain', 0xb9ad94), rows = 2 + (Math.round(u * 7) % 3);
    for (let r = 0; r < rows; r++) {
      const y = 9.53 + (r - (rows - 1) / 2) * 0.18, l = r === rows - 1 || (r === 0 && rows > 2) ? 0.9 : 0.6;
      k.panel(ink, u - l, y - 0.035, u + l, y + 0.035, 0.17);
    }
  }
}

function pier(k: Kit, u: number, w: number) {
  if (k.lo) return;
  k.relief(brick, u - w / 2, B1, u + w / 2, 14.2, 0.14);
  k.panel(tc, u - 0.2, 13.55, u + 0.2, 13.95, 0.18);
}

function westMiddle(k: Kit, c: number, spans: Span[], free: (u: number) => boolean) {
  const p = 3.4;
  for (let i = 0; i < 10; i++) {
    const u = c + (i - 4.5) * p;
    for (const [y0, y1] of [[B1, 8.7], [10.2, 13.6]]) {
      sash(k, k.glassFor({ glass, lit: 0.3 }), frame, u - 0.68, y0, u + 0.68, y1, 0.01);
      if (k.mid && y0 > 10) k.relief(tc, u - 0.78, y0 - 0.14, u + 0.78, y0, 0.16);
      if (k.hi) for (const s of [-1, 1]) k.relief(brickLow, u + s * 0.68, y0, u + s * 0.8, y1, 0.13);
    }
    if (Math.abs(u - c) > PORCH + 0.8 && free(u)) lowWin(k, u, 1, spans, 1.6, LOW + 0.1, 1.15);
    if (i) pier(k, u - p / 2, 0.8);
  }
}

function westEnd(k: Kit, c: number, spans: Span[], free: (u: number) => boolean) {
  for (const o of [-3.7, 0, 3.7]) {
    const u = c + o, h = o ? 0.8 : 1.05, sw = h - 0.07;
    for (const [y0, y1] of [[B1, 8.4], [10.3, 13.3]]) {
      const g = k.glassFor({ glass, lit: 0.3 });
      if (k.lo) { k.panel(g, u - h, y0, u + h, y1, 0.05); continue; }
      sash(k, g, frame, u - h, y0, u - h + sw, y1, 0.01); sash(k, g, frame, u + h - sw, y0, u + h, y1, 0.01);
      k.relief(tc, u - 0.07, y0, u + 0.07, y1, 0.15);
      if (k.mid) k.relief(tc, u - h - 0.1, y1, u + h + 0.1, y1 + 0.22, 0.18);
    }
    k.relief(tc, u - h, 8.4, u + h, 10.15, 0.12);
    if (k.hi) { k.relief(tc, u - h - 0.1, 10.12, u + h + 0.1, 10.3, 0.22); k.relief(tcField, u - h + 0.2, 8.75, u + h - 0.2, 9.85, 0.04, 0.12); }
    if (o && free(u)) {
      lowWin(k, u, 1, spans, 1.7, LOW, 0.8);
      if (k.mid) k.relief(tc, u - 0.75, 1.55, u + 0.75, 1.7, 0.2);
    }
  }
  for (const o of [-1.97, 1.97, -5, 5]) pier(k, c + o, 0.85);
  shield(k, c - 7.2); shield(k, c + 7.2);
}

function shield(k: Kit, u: number) {
  if (k.lo) return;
  k.relief(copperD, u - 0.75, 12.6, u + 0.75, 14.9, 0.12);
  k.relief(copperD, u - 0.5, 12.35, u + 0.5, 12.6, 0.16);
  k.relief(copperD, u - 0.2, 12, u + 0.2, 12.35, 0.18);
  if (!k.hi) return;
  k.extrude(tint(copperD, 1.2), oval(u, 13.7, 0.62, 0.85, 16), 0.12, 0.22);
  k.extrude(copperD, oval(u, 13.7, 0.45, 0.65, 14), 0.22, 0.26);
  k.extrude(tint(copperD, 1.2), oval(u, 14.7, 0.24, 0.26, 8), 0.12, 0.34);
  for (let j = 0; j < 3; j++) k.relief(tint(copperD, 1.2), u - 0.3, 13.4 + j * 0.27, u + 0.3, 13.52 + j * 0.27, 0.04, 0.26);
}


function leaf(k: Kit, u: number, w: number, y: number, h: number, z: number, m: Mat = oak) {
  k.panel({ ...glass, glow: 1.2 }, u - w / 2, y, u + w / 2, y + h, z);
  if (k.lo) return;
  const n = w > 1.4 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const a = u - w / 2 + (i * w) / n, b = a + w / n;
    k.relief(m, a, y, a + 0.13, y + h, 0.07, z); k.relief(m, b - 0.13, y, b, y + h, 0.07, z);
    k.relief(m, a, y, b, y + 0.4, 0.06, z); k.relief(m, a, y + h - 0.14, b, y + h, 0.06, z);
  }
}

function sideDoor(k: Kit, u: number, west: boolean, named: boolean, spans: Span[]) {
  const h = west ? 0.95 : 1.2, o = h + 0.55, y = Math.max(west ? 0.55 : 0.45, ground(k, u, 2) + 0.3), head = Math.max(3.45, y + 2.4), d = 0.5;
  spans.push([u - o, u + o]);
  k.relief(tcField, u - o, -3, u + o, B0, 0.14);
  if (west) leaf(k, u, 2 * h, y, head - 0.25 - y, 0.18, M.darkFrame);
  else {
    leaf(k, u, 1.8, y, 2.3, 0.18);
    for (const s of [-1, 1]) k.panel({ ...glass, glow: 1 }, u + s * 1.05 - 0.15, y + 0.3, u + s * 1.05 + 0.15, y + 2.3, 0.18);
    if (head - y > 2.6) k.panel({ ...glass, glow: 1 }, u - h, y + 2.4, u + h, head, 0.18);
    if (k.hi) { k.relief(doorCu, u - h, y + 2.3, u + h, y + 2.42, 0.08, 0.18); k.ball(bulb, u, head - 0.3, 0.4, 0.14, 0.14, 0.14, 8); }
  }
  for (const s of [-1, 1]) k.relief(tc, u + s * h, -3, u + s * o, head, d, 0.14);
  k.relief(tc, u - o, head, u + o, B0, d, 0.14);
  if (k.hi) k.box(tc, u - o - 0.1, B0 - 0.14, 0.14, u + o + 0.1, B0 + 0.04, 0.14 + d + 0.08, 'n');
  if (named) k.sign(NAME, u, (head + B0 - 0.12) / 2, 2.9, 0.29, d + 0.18);
  k.light([u, 3.5, 2], 0xffc98a, 0.8, 12);
  flight(k, u, 2 * o, y, 1.4);
}

function sideRamp(k: Kit, top: number, x0: number, z0: number, z1: number) {
  const L = 12, w = z1 - z0;
  k.at(x0, 0, z0, -Math.PI / 2, () => {
    const foot = Math.min(ground(k, 0, L), ground(k, w, L)) - 0.03, deck = M.concrete;
    if (top - foot < 0.2) return;
    k.quad(deck, [0, foot, L], [w, foot, L], [w, top, 0], [0, top, 0]);
    k.ramp(0, w, 0, L, top, foot);
    const wall = 0.3;
    k.at(w, 0, L, Math.PI / 2, () => {
      const q: P2[] = [[0, -3], [L, -3], [L, top + 0.25], [1.5, foot + 0.3], [0, foot + 0.3]];
      k.extrude(stone, q, 0, wall, [], true);
      k.rail(M.iron, [1.5, foot + 0.3, 0.15], [L, top + 0.25, 0.15], 0.7);
    });
    for (let i = 0; i < 6; i++) {
      const a = (L * i) / 6, b = (L * (i + 1)) / 6;
      k.solid(w, -3, a, w + wall, top - ((top - foot) * i) / 6 + 0.25, b);
    }
  });
}

function frontispiece(k: Kit, ramped: boolean) {
  const D = 1, A = 2.55, B = 4.55, H = 8.2, R = 1.95, sp = 5.5, d = 0.55, top = Math.max(0.96, ground(k, 0, 3.5) + 0.3);
  k.box(tcField, -A, -3, 0, A, H, d, 'bnew');
  k.solid(-B, -3, 0, B, H + 2, D);
  for (const s of [-1, 1]) {
    k.box(brick, s * A, -3, 0, s * B, H, D, 'nbt');
    k.box(stone, s * A, -3, 0, s * (B + 0.08), top + 0.05, D + 0.08, 'bn');
    k.box(brick, s * (A + 0.5), 9.9, 0, s * (B - 0.3), 14.4, 0.45, 'bn');
    const u = (s * (A + B)) / 2;
    k.relief(tc, u - 0.8, 7.95, u + 0.8, H + 0.4, 0.14, D);
    if (k.mid) {
      k.relief(tc, u - 0.55, 6.6, u + 0.55, 7.95, 0.12, D);
      k.relief(tc, u - 0.3, 6.3, u + 0.3, 6.6, 0.1, D);
      k.relief(tc, s * A, top, s * (A - 0.4), 4.55, 0.3, d);
    }
    if (k.hi) {
      disc(k, tcDark, u, 7.35, 0.48, 0.66, D + 0.16, 14);
      k.extrude(tc, oval(u, 7.35, 0.42, 0.6, 14), D + 0.12, D + 0.22);
      for (const w of [-1, 1]) k.extrude(tc, [[u + w * 0.1, 8.05], [u + w * 0.78, 8.4], [u + w * 0.7, 8.08], [u + w * 0.2, 7.92]], D + 0.14, D + 0.26);
    }
  }
  const dh = 3.3, dw = 2.05;
  k.panel(doorCuD, -dw - 0.1, top, dw + 0.1, 4.55, d + 0.04);
  for (const [c, w] of [[-1.55, 0.9], [0, 1.8], [1.55, 0.9]]) {
    leaf(k, c, w, top, dh - top, d + 0.08, doorCu);
    k.panel(doorCu, c - w / 2, dh + 0.28, c + w / 2, 4.4, d + 0.08);
    if (k.hi) {
      k.panel({ ...glass, glow: 0.8 }, c - w / 2 + 0.08, dh + 0.36, c + w / 2 - 0.08, 4.32, d + 0.12);
      const n = Math.round(w / 0.22);
      for (let j = 1; j < n; j++) { const x = c - w / 2 + (j * w) / n; k.panel(doorCu, x - 0.025, dh + 0.36, x + 0.025, 4.32, d + 0.15); }
      for (let j = 1; j < 4; j++) { const y = dh + 0.36 + j * 0.165; k.panel(doorCu, c - w / 2 + 0.08, y - 0.02, c + w / 2 - 0.08, y + 0.02, d + 0.15); }
    }
  }
  if (k.mid) {
    k.relief(doorCu, -dw - 0.1, dh, dw + 0.1, dh + 0.28, 0.12, d + 0.04);
    k.extrude(doorCuD, oval(0, dh + 0.2, 0.36, 0.48, 12), d + 0.1, d + 0.22);
    disc(k, doorCu, 0, dh + 0.2, 0.26, 0.37, d + 0.26, 10);
  }
  k.box(tc, -A, 4.55, d, A, 4.95, d + 0.42, 'new');
  k.box(tc, -A, 4.95, d, A, 5.3, d + 0.32, 'new');
  k.box(tc, -A, 5.3, d, A, 5.5, d + 0.42, 'new');
  if (k.hi) for (let i = 0; i < 16; i++) { const x = -2.4 + i * 0.3; k.panel(tint(tc, 0.85), x, 5.07, x + 0.2, 5.19, d + 0.36); }
  k.archPanel({ ...glass, glow: 0.9 }, 0, sp, 2 * R, R + 0.01, d + 0.04, R);
  k.at(0, 0, d, 0, () => k.archRing(tc, 0, sp, R, 0.45, 0.28));
  if (k.mid) {
    k.relief(tc, -A, 7.9, A, 8.15, 0.24, d);
    k.relief(tc, -0.22, sp + R - 0.05, 0.22, 8.1, 0.38, d);
    for (const x of [-0.85, 0.85]) k.relief(tc, x - 0.1, sp, x + 0.1, sp + Math.sqrt(R * R - 0.75 ** 2), 0.12, d);
  }
  if (k.hi) for (let i = 0; i < 17; i++) {
    const a = (Math.PI * (i + 0.5)) / 17;
    if (i !== 8) disc(k, tcDark, Math.cos(a) * (R + 0.22), sp + Math.sin(a) * (R + 0.22), 0.08, 0.08, d + 0.32, 6);
  }
  k.box(tc, -B + 0.15, H + 0.4, 0, B - 0.15, 9.45, D + 0.08, 'n');
  k.box(tc, -A, H, d, A, H + 0.4, D + 0.12, 'new');
  for (const s of [-1, 1]) k.box(tc, s * (A + 0.1), H, 0, s * (B + 0.1), H + 0.4, D + 0.1, 'n');
  k.sign(NAME, 0, 8.9, 5, 0.5, D + 0.18);
  if (k.hi) for (let i = 0; i < 22; i++) { const x = -B + 0.05 + (i * (2 * B - 0.1)) / 21; k.box(tc, x - 0.1, 9.26, D, x + 0.1, 9.45, D + 0.4, 'nt'); }
  k.box(tc, -B - 0.3, 9.45, 0, B + 0.3, 9.66, D + 0.5, 'n');
  k.box(tc, -B - 0.2, 9.66, 0, B + 0.2, 9.85, D + 0.4, 'n');
  k.balustrade(tc, -2.7, 2.7, 9.85, D + 0.05);
  for (const s of [-1, 1]) {
    k.box(tc, s * 2.7, 9.85, D - 0.15, s * (B + 0.1), 11.05, D + 0.3);
    k.box(tc, s * (B - 0.25), 9.85, 0, s * (B + 0.06), 11.02, D - 0.15, 'ns');
    if (k.hi) { k.relief(tcField, Math.min(s * 2.95, s * 4.4), 10.1, Math.max(s * 2.95, s * 4.4), 10.85, 0.04, D + 0.3); k.box(tc, s * 2.6, 11.05, D - 0.2, s * (B + 0.2), 11.2, D + 0.38); }
  }
  k.panel(tcField, -1.88, 9.85, 1.88, 13.8, 0.05);
  trio(k, 0, 10.4, 13.45, 0.05);
  if (k.mid) {
    k.relief(tc, -1.93, 13.62, 1.93, 13.9, 0.2);
    for (const g of [-1, 1]) k.relief(tc, g * 1.88, 9.85, g * 1.64, 13.62, 0.18);
  }

  const L0 = ramped ? 3.3 : 2.2, end = flight(k, 0, 5.9, top, L0);
  if (end > L0 + 0.3) for (const x of [-1.1, 1.1]) k.rail(M.iron, [x, top, L0], [x, Math.min(top, ground(k, x, end)), end]);
  if (ramped) {
    k.box(stone, -5.6, -3, 0, -2.95, top, 2.7, 'bne');
    k.solid(-5.6, -3, 0, -2.95, top, 2.7);
    k.box(stone, -5.6, -3, 2.7, -4.55, top + 0.25, 3, 'be');
    k.solid(-5.6, -3, 2.7, -4.55, top + 0.25, 3);
    sideRamp(k, top, -5.6, 0, 2.7);
  }
  for (const s of [-1, 1]) {
    const zs = ramped ? 2.7 : D, x = s * 3.75, z1 = zs + (ramped ? 2 : 2.6), z = (zs + z1) / 2 + 0.2, py = top + 0.2;
    k.box(stone, x - 0.8, -3, zs, x + 0.8, py, z1);
    k.box(tc, x - 0.88, py - 0.12, zs, x + 0.88, py + 0.05, z1 + 0.08, 'n');
    k.solid(x - 0.8, -3, zs, x + 0.8, py, z1);
    if (ramped && s > 0) { k.box(stone, x - 0.77, -3, D, x + 0.77, py, zs + 0.05, 'bs'); k.solid(x - 0.8, -3, D, x + 0.8, py, zs); }
    k.light([x, py + 2.8, z + 1], 0xffc98a, 1.3, 16);
    if (k.lo) continue;
    k.cbox(bronze, x, py, z, 0.64, 0.35, 0.64);
    k.lathe(bronze, x, py + 0.35, z, [[0.26, 0], [0.22, 0.25], [0.13, 0.45], [0.11, 1.95], [0.17, 2.1], [0.08, 2.2], [0.14, 2.35]], 10);
    k.ball(bulb, x, py + 2.95, z, 0.3, 0.32, 0.3, 12);
    for (const [ox, oz] of k.hi ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[-1, 0], [1, 0]]) {
      k.box(bronze, x + Math.min(0, ox * 0.48) - 0.03, py + 2.0, z + Math.min(0, oz * 0.48) - 0.03, x + Math.max(0, ox * 0.48) + 0.03, py + 2.07, z + Math.max(0, oz * 0.48) + 0.03, '');
      k.ball(bulb, x + ox * 0.48, py + 2.25, z + oz * 0.48, 0.16, 0.18, 0.16, 8);
    }
  }
}

function porchFace(k: Kit, half: number, t: number, open: number, y: number, ceil: number) {
  const rise = 0.95, spring = y + 3.05;
  k.at(0, 0, -t, 0, () => {
    k.arcade(brickLow, -half, half, -3, ceil, [[0, open, spring + rise + 3]], t, rise);
    for (const s of [-1, 1]) k.solid(s * open / 2, -3, 0, s * half, ceil, t);
  });
  if (k.lo) return;
  k.archRing(brickArch, 0, spring, open / 2, 0.42, 0.05, rise);
  k.extrude(tc, [[-0.17, spring + rise - 0.05], [0.17, spring + rise - 0.05], [0.24, spring + rise + 0.55], [-0.24, spring + rise + 0.55]], 0, 0.12);
  for (const s of [-1, 1]) k.relief(tc, s * (open / 2 - 0.03), spring - 0.22, s * (open / 2 + 0.45), spring, 0.1, -0.3);
}

function porch(k: Kit) {
  k.face(-WX + RIN, 0, -1, 0, () => {
    const W = PORCH, P = 5.7, T = 1.2, y = Math.max(0.15, ground(k, 0, 0.5) + 0.05, ground(k, -W, P) + 0.1, ground(k, W, P) + 0.1);
    const ceil = Math.max(5.15, y + 4.8), open = 3.9, inner = -W + T;
    k.face(0, P, 0, 1, () => porchFace(k, W, T, open, y, ceil));
    const run = (P - T) / 2, side = Math.min(2.9, 2 * run - 1);
    for (const s of [-1, 1]) k.face(s * (W - 0.12), run, s, 0, () => {
      porchFace(k, run, T - 0.12, side, y, ceil);
      k.steps(M.concrete, 0, side, y, 0, 0.9, 'ground');
    });
    for (const s of [-1, 1]) {
      const a = s * (open / 2 + 0.3), b = s * (W + 0.12);
      k.box(brickLow, a, -3, P - T, b, ceil, P + 0.12, 'bt');
      k.box(stone, s * (open / 2 + 0.25), -3, P - T - 0.04, s * (W + 0.16), y + 0.35, P + 0.16, 'b');
      if (k.hi) for (let q = y + 1; q < ceil - 0.3; q += 0.75) k.box(brickD, s * (open / 2 + 0.28), q, P - T - 0.02, s * (W + 0.14), q + 0.08, P + 0.14, 'bt');
      k.box(tc, s * (W - T - 0.35), ceil + 0.1, P - T - 0.25, s * (W + 0.4), ceil + 0.6, P + 0.42, '', flatRoof);
    }
    k.cap(M.trim, rect(inner - 0.02, 0, -inner + 0.02, P - T + 0.02), y + 4.2, true);
    k.box(tc, -W - 0.1, ceil, 0, W + 0.1, ceil + 0.2, P + 0.2, 'bn');
    k.box(tc, -W - 0.25, ceil + 0.2, 0, W + 0.25, ceil + 0.52, P + 0.3, 'n', mat('concrete', 0x777777));
    k.box(M.concrete, -W + 0.12, -3, 0, W - 0.12, y, P, 'bn');
    k.solid(-W + 0.12, -3, 0, W - 0.12, y, P);
    k.box(stone, -open / 2, -3, P - T, open / 2, y + 0.12, P - 0.05, 'bew');
    k.cbox(stone, 0, y + 0.42, P - 0.7, open, 0.22, 0.7, '');
    for (const s of [-1.3, 1.3]) k.cbox(tint(stone, 0.85), s, y, P - 0.7, 0.35, 0.45, 0.55, 'bt');
    k.solid(-open / 2, -3, P - T + 0.1, open / 2, y + 0.65, P - 0.1);
    leaf(k, 0, 2.2, y, 2.8, 0.16, M.darkFrame);
    if (k.hi) k.relief(M.darkFrame, -1.1, y + 2.3, 1.1, y + 2.42, 0.08, 0.16);
    if (k.mid) k.ball(bulb, 0, y + 4.02, 2.6, 0.22, 0.22, 0.22, 8);
    k.light([0, y + 3.2, 2.4], 0xffc98a, 1.1, 14);
  });
}

function roof(k: Kit) {
  const ox = WX + OVER, oz = WZ + OVER, rx = ox - RUN, rz = oz - RUN;
  const cx0 = -17.5, cx1 = 16.5, cz = 18, F = 3.6, up: V3 = [0, 1, 0];
  const O: P2[] = rect(-ox, -oz, ox, oz), Rg: P2[] = rect(-rx, -rz, rx, rz), I: P2[] = rect(cx0, -cz, cx1, cz);
  const p = (q: P2, y: number): V3 => [q[0], y, q[1]];
  const h = [rz - cz, rx - cx1, rz - cz, rx + cx0].map((r) => RIDGE - PITCH * r);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, out = [p(O[i], GUT), p(O[j], GUT), p(Rg[j], RIDGE), p(Rg[i], RIDGE)] as V3[];
    k.polyTo(slate, out, up);
    k.solidQuad(out[0], out[1], out[2], out[3]);
    if (k.mid) {
      k.beam(tint(slate, 0.85), p(O[i], GUT), p(Rg[i], RIDGE), 0.35, 0.16);
      k.beam(tint(slate, 0.85), p(Rg[i], RIDGE), p(Rg[j], RIDGE), 0.35, 0.16);
    }
    const e = new Edge(I[i], I[j]);
    k.wall(brick, e, F - 1, h[i]);
    if (i % 2) k.on(e, () => k.panel(brick, -4, h[0] - 0.2, e.len + 4, h[i], 0));
    if (k.mid && i % 2 === 0) k.on(e, () => {
      for (let u = 3.6; u < e.len - 3; u += 3.6) for (const y of [6.2, 10.8]) if (k.hi) sash(k, k.glassFor({ glass, lit: 0.3 }), M.frame, u - 0.65, y, u + 0.65, y + 2.2, 0); else k.panel(glass, u - 0.65, y, u + 0.65, y + 2.2, 0.04);
    });
  }
  const yAt = (d: number) => RIDGE - PITCH * d, dZ = rz - cz;
  const dX = (s: number) => (s < 0 ? rx + cx0 : rx - cx1);
  for (const s of [-1, 1]) {
    const P = (x: number, d: number): V3 => [x, yAt(d), s * (rz - d)];
    const band = (x0a: number, x1a: number, a: number, x0b: number, x1b: number, b: number) => {
      const q = [P(x0a, a), P(x1a, a), P(x1b, b), P(x0b, b)] as V3[];
      k.polyTo(slate, q, up);
      k.solidQuad(q[0], q[1], q[2], q[3]);
    };
    const w = dX(-1), e = dX(1);
    band(-rx, rx, 0, cx0, rx - w, w);
    band(cx0, rx - w, w, cx0, cx1, e);
    band(cx0, cx1, e, cx0, cx1, dZ);
  }
  for (const s of [-1, 1]) {
    const d = dX(s), P = (z: number, t: number): V3 => [s * (rx - t), yAt(t), z];
    const q = [P(-rz, 0), P(rz, 0), P(rz - d, d), P(-rz + d, d)] as V3[];
    k.polyTo(slate, q, up);
    k.solidQuad(q[0], q[1], q[2], q[3]);
  }
  k.cap(mat('pavers', 0x9a978f), I, F);
  k.solid(cx0, -3, -cz, cx1, 10, cz);

  k.box(brickLow, -23, F, -9.5, -15, 18.6, 9.2, 'bw', flatRoof);
  k.box(brickLow, -12, F, -12.8, 14, 10.4, 12.5, 'b', flatRoof);
  k.box(brickLow, 13, F, -5, cx1, 10.3, 5, 'be', flatRoof);
  k.box(brickLow, 14, F, -cz, cx1, 14.2, -5, 'bne', flatRoof);
  k.box(brickLow, 14, F, 5, cx1, 14.2, cz, 'bse', flatRoof);
  k.box(brickLow, -15, F, -8.8, 9.8, 13, 8.8, 'bw', flatRoof);
  if (k.mid) {
    const court = sides(-12, -12.8, 14, 12.5);
    for (const e of [court.N, court.S]) k.curtain(e, F + 0.2, 10.1, { u0: 0.5, u1: e.len - 0.5, glass, frame: M.darkFrame, bay: 2.5, row: 3.3 });
  }
  const dz = cz + 1.5, dy = RIDGE - PITCH * (rz - dz);
  if (k.mid) {
    for (const x of [-11, -5, 5.5, 12.3]) dormer(k, x, -dz, -1, dy);
    for (const x of [-15.5, -10.5, -5, 5.5, 12.3]) dormer(k, x, dz, 1, dy);
  }
  k.box(copperD, -19.6, 17.5, -24.5, -16, 20.2, -22.3);
  k.box(copperD, 14.8, 17.5, 23, 17.4, 20.1, 25.6);
}

 
function placeDoors(e: Edge, doors: number[], snaps: number[]) {
  const out: number[] = [];
  for (const d of doors) {
    const u0 = Math.min(Math.max(d, 3), e.len - 3), u = snaps.find((b) => Math.abs(b - u0) < 3) ?? u0;
    if (out.every((t) => Math.abs(t - u) >= 4.6)) out.push(u);
  }
  return out;
}

export default {
  key: 'lincoln_hall',
  name: 'Lincoln Hall',
  ref: [-116.2, 61.8, -51.1, 135.7],
  match: /^(the )?(abraham )?lincoln hall( (at )?(the )?(university of )?illinois)?$/,
  alias: ['lincoln'],
  height: 16,
  ownCollision: true,
  view: [1, 0.35],
  doors: [
    { at: toW(WX, 0), main: true }, { at: toW(-35, 0) },
    { at: toW(19, -WZ) }, { at: toW(19, WZ) }, { at: toW(-WX, -26.5) }, { at: toW(-WX, 26.5) },
  ],
  build(k, s) {
    const ring: P2[] = [[-WX, -WZ], [WX, -WZ], [WX, WZ], [-WX, WZ], [-WX, REC], [-WX + RIN, REC], [-WX + RIN, -REC], [-WX, -REC]];
    const edges = edgesOf(ring);
    const long = edges.filter((e) => e.len > 5);

    const onEdge = new Map<Edge, number[]>();
    for (const d of s.doors) {
      d.done = true;
      if (/ramp/i.test(d.kind ?? '')) continue;
      const [x, z] = toL(d.at[0], d.at[1]);
      let best = long[0], bd = Infinity;
      for (const e of long) {
        const p = e.at(Math.min(Math.max(e.u(x, z), 0), e.len)), dist = Math.hypot(p[0] - x, p[1] - z) - (e.nx * d.edge.nx + e.nz * d.edge.nz) * 1.5;
        if (dist < bd) { bd = dist; best = e; }
      }
      if ((best.side === 'E' || best.side === 'W') && Math.abs(z) < (best.side === 'E' ? 6.5 : 8)) continue;
      onEdge.set(best, [...(onEdge.get(best) ?? []), best.u(x, z)]);
    }

    k.at(CX, 0, CZ, YAW, () => {
      for (const e of edges) {
        if (e.len <= 5) { k.wall(brick, e, -3, EAVE); continue; }
        k.wall(brickLow, e, -3, B0 + 0.3);
        k.wall(brick, e, B0 + 0.3, EAVE);
        k.on(e, () => {
          const c = e.len / 2, raw = onEdge.get(e) ?? [], spans: Span[] = [];
          let bays: [number, Fill][] = [], doors: number[] = [];
          const free = (u: number, r = 3.6) => doors.every((d) => Math.abs(d - u) > r);
          switch (e.side) {
            case 'E': {
              const off = [0, 1, 2, 3, 4].map((i) => 7.6 + 5.4 * i);
              bays = [...[...off].reverse().map((o) => c - o), ...off.map((o) => c + o)].map((u, i) => [u, i]);
              doors = placeDoors(e, raw, bays.map((b) => b[0]));
              spans.push([c - 4.5, c + 4.5]);
              k.at(c, 0, 0, 0, () => frontispiece(k, doors.every((d) => d > c || d < c - 21)));
              break;
            }
            case 'N': case 'S': {
              const pitch = (e.len - 13.2) / 9;
              bays = Array.from({ length: 10 }, (_, i) => [6.6 + i * pitch, e.side === 'S' ? QUOTES[i] ?? null : null]);
              doors = placeDoors(e, raw, bays.map((b) => b[0]));
              break;
            }
            case 'W':
              if (e.len > 25) {
                doors = placeDoors(e, raw, []);
                westMiddle(k, c, spans, (u) => free(u, 2.8));
              } else {
                doors = placeDoors(e, raw, [c]);
                westEnd(k, c, spans, (u) => free(u, 2.8));
              }
              break;
            default: { const never: never = e.side; void never; }
          }
          for (const [u, f] of bays) bay(k, u, f, free(u, 4.2) ? spans : null);
          for (const u of doors) sideDoor(k, u, e.side === 'W', e.side === 'W' && e.mid[1] < -REC, spans);
          if (e.side !== 'W') { shield(k, 1.9); shield(k, e.len - 1.9); }
          if (!k.hi) return;
          let from = 0;
          for (const [a, b] of [...spans.sort((p, q) => p[0] - q[0]), [e.len, e.len]]) {
            if (a - from > 0.1) for (let j = 0; j < 6; j++) { const y = 1.6 + j * 0.52; k.panel(brickD, from, y, a, y + 0.05, 0.03); }
            from = Math.max(from, b);
          }
        });
      }
      porch(k);
      k.band(stone, ring, -3, PL, 0.16);
      if (k.hi) k.band(stone, ring, 0.7, 0.86, 0.24);
      k.band(tc, ring, B0, B0 + 0.35, 0.24);
      k.band(tc, ring, B0 + 0.35, B1 - 0.2, 0.4);
      k.band(tc, ring, B1 - 0.2, B1, 0.26);
      k.band(copperD, ring, 14.7, EAVE, 0.1);

      const E = rect(-WX - OVER, -WZ - OVER, WX + OVER, WZ + OVER);
      k.cap(copperD, E, EAVE, true);
      k.prism(copper, E, EAVE, GUT, null);
      if (k.hi) for (const e of Object.values(sides(-WX, -WZ, WX, WZ))) k.on(e, () => {
        const n = Math.round(e.len / 1.34), bracket = tint(copper, 0.8);
        for (let i = 0; i <= n; i++) { const u = (i * e.len) / n; k.box(bracket, u - 0.13, EAVE - 0.3, e.side === 'W' && Math.abs(u - WZ) < REC ? -RIN : 0, u + 0.13, EAVE, OVER - 0.25, 'nt'); }
      });
      roof(k);
      k.solidPrism([ring, rect(-17.5, -18, 16.5, 18)], -3, EAVE + 0.6);
    });
  },
} satisfies Model;

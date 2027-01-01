import { M, mat, rect, sides, tint, type Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0xa65e47);
const annexBrick = mat('brick', 0xa46650);
const redCourse = mat('brick', 0x94503e);
const cream = mat('plain', 0xefebe0, { r: 0.6 });
const creamShade = tint(cream, 0.9);
const creamDoor = mat('plain', 0xdcd5bc, { r: 0.55 });
const redDoor = mat('plain', 0xc24a2e, { r: 0.55 });
const glass = mat('glass', 0x6a7880, { r: 0.06, m: 0.8 });
const sash = mat('glass', 0x7d878a, { r: 0.06, m: 0.8 });
const step = mat('stone', 0x8a8782);
const board = mat('plain', 0x232a30, { r: 0.5 });
const boardRim = mat('plain', 0x3a3d3e, { r: 0.5 });
const GOLD = 0xc9a862;
const gilt = mat('plain', 0xc4a25a, { r: 0.45, m: 0.2 });
const roof = mat('slate', 0x55565a);
const annexRoof = mat('concrete', 0xc4c5c4);
const coping = mat('concrete', 0x8f8b84);
const spout = mat('plain', 0x4a3a32, { r: 0.5, m: 0.3 });

const X0 = -974.85, X1 = -968.05, Z0 = -1003.4, Z1 = -992.2, H = 7.3, OVER = 0.7;
const SOFFIT = 7.08, TOP = 7.5;
const AX1 = -961.05, AZ0 = -1005.35, AH = 8.4;
const AE = 7.2, ARIDGE = 8.15, ATOP = 8.35;

const HEAD = 3.0;
const RISE = 0.12;

function flat(k: Kit, m: Mat, pts: P2[], z: number) { k.extrude(m, pts, z, z); }

function shape(k: Kit, m: Mat, pts: P2[], z0: number, z1: number, solid = k.hi) {
  if (solid) k.extrude(m, pts, z0, z1); else flat(k, m, pts, z1);
}

function profile(k: Kit, m: Mat, u: number, w: number, pts: P2[]) {
  k.at(u, 0, 0, -Math.PI / 2, () => k.extrude(m, pts, -w / 2, w / 2, [], true));
}

function block(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d: number) {
  if (k.hi) k.relief(m, x0, y0, x1, y1, d);
  else k.panel(m, Math.min(x0, x1), y0, Math.max(x0, x1), y1, d);
}

type Hole = P2[];
let holes: Hole[] = [];
const DEEP = 0.2;
const back = (k: Kit) => (k.lo ? 0.04 : -DEEP);

function pierced(k: Kit, e: Edge, m: Mat, top: number, fill: () => void) {
  holes = [];
  k.on(e, () => {
    fill();
    if (k.lo) { k.panel(m, 0, -3, e.len, top, 0); return; }
    k.extrude(m, [[0, -3], [e.len, -3], [e.len, top], [0, top]], -DEEP - 0.02, 0, holes);
  });
  holes = [];
}
const rectHole = (a: number, y: number, b: number, t: number): Hole => [[a, y], [b, y], [b, t], [a, t]];

function glaze(k: Kit, m: Mat, pts: P2[], z: number) {
  k.poly(m, pts.map(([p, q]): V3 => [p, q, z]), pts.map(([p, q]): P2 => [p / 8, q / 8]));
}

function member(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d = 0.04, z = back(k)) {
  if (k.hi) k.box(m, x0, y0, z, x1, y1, z + d, 'n');
  else k.panel(m, x0, y0, x1, y1, z + d * 0.5);
}

function bars(k: Kit, x0: number, y0: number, x1: number, y1: number, cols: number, rows: number, z = back(k), m = cream) {
  if (k.lo) return;
  const t = 0.03;
  if (!k.hi) { cols = Math.min(cols, 2); rows = 2; }
  for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; if (k.hi) k.box(m, x - t / 2, y0, z, x + t / 2, y1, z + 0.025, 'ntb'); else k.panel(m, x - t / 2, y0, x + t / 2, y1, z + 0.015); }
  for (let i = 1; i < rows; i++) {
    const y = y0 + ((y1 - y0) * i) / rows, mid = i * 2 === rows, h = mid ? 0.04 : t / 2;
    if (k.hi) k.box(m, x0, y - h, z, x1, y + h, z + (mid ? 0.05 : 0.03), 'new'); else k.panel(m, x0, y - h, x1, y + h, z + 0.02);
  }
}

function sashIn(k: Kit, a: number, y: number, b: number, t: number, m = cream) {
  holes.push(rectHole(a, y, b, t));
  const z = back(k), g = k.glassFor({ glass: sash, lit: 0.3 });
  glaze(k, g, rectHole(a, y, b, t), z);
  if (k.lo) return;
  const f = 0.07;
  member(k, m, a, y, a + f, t, 0.06); member(k, m, b - f, y, b, t, 0.06);
  member(k, m, a + f, t - f, b - f, t, 0.06); member(k, m, a + f, y, b - f, y + f * 1.4, 0.06);
  bars(k, a + f, y + f * 1.4, b - f, t - f, 3, 6, z, m);
}

function casing(k: Kit, x0: number, y0: number, x1: number, y1: number, t = 0.1, d = 0.1) {
  if (k.lo) { k.panel(cream, x0 - t, y0, x1 + t, y1, 0.02); return; }
  k.relief(cream, x0 - t, y0, x0, y1, d);
  k.relief(cream, x1, y0, x1 + t, y1, d);
}

function sill(k: Kit, m: Mat, a: number, b: number, y: number, ext = 0.16, d = 0.16) {
  if (k.lo) { k.relief(m, a - ext, y - 0.12, b + ext, y, d); return; }
  k.box(m, a - ext, y - 0.12, 0, b + ext, y, d, 'n');
  k.box(m, a, y - 0.02, -DEEP, b, y + 0.03, 0, 'nbew');
  if (k.hi) for (const x of [a - ext + 0.04, b + ext - 0.16]) k.relief(m, x, y - 0.21, x + 0.12, y - 0.12, d * 0.6);
}

function upper(k: Kit, u: number) {
  const w = 0.96, y = 4.36, h = 1.94, a = u - w / 2, b = u + w / 2, t = y + h;
  casing(k, a, y, b, t, 0.14, 0.1);
  sashIn(k, a, y, b, t);
  sill(k, cream, a, b, y, 0.2);
  k.relief(cream, a - 0.24, t, b + 0.24, t + 0.2, 0.15);
  if (k.mid) for (const s of [-1, 1]) {
    const x = u + s * (w / 2 + 0.14);
    k.relief(cream, x, t - 0.36, x + s * 0.1, t, 0.14);
    if (k.hi) k.relief(cream, x, t - 0.44, x + s * 0.15, t - 0.36, 0.16);
  }
}

function arc(k: Kit, u: number, ys: number, r: number, rise: number): P2[] {
  const n = k.pick(16, 6, 3);
  return Array.from({ length: n + 1 }, (_, i) => { const q = 1 - (2 * i) / n; return [u + q * r, ys + rise * (1 - q * q)] as P2; });
}
const arched = (k: Kit, u: number, y: number, w: number, top: number, rise = RISE): P2[] => [[u - w / 2, y], [u + w / 2, y], ...arc(k, u, top - rise, w / 2, rise)];

function archFill(k: Kit, m: Mat, u: number, y: number, w: number, top: number, z: number, rise = RISE) {
  k.poly(m, arched(k, u, y, w, top, rise).map(([p, q]): V3 => [p, q, z]));
}

function hood(k: Kit, m: Mat, u: number, top: number, w: number, t = 0.15, drop = 0.34, d = 0.14) {
  if (k.lo) { k.panel(m, u - w / 2 - t, top - 0.04, u + w / 2 + t, top + t, 0.07); return; }
  const r = w / 2, ys = top - RISE, yb = ys - drop;
  const inner = arc(k, u, ys, r, RISE), outer = arc(k, u, ys, r + t, RISE + t);
  shape(k, m, [[u + r, yb], [u + r + t, yb], ...outer, [u - r - t, yb], [u - r, yb], ...inner.reverse()], 0, d, true);
  if (k.hi) for (const s of [-1, 1]) k.relief(m, u + s * r, yb - 0.08, u + s * (r + t + 0.05), yb, d + 0.02);
}

function lightPts(k: Kit, a: number, b: number, y: number, top: number): P2[] {
  if (k.lo) return rectHole(a, y, b, top);
  const c = (a + b) / 2, r = (b - a) / 2, rise = 0.15, n = k.hi ? 12 : 5;
  const head = Array.from({ length: n + 1 }, (_, i): P2 => { const q = (Math.PI * i) / n; return [c + r * Math.cos(q), top - rise + rise * Math.sin(q)]; });
  return [[a, y], [b, y], ...head];
}

function pair(k: Kit, m: Mat, u: number, y: number, w: number, top: number) {
  const z = back(k), out = arched(k, u, y, w, top);
  holes.push(out);
  const g = 0.08, mu = 0.05, lt = top - 0.13;
  const lights = [-1, 1].map((s) => (s < 0 ? [u - w / 2 + g, u - mu] : [u + mu, u + w / 2 - g]));
  if (k.lo) {
    archFill(k, cream, u, y, w, top, z);
    for (const [a, b] of lights) glaze(k, m, lightPts(k, a, b, y + 0.1, lt), z + 0.02);
    return;
  }
  glaze(k, m, out, z);
  k.extrude(cream, out, k.hi ? z : z + 0.03, k.hi ? z + 0.06 : z + 0.03, lights.map(([a, b]) => lightPts(k, a, b, y + 0.1, lt)));
  for (const [a, b] of lights) bars(k, a, y + 0.1, b, lt - 0.1, 1, 4, z);
}

function lower(k: Kit, u: number, w = 1.12) {
  const y = 0.62, a = u - w / 2, b = u + w / 2;
  casing(k, a, y, b, HEAD - RISE, 0.1, 0.1);
  pair(k, { ...sash, glow: 0.7 }, u, y, w, HEAD);
  hood(k, cream, u, HEAD, w);
  sill(k, cream, a, b, y);
}

function door(k: Kit, u: number, y: number, leaf: Mat, trim: Mat = cream, knob = 1) {
  const w = 1.06, a = u - w / 2, b = u + w / 2, top = y + HEAD, leafTop = top - 0.56, z = back(k), foot = y + 0.1;
  casing(k, a, y - 0.5, b, top - RISE, 0.09, 0.1);
  hood(k, trim, u, top, w, 0.14, 0.3, 0.14);
  const lit = { ...glass, glow: 0.9 };
  if (k.lo) {
    glaze(k, lit, arched(k, u, leafTop, w, top), z);
    k.panel(leaf, a, y - 0.5, b, leafTop, z + 0.01);
    return;
  }
  holes.push(arched(k, u, y, w, top));
  const tr = arched(k, u, leafTop + 0.06, w, top);
  glaze(k, lit, tr, z);
  k.extrude(cream, tr, k.hi ? z : z + 0.03, k.hi ? z + 0.06 : z + 0.03, [arched(k, u, leafTop + 0.12, w - 0.14, top - 0.07)]);
  k.box(cream, a, leafTop - 0.04, z, b, leafTop + 0.06, z + 0.1, 'new');
  k.box(step, a - 0.12, y - 0.6, -DEEP - 0.02, b + 0.12, foot, 0.22, 'nb');
  const inset = tint(leaf, 0.9), face = z + 0.05;
  k.panel(k.hi ? inset : leaf, a, foot, b, leafTop, z);
  if (!k.hi) return;
  const st = 0.13, mu = 0.06, rows = [[foot + 0.24, foot + 0.8], [foot + 1.0, leafTop - 0.2]];
  const R = (x0: number, y0: number, x1: number, y1: number) => k.box(leaf, x0, y0, z, x1, y1, face, 'n');
  R(a, foot, a + st, leafTop - 0.04); R(b - st, foot, b, leafTop - 0.04);
  R(a + st, foot, b - st, rows[0][0]); R(a + st, rows[0][1], b - st, rows[1][0]); R(a + st, rows[1][1], b - st, leafTop - 0.04);
  for (const [p, q] of rows) {
    R(u - mu, p, u + mu, q);
    for (const [x0, x1] of [[a + st, u - mu], [u + mu, b - st]]) k.box(leaf, x0 + 0.06, p + 0.06, z, x1 - 0.06, q - 0.06, z + 0.025, 'n');
  }
  k.box(M.iron, u + knob * (w / 2 - 0.09) - 0.025, foot + 0.85, face, u + knob * (w / 2 - 0.09) + 0.025, foot + 1.03, face + 0.06, 'n');
  k.box(M.bronze, u - 0.14, foot + 0.87, face, u + 0.14, foot + 0.93, face + 0.015, 'n');
}

function mottle(k: Kit, L: number, top: number, base: Mat, seed: number, count: number) {
  if (!k.hi) return;
  let s = seed;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const tones = [0.86, 0.92, 1.07, 1.12].map((f) => tint(base, f));
  const boxes = holes.map((h) => [Math.min(...h.map((p) => p[0])) - 0.05, Math.min(...h.map((p) => p[1])) - 0.05, Math.max(...h.map((p) => p[0])) + 0.05, Math.max(...h.map((p) => p[1])) + 0.05]);
  for (let i = 0; i < count; i++) {
    const x = rnd() * (L - 0.7), y = 0.2 + Math.floor(rnd() * ((top - 0.4) / 0.075)) * 0.075, w = 0.2 + Math.floor(rnd() * 3) * 0.2, h = rnd() < 0.7 ? 0.075 : 0.15, t = tones[Math.floor(rnd() * 4)];
    if (boxes.some(([a, b, c, d]) => x < c && x + w > a && y < d && y + h > b)) continue;
    k.panel(t, x, y, x + w, y + h, 0.006);
  }
}

const SLAB: Record<string, [number, ...number[][][]]> = {
  C: [92, [[52,-1,32,2,16,11,6,27,2,48,6,72,15,88,31,98,51,101,71,99,88,89,88,63,71,63,68,78,55,83,38,80,30,69,27,57,27,39,31,28,39,21,48,17,64,19,68,20,71,34,88,34,88,9,73,2]]],
  A: [103, [[2,0,2,14,9,15,38,100,64,100,94,15,101,14,101,0,64,0,64,14,71,15,68,26,35,26,32,15,39,14,39,0], [40,43,62,43,52,77]]],
  T: [95, [[25,0,25,14,35,16,35,81,20,81,19,71,1,71,1,100,94,100,94,71,75,71,75,81,59,81,59,16,70,14,70,0]]],
  L: [82, [[3,0,3,14,13,16,13,84,3,86,3,100,50,100,50,86,37,84,37,18,61,18,62,32,80,32,80,0]]],
  E: [90, [[3,0,3,14,13,16,13,84,3,86,3,100,83,100,83,71,64,71,64,81,37,81,37,61,69,61,69,42,37,42,37,19,65,19,66,29,84,29,84,0]]],
  B: [93, [[3,0,3,14,13,16,13,84,3,86,3,100,57,100,72,96,82,89,87,79,87,66,83,57,74,51,84,47,90,37,91,23,86,12,76,4,62,0], [37,18,56,19,64,21,67,27,66,38,57,42,37,43], [37,59,60,61,64,67,62,77,55,81,37,82]]],
  N: [111, [[3,0,3,14,13,16,13,84,3,86,3,100,38,100,78,36,78,84,65,86,65,100,110,100,110,86,99,84,99,0,76,0,35,63,34,16,48,14,48,0]]],
  K: [108, [[3,0,3,14,13,16,13,84,3,86,3,100,47,100,47,86,37,84,37,16,47,14,47,0]], [[31,22,19,36,69,85,57,86,57,100,104,100,104,86,95,84]], [[59,0,59,14,70,15,46,48,62,63,97,16,108,14,108,0]]],
};

function slabLetters(k: Kit, text: string, u: number, y: number, w: number, cap: number) {
  const adv = (c: string) => (SLAB[c]?.[0] ?? 34) + 4;
  const total = [...text].reduce((t, c) => t + adv(c), -4), sx = w / total, sy = cap / 100;
  let x = u - w / 2;
  for (const c of text) {
    const [, ...shapes] = SLAB[c] ?? [0];
    if (k.lo) { if (shapes.length) k.panel(gilt, x + 0.04, y - cap / 2, x + adv(c) * sx - 0.06, y + cap / 2, 0.14); x += adv(c) * sx; continue; }
    shapes.forEach((rings, i) => {
      const [o, ...holes] = rings.map((r) => Array.from({ length: r.length / 2 }, (_, j): P2 => [x + r[2 * j] * sx, y - cap / 2 + r[2 * j + 1] * sy]));
      const z = 0.14 + i * 0.004;
      k.extrude(gilt, o, k.hi ? 0.1 : z, z, holes);
    });
    x += adv(c) * sx;
  }
}

function signBoard(k: Kit, text: string, u: number, w: number, y: number, h: number, em?: number) {
  k.relief(board, u - w / 2, y - h / 2, u + w / 2, y + h / 2, 0.1);
  if (k.hi) {
    const t = 0.05;
    k.relief(boardRim, u - w / 2, y + h / 2 - t, u + w / 2, y + h / 2, 0.03, 0.1);
    k.relief(boardRim, u - w / 2, y - h / 2, u + w / 2, y - h / 2 + t, 0.03, 0.1);
    for (const x of [u - w / 2, u + w / 2 - t]) k.relief(boardRim, x, y - h / 2 + t, x + t, y + h / 2 - t, 0.03, 0.1);
  }
  if (!em) { slabLetters(k, text, u, y, w - 0.36, h - 0.22); return; }
  const lines = text.split('\n').length, tw = w - 0.4, th = ((lines * 0.96 * tw) / em / 0.78) * 1.04;
  k.sign({ text, fg: GOLD, font: 'serif' }, u, y + 0.02, tw, th, 0.115);
}

function bracket(k: Kit, u: number) {
  const y = SOFFIT;
  if (k.lo) { k.panel(cream, u - 0.11, y - 0.75, u + 0.11, y, 0.12); return; }
  const pts: P2[] = k.hi
    ? [[0, y - 0.86], [0.1, y - 0.86], [0.15, y - 0.8], [0.15, y - 0.66], [0.17, y - 0.52], [0.23, y - 0.38], [0.33, y - 0.27], [0.46, y - 0.2], [0.58, y - 0.18], [0.64, y - 0.12], [0.64, y], [0, y]]
    : [[0, y - 0.86], [0.14, y - 0.84], [0.18, y - 0.5], [0.34, y - 0.26], [0.62, y - 0.16], [0.64, y], [0, y]];
  profile(k, cream, u, 0.2, pts);
  if (k.hi) profile(k, creamShade, u, 0.07, pts.slice(1, -1).map(([o, v]): P2 => [o + 0.03, v - 0.02]).concat([[0, y], [0, y - 0.88]]));
}

function cornice(k: Kit, L: number, n: number, left: number, right: number) {
  const run = (o: number): [number, number] => [left ? -o : 0, L + (right ? o : 0)];
  const slab = (m: Mat, y0: number, y1: number, o: number, skip: string) => { const [a, b] = run(o); k.box(m, a, y0, -0.02, b, y1, o, skip); };
  if (k.lo) slab(cream, SOFFIT, TOP, OVER, 'n');
  else {
    slab(creamShade, SOFFIT, SOFFIT + 0.08, OVER - 0.08, 'nt');
    slab(cream, SOFFIT + 0.08, TOP - 0.12, OVER, 'nt');
    slab(cream, TOP - 0.12, TOP, OVER + 0.08, 'n');
  }
  const at = Array.from({ length: n }, (_, i) => 0.16 + ((L - 0.32) * i) / (n - 1));
  for (const u of at) bracket(k, u);
  if (k.lo) return;
  k.panel(creamShade, 0, SOFFIT - 0.16, L, SOFFIT, 0.03);
  for (let i = 0; i + 1 < n; i++) {
    const g = (at[i + 1] - at[i]) / 5;
    for (let j = 0; j < 5; j++) {
      const u = at[i] + g * (j + 0.5), r = 0.11, y = SOFFIT - 0.27;
      if (!k.hi) { k.panel(cream, u - r, y - 0.08, u + r, SOFFIT - 0.1, 0.06); continue; }
      const pts: P2[] = [];
      for (let q = 0; q <= 6; q++) { const an = Math.PI + (Math.PI * q) / 6; pts.push([u + Math.cos(an) * r, y + Math.sin(an) * r]); }
      k.extrude(cream, [...pts, [u + r, SOFFIT - 0.04], [u - r, SOFFIT - 0.04]], 0, 0.1);
      flat(k, creamShade, [[u - 0.05, y], [u, y - 0.05], [u + 0.05, y], [u + 0.05, SOFFIT - 0.14], [u - 0.05, SOFFIT - 0.14]], 0.105);
    }
  }
}

function groundOn(s: Site, e: Edge, u: number) {
  const [x, z] = e.at(u, 1);
  return Math.max(-0.4, Math.min(0.6, s.ground(x, z)));
}

function twin(k: Kit, u: number) {
  const w = 1.24, y = 1.08, top = 3.24;
  pair(k, { ...sash, glow: 0.5 }, u, y, w, top);
  hood(k, redCourse, u, top, w, 0.14, 0.36, 0.05);
  sill(k, redCourse, u - w / 2, u + w / 2, y, 0.1, 0.1);
}

function annexWin(k: Kit, u: number) {
  const w = 0.94, y = 4.6, h = 2.1, a = u - w / 2, b = u + w / 2, t = y + h;
  if (k.lo) k.panel(cream, a - 0.06, y, b + 0.06, t, 0.02);
  sashIn(k, a, y, b, t);
  sill(k, redCourse, a, b, y, 0.1, 0.1);
  k.relief(redCourse, a - 0.14, t, b + 0.14, t + 0.14, 0.05);
  if (k.mid) for (const s of [-1, 1]) {
    const x = u + s * (w / 2);
    block(k, redCourse, x, t - 0.55, x + s * 0.14, t, 0.05);
    if (k.hi) k.relief(redCourse, x, t - 0.63, x + s * 0.19, t - 0.55, 0.06);
  }
}

function downspout(k: Kit, u: number, top: number, lean = 0) {
  if (k.lo) return;
  const y0 = lean ? 0.75 : -0.3;
  k.box(spout, u - 0.055, y0, 0.04, u + 0.055, top, 0.15, 'ntb');
  if (lean) k.beam(spout, [u, y0 + 0.02, 0.1], [u + lean, -0.05, 0.14], 0.11);
}

function annex(k: Kit, s: Site) {
  const r = rect(X1, AZ0, AX1, Z1), f = sides(X1, AZ0, AX1, Z1), cx = (X1 + AX1) / 2;
  for (const e of [f.N, f.E, f.W]) k.wall(annexBrick, e, -3, AE);
  k.gable(annexRoof, X1, AZ0, AX1, Z1 - 0.3, AE, ARIDGE - AE, 'z', annexBrick, 0);
  k.box(annexBrick, X1, AE, Z1 - 0.35, AX1, ATOP - 0.14, Z1, 'tbs');
  k.box(coping, X1 - 0.05, ATOP - 0.14, Z1 - 0.4, AX1 + 0.05, ATOP, Z1 + 0.06, k.lo ? 'b' : '');
  k.solidPrism(r, -3, AH);
  if (k.mid) {
    k.cbox(M.steel, cx - 1.5, AE + 0.3, -998.6, 1.0, 0.75, 1.3);
    k.box(spout, AX1, AE - 0.14, AZ0, AX1 + 0.12, AE, Z1 - 0.4, 'w');
  }
  pierced(k, f.S, annexBrick, ATOP - 0.14, () => {
    const L = f.S.len, us = [0.2, 0.5, 0.8].map((t) => t * L);
    us.forEach((u) => annexWin(k, u));
    twin(k, us[0] + 0.12); twin(k, us[1]);
    door(k, 0.875 * L, groundOn(s, f.S, 0.875 * L), creamDoor, redCourse, -1);
    k.relief(redCourse, 0, 3.68, L, 3.8, 0.04);
    mottle(k, L, ATOP - 0.5, annexBrick, 11, 160);
    k.relief(redCourse, 0, ATOP - 0.32, L, ATOP - 0.2, 0.06);
    if (k.mid) for (let i = 0; i < 6; i++) { const u = 0.55 + (i * (L - 1.1)) / 5; block(k, redCourse, u - 0.11, ATOP - 0.46, u + 0.11, ATOP - 0.32, 0.06); }
    if (k.hi) for (const u of [us[0] + 0.12, us[2] - 0.5]) k.panel(M.shadow, u - 0.1, 0.15, u + 0.1, 0.32, 0.02);
    downspout(k, L - 0.08, ATOP - 0.75);
    if (k.hi) k.box(spout, L - 0.2, ATOP - 0.95, 0, L + 0.02, ATOP - 0.7, 0.22, 'n');
  });
  k.on(f.E, () => downspout(k, f.E.len - 0.4, AE - 0.1));
}

export default {
  key: 'cattle_bank',
  name: 'Historic Cattle Bank',
  ref: [-974.9, -1003.4, -968, -992.2],
  match: /(?!)/,
  ids: ['osm:way/245340103'],
  absorbs: [[-964.6, -999]],
  doors: [{ at: [-974.8, -994.1], main: true }],
  view: [-0.7, 0.7],
  range: 0.7,
  height: H,
  ownCollision: true,
  build(k, s) {
    const r = rect(X0, Z0, X1, Z1), f = sides(X0, Z0, X1, Z1);
    k.wall(brick, f.E, -3, TOP - 0.05);
    k.solidPrism(r, -3, H + 1);
    for (const d of s.doors) d.done = true;

    k.hip(roof, X0 - OVER, Z0 - OVER, X1, Z1 + OVER, TOP - 0.01, 1.35, 0);
    for (const z of [-1000.4, -995.4]) {
      k.cbox(brick, X0 + 1.1, TOP, z, 0.75, 2.2, 1.0);
      if (k.mid) {
        k.cbox(tint(brick, 0.88), X0 + 1.1, TOP + 1.95, z, 0.85, 0.14, 1.1, '');
        k.cbox(coping, X0 + 1.1, TOP + 2.2, z, 0.79, 0.07, 1.04, '');
      }
    }

    pierced(k, f.S, brick, TOP - 0.05, () => {
      const L = f.S.len, us = [0.174, 0.5, 0.826].map((t) => t * L);
      us.forEach((u) => upper(k, u));
      door(k, us[0], groundOn(s, f.S, us[0]), creamDoor, cream, -1);
      lower(k, us[1], 1.18);
      door(k, us[2], groundOn(s, f.S, us[2]), creamDoor, cream, -1);
      mottle(k, L, 6.6, brick, 5, 160);
      signBoard(k, 'CATTLE BANK', L / 2, 5.5, 3.6, 0.74);
      cornice(k, L, 4, 1, 0);
      downspout(k, L - 0.02, SOFFIT, -0.22);
    });
    pierced(k, f.W, brick, TOP - 0.05, () => {
      const L = f.W.len, us = [0.169, 0.39, 0.61, 0.831].map((t) => t * L);
      us.forEach((u) => upper(k, u));
      door(k, us[0], groundOn(s, f.W, us[0]), creamDoor);
      lower(k, us[1]); lower(k, us[2]);
      door(k, us[3], groundOn(s, f.W, us[3]), redDoor, cream, -1);
      mottle(k, L, 6.6, brick, 7, 240);
      signBoard(k, 'CHAMPAIGN COUNTY\nHISTORY MUSEUM', us[3] - 1.75, 4.7, 3.68, 0.8, 11);
      cornice(k, L, 5, 0, 0);
      if (k.hi) { k.relief(M.bronze, L - 0.95, 1.6, L - 0.55, 2.1, 0.04); k.light([us[3], 2.8, 1.2]); }
    });
    pierced(k, f.N, brick, TOP - 0.05, () => {
      upper(k, f.N.len / 2);
      cornice(k, f.N.len, 4, 0, 1);
    });

    if (s.surveyed || !s.building) annex(k, s);
  },
} satisfies Model;

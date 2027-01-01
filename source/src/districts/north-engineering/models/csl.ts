import type { XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, mat, mix, offset, rect, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const DARK = 0x7b5c50, PALE = 0x8a6e62;
const brick = mat('brick', DARK);
const pale = mat('brick', PALE);
const gableBrick = mat('brick', 0x85695d);
const baseBrick = mat('brick', 0x7c5e52);
const groove = mat('plain', 0x665046);
const reveal = mat('brick', 0x6f5449);
const soffit = mat('plain', 0x4a3a33);
const stone = mat('plain', 0xb2afa9);
const stoneJoint = mat('plain', 0x8e8b86);
const coping = mat('plain', 0xc4c6c3, { r: 0.5, m: 0.2 });
const capStone = mat('plain', 0xc9c7c1);
const white = mat('plain', 0xcfcec9);
const lintel = mat('plain', 0xa39c94, { r: 0.6, m: 0.2 });
const roof = mat('metal', 0x8fbaa0, { r: 0.6, m: 0.15 });
const seam = mat('plain', 0x7aa58c, { r: 0.6, m: 0.15 });
const gutter = mat('plain', 0x55584f, { r: 0.6, m: 0.3 });
const glass = mat('glass', 0x48637a);
const prowGlass = mat('glass', 0x5a84a4, { r: 0.1, m: 0.6, glow: 0.45 });
const slotGlass = mat('glass', 0x4a6f8a, { r: 0.1, m: 0.6, glow: 0.5 });
const triGlass = mat('glass', 0x5f8c9c, { r: 0.12, m: 0.55, glow: 0.6 });
const skyGlass = mat('glass', 0x4f7f88, { r: 0.12, m: 0.5, glow: 0.6 });
const doorGlass = mat('glass', 0x33454f, { glow: 1.1 });
const greenPanel = mat('plain', 0x26382e, { r: 0.5 });
const mull = mat('plain', 0x87908c, { r: 0.5, m: 0.2 });
const sash = mat('plain', 0x8d9691, { r: 0.5, m: 0.15 });
const sashEdge = mat('plain', 0x6c7571, { r: 0.5, m: 0.2 });
const transom = mat('plain', 0x9da5a1, { r: 0.45, m: 0.2 });
const upright = mat('plain', 0x5f6866, { r: 0.5, m: 0.25 });
const skyBar = mat('plain', 0xc6ccc8, { r: 0.5, m: 0.2 });
const alu = mat('plain', 0x7a827f, { r: 0.45, m: 0.35 });
const doorBar = mat('plain', 0x6a726f, { r: 0.5, m: 0.3 });
const joint = mat('plain', 0x9a877a);
const iron = mat('plain', 0x3c3e3c, { r: 0.5, m: 0.5 });
const courtM = mat('brick', 0x7d5748);
const paver = mat('brick', 0x86655a);
const kerb = mat('concrete', 0xa39e95);


const CX = 37.85, CZ = -825.2;
const YAW = Math.atan(0.5 / 77.2);
const HX = 14.5, HZ = 38.6;
const AX = 0.35;
const MOD = 0.8, O = 1.2;
const Y = (i: number) => O + i * MOD;
const CB = Y(20), EAVE = CB + 0.75;
const RIDGE = 23.3, PITCH = 0.67;
const RI = 0.7, RE = EAVE - 0.25, hipSlope = (RIDGE - RE) / (HX - RI);
const PW = 6.1, PJ = 0.7;
const APEX = RIDGE + 0.35;
const EW = 4.05, ER = 0.7, ERIDGE = 21.35;
const WW = 1.56, REV = 0.25;
const FLOORS: P2[] = [[0, 4], [6, 3], [11, 3], [16, 2]];
const STACK_X = 3.65, STACK_Z = 4.85, STACK_H = 1.8, PLINTH = 24.1, SKY = 26.2, TOP = 29.4;

type Hole = [x0: number, y0: number, x1: number, y1: number];
const BASE = 6;
const isPale = (i: number) => i >= BASE && i % 2 === 0;
const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const bands = Array.from({ length: 32 }, (_, i) => mat('brick', mix(isPale(i) ? PALE : DARK, isPale(i) ? DARK : PALE, 0.3 * hash(i, 3))));
const bandMat = (i: number) => (i < BASE ? baseBrick : bands[i] ?? brick);
const farBand = mat('brick', mix(DARK, PALE, 0.45));


function gnd(k: Kit, x: number, z: number) {
  const p = k.world([x, 0, z]);
  return Math.max(-2, Math.min(2, k.groundAt(p[0], p[2])));
}

function spans(x0: number, x1: number, holes: Hole[]): P2[] {
  let out: P2[] = [[x0, x1]];
  for (const [a, , b] of holes) {
    const next: P2[] = [];
    for (const [u, v] of out) {
      if (b <= u || a >= v) { next.push([u, v]); continue; }
      if (a > u + 0.005) next.push([u, a]);
      if (b < v - 0.005) next.push([b, v]);
    }
    out = next;
  }
  return out;
}

function shaded(k: Kit, m: Mat, a: V3, b: V3, c: V3, d: V3, fa: number, fb: number, fc: number, fd: number) {
  const i = k.buf.count;
  k.quad(m, a, b, c, d);
  if (k.buf.count - i !== 4) return;
  const col = k.buf.col, f = [fa, fb, fc, fd];
  for (let j = 0; j < 4; j++) for (let q = 0; q < 3; q++) col[(i + j) * 3 + q] *= f[j];
}
const fade = (k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, z: number, lo: number, hi: number) =>
  shaded(k, m, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], lo, lo, hi, hi);

const GR = 0.03, GD = 0.025;

function course(k: Kit, m: Mat, u: number, v: number, a: number, b: number, z: number, foot: boolean, head: boolean) {
  const y0 = foot ? a + GR : a, y1 = head ? b - GR : b;
  k.panel(m, u, y0, v, y1, z);
  if (foot) shaded(k, m, [u, a, z - GD], [v, a, z - GD], [v, y0, z], [u, y0, z], 0.6, 0.6, 0.95, 0.95);
  if (head) shaded(k, m, [u, y1, z], [v, y1, z], [v, b, z - GD], [u, b, z - GD], 0.75, 0.75, 0.5, 0.5);
}

function bricks(k: Kit, x0: number, x1: number, y0: number, y1: number, z = 0, holes: Hole[] = [], plainTo = BASE) {
  if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return;
  const i0 = Math.floor((y0 - O) / MOD + 1e-6), i1 = Math.ceil((y1 - O) / MOD - 1e-6);
  if (!holes.length && !k.hi) {
    const cut = Math.min(y1, Math.max(y0, Y(plainTo)));
    if (cut - y0 > 0.005 && !k.lo) {
      k.panel(baseBrick, x0, y0, x1, cut, z);
      grooves(k, x0, x1, y0, y1, z, [], 0, plainTo);
    }
    if (k.lo) k.panel(farBand, x0, y0, x1, y1, z);
    else if (y1 - cut > 0.005) k.panel(brick, x0, cut, x1, y1, z);
    if (k.lo && x1 - x0 < 3) return;
    for (let i = Math.max(i0, plainTo); i < i1; i++) {
      if (!isPale(i)) continue;
      const a = Math.max(y0, Y(i)), b = Math.min(y1, Y(i + 1));
      if (b - a > 0.05) k.panel(k.lo ? pale : bandMat(i), x0, a, x1, b, z + k.pick(0.03, 0.04, 0.08));
    }
    return;
  }
  for (let i = i0; i < i1; i++) {
    const a = Math.max(y0, Y(i)), b = Math.min(y1, Y(i + 1));
    if (b - a < 0.005) continue;
    const scored = i < plainTo;
    const m = scored ? baseBrick : bandMat(i);
    if (i < 0) {
      if (i === i0) for (const [u, v] of spans(x0, x1, holes.filter((h) => h[1] < Y(0) - 0.005))) {
        if (k.hi) course(k, m, u, v, y0, Math.min(y1, Y(0)), z, false, y1 >= Y(0) - 0.005);
        else k.panel(m, u, y0, v, Math.min(y1, Y(0)), z);
      }
      continue;
    }
    const hs = holes.filter((h) => h[1] < b - 0.005 && h[3] > a + 0.005);
    const cuts = [a, b];
    for (const h of hs) for (const c of [h[1], h[3]]) if (c > a + 0.005 && c < b - 0.005) cuts.push(c);
    cuts.sort((p, q) => p - q);
    for (let j = 0; j < cuts.length - 1; j++) {
      const c0 = cuts[j], c1 = cuts[j + 1];
      if (c1 - c0 < 0.005) continue;
      const mid = (c0 + c1) / 2;
      for (const [u, v] of spans(x0, x1, hs.filter((h) => h[1] < mid && h[3] > mid))) {
        if (!k.hi) { k.panel(m, u, c0, v, c1, z); continue; }
        const whole = c1 - c0 > 0.2;
        if (scored) course(k, m, u, v, c0, c1, z, whole && Math.abs(c0 - Y(i)) < 0.005, whole && Math.abs(c1 - Y(i + 1)) < 0.005);
        else if (i === 19) fade(k, m, u, c0, v, c1, z, 1, 0.68);
        else k.panel(m, u, c0, v, c1, z);
      }
    }
  }
  if (!k.hi) grooves(k, x0, x1, y0, y1, z, holes, 0, plainTo);
}

function grooves(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, holes: Hole[], from = 0, to = BASE) {
  if (k.lo) return;
  const t = 0.04;
  for (let i = from; i <= to; i += 2) {
    const y = Y(i);
    if (y < y0 || y > y1) continue;
    for (const [u, v] of spans(x0, x1, holes.filter((h) => h[1] < y + t && h[3] > y - t))) k.panel(groove, u, y - t, v, y + t, z + 0.06);
  }
}

function reveals(k: Kit, [x0, y0, x1, y1]: Hole, z: number, d: number, m: Mat = reveal, floor: Mat | null = m, head: Mat = m) {
  const b = z - d, f = 0.62;
  shaded(k, m, [x0, y0, z], [x0, y0, b], [x0, y1, b], [x0, y1, z], 1, f, f, 1);
  shaded(k, m, [x1, y0, b], [x1, y0, z], [x1, y1, z], [x1, y1, b], f, 1, 1, f);
  shaded(k, head, [x0, y1, b], [x1, y1, b], [x1, y1, z], [x0, y1, z], f, f, 1, 1);
  if (floor) k.quad(floor, [x0, y0, z], [x1, y0, z], [x1, y0, b], [x0, y0, b]);
}

function member(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, z: number, d = 0.06) {
  k.box(m, x0, y0, z, x1, y1, z + d, y1 - y0 > x1 - x0 ? 'ntb' : 'new');
}

function bar(k: Kit, m: Mat, a: P2, b: P2, w: number, z: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  k.quad(m, [a[0] - nx, a[1] - ny, z], [b[0] - nx, b[1] - ny, z], [b[0] + nx, b[1] + ny, z], [a[0] + nx, a[1] + ny, z]);
}

function roofPlane(k: Kit, pts: V3[], across: (p: V3) => number, up: (p: V3) => number) {
  let ny = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; ny += (p[2] - q[2]) * (p[0] + q[0]); }
  const r = ny < 0 ? [...pts].reverse() : pts;
  k.poly(roof, r, r.map((p): P2 => [across(p) / 4, up(p) / 4]));
}
const seamZ = (k: Kit, pts: V3[]) => roofPlane(k, pts, (p) => p[2], (p) => p[0]);
const seamX = (k: Kit, pts: V3[]) => roofPlane(k, pts, (p) => p[0], (p) => p[2]);

function cornice(k: Kit, x0: number, x1: number, l: number, r: number, z = 0, back = 0.8) {
  const y0 = CB, y1 = EAVE, d = 0.2;
  const a = x0 - l * d, b = x1 + r * d;
  if (k.lo) { k.box(stone, a, y0, z - back, b, y1, z + d, 'nb'); return; }
  const e = 0.06;
  if (k.hi) {
    const lo = d - 0.035, a0 = x0 - l * lo, b0 = x1 + r * lo;
    k.box(stone, a0, y0, z - back, b0, y0 + 0.27, z + lo, 'nt');
    k.panel(stoneJoint, a0, y0 + 0.27, b0, y0 + 0.32, z + lo - 0.03);
    k.box(stone, a, y0 + 0.32, z - back, b, y1 - 0.14, z + d, 'nt');
    const n = Math.round((b - a) / 1.6);
    for (let i = 1; i < n; i++) {
      const x = a + ((b - a) * i) / n;
      k.panel(stoneJoint, x - 0.012, y0 + 0.32, x + 0.012, y1 - 0.14, z + d + 0.02);
      if (i % 2) k.panel(stoneJoint, x - 0.012, y0, x + 0.012, y0 + 0.27, z + lo + 0.015);
    }
  } else k.box(stone, a, y0, z - back, b, y1 - 0.14, z + d, 'nt');
  k.box(coping, a - Math.max(l, 0.5) * e, y1 - 0.14, z - back, b + Math.max(r, 0.5) * e, y1 + 0.06, z + d + e, 'n');
  const inA = x0 + l * back, inB = x1 - r * back;
  k.quad(gutter, [inB, EAVE - 0.6, z - back], [inA, EAVE - 0.6, z - back], [inA, y1 + 0.06, z - back], [inB, y1 + 0.06, z - back]);
}


function sill(k: Kit, x0: number, x1: number, y: number, z: number, o = 0.09) {
  const a = x0 - 0.1, b = x1 + 0.1, t = y - 0.035, f = y - 0.12;
  k.quad(stone, [a, t, o], [b, t, o], [b, y + 0.01, z], [a, y + 0.01, z]);
  k.panel(stone, a, f, b, t, o);
  k.quad(stone, [a, f, 0], [b, f, 0], [b, f, o], [a, f, o]);
  k.quad(stone, [a, f, 0], [a, f, o], [a, t, o], [a, y, 0]);
  k.quad(stone, [b, f, o], [b, f, 0], [b, y, 0], [b, t, o]);
}

function win(k: Kit, c: number, i: number, n: number, near = false) {
  const x0 = c - WW / 2, x1 = c + WW / 2, y0 = Y(i), y1 = Y(i + n);
  const g = k.glassFor({ glass, lit: 0.4 });
  if (!k.hi) {
    k.panel(g, x0, y0, x1, y1, 0.08);
    k.panel(sash, c - 0.05, y0, c + 0.05, y1, 0.12);
    const ym = Y(i + (n === 3 ? 2 : n / 2));
    k.panel(sash, x0, ym - 0.05, x1, ym + 0.05, 0.12);
    k.panel(stone, x0 - 0.08, y0 - 0.12, x1 + 0.08, y0, 0.12);
    return;
  }
  k.rnd();
  const z = -REV, t = 0.035, w = 0.06, q = z + 0.08;
  reveals(k, [x0, y0, x1, y1], 0, REV, reveal, null, soffit);
  k.panel(g, x0, y0, x1, y1, z);
  if (near) {
    member(k, sash, c - t, y0, c + t, y1, z, 0.06);
    for (let j = 1; j < n; j++) member(k, sash, x0 + w, Y(i + j) - t, x1 - w, Y(i + j) + t, z, 0.045);
    k.box(sashEdge, x0, y1 - 0.08, z, x1, y1, q, 'ntew');
    k.box(sashEdge, x0, y0, z, x0 + w, y1 - 0.08, q, 'ntbw');
    k.box(sashEdge, x1 - w, y0, z, x1, y1 - 0.08, q, 'ntbe');
    k.box(sashEdge, x0 + w, y0, z, x1 - w, y0 + 0.06, q, 'nbew');
  } else {
    const f = z + 0.05;
    k.panel(sash, c - t, y0, c + t, y1, f);
    for (let j = 1; j < n; j++) k.panel(sash, x0, Y(i + j) - t, x1, Y(i + j) + t, f);
    k.panel(sashEdge, x0, y1 - 0.08, x1, y1, q);
    k.panel(sashEdge, x0, y0, x0 + w, y1 - 0.08, q);
    k.panel(sashEdge, x1 - w, y0, x1, y1 - 0.08, q);
    k.panel(sashEdge, x0 + w, y0, x1 - w, y0 + 0.06, q);
  }
  if (i === 0) k.panel(greenPanel, x0 + w, y0 + 0.05, x1 - w, y0 + 0.4, z + 0.025);
  k.box(lintel, x0 - 0.2, y1, 0, x1 + 0.2, y1 + 0.05, 0.025, 'ntew');
  sill(k, x0, x1, y0, z);
}

function farWindows(k: Kit, cs: number[], floors = FLOORS) {
  const p = cs[1] - cs[0], n = cs.length, a = cs[0] - p / 2, b = cs[n - 1] + p / 2;
  const m: Mat = { s: 'facade', c: glass.c, r: 0.3, m: 0.3, glow: 0.12 };
  for (const [i, h] of floors) {
    const hh = (h * MOD) / 0.58, y0 = Y(i) - 0.22 * hh;
    k.panel(m, a, y0, b, y0 + hh, 0.16, [[0, 0], [n, 0], [n, 1], [0, 1]]);
  }
}

function wing(k: Kit, x0: number, x1: number, cs: number[], front = false) {
  cs = [...cs].sort((a, b) => a - b);
  if (k.lo) {
    bricks(k, x0, x1, -3, CB);
    farWindows(k, cs);
    return;
  }
  if (!k.hi) {
    bricks(k, x0, x1, -3, CB);
    for (const [i, n] of FLOORS) for (const c of cs) win(k, c, i, n);
    return;
  }
  const holes: Hole[] = [];
  for (const [i, n] of FLOORS) for (const c of cs) { holes.push([c - WW / 2, Y(i), c + WW / 2, Y(i + n)]); win(k, c, i, n, front && i < 10); }
  bricks(k, x0, x1, -3, CB, 0, holes);
  for (let j = 2; j < cs.length - 1; j += 3) {
    const x = (cs[j] + cs[j + 1]) / 2;
    k.panel(joint, x - 0.02, 0, x + 0.02, CB, 0.035);
  }
}

function glazing(k: Kit, g: Mat, x0: number, x1: number, y0: number, y1: number, z: number, cols: number, rows: number, m: Mat = mull) {
  k.panel(g, x0, y0, x1, y1, z);
  if (k.lo) return;
  const t = k.hi ? 0.035 : 0.05, f = z + 0.04, stepR = k.hi ? 1 : 2;
  for (let c = 1; c < cols; c++) { const x = x0 + ((x1 - x0) * c) / cols; if (k.hi) member(k, m, x - t, y0, x + t, y1, z, 0.07); else k.panel(m, x - t, y0, x + t, y1, f); }
  for (let r = 1; r < rows; r += stepR) { const y = y0 + ((y1 - y0) * r) / rows; if (k.hi) member(k, m, x0, y - t, x1, y + t, z, 0.05); else k.panel(m, x0, y - t, x1, y + t, f); }
  if (!k.hi) return;
  const e = 0.06, q = z + 0.09;
  k.panel(m, x0, y0, x0 + e, y1, q); k.panel(m, x1 - e, y0, x1, y1, q);
  k.panel(m, x0 + e, y0, x1 - e, y0 + e, q); k.panel(m, x0 + e, y1 - e, x1 - e, y1, q);
}

type Tri = [hw: number, y0: number, h: number, stub: number];
const triOutline = ([hw, y0, h, s]: Tri, o = 0): P2[] => [[-hw - o, y0 - o], [hw + o, y0 - o], [hw + o, y0 + s + o * 0.4], [0, y0 + h + o * 1.2], [-hw - o, y0 + s + o * 0.4]];
const lift = (p: P2[], z: number) => p.map(([x, y]): V3 => [x, y, z]);

function gableWall(k: Kit, m: Mat, outline: P2[], t: Tri) {
  if (k.hi) k.extrude(m, outline, 0, 0, [triOutline(t)]);
  else k.poly(m, lift(outline, 0));
}

function triWindow(k: Kit, t: Tri, grid = false) {
  const [hw, y0, h, s] = t, m = mull, d = 0.16;
  const o = triOutline(t);
  const z = k.hi ? -d : 0.04;
  k.poly(triGlass, lift(o, z));
  if (k.lo) return;
  const w = k.hi ? 0.07 : 0.12, f = z + 0.04;
  if (grid) {
    const up = (x: number) => y0 + h - (Math.abs(x) / hw) * (h - s);
    for (let j = -1; j <= 1; j++) { const x = j * hw * 0.42; bar(k, m, [x, y0], [x, up(x)], w * 1.5, f + 0.01); }
    for (let j = 1; j < 7; j += k.hi ? 1 : 2) {
      const y = (j * h) / 7, half = hw * Math.min(1, (h - y) / (h - s));
      bar(k, m, [-half, y0 + y], [half, y0 + y], w * 0.6, f);
    }
  } else {
    const B: P2 = [0, y0], mx = hw / 2, my = y0 + (s + h) / 2;
    for (const e of [[0, y0 + h], [-mx, my], [mx, my]] as P2[]) bar(k, m, B, e, w, f);
  }
  if (!k.hi) return;
  for (let i = 0; i < 5; i++) {
    const a = o[i], b = o[(i + 1) % 5];
    bar(k, m, a, b, 0.1, f + 0.03);
    shaded(k, i === 0 ? stone : i > 1 && i < 4 ? soffit : reveal, [a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], z], [a[0], a[1], z], 1, 1, 0.65, 0.65);
  }
  k.box(stone, -hw - 0.06, y0 - 0.07, 0, hw + 0.06, y0, 0.06, 'n');
}

function rake(k: Kit, hw: number, top: number, slope: number, t: number, z0: number, z1: number) {
  const e = top - hw * slope;
  if (k.lo) {
    for (const s of [-1, 1]) k.polyTo(stone, [[s * hw, e - t, z1], [0, top - t, z1], [0, top, z1], [s * hw, e, z1]], [0, 0, 1]);
    k.polyTo(stone, [[-hw, e, z1], [0, top, z1], [0, top, z0], [-hw, e, z0]], [0, 1, 0]);
    k.polyTo(stone, [[hw, e, z1], [0, top, z1], [0, top, z0], [hw, e, z0]], [0, 1, 0]);
    return;
  }
  const chevron = (y: number, th: number): P2[] => [[-hw, y - hw * slope - th], [0, y - th], [hw, y - hw * slope - th], [hw, y - hw * slope], [0, y], [-hw, y - hw * slope]];
  k.extrude(coping, chevron(top, 0.14), z0 - 0.04, z1 + 0.04, [], true);
  if (!k.hi) { k.extrude(stone, chevron(top - 0.14, t - 0.14), z0, z1, [], true); return; }
  const mid = 0.14 + (t - 0.14) / 2;
  k.extrude(stone, chevron(top - mid + 0.02, t - mid + 0.02), z0, z1 - 0.04, [], true);
  k.extrude(stone, chevron(top - 0.14, mid - 0.14), z0, z1, [], true);
  for (const s of [-1, 1]) {
    bar(k, stoneJoint, [s * hw, e - mid - 0.02], [0, top - mid - 0.02], 0.04, z1 - 0.025);
    const n = Math.round(hw / 1.4), l = Math.hypot(1, slope);
    for (let j = 1; j < n; j++) {
      const x = (s * hw * j) / n, y = top - Math.abs(x) * slope;
      const at = (v: number): P2 => [x - (s * slope * v) / l / l, y - v / l / l];
      bar(k, stoneJoint, at(0.15), at(mid), 0.025, z1 + 0.015);
      bar(k, stoneJoint, at(mid + 0.04), at(t), 0.025, z1 - 0.025);
    }
  }
}


function doorway(k: Kit, hw: number, g: number, top: number, z: number, sign = false) {
  k.panel(doorGlass, -hw, g, hw, top, z);
  k.panel(reveal, -hw, -3, hw, g, z);
  if (k.lo) return;
  const lh = 2.4, dw = Math.min(0.95, hw), f = z + 0.06;
  const v = (x: number, y0: number, y1: number, w = 0.04, m = doorBar, d = f) => k.box(m, x - w, y0, z, x + w, y1, d, k.hi ? 'ntb' : 'ntbew');
  const h = (x0: number, x1: number, y: number, w = 0.035, m = doorBar, d = f - 0.01) => k.box(m, x0, y - w, z, x1, y + w, d, k.hi ? 'new' : 'ntbew');
  const side = hw > dw + 0.3, lf = f + 0.02;
  h(-hw, hw, g + lh, 0.04);
  h(-hw, hw, top - 0.04, 0.04);
  for (const s of [-1, 1]) {
    const a = s < 0 ? -dw : 0, b = s < 0 ? 0 : dw;
    v(a + 0.06, g + 0.02, g + lh - 0.04, 0.055, alu, lf); v(b - 0.06, g + 0.02, g + lh - 0.04, 0.055, alu, lf);
    h(a + 0.11, b - 0.11, g + 0.15, 0.13, alu, lf);
    h(a + 0.11, b - 0.11, g + lh - 0.1, 0.06, alu, lf);
    h(a + 0.11, b - 0.11, g + 0.8, 0.035, alu, lf - 0.01); h(a + 0.11, b - 0.11, g + 1.6, 0.035, alu, lf - 0.01);
    if (k.hi) {
      k.cbox(M.steel, (s * dw) / 2, g + 1.0, z + 0.03, dw - 0.3, 0.05, 0.02, 'n');
      const x = s * 0.1;
      k.tube(M.steel, [[x, g + 0.88, lf], [x, g + 0.9, lf + 0.06], [x, g + 0.95, lf + 0.08], [x, g + 1.17, lf + 0.08], [x, g + 1.22, lf + 0.06], [x, g + 1.24, lf]], 0.016, 6, false);
    }
    v(s * (hw - 0.04), g, top, 0.04);
    if (!side) continue;
    v(s * (dw + 0.03), g, g + lh, 0.03);
    const c = s < 0 ? -hw : dw, e = s < 0 ? -dw : hw;
    h(c, e, g + 0.07, 0.07); h(c, e, g + 0.8); h(c, e, g + 1.6);
    k.panel(greenPanel, c, g + 0.1, e, g + 0.8, z + 0.025);
  }
  if (k.hi) k.box(M.steel, -dw, g, z, dw, g + 0.02, z + 0.16, 'nb');
  if (top - g > lh + 0.4) {
    v(0, g + lh, top);
    const rows = Math.max(1, Math.round((top - g - lh) / MOD));
    for (let r = 1; r < rows; r++) h(-hw, hw, g + lh + ((top - g - lh) * r) / rows);
  }
  if (sign && k.hi) {
    k.sign({ text: 'COORDINATED SCIENCE\nLABORATORY', fg: 0xf2f2f2, bg: null, font: 'sans' }, -(hw + dw) / 2, g + 1.2, Math.min(1.25, hw - dw - 0.12), 0.3, z + 0.04);
    k.panel(white, 0.2, g + 1.25, 0.36, g + 1.41, z + 0.03);
  }
}

function threshold(k: Kit, hw: number, g: number, d: number, z = 0, up = 0) {
  const top: V3[] = [[-hw, g + up, z], [hw, g + up, z], [hw, g + up, z - d], [-hw, g + up, z - d]];
  k.poly(paver, top, top.map((p) => paveUV(p[0], p[2] + (up ? PJ : 0))));
  k.panel(paver, -hw, -3, hw, g + up, z);
  k.solid(-hw, -3, z - d, hw, g, z);
}

const LIFT = 0.07;
const paveUV = (x: number, z: number): P2 => [(x + z) / 4.2, (z - x) / 4.2];

function entryWall(k: Kit, hw: number, top: number, dw: number, dtop: number, d: number, extra: Hole[] = [], plain = 0) {
  const g = gnd(k, 0, 0.8) + 0.02;
  k.solid(-hw, -3, -3, -dw, dtop, 0); k.solid(dw, -3, -3, hw, dtop, 0);
  k.solid(-dw, -3, -3, dw, dtop, -d); k.solid(-hw, dtop, -3, hw, top, 0);
  if (k.lo) {
    bricks(k, -hw, hw, -3, top);
    k.panel(doorGlass, -dw, g, dw, dtop, 0.16);
    return g;
  }
  const cut: Hole = [-dw, -3, dw, dtop];
  if (plain) {
    bricks(k, -hw, -plain, -3, top, 0, extra.filter((h) => h[0] < -plain));
    bricks(k, plain, hw, -3, top, 0, extra.filter((h) => h[2] > plain));
    bricks(k, -plain, plain, -3, top, 0, [cut], 20);
  } else bricks(k, -hw, hw, -3, top, 0, [cut, ...extra]);
  for (const s of [-1, 1]) k.at(s * dw, 0, s < 0 ? 0 : -d, (-s * Math.PI) / 2, () => bricks(k, 0, d, -1, dtop));
  shaded(k, tint(white, 0.8), [-dw, dtop, -d], [dw, dtop, -d], [dw, dtop, 0], [-dw, dtop, 0], 0.7, 0.7, 1, 1);
  const up = plain ? LIFT - 0.02 : 0;
  threshold(k, dw, g, d, 0, up);
  return g + up;
}


function prowPlan(hw: number, side: number, tip: number, back = -0.1): XZ[] {
  return [[-hw, back], [-hw, side], [0, tip], [hw, side], [hw, back]];
}
function prowFaces(k: Kit, m: Mat, plan: XZ[], y0: number, y1: number) {
  for (let i = 0; i < plan.length - 1; i++) k.wall(m, new Edge(plan[i], plan[i + 1]), y0, y1);
}
function prowLine(k: Kit, m: Mat, plan: XZ[], grow: number, y: number, t: number) {
  const p = offset(plan, grow);
  for (let i = 1; i < plan.length - 2; i++) k.wall(m, new Edge(p[i], p[i + 1]), y - t, y + t);
}

function prow(k: Kit) {
  const hw = 3.1, side = 0.35, tip = 1.45, y0 = Y(6), y1 = Y(20), yb = y0 - 2 * MOD - 0.15;
  const plan = prowPlan(hw, side, tip);
  for (const i of [1, 2]) {
    const e = new Edge(plan[i], plan[i + 1]);
    k.on(e, () => {
      k.panel(prowGlass, 0, y0, e.len, y1, 0);
      if (k.lo) return;
      k.box(upright, e.len / 2 - 0.03, y0, 0, e.len / 2 + 0.03, y1, 0.04, k.hi ? 'ntb' : 'ntbew');
      const edge = i === 1 ? 0.05 : e.len - 0.05;
      k.box(mull, edge - 0.05, y0, 0, edge + 0.05, y1, 0.1, k.hi ? 'ntb' : 'ntbew');
      for (let r = 0; r <= 14; r += k.hi ? 1 : 2) {
        const y = Math.min(y1 - 0.05, Math.max(y0 + 0.05, Y(6 + r)));
        k.panel(transom, 0, y - 0.045, e.len, y + 0.045, 0.06);
      }
    });
  }
  const ret = tint(prowGlass, 0.7);
  for (const i of [0, 3]) {
    const e = new Edge(plan[i], plan[i + 1]);
    k.wall(ret, e, y0, y1);
    if (k.hi) for (let r = 1; r < 14; r++) k.wall(transom, e, Y(6 + r) - 0.045, Y(6 + r) + 0.045, 0.03);
  }
  if (k.mid) k.box(mull, -0.06, y0, tip - 0.08, 0.06, y1, tip + 0.1, 'ntb');
  const sp = prowPlan(hw + 0.05, side + 0.05, tip + 0.08);
  const ym = (y0 + yb) / 2;
  prowFaces(k, white, sp, yb, ym - 0.025);
  prowFaces(k, stoneJoint, sp, ym - 0.025, ym + 0.025);
  prowFaces(k, white, sp, ym + 0.025, y0 - 0.1);
  prowFaces(k, mull, sp, y0 - 0.1, y0);
  k.cap(white, sp, y0); k.cap(tint(white, 0.85), sp, yb, true);
  const cp = prowPlan(hw + 0.08, side + 0.08, tip + 0.12);
  k.cap(stone, cp, y1, true);
  if (k.hi) {
    const low = prowPlan(hw + 0.05, side + 0.05, tip + 0.09);
    prowFaces(k, stone, low, y1, y1 + 0.28);
    prowFaces(k, stoneJoint, prowPlan(hw + 0.03, side + 0.03, tip + 0.07), y1 + 0.28, y1 + 0.32);
    prowFaces(k, stone, cp, y1 + 0.32, y1 + 0.6);
    k.cap(stone, cp, y1 + 0.32, true);
  } else prowFaces(k, stone, cp, y1, y1 + 0.6);
  if (k.mid) {
    const lp = prowPlan(hw + 0.13, side + 0.13, tip + 0.18);
    prowFaces(k, coping, lp, y1 + 0.6, y1 + 0.74);
    k.cap(coping, lp, y1 + 0.74); k.cap(coping, lp, y1 + 0.6, true);
    if (!k.hi) {
      prowLine(k, stoneJoint, cp, 0.04, y1 + 0.3, 0.025);
    }
    for (const i of [1, 2]) {
      const se = new Edge(sp[i], sp[i + 1]), ce = new Edge(cp[i], cp[i + 1]);
      k.on(se, () => k.panel(stoneJoint, se.len / 2 - 0.015, yb, se.len / 2 + 0.015, y0 - 0.1, 0.025));
      if (k.hi) k.on(ce, () => k.panel(stoneJoint, ce.len / 2 - 0.015, y1 + 0.32, ce.len / 2 + 0.015, y1 + 0.6, 0.02));
    }
  } else k.cap(stone, cp, y1 + 0.6);
  k.solidPrism(sp, yb, y1 + 0.7);
  return yb;
}

function stairBay(k: Kit, hole: Hole) {
  const [x0, y0, x1, y1] = hole, rows = Math.round((y1 - y0) / MOD);
  if (k.lo) { k.panel(prowGlass, x0, y0, x1, y1, 0.16); return; }
  reveals(k, hole, 0, REV, reveal, stone, soffit);
  glazing(k, prowGlass, x0, x1, y0, y1, -REV, 2, rows);
  if (k.hi) { sill(k, x0, x1, y0, -REV); k.box(lintel, x0 - 0.2, y1, 0, x1 + 0.2, y1 + 0.05, 0.025, 'ntew'); }
  else k.relief(stone, x0 - 0.1, y0 - 0.12, x1 + 0.1, y0, 0.08);
}

const REAR = [-4.2, -1.4, 1.4, 4.2];
function rearWindows(k: Kit): Hole[] {
  if (k.lo) { farWindows(k, REAR, FLOORS.slice(1)); return []; }
  const holes: Hole[] = [];
  for (const [i, n] of FLOORS) for (const c of REAR) {
    if (i === 0 && Math.abs(c) < 3) continue;
    win(k, c, i, n);
    if (k.hi) holes.push([c - WW / 2, Y(i), c + WW / 2, Y(i + n)]);
  }
  return holes;
}

const sideWall = (k: Kit, s: number, x: number, z0: number, z1: number, y0: number, y1: number) =>
  k.at(x, 0, s > 0 ? z1 : z0, (s * Math.PI) / 2, () => bricks(k, 0, z1 - z0, y0, y1));

function lantern(k: Kit, x: number, y: number) {
  if (!k.hi) return;
  const z = 0.24, w = 0.11, h = 0.26;
  k.box(M.iron, x - 0.07, y - 0.2, 0, x + 0.07, y + 0.2, 0.04, 'n');
  k.box(M.iron, x - 0.03, y - 0.03, 0.04, x + 0.03, y + 0.03, z - w, 'ns');
  k.box(M.lamp, x - w + 0.02, y - h, z - w + 0.02, x + w - 0.02, y + h, z + w - 0.02, 'bt');
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.cbox(M.iron, x + a * w, y - h, z + b * w, 0.035, 2 * h, 0.035, 'bt');
  k.cbox(M.iron, x, y - h - 0.06, z, 0.28, 0.06, 0.28, '');
  k.cbox(M.iron, x, y + h, z, 0.3, 0.06, 0.3, '');
  k.hip(M.iron, x - 0.15, z - 0.15, x + 0.15, z + 0.15, y + h + 0.06, 0.12, 0);
}

function pavilion(k: Kit, front: boolean) {
  const RT = 0.7;
  const outer = APEX - PW * PITCH;
  const cheek = PJ + RI + (outer - RE) / hipSlope + 0.5;
  k.at(0, 0, PJ, 0, () => {
    for (const s of [-1, 1]) {
      sideWall(k, s, s * PW, -PJ, 0, -3, CB);
      k.at(s * PW, 0, s > 0 ? 0 : -cheek, (s * Math.PI) / 2, () => k.panel(gableBrick, 0, RE - 0.5, cheek, RIDGE - PW * PITCH, 0));
    }
    const pier = k.mid ? 0.85 : 0.8, slot = 0.8, sz = 0.45;
    const xo = PW - pier, xi = xo - slot;
    const yS = Y(6);
    const holes: Hole[] = !front ? rearWindows(k) : k.mid ? [[-xo, yS, -xi, CB], [xi, yS, xo, CB]] : [];
    const dw = front ? 2.4 : 1.9, rec = front ? 0.9 : 0.5;
    const yb = front ? prow(k) : Y(4) + 0.1;
    const g = entryWall(k, PW, CB, dw, yb, rec, holes, front ? xi : 0);
    if (k.mid) doorway(k, dw, g, yb, -rec, front);
    if (!front && k.mid) k.box(stone, -dw - 0.25, yb, 0, dw + 0.25, yb + 0.3, 0.06, 'n');
    for (const s of front ? [-1, 1] : []) {
      const a = s < 0 ? -xo : xi, b = s < 0 ? -xi : xo;
      if (k.lo) { k.panel(slotGlass, a, yS, b, CB, 0.16); continue; }
      reveals(k, [a, yS, b, CB], 0, sz, reveal, stone, soffit);
      glazing(k, slotGlass, a, b, yS, CB, -sz, 1, 14);
      if (k.hi) {
        k.box(lintel, Math.min(s * xo, s * 3.1), CB, 0, Math.max(s * xo, s * 3.1), CB + 0.06, 0.03, 'ntew');
        sill(k, a, b, yS, -sz, 0.07);
      }
    }
    const top = APEX - RT + 0.05;
    const t: Tri = front ? [3.0, APEX - 4.8, 2.1, 0.12] : [3.3, APEX - 4.9, 2.4, 0.15];
    gableWall(k, gableBrick, [[-PW, CB], [PW, CB], [PW, top - PW * PITCH], [0, top], [-PW, top - PW * PITCH]], t);
    rake(k, PW, APEX, PITCH, RT, -0.6, 0.16);
    for (const s of [-1, 1]) cornice(k, Math.min(s * xo, s * (PW)), Math.max(s * xo, s * PW), s < 0 ? 1 : 0, s > 0 ? 1 : 0, 0, PJ + 0.4);
    triWindow(k, t, !front);
    if (k.hi) {
      k.panel(joint, -0.015, t[1] + t[2], 0.015, top, 0.025);
      k.panel(joint, -0.015, front ? Y(20) + 0.74 : CB, 0.015, t[1] - 0.07, 0.025);
      for (const s of [-1, 1]) lantern(k, s * (front ? PW - 0.6 : dw + 0.7), g + 3.3);
    }
    if (k.mid) {
      k.box(M.lamp, -1.2, yb - 0.05, -rec * 0.5 - 0.1, -0.8, yb, -rec * 0.5 + 0.1, 't');
      k.box(M.lamp, 0.8, yb - 0.05, -rec * 0.5 - 0.1, 1.2, yb, -rec * 0.5 + 0.1, 't');
      k.light([0, g + 3.2, 1.2], 0xffd2a0, front ? 1.4 : 0.9, front ? 16 : 10);
    }
  });
  if (k.hi && !front) for (const s of [-1, 1]) {
    const x = s * (PW + 0.22);
    k.box(iron, x - 0.07, -0.8, 0.12, x + 0.07, CB - 0.5, 0.26, 'nbt');
    k.box(iron, x - 0.2, CB - 0.5, 0.05, x + 0.2, CB, 0.35, 'nt');
    for (let y = 2; y < CB - 1; y += 4) k.box(iron, x - 0.1, y, 0, x + 0.1, y + 0.06, 0.29, 'nb');
  }
}

const EPITCH = 0.75;
function endBay(k: Kit) {
  const top = ERIDGE + 0.25, t = 0.55;
  for (const s of [-1, 1]) sideWall(k, -s, s * EW, -ER, 0, -3, CB);
  k.at(0, 0, -ER, 0, () => {
    const dw = 1.9, rec = 0.4, yb = Y(4) + 0.1;
    const bay: Hole = [-2.0, Y(6), 2.0, Y(19)];
    const g = entryWall(k, EW, CB, dw, yb, rec, k.mid ? [bay] : []);
    if (k.mid) doorway(k, dw, g, yb, -rec);
    stairBay(k, bay);
    const tt = top - t + 0.05, e = Math.max(CB + 0.05, tt - EW * EPITCH);
    const tri: Tri = [2.5, CB + 0.45, 1.95, 0.12];
    gableWall(k, gableBrick, [[-EW, CB], [EW, CB], [EW, e], [0, tt], [-EW, e]], tri);
    rake(k, EW - 0.02, top, EPITCH, t, -0.5, 0.16);
    triWindow(k, tri);
    if (k.hi) k.panel(joint, -0.015, tri[1] + tri[2], 0.015, tt, 0.025);
    if (k.mid) k.light([0, g + 3, 1], 0xffd2a0, 0.8, 9);
  });
}


function mainRoof(k: Kit) {
  const x = HX - RI, z = HZ - RI, r = z - x;
  const A: V3 = [-x, RE, z], B: V3 = [x, RE, z], C: V3 = [x, RE, -z], D: V3 = [-x, RE, -z];
  const S: V3 = [0, RIDGE, r], N: V3 = [0, RIDGE, -r];
  seamZ(k, [A, S, N, D]); seamZ(k, [B, C, N, S]);
  seamX(k, [A, B, S]); seamX(k, [C, D, N]);
  k.cap(gutter, rect(-HX + 0.1, -HZ + 0.1, HX - 0.1, HZ - 0.1), RE - 0.05);
  const X = HX + PJ - 0.3, e = RIDGE - PW * PITCH, run = PW + (e - (RE - 0.1)) / PITCH;
  for (const s of [-1, 1]) seamX(k, [[-X, RIDGE, AX], [X, RIDGE, AX], [X, RIDGE - run * PITCH, AX + s * run], [-X, RIDGE - run * PITCH, AX + s * run]]);
  const ee = ERIDGE - EW * EPITCH;
  for (const s of [-1, 1]) {
    const z0 = s * (HZ - ER - 0.2), z1 = s * (HZ - 11);
    for (const q of [-1, 1]) seamZ(k, [[0, ERIDGE, z0], [0, ERIDGE, z1], [q * (EW + 0.3), ee - 0.3 * EPITCH, z1], [q * (EW + 0.3), ee - 0.3 * EPITCH, z0]]);
  }
  if (k.lo) return;
  const lift = (p: V3): V3 => [p[0], p[1] + 0.02, p[2]];
  k.box(seam, -0.15, RIDGE - 0.1, -r, 0.15, RIDGE + 0.08, r);
  k.box(seam, -X + 0.2, RIDGE - 0.12, AX - 0.14, X - 0.2, RIDGE + 0.06, AX + 0.14);
  for (const s of [-1, 1]) k.beam(seam, [0, ERIDGE, s * (HZ - ER - 0.5)], [0, ERIDGE, s * (HZ - 10)], 0.24, 0.16);
  for (const [c, p] of [[A, S], [B, S], [C, N], [D, N]] as [V3, V3][]) k.beam(seam, lift(c), lift(p), 0.24, 0.14);
  if (!k.hi) return;
  const st = 1.0, w = 0.03, h = 0.05;
  const rib = (a: V3, b: V3, o: V3) => {
    const P = (p: V3, s: number, u = 0): V3 => [p[0] + o[0] * s * w, p[1] + u, p[2] + o[2] * s * w];
    k.polyTo(seam, [P(a, -1), P(b, -1), P(b, 0, h), P(a, 0, h)], [-o[0], 1, -o[2]]);
    k.polyTo(seam, [P(a, 1), P(b, 1), P(b, 0, h), P(a, 0, h)], [o[0], 1, o[2]]);
  };
  for (let u = -z + 0.5; u < z; u += st) {
    if (Math.abs(u - AX) < run - 0.2) continue;
    const inr = Math.max(0.1, Math.abs(u) - r);
    for (const s of [-1, 1]) rib([s * x, RE, u], [s * inr, RIDGE - inr * hipSlope, u], [0, 0, 1]);
  }
  for (let u = -x + 0.5; u < x; u += st) {
    const start = Math.abs(u) < EW + 0.2 ? Math.min(z, z - (ERIDGE - Math.abs(u) * EPITCH - RE) / hipSlope) : z;
    const end = r + Math.abs(u) + 0.1;
    if (start - end < 0.5) continue;
    for (const s of [-1, 1]) rib([u, RE + (z - start) * hipSlope, s * start], [u, RE + (z - end) * hipSlope, s * end], [1, 0, 0]);
  }
  for (let u = STACK_X + STACK_H + 0.6; u < HX - 0.2; u += st) {
    const foot = RE + (x - u) * hipSlope, len = (RIDGE - foot) / PITCH;
    for (const s of [-1, 1]) for (const q of [-1, 1]) rib([s * u, RIDGE, AX], [s * u, foot, AX + q * len], [1, 0, 0]);
  }
}

function notched(h: number, n: number, steps: number): XZ[] {
  const q: P2[] = steps === 0 ? [[h, h]] : steps === 1 ? [[h, h - n], [h - n, h - n], [h - n, h]] : [[h, h - 2 * n], [h - n, h - 2 * n], [h - n, h - n], [h - 2 * n, h - n], [h - 2 * n, h]];
  const out: XZ[] = [];
  for (let c = 0; c < 4; c++) for (const [a, b] of q) out.push(c === 0 ? [a, b] : c === 1 ? [-b, a] : c === 2 ? [-a, -b] : [b, -a]);
  return out;
}

function rounded(x: number, z: number, h: number, r: number, n = 3): XZ[] {
  const out: XZ[] = [];
  for (let c = 0; c < 4; c++) {
    const cx = (c === 0 || c === 3 ? 1 : -1) * (h - r), cz = (c < 2 ? 1 : -1) * (h - r);
    for (let i = 0; i <= n; i++) { const a = ((c + i / n) * Math.PI) / 2; out.push([x + cx + Math.cos(a) * r, z + cz + Math.sin(a) * r]); }
  }
  return out;
}

function stack(k: Kit, x: number, z: number) {
  const steps = k.pick(2, 1, 0), n = steps === 2 ? 0.3 : 0.48;
  const plan = (g = 0) => notched(STACK_H + g, n, steps).map(([a, b]): XZ => [x + a, z + b]);
  const body = plan(), capY = TOP - 0.75, bh = 0.8;
  for (const e of edgesOf(body)) {
    if (!k.hi) {
      k.wall(k.lo ? farBand : brick, e, PLINTH, capY);
      if (e.len > 1) for (let i = 0; i < 5; i += 2) k.wall(pale, e, capY - (i + 1) * bh, capY - i * bh, k.lo ? 0.08 : 0.04);
      continue;
    }
    if (e.len < 1) { k.wall(brick, e, PLINTH, capY); continue; }
    for (let i = 0; ; i++) {
      const b = capY - i * bh, a = Math.max(PLINTH, b - bh);
      k.wall(i % 2 ? brick : pale, e, a, b);
      if (a <= PLINTH) break;
    }
  }
  if (k.lo) {
    const flue = rect(x - 1.15, z - 1.15, x + 1.15, z + 1.15);
    k.prism(capStone, body, capY, TOP - 0.1, null);
    k.cap(capStone, [body, flue], TOP - 0.1); k.cap(M.shadow, flue, TOP - 0.1);
    return;
  }
  const cap = plan(0.06);
  k.prism(capStone, cap, capY, TOP - 0.18, null);
  k.cap(capStone, cap, capY, true);
  if (k.hi) for (const e of edgesOf(cap)) if (e.len > 1) k.wall(stone, e, capY + 0.26, capY + 0.3, 0.03);
  const seg = k.hi ? 3 : 1;
  const lip = rounded(x, z, 1.45, 0.6, seg), flue = rounded(x, z, 1.15, 0.4, seg);
  k.cap(capStone, cap, TOP - 0.18);
  k.prism(coping, [lip, flue], TOP - 0.18, TOP);
  k.cap(M.shadow, flue, TOP - 0.14);
}

function core(k: Kit) {
  const ex = STACK_X + STACK_H + 0.08, ez = STACK_Z + STACK_H + 0.08, foot = 20;
  for (const e of edgesOf(rect(-ex, AX - ez, ex, AX + ez))) k.on(e, () => {
    if (k.hi) {
      for (let i = 0; i < 6; i++) {
        const b = PLINTH - i * MOD, a = i === 5 ? foot : b - MOD;
        course(k, baseBrick, 0, e.len, a, b, 0, i < 5, i > 0);
      }
      k.panel(joint, e.len / 2 - 0.015, foot + 1, e.len / 2 + 0.015, PLINTH, 0.02);
    } else k.panel(baseBrick, 0, foot, e.len, PLINTH, 0);
  });
  k.cap(gutter, rect(-ex, AX - ez, ex, AX + ez), PLINTH);
  if (k.mid) k.band(stone, rect(-ex, AX - ez, ex, AX + ez), PLINTH - 0.06, PLINTH + 0.03, 0.04);
  const y = PLINTH + 0.12, rise = SKY - y;
  const arms: [number, number, number][] = [[0, 1.6, ez - 0.45], [Math.PI / 2, 2.95, ex - 0.3]];
  arms.forEach(([yaw, w, L], idx) => {
    const r = rise + idx * 0.04;
    k.at(0, 0, AX, yaw, () => {
      k.box(mull, -w - 0.05, PLINTH, -L - 0.05, w + 0.05, y, L + 0.05, 'b');
      for (const s of [-1, 1]) {
        k.polyTo(skyGlass, [[s * w, y, -L], [s * w, y, L], [0, y + r, L], [0, y + r, -L]], [s, 1, 0]);
        k.at(0, 0, s * L, s > 0 ? 0 : Math.PI, () => {
          k.poly(skyGlass, [[-w, y, 0], [w, y, 0], [0, y + r, 0]]);
          if (k.lo) return;
          const bw = k.hi ? 0.09 : 0.14;
          bar(k, skyBar, [0, y], [0, y + r], bw, 0.04);
          bar(k, skyBar, [-w, y + 0.04], [w, y + 0.04], bw, 0.05);
          for (const q of [-1, 1]) {
            bar(k, skyBar, [0, y], [q * w / 2, y + r / 2], bw, 0.04);
            bar(k, skyBar, [q * w, y], [0, y + r], bw * 1.6, 0.08);
          }
        });
        if (k.lo) continue;
        const n = Math.round((2 * L) / k.pick(0.95, 1.9, 3));
        for (let i = 0; i <= n; i++) {
          const u = -L + (2 * L * i) / n, t = k.hi ? 0.045 : 0.07;
          k.polyTo(skyBar, [[s * w + s * 0.03, y + 0.04, u - t], [s * w + s * 0.03, y + 0.04, u + t], [s * 0.03, y + r + 0.04, u + t], [s * 0.03, y + r + 0.04, u - t]], [s, 1, 0]);
        }
        if (k.hi) {
          const at = (f: number, u: number): V3 => [s * (w * f + 0.05), y + r * (1 - f) + 0.07, u];
          for (const f of [0.34, 0.67]) k.polyTo(skyBar, [at(f + 0.015, -L), at(f + 0.015, L), at(f - 0.015, L), at(f - 0.015, -L)], [s, 1, 0]);
        }
      }
      if (k.mid) k.box(skyBar, -0.09, y + r - 0.08, -L, 0.09, y + r + 0.09, L);
    });
  });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) stack(k, sx * STACK_X, AX + sz * STACK_Z);
}

const COURT: P2[] = [[5.4, PJ], [5.6, 2.5], [7.5, 2.8], [8.6, 3.5], [9.3, 4.6]];

function smooth(p: P2[], n: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < n; j++) {
      const t = j / n, f = (q: number) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

function paving(k: Kit) {
  if (k.lo) return;
  const cx = -0.2, cz = 10.1, R = 9.75, edge = 0.4;
  const ring: P2[] = [[-5.5, 0.6], ...COURT.slice(1).map(([x, z]): P2 => [-x, z]), [-9.85, 6.2]];
  const n = k.hi ? 28 : 14;
  for (let i = 0; i <= n; i++) { const a = Math.PI - (Math.PI * i) / n; ring.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]); }
  ring.push([9.5, 6.0], ...COURT.slice(1).reverse(), [5.5, 0.6]);
  const P = (x: number, z: number, up = LIFT): V3 => [x, k.terrain(x, z) + up, z];
  const at = (p: P2, f: number): P2 => [cx + (p[0] - cx) * f, cz + (p[1] - cz) * f];
  const inset = (p: P2, d: number): P2 => at(p, 1 - d / Math.hypot(p[0] - cx, p[1] - cz));
  const uv = (q: V3): P2 => paveUV(q[0], q[2]);
  const tile = (m: Mat, pts: V3[]) => {
    const [a, b, c] = pts, up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const r = up < 0 ? [...pts].reverse() : pts;
    k.poly(m, r, r.map(uv));
  };
  const steps = k.hi ? [0, 0.25, 0.5, 0.72, 0.9, 1] : [0, 0.5, 1];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const ia = a[1] < 1 ? a : inset(a, edge), ib = b[1] < 1 ? b : inset(b, edge);
    for (let j = 0; j < steps.length - 1; j++) {
      const q = (p: P2, f: number) => P(...at(p, f));
      tile(paver, j ? [q(ia, steps[j]), q(ib, steps[j]), q(ib, steps[j + 1]), q(ia, steps[j + 1])] : [q(ia, 0), q(ia, steps[1]), q(ib, steps[1])]);
    }
    if (a[1] < 1 && b[1] < 1) continue;
    tile(kerb, a[1] < 1 ? [P(...a), P(...ib), P(...b)] : b[1] < 1 ? [P(...ia), P(...b), P(...a)] : [P(...ia), P(...ib), P(...b), P(...a)]);
    k.polyTo(kerb, [P(...a), P(...b), P(...b, -0.3), P(...a, -0.3)], [(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz]);
  }
}

function forecourt(k: Kit) {
  const path = COURT;
  for (const s of [-1, 1]) {
    const g = gnd(k, s * 7, 3), h = g + 0.85;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], dx = s * (b[0] - a[0]), dz = b[1] - a[1], l = Math.hypot(dx, dz);
      k.at(s * a[0], 0, a[1], Math.atan2(dx, dz), () => {
        if (k.lo) {
          k.box(courtM, -0.18, -1, i ? -0.1 : 0, 0.18, h, l, 'bt');
          k.box(stone, -0.23, h, i ? -0.15 : 0, 0.23, h + 0.1, l + 0.1, 'b');
        }
        k.solid(-0.2, -1, 0, 0.2, h + 0.1, l);
      });
    }
    if (k.mid) {
      const c = smooth(path.map(([x, z]): P2 => [s * x, z]), k.hi ? 4 : 2);
      const nrm = c.map((_, i): P2 => { const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
      const Q = (i: number, o: number, y: number): V3 => [c[i][0] + nrm[i][0] * o, y, c[i][1] + nrm[i][1] * o];
      const sweep = (m: Mat, o0: number, y0: number, o1: number, y1: number, out: number, up: number) => {
        const rows: V3[][] = [c.map((_, i) => Q(i, o0, y0)), c.map((_, i) => Q(i, o1, y1))];
        const [p, q, r] = [rows[0][0], rows[0][1], rows[1][0]];
        const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
        const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
        k.grid(m, rows, { flip: nx * nrm[0][0] * out + ny * up + nz * nrm[0][1] * out < 0 });
      };
      const w = 0.18, o = 0.24, t = h + 0.12;
      for (const d of [-1, 1]) {
        sweep(courtM, d * w, -1, d * w, h, d, 0);
        sweep(stone, d * o, h, d * o, t - 0.03, d, 0);
        sweep(stone, d * o, t - 0.03, d * (o - 0.03), t, d, 1);
        if (k.hi) sweep(stone, d * w, h, d * o, h, 0, -1);
      }
      sweep(stone, -(o - 0.03), t, o - 0.03, t, 0, 1);
      if (k.hi) for (let i = 3; i < c.length - 1; i += 3) {
        const a = c[i - 1], b = c[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = ((b[0] - a[0]) / l) * 0.012, uz = ((b[1] - a[1]) / l) * 0.012;
        const J = (off: number, y: number, e: number): V3 => { const p = Q(i, off, y); return [p[0] + ux * e, y, p[2] + uz * e]; };
        k.polyTo(stoneJoint, [J(-o + 0.03, t + 0.008, -1), J(o - 0.03, t + 0.008, -1), J(o - 0.03, t + 0.008, 1), J(-o + 0.03, t + 0.008, 1)], [0, 1, 0]);
        for (const d of [-1, 1]) k.polyTo(stoneJoint, [J(d * (o + 0.008), h, -1), J(d * (o + 0.008), h, 1), J(d * (o + 0.008), t - 0.03, 1), J(d * (o + 0.008), t - 0.03, -1)], [d * nrm[i][0], 0, d * nrm[i][1]]);
      }
    }
    const [pu, pv] = path[path.length - 1], px = s * pu, top = g + 1.05;
    k.cbox(courtM, px, -1, pv, 0.7, top + 1, 0.7);
    k.cbox(stone, px, top, pv, 0.8, 0.25, 0.8, '');
    k.solid(px - 0.35, -1, pv - 0.35, px + 0.35, top + 0.3, pv + 0.35);
    if (k.mid) {
      k.hip(stone, px - 0.4, pv - 0.4, px + 0.4, pv + 0.4, top + 0.25, 0.2, 0, 0.24);
      k.cyl(stone, px, top + 0.43, pv, 0.14, 0.1, 12, 0.12);
      k.ball(stone, px, top + 0.72, pv, 0.26, 0.26, 0.26, 16);
    }
  }
}

const SIN = Math.sin(YAW), COS = Math.cos(YAW);
const toWorld = (x: number, z: number): XZ => [CX + x * COS + z * SIN, CZ - x * SIN + z * COS];

const ENTRIES: [number, number, number, number][] = [[-HX - PJ, AX, -1, 0], [HX + PJ, AX, 1, 0], [0, -HZ + ER, 0, -1], [0, HZ - ER, 0, 1]];

function claimDoors(k: Kit, s: Site) {
  for (const d of s.doors) {
    const hit = ENTRIES.some(([x, z, nx, nz]) => {
      const w = toWorld(x, z);
      return Math.hypot(w[0] - d.at[0], w[1] - d.at[1]) < 6 && nx * d.home.nx + nz * d.home.nz > 0.7;
    });
    if (hit) { d.done = true; continue; }
    const walls = ENTRIES.map(([, , nx, nz]) => {
      const o = Math.abs(nx) ? Math.sign(nx) * HX : Math.sign(nz) * HZ, L = (Math.abs(nx) ? HZ : HX) - 1;
      const c: P2 = Math.abs(nx) ? [o, 0] : [0, o], t: P2 = [nz, -nx];
      return new Edge(toWorld(c[0] - t[0] * L, c[1] - t[1] * L), toWorld(c[0] + t[0] * L, c[1] + t[1] * L));
    });
    d.edge = walls.find((e) => e.nx * d.home.nx + e.nz * d.home.nz > 0.7) ?? d.edge;
    d.u = d.edge.u(d.at[0], d.at[1]);
    k.door(d, { trim: stone, leaf: alu, y: gnd(k, ...d.edge.at(d.u, 1)) });
  }
}

function longSide(k: Kit, west: boolean, surveyed: boolean) {
  k.face(west ? -HX : HX, AX, west ? -1 : 1, 0, () => {
    const left = west ? HZ + AX : HZ - AX, right = west ? HZ - AX : HZ + AX;
    for (const [s, L] of [[-1, left], [1, right]]) {
      const p = Math.min(3.2, (L - PW - 4.3) / 9), cs = Array.from({ length: 10 }, (_, i) => s * (PW + 1.75 + i * p));
      if (s < 0) { wing(k, -L, -PW, cs, west); cornice(k, -L, -PW, 1, 0); } else { wing(k, PW, L, cs, west); cornice(k, PW, L, 0, 1); }
    }
    pavilion(k, west);
    if (west) { forecourt(k); if (surveyed) paving(k); }
  });
}

function endSide(k: Kit, north: boolean) {
  k.face(0, north ? -HZ : HZ, 0, north ? -1 : 1, () => {
    const p = (HX - EW) / 3.15, cs = [0, 1, 2].map((i) => EW + 0.1 + p * (i + 0.5));
    wing(k, -HX, -EW, cs.map((c) => -c)); wing(k, EW, HX, cs);
    cornice(k, -HX, -EW, 1, 0, 0, ER); cornice(k, EW, HX, 0, 1, 0, ER);
    if (k.mid) for (const s of [-1, 1]) k.box(stone, s * EW - 0.12, CB, -ER, s * EW + 0.12, EAVE - 0.14, 0.0, 'nbt');
    endBay(k);
  });
}

export default {
  key: 'csl',
  name: 'Coordinated Science Laboratory',
  ref: [23.1, -863.9, 52.6, -786.5],
  ids: ['osm:way/138519996'],
  match: /(?!)/,
  height: EAVE,
  ownCollision: true,
  view: [-1, 0.35],
  doors: ENTRIES.map(([x, z], i) => ({ at: toWorld(x, z), main: i === 0 })),
  build(k, s) {
    claimDoors(k, s);
    k.at(CX, 0, CZ, YAW, () => {
      const iz = HZ - ER - 3, ix = HX + PJ - 3;
      k.solid(-HX, -3, -iz, HX, EAVE, AX - PW); k.solid(-HX, -3, AX + PW, HX, EAVE, iz);
      k.solid(-ix, -3, AX - PW, ix, EAVE, AX + PW);
      for (const s of [-1, 1]) { k.solid(s * EW, -3, iz, s * HX, EAVE, HZ); k.solid(s * EW, -3, -HZ, s * HX, EAVE, -iz); }
      longSide(k, true, s.surveyed); longSide(k, false, s.surveyed);
      endSide(k, true); endSide(k, false);
      mainRoof(k);
      core(k);
    });
  },
} satisfies Model;

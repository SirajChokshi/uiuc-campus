import type { XZ } from '../../../core/data.ts';
import { Edge, M, mat, mix, offset, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { glazedDoor, pane } from './_common.ts';

const cream = mat('plain', 0xd9cbb0, { r: 0.9 });
const taupe = mat('plain', 0xb39484, { r: 0.9 });
const groove = tint(cream, 0.86), joint = tint(taupe, 0.86);
const frame = mat('plain', 0x2e2a28, { r: 0.5 });
const grille = mat('plain', 0x3a3634, { r: 0.6 });
const glass = mat('glass', 0x3c4650);
const metal = mat('metal', 0x4a4846, { r: 0.65, m: 0.2 });
const seam = mat('plain', 0x625f5c, { r: 0.55, m: 0.25 });
const deck = mat('concrete', 0x8c857b);
const membrane = mat('concrete', 0xc9c8c4);
const curb = mat('plain', 0xd8b330, { r: 0.7 });
const mulch = mat('soil', 0x4a3a2e);
const red = mat('plain', 0x8e1a2a, { r: 0.5, glow: 2.1 });
const evergreen = mat('foliage', 0x34482a, { r: 0.95 }), spruce = mat('foliage', 0x4f645c, { r: 0.95 }), russet = mat('foliage', 0x6a3c2c, { r: 0.95 });
const pole = mat('plain', 0x3a3a3c, { r: 0.5, m: 0.3 });
const flagRed = mat('plain', 0xb22234), flagWhite = mat('plain', 0xeeeeea), flagBlue = mat('plain', 0x2c3a6e);

const SCRIPT: number[][][] = [[[0.24,11.735,0.075,10.945,0.315,10.945,0.42,11.445,0.46,11.535,0.51,11.58,0.55,11.58,0.58,11.53,0.575,11.455,0.51,11.165,0.51,11.08,0.535,11.01,0.585,10.96,0.65,10.935,0.745,10.935,0.795,10.95,0.86,10.99,0.86,10.945,1.1,10.945,1.205,11.445,1.245,11.535,1.295,11.58,1.335,11.58,1.365,11.53,1.36,11.455,1.295,11.165,1.295,11.075,1.325,10.995,1.35,10.965,1.415,10.935,1.5,10.935,1.57,10.965,1.62,11.02,1.64,11.11,1.56,11.105,1.53,11.135,1.535,11.225,1.6,11.495,1.595,11.63,1.575,11.675,1.535,11.715,1.475,11.74,1.4,11.745,1.335,11.73,1.265,11.69,1.265,11.735,1.025,11.735,0.92,11.24,0.875,11.15,0.84,11.115,0.775,11.105,0.745,11.135,0.745,11.195,0.815,11.495,0.815,11.61,0.79,11.675,0.75,11.715,0.66,11.745,0.58,11.74,0.485,11.69,0.475,11.695,0.48,11.735]],[[0.185,12.12,0.025,12.12,-0.14,12.07,-0.225,12.025,-0.305,11.965,-0.375,11.89,-0.415,11.825,-0.44,11.73,-0.435,11.66,-0.415,11.61,-0.345,11.56,-0.26,11.55,-0.25,11.56,-0.275,11.63,-0.275,11.7,-0.245,11.825,-0.17,11.93,-0.125,11.965,-0.085,11.98,-0.3,10.945,-0.06,10.945,0.185,12.085]],[[1.05,13.32,1.015,13.41,0.985,13.445,0.93,13.48,0.88,13.495,0.785,13.495,0.71,13.475,0.655,13.445,0.665,13.55,0.4,13.55,0.265,12.92,0.21,12.815,0.16,12.775,0.115,12.77,0.075,12.795,0.065,12.85,0.14,13.17,0.15,13.33,0.13,13.4,0.085,13.455,0.01,13.49,-0.115,13.49,-0.215,13.445,-0.29,13.365,-0.315,13.42,-0.35,13.46,-0.435,13.495,-0.55,13.49,-0.63,13.455,-0.66,13.43,-0.67,13.435,-0.665,13.485,-0.93,13.485,-1.065,12.875,-1.105,12.805,-1.135,12.775,-1.195,12.76,-1.24,12.79,-1.245,12.86,-1.115,13.485,-1.38,13.485,-1.395,13.445,-1.435,13.48,-1.465,13.49,-1.59,13.495,-1.68,13.47,-1.755,13.425,-1.84,13.34,-1.895,13.26,-1.94,13.165,-1.98,13.03,-1.995,12.93,-1.99,12.785,-1.97,12.715,-1.94,12.665,-1.875,12.61,-1.805,12.585,-1.74,12.58,-1.645,12.6,-1.55,12.665,-1.5,12.725,-1.47,12.65,-1.43,12.61,-1.37,12.585,-1.31,12.58,-1.245,12.59,-1.115,12.655,-1.115,12.595,-0.85,12.595,-0.715,13.205,-0.655,13.295,-0.62,13.315,-0.58,13.315,-0.555,13.28,-0.555,13.22,-0.685,12.595,-0.415,12.595,-0.29,13.185,-0.265,13.24,-0.215,13.3,-0.185,13.315,-0.155,13.315,-0.125,13.29,-0.115,13.215,-0.195,12.83,-0.19,12.73,-0.16,12.66,-0.115,12.615,-0.075,12.595,0.01,12.58,0.095,12.59,0.19,12.64,0.2,12.635,0.105,12.185,0.105,12.155,0.385,12.22,0.475,12.625,0.56,12.585,0.635,12.58,0.715,12.59,0.815,12.63,0.91,12.715,0.99,12.845,1.035,12.99,1.06,13.2],[0.75,13.345,0.785,13.305,0.8,13.195,0.785,13.065,0.745,12.92,0.715,12.86,0.665,12.795,0.61,12.76,0.54,12.755,0.51,12.78,0.51,12.81,0.605,13.26,0.63,13.3,0.67,13.335,0.705,13.35],[-1.455,13.365,-1.425,13.335,-1.42,13.3,-1.515,12.875,-1.545,12.825,-1.59,12.785,-1.63,12.77,-1.665,12.775,-1.7,12.8,-1.715,12.845,-1.71,12.995,-1.665,13.165,-1.61,13.275,-1.555,13.34,-1.51,13.365]],[[1.255,13.725,1.205,13.49,1.145,13.485,1.13,13.4,1.18,13.4,1.185,13.39,1.07,12.855,1.08,12.705,1.105,12.655,1.17,12.6,1.255,12.58,1.345,12.59,1.46,12.64,1.55,12.72,1.615,12.64,1.695,12.6,1.845,12.585,1.935,12.605,2.05,12.675,2.135,12.775,2.21,12.94,2.24,13.11,2.36,13.145,2.25,12.6,2.52,12.595,2.64,13.16,2.685,13.26,2.715,13.295,2.75,13.315,2.8,13.305,2.82,13.27,2.815,13.16,2.745,12.85,2.745,12.735,2.775,12.655,2.81,12.615,2.845,12.595,2.94,12.58,2.98,12.585,3.05,12.615,3.105,12.675,3.13,12.745,3.13,12.78,3.055,12.77,3.02,12.785,3.005,12.81,3.015,12.92,3.08,13.18,3.09,13.265,3.085,13.345,3.065,13.405,3.015,13.46,2.965,13.485,2.915,13.495,2.805,13.485,2.71,13.43,2.7,13.435,2.705,13.485,2.44,13.485,2.39,13.255,2.285,13.22,2.245,13.225,2.24,13.315,2.22,13.38,2.195,13.425,2.14,13.475,2.03,13.505,1.94,13.5,1.85,13.475,1.77,13.43,1.7,13.365,1.605,13.225,1.54,13.035,1.525,12.945,1.525,12.86,1.51,12.835,1.445,12.78,1.41,12.77,1.36,12.78,1.34,12.81,1.34,12.85,1.455,13.395,1.56,13.4,1.58,13.48,1.475,13.49,1.535,13.75,1.525,13.765],[2.045,13.375,2.07,13.355,2.08,13.295,2.045,13.26,2.03,13.225,2.035,13.145,2.075,13.105,2.055,13.005,2.02,12.905,1.97,12.82,1.915,12.77,1.855,12.765,1.82,12.79,1.805,12.835,1.805,12.955,1.84,13.115,1.875,13.21,1.935,13.315,1.995,13.37]],[[-1.905,13.92,-2.175,13.915,-2.29,13.4,-2.52,13.405,-2.415,13.92,-2.545,13.925,-2.725,13.885,-2.845,13.83,-2.915,13.785,-3.03,13.68,-3.075,13.615,-3.11,13.53,-3.11,13.39,-3.09,13.345,-3.055,13.31,-2.99,13.285,-2.915,13.28,-2.91,13.3,-2.935,13.375,-2.935,13.44,-2.9,13.59,-2.85,13.67,-2.795,13.725,-2.735,13.765,-2.715,13.765,-2.96,12.595,-2.69,12.6,-2.55,13.25,-2.315,13.245,-2.455,12.6,-2.18,12.6]]];
const SCRIPT_MID: number[][][] = [[[0.24,11.735,0.075,10.945,0.315,10.945,0.42,11.445,0.51,11.58,0.58,11.53,0.51,11.08,0.585,10.96,0.745,10.935,0.86,10.99,0.86,10.945,1.1,10.945,1.205,11.445,1.295,11.58,1.365,11.53,1.295,11.165,1.325,10.995,1.5,10.935,1.62,11.02,1.64,11.11,1.53,11.135,1.6,11.495,1.535,11.715,1.4,11.745,1.265,11.69,1.265,11.735,1.025,11.735,0.92,11.24,0.84,11.115,0.775,11.105,0.79,11.675,0.66,11.745,0.485,11.69,0.48,11.735]],[[0.185,12.12,-0.14,12.07,-0.415,11.825,-0.415,11.61,-0.26,11.55,-0.245,11.825,-0.085,11.98,-0.3,10.945,-0.06,10.945]],[[1.05,13.32,0.93,13.48,0.655,13.445,0.665,13.55,0.4,13.55,0.265,12.92,0.21,12.815,0.115,12.77,0.065,12.85,0.15,13.33,0.085,13.455,-0.115,13.49,-0.29,13.365,-0.435,13.495,-0.66,13.43,-0.665,13.485,-0.93,13.485,-1.065,12.875,-1.195,12.76,-1.245,12.86,-1.115,13.485,-1.38,13.485,-1.395,13.445,-1.59,13.495,-1.755,13.425,-1.895,13.26,-1.98,13.03,-1.99,12.785,-1.94,12.665,-1.805,12.585,-1.645,12.6,-1.5,12.725,-1.37,12.585,-1.115,12.655,-1.115,12.595,-0.85,12.595,-0.715,13.205,-0.58,13.315,-0.555,13.22,-0.685,12.595,-0.415,12.595,-0.29,13.185,-0.155,13.315,-0.115,13.215,-0.195,12.83,-0.16,12.66,0.01,12.58,0.2,12.635,0.125,12.155,0.385,12.22,0.475,12.625,0.715,12.59,0.91,12.715,1.035,12.99],[0.75,13.345,0.8,13.195,0.745,12.92,0.665,12.795,0.54,12.755,0.51,12.81,0.605,13.26],[-1.455,13.365,-1.42,13.3,-1.515,12.875,-1.665,12.775,-1.715,12.845,-1.665,13.165,-1.555,13.34]],[[1.255,13.725,1.205,13.49,1.14,13.47,1.13,13.4,1.185,13.39,1.07,12.855,1.08,12.705,1.17,12.6,1.345,12.59,1.55,12.72,1.695,12.6,1.935,12.605,2.135,12.775,2.24,13.11,2.36,13.145,2.25,12.6,2.52,12.595,2.64,13.16,2.75,13.315,2.82,13.27,2.745,12.85,2.775,12.655,2.94,12.58,3.105,12.675,3.13,12.78,3.005,12.81,3.085,13.345,3.015,13.46,2.915,13.495,2.71,13.43,2.705,13.485,2.44,13.485,2.39,13.255,2.285,13.22,2.14,13.475,1.85,13.475,1.605,13.225,1.51,12.835,1.36,12.78,1.455,13.395,1.56,13.4,1.58,13.48,1.475,13.49,1.525,13.765],[2.045,13.375,2.055,13.005,1.97,12.82,1.855,12.765,1.805,12.835,1.84,13.115,1.935,13.315]],[[-1.905,13.92,-2.175,13.915,-2.29,13.4,-2.52,13.405,-2.415,13.92,-2.725,13.885,-3.03,13.68,-3.11,13.53,-3.11,13.39,-3.055,13.31,-2.915,13.28,-2.9,13.59,-2.715,13.765,-2.96,12.595,-2.69,12.6,-2.55,13.25,-2.315,13.245,-2.455,12.6,-2.18,12.6]]];

const TOP = 11.2, SKIRT = 1.5, INSET = 1.0;
const FLOORS = [0, 2.9, 5.65, 8.4];
const BASE = 3.2, FRIEZE = TOP - 0.55, PROUD = 0.22;
const ENTRY = 4.4;

function room(k: Kit, u: number, floor: number, d = 0, w = 1.3) {
  const y0 = floor + 0.4, ys = floor + 0.9, y1 = floor + 2.3, x0 = u - w / 2, x1 = u + w / 2;
  if (k.lo) { k.panel(k.glassFor({ glass, lit: 0.4 }), x0, y0, x1, y1, d + 0.06); return; }
  k.panel(frame, x0, y0, x1, y1, d + 0.03);
  k.panel(k.glassFor({ glass, lit: 0.4 }), x0 + 0.07, ys + 0.06, x1 - 0.07, y1 - 0.07, d + 0.05);
  if (!k.hi) return;
  k.panel(grille, x0 + 0.07, y0 + 0.06, x1 - 0.07, ys - 0.03, d + 0.05);
  for (let i = 1; i < 5; i++) k.panel(frame, x0 + 0.07, y0 + 0.06 + i * 0.09, x1 - 0.07, y0 + 0.09 + i * 0.09, d + 0.06);
  const z0 = d, z1 = d + 0.12;
  k.box(frame, x0, y0, z0, x0 + 0.07, y1, z1, 'nbtw'); k.box(frame, x1 - 0.07, y0, z0, x1, y1, z1, 'nbte');
  k.box(frame, x0, y0, z0, x1, y0 + 0.06, z1, 'nbew'); k.box(frame, x0, y1 - 0.07, z0, x1, y1, z1, 'ntew');
  k.box(frame, x0, ys - 0.03, z0, x1, ys + 0.06, z1 - 0.02, 'new');
}

function score(k: Kit, a: number, b: number, y0: number, y1: number, d: number, m: Mat = groove) {
  if (!k.hi) return;
  for (let y = y0 + 0.7; y < y1 - 0.2; y += 0.72) k.panel(m, a, y, b, y + 0.025, d + 0.012);
  const n = Math.max(1, Math.round((b - a) / 1.8));
  for (let i = 1; i < n; i++) { const x = a + ((b - a) * i) / n; k.panel(m, x - 0.012, y0, x + 0.012, y1, d + 0.014); }
}

function pilaster(k: Kit, a: number, b: number) {
  if (k.lo) { k.panel(taupe, a, BASE, b, FRIEZE, 0.1); return; }
  k.box(taupe, a, -3, 0, b, FRIEZE, PROUD, 'nbt');
  if (a === 0) k.box(taupe, -PROUD, -3, 0, 0, TOP, PROUD, 'nbte');
  if (k.hi) for (let y = 0.9; y < FRIEZE - 0.2; y += 0.9) k.panel(joint, a, y, b, y + 0.03, PROUD + 0.012);
}

function run(k: Kit, u0: number, u1: number, plan: string, widths?: number[]) {
  const L = u1 - u0, n = plan.length;
  if (L < 3 || !n) return;
  const ws = widths ?? Array<number>(n).fill(1), sum = ws.reduce((p, q) => p + q, 0), pw = 0.8;
  let u = u0;
  pilaster(k, u0, u0 + pw);
  for (let i = 0; i < n; i++) {
    const next = u + (L * ws[i]) / sum, a = i ? u + pw / 2 : u + pw, b = i < n - 1 ? next - pw / 2 : u1 - pw, c = (a + b) / 2;
    pilaster(k, b, i < n - 1 ? next + pw / 2 : u1);
    score(k, a, b, BASE, FRIEZE, 0);
    const t = plan[i];
    if (t === 'p' || t === 's') {
      const gap = Math.min(1.0, (b - a) / 4.2);
      for (const s of t === 'p' ? [-1, 1] : [0]) for (const f of FLOORS) room(k, c + s * gap, f, 0.06);
    } else if (t === 'L') {
      const w = b - a - 0.5;
      pane(k, c, 0.3, w, 1.6, { glass, frame, cols: 3, lit: 1, d: 0.12, border: 0.08 });
      if (k.hi) k.relief(taupe, c - w / 2 - 0.15, 0.1, c + w / 2 + 0.15, 0.22, 0.2);
    }
    u = next;
  }
}
const even = (L: number, t = 'p') => t.repeat(Math.max(1, Math.round(L / 7.6)));

function column(k: Kit, x: number, z: number, g: number, top: number) {
  const h = 0.6;
  k.box(taupe, x - h, -3, z - h, x + h, top, z + h, 'tb');
  k.solid(x - h, -3, z - h, x + h, top, z + h);
  if (!k.mid) return;
  k.box(taupe, x - h - 0.06, g - 0.6, z - h - 0.06, x + h + 0.06, g + 0.7, z + h + 0.06, 'b');
  for (let i = 0; i < (k.hi ? 3 : 1); i++) {
    const o = h + 0.03 + i * 0.03, y = top - 0.6 + i * 0.2;
    k.box(taupe, x - o, y, z - o, x + o, k.hi ? y + 0.19 : top - 0.01, z + o, 't');
  }
}

const hash = (i: number, j: number, c = 0) => { const n = Math.sin(i * 12.9898 + j * 78.233 + c * 37.719) * 43758.5453; return n - Math.floor(n); };

function soften(k: Kit, from: number, n: V3, f: (p: V3) => number) {
  const o = k.world([0, 0, 0]), w = k.world(n), b = k.buf;
  const nx = w[0] - o[0], ny = w[1] - o[1], nz = w[2] - o[2], l = Math.hypot(nx, ny, nz) || 1;
  for (let i = from; i < b.count; i++) {
    const j = i * 3, s = f([b.pos[j], b.pos[j + 1], b.pos[j + 2]]);
    b.nor[j] = nx / l; b.nor[j + 1] = ny / l; b.nor[j + 2] = nz / l;
    b.col[j] *= s; b.col[j + 1] *= s; b.col[j + 2] *= s;
  }
}

function foliage(k: Kit, m: Mat, x: number, y: number, z: number, prof: P2[], seed: number, tufts = 900, hidden = false) {
  if (!k.hi) { k.lathe(m, x, y, z, prof, 8); return; }
  const top = prof[prof.length - 1][1], tall = top > 2;
  const rad = (h: number) => { let i = 1; while (i < prof.length - 1 && prof[i][1] < h) i++; const [r0, h0] = prof[i - 1], [r1, h1] = prof[i]; return r0 + ((r1 - r0) * (h - h0)) / (h1 - h0); };
  const lump = (a: number, h: number) => 1 + 0.09 * Math.sin(a * 3 + h * 4 + seed) + 0.06 * Math.sin(a * 5 - h * 7 + seed * 2);
  const N = 12, R = tall ? 10 : 5, b = k.buf;
  let from = b.count;
  k.grid(tint(m, 0.62), Array.from({ length: R + 1 }, (_, j) => {
    const h = (top * 0.96 * j) / R, r = j === R ? 0 : rad(h) * 0.9;
    return Array.from({ length: N + 1 }, (_, i): V3 => { const a = (i / N) * Math.PI * 2, q = r * lump(-a, h); return [x + Math.cos(a) * q, y + h, z - Math.sin(a) * q]; });
  }), { wrap: true });
  for (let i = from * 2; i < b.count * 2; i++) b.uv[i] *= 3;
  const tones = [m, { ...m, c: mix(m.c, 0x7a8040, 0.14) }, tint(m, 0.85)];
  for (let i = 0; i < tufts; i++) {
    const t = (i + hash(i, 1, seed)) / tufts, h = top * (tall ? 0.03 + 0.95 * (1 - (1 - t) ** 1.4) : 0.1 + 0.9 * t);
    const a = i * 2.39996 + seed + hash(i, 6, seed) * 0.6, c = Math.cos(a), d = Math.sin(a), r = rad(h) * lump(a, h);
    if (hidden && d < -0.55) continue;
    const slope = Math.max(-2.5, (rad(Math.min(top, h + 0.1)) - rad(Math.max(0, h - 0.1))) / 0.2);
    const q = (tall ? 0.1 : 0.09) * (0.7 + 0.6 * hash(i, 2, seed)) * Math.min(1, 0.55 + r);
    const out = 0.04 + 0.1 * hash(i, 3, seed), tilt = (hash(i, 4, seed) - 0.5) * (tall ? 1.6 : 4);
    const ct = Math.cos(tilt) * q, st = Math.sin(tilt) * q;
    const P = (o: number, s: number, v: number): V3 => { const ss = (s * ct - v * st), vv = s * st + v * ct, rr = Math.max(0, r + o + slope * vv); return [x + c * rr - d * ss, y + h + vv, z + d * rr + c * ss]; };
    const n: V3 = [c + (hash(i, 7, seed) - 0.5) * 0.5, 0.5 - slope, d + (hash(i, 8, seed) - 0.5) * 0.5];
    const tip = P(out, 0, 1.3), up = (0.7 + 0.35 * t) * (0.85 + 0.3 * hash(i, 9, seed)), w = k.world(tip);
    from = b.count;
    k.polyTo(tones[Math.floor(hash(i, 5, seed) * 3)], [P(-0.1, -0.8, -0.7), P(-0.04, 0.8, -0.6), tip], [c, 0.3 - slope, d]);
    for (let j = from * 2; j < b.count * 2; j++) b.uv[j] = b.uv[j] * 3 + i * 0.37;
    soften(k, from, n, (p) => up * (Math.abs(p[0] - w[0]) + Math.abs(p[2] - w[2]) < 1e-6 ? 1.15 : 0.7));
  }
}

function grass(k: Kit, x: number, y: number, z: number, seed: number) {
  const tones = [mat('plain', 0x9a8a5a, { r: 0.95 }), mat('plain', 0x7d7a48, { r: 0.95 }), mat('plain', 0xb0a070, { r: 0.95 })];
  for (let i = 0; i < 36; i++) {
    const a = i * 2.39996 + seed, c = Math.cos(a), d = Math.sin(a), reach = 0.15 + 0.4 * hash(i, 1, seed), H = 1.25 - reach * 0.9 + 0.2 * hash(i, 2, seed);
    const P = (t: number, e: number): V3 => { const o = 0.08 + reach * t * t, w = 0.035 * e * (1 - t); return [x + c * o - d * w, y + H * (1.6 * t - 0.6 * t * t), z + d * o + c * w]; };
    const n: V3 = [c, 1.2, d], from = k.buf.count, m = tones[i % 3];
    k.quad2(m, P(0, -1), P(0, 1), P(0.6, 1), P(0.6, -1));
    k.poly(m, [P(0.6, -1), P(0.6, 1), P(1, 0)]); k.poly(m, [P(1, 0), P(0.6, 1), P(0.6, -1)]);
    const g = k.world([x, y, z])[1];
    soften(k, from, n, (p) => 0.5 + 0.6 * Math.min(1, (p[1] - g) / H));
  }
}
const mound = (r: number, h: number): P2[] => [[r * 0.8, 0], [r, h * 0.4], [r * 0.7, h * 0.85], [0, h]];

function bed(k: Kit, u0: number, u1: number) {
  const y = k.terrain((u0 + u1) / 2, 1.5), D = 2.6, n = 4, step = (u1 - u0 - 4) / (n - 1);
  const X = (i: number) => u0 + 2.2 + step * i;
  for (let i = 0; i < n; i++) k.solid(X(i) - 0.5, y, 1.0, X(i) + 0.5, y + 2, 2.0);
  if (k.lo) return;
  k.box(M.concrete, u0, y - 1, 0, u1, y + 0.15, D, 'bn', mulch);
  k.box(curb, u0, y - 0.3, D, u1, y + 0.16, D + 0.15, 'bn');
  for (let i = 0; i < n; i++) {
    const x = X(i), h = [3.7, 3.5, 3.3, 3.2][i];
    foliage(k, evergreen, x, y + 0.1, 1.45, [[0.6, 0], [0.9, 0.4], [0.85, 1.3], [0.58, h * 0.68], [0.25, h * 0.92], [0, h]], i, 1250, true);
    if (!k.hi) continue;
    if (i) grass(k, x - step / 2, y + 0.1, 1.7, i);
    else for (const o of [1.1, 1.9]) foliage(k, evergreen, x - o, y + 0.1, 1.9 + (o - 1.1) * 0.2, mound(0.5, 0.55), o * 10, 160);
  }
}

function script(k: Kit, c: number, z: number) {
  if (k.lo) return;
  const ring = (r: number[]): P2[] => Array.from({ length: r.length / 2 }, (_, i) => [c + r[2 * i] * 0.95, 10.95 + (r[2 * i + 1] - 10.93) * 0.95]);
  for (const [o, ...holes] of k.hi ? SCRIPT : SCRIPT_MID) k.extrude(red, ring(o), k.hi ? z : z + 0.14, z + 0.14, holes.map(ring));
}

function flag(k: Kit, x: number, y: number, z: number) {
  const H = 11;
  k.cyl(pole, x, y, z, 0.09, H, 8, 0.05);
  if (k.hi) k.ball(M.bronze, x, y + H + 0.1, z, 0.13, 0.13, 0.13, 8);
  const L = 2.6, F = 1.4, top = y + H - 0.15, N = k.hi ? 10 : 5;
  const P = (u: number, v: number): V3 => { const w = Math.sin(u * 7) * 0.14 * u; return [x + 0.05 + u * L * 0.85 - w * 0.5, top - v * F - u * 0.2, z + u * L * 0.5 + w * 0.85]; };
  const rows = k.hi ? 13 : 7;
  for (let i = 0; i < N; i++) for (let j = 0; j < rows; j++) {
    const a = i / N, b = (i + 1) / N, v0 = j / rows, v1 = (j + 1) / rows;
    const m = b <= 0.41 && v1 <= 0.58 ? flagBlue : j % 2 ? flagWhite : flagRed;
    k.quad2(m, P(a, v1), P(b, v1), P(b, v0), P(a, v0));
  }
}

function entry(k: Kit, e: Edge, c: number) {
  const g = Math.max(-1, Math.min(1, k.groundAt(...e.at(c, 3))));
  k.on(e, () => {
    const yb = TOP + 1.7, tip = 14.6, a = c - ENTRY, b = c + ENTRY, d = 0.3, inset = ENTRY - 1.0;
    k.extrude(taupe, [[a, -3], [b, -3], [b, yb], [c, tip], [a, yb]], -1.6, d, [], true);
    k.panel(cream, c - inset, 5.4, c + inset, FRIEZE + 0.1, d + 0.02);
    if (k.mid) {
      for (const s of [-1, 1]) k.box(taupe, c + s * inset, 5.4, d, c + s * ENTRY, FRIEZE + 0.1, d + 0.18, 'nbt');
      k.box(taupe, a, FRIEZE + 0.1, d, b, yb, d + 0.18, 'nt');
      k.extrude(taupe, [[a, yb], [b, yb], [c, tip]], d, d + 0.18);
      for (const s of [-1, 1]) k.beam(metal, [c + s * (ENTRY + 0.05), yb, d - 0.7], [c, tip + 0.04, d - 0.7], 2.1, 0.12);
    }
    score(k, c - inset, c + inset, 5.4, FRIEZE + 0.1, d + 0.02);
    for (const f of FLOORS.slice(2)) room(k, c, f - 0.1, d + 0.03);

    script(k, c, d + 0.18);

    k.archPanel(tint(taupe, 0.7), c, g + 0.1, 5.6, 3.5, d + 0.02, 1.0);
    glazedDoor(k, c, 2.4, 2.5, frame, glass, g + 0.15, d + 0.12);
    for (const s of [-1, 1]) pane(k, c + s * 1.95, g + 0.5, 0.9, 2.1, { glass, frame, d: d + 0.1, lit: 1 });
    if (k.mid) k.box(M.concrete, a - 0.6, g - 1, 0, b + 0.6, g + 0.15, 2.8, 'bn');
    if (k.hi) k.box(curb, a - 0.6, g - 0.2, 2.8, b + 0.6, g + 0.16, 2.95, 'bn');

    const D = 12, clear = g + 4.0, eave = clear + 0.7, rise = 1.8, hw = 4.7;
    for (const s of [-1, 1]) for (const z of [D - 0.7, 1.5]) column(k, c + s * (hw - 0.7), z, g, clear);
    k.box(taupe, c - hw, clear, -0.2, c + hw, eave, D, 'n');
    k.gable(metal, c - hw, 0, c + hw, D, eave, rise, 'z', taupe, 0.12);
    if (k.mid) {
      k.box(metal, c - hw - 0.14, eave - 0.16, 0, c - hw + 0.02, eave, D + 0.12, 'tn');
      k.box(metal, c + hw - 0.02, eave - 0.16, 0, c + hw + 0.14, eave, D + 0.12, 'tn');
      for (const s of [-1, 1]) k.beam(metal, [c + s * (hw + 0.1), eave - 0.05, D + 0.1], [c, eave + rise, D + 0.1], 0.14, 0.16);
    }
    if (k.hi) {
      for (let z = 0.6; z < D; z += 0.6) for (const s of [-1, 1])
        k.polyTo(seam, [[c + s * hw, eave + 0.03, z], [c + s * hw, eave + 0.03, z + 0.05], [c, eave + rise + 0.03, z + 0.05], [c, eave + rise + 0.03, z]], [0, 1, 0]);
      k.sign({ text: '1200', fg: 0xf0ece4, bg: null, font: 'sans', glow: 0.6 }, c, eave - 0.35, 1.4, 0.4, D + 0.04);
      for (const x of [-2.2, 2.2]) for (const z of [3.5, 6.5, 9.5]) k.box(M.lamp, c + x - 0.25, clear - 0.04, z - 0.25, c + x + 0.25, clear, z + 0.25, 't');
    }
    k.light([c, clear - 0.5, 6.5], 0xffd9a8, 1.4, 16);
    k.solid(c - hw, clear, 0, c + hw, eave, D);

    const y = k.terrain(c, D - 0.7), z = D - 0.7, w0 = c - hw - 5.5;
    k.solid(w0 + 0.9, y, z - 0.1, w0 + 1.1, y + 3, z + 0.1);
    if (k.mid) {
      k.box(curb, w0, y - 0.6, z - 0.95, c + hw - 0.05, y + 0.15, z + 0.95, 'b', mulch);
      flag(k, w0 + 1.0, y + 0.1, z);
      foliage(k, spruce, w0 + 2.5, y + 0.1, z, mound(0.95, 1.3), 21, 480);
      foliage(k, russet, w0 + 4.4, y + 0.1, z + 0.1, mound(0.7, 1.0), 22, 280);
      if (k.hi) foliage(k, tint(spruce, 1.1), w0 + 3.4, y + 0.1, z - 0.15, mound(0.7, 0.9), 23, 240);
    }
  });
}

function skirt(k: Kit, ring: XZ[]) {
  const lo = offset(ring, PROUD + 0.12), hi = offset(ring, -INSET);
  const n = ring.length, y1 = TOP + SKIRT;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, L0 = lo[i], L1 = lo[j], H0 = hi[i], H1 = hi[j];
    const f = new Edge(L0, L1), sign = (L0[0] + L1[0] - H0[0] - H1[0]) * f.nx + (L0[1] + L1[1] - H0[1] - H1[1]) * f.nz > 0 ? 1 : -1;
    const nx = f.nx * sign, nz = f.nz * sign, out: V3 = [nx, 1, nz];
    k.polyTo(metal, [[L0[0], TOP, L0[1]], [L1[0], TOP, L1[1]], [H1[0], y1, H1[1]], [H0[0], y1, H0[1]]], out);
    if (k.mid) k.polyTo(tint(metal, 0.7), [[L0[0], TOP, L0[1]], [L1[0], TOP, L1[1]], [ring[j][0], TOP, ring[j][1]], [ring[i][0], TOP, ring[i][1]]], [0, -1, 0]);
    if (!k.mid) continue;
    const { len, dx, dz } = f, run = INSET + PROUD + 0.12, step = k.hi ? 0.6 : 1.8;
    for (let s = 1.6; s < len - 1.6; s += step) {
      const x = L0[0] + dx * s + nx * 0.03, z = L0[1] + dz * s + nz * 0.03;
      const X = x - nx * run, Z = z - nz * run, wx = dx * 0.05, wz = dz * 0.05;
      k.polyTo(seam, [[x, TOP, z], [x + wx, TOP, z + wz], [X + wx, y1, Z + wz], [X, y1, Z]], out);
    }
  }
  k.cap(deck, hi, y1);
}

export default {
  key: 'hampton_inn', name: 'Hampton Inn Champaign/Urbana', ref: [177.2, -1082.9, 245.9, -1044.2], match: /(?!)/, ids: ['osm:way/238267975'], ownsStorefronts: ['hampton-inn-champaign-urbana'],
  height: 12.7, view: [0.4, 1], doorStyle: { w: 1.8, h: 2.4, trim: taupe, leaf: frame },
  build(k, s) {
    s.shell(k, cream, TOP, deck);
    k.band(taupe, s.poly, -3, BASE, 0.06);
    k.band(taupe, s.poly, FRIEZE, TOP, PROUD);
    if (s.surveyed) {
      skirt(k, s.poly[0]);
      const y = TOP + SKIRT + 0.03, x0 = 177.4 + INSET, x1 = 193;
      k.cap(membrane, [[x0, -1081.8], [203.2, -1081.9], [203.3, -1066], [x1, -1066], [x1, -1045.3], [x0, -1045.2]], y);
    }
    const front = s.facing('S', 40)[0];
    const main = s.doors.find((d) => d.edge === front && d.main);
    const c = front ? (main ? main.u : front.u(200, -1044)) : 0;
    const portal = !!front && s.surveyed;
    if (portal) { if (main) main.done = true; entry(k, front, c); }
    for (const e of s.edges) {
      if (e.len < 12) continue;
      k.on(e, () => {
        if (portal && e === front) {
          run(k, 0, c - ENTRY, 'LLLp', [1, 1, 1, 1.25]);
          bed(k, 0.3, c - ENTRY - 0.6);
          run(k, c + ENTRY, e.len, 'pbpppp');
        } else if (portal && e.side === 'E') run(k, 0, e.len, 'ssss');
        else if (portal && e.side === 'W') run(k, 0, e.len, 'ppssss');
        else run(k, 0, e.len, even(e.len));
      });
    }
    if (s.surveyed) for (const [x, z] of [[186, -1074], [190, -1056], [204, -1060], [214, -1058], [226, -1054], [236, -1056]]) k.hvac(x, TOP + SKIRT, z, 2.4, 1.6, 1.1);
  },
} satisfies Model;

import { mat, rect, sides, type Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { arch, block, glaze, serviceDoors, strip, vaultZ, wallFace } from './_common.ts';

const brick = mat('brick', 0x8c4c3a);
const stone = mat('plain', 0xcfc4ae);
const roofM = mat('metal', 0xa9adb1, { r: 0.45, m: 0.45 });
const seam = mat('plain', 0x7f8489, { r: 0.5, m: 0.4 });
const shrubs = [mat('foliage', 0x4a5f24), mat('foliage', 0x3f5522), mat('foliage', 0x56682a)];
const blade = mat('plain', 0x66733a), blade2 = mat('plain', 0x857f4c), plume = mat('plain', 0xcbb892), plume2 = mat('plain', 0xb8a27c), core = mat('foliage', 0x56622e);
const railM = mat('plain', 0xeef0f2, { r: 0.4, m: 0.15 });
const gableM = mat('metal', 0xaeb2b5, { r: 0.55, m: 0.3 });
const joint = mat('plain', 0x8e9296);
const soffit = mat('plain', 0xc9bda6);
const deck = mat('concrete', 0x5f5e5d);
const frame = mat('plain', 0xe8e7e2, { r: 0.5 });
const glass = mat('glass', 0x4f8796, { glow: 0.8 });
const darkPane = mat('glass', 0x33464c, { glow: 0.3 });
const conc = mat('concrete', 0xb5b0a6);
const louver = mat('metal', 0x7d8284);
const steel = mat('plain', 0xc9ccd0, { r: 0.35, m: 0.6 });
const navy = mat('plain', 0x24365a);
const tread = mat('concrete', 0xa39d92);
const riser = mat('concrete', 0x8c867c);
const mulch = mat('soil', 0x4a3d33);
const paving = mat('concrete', 0xada79b);

const H = 8.2, RISE = 4, UP = 4.1;

function bar(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d: number) {
  if (k.hi) k.relief(m, x0, y0, x1, y1, 0.06, d - 0.06); else k.panel(m, x0, y0, x1, y1, d);
}

function upper(k: Kit, u: number, w = 2.1, cols = 2, h = 3.4) {
  const a = u - w / 2, b = u + w / 2, rows = [0, 0.25, 0.42, 0.75, 1];
  if (k.lo) { k.panel(glass, a, UP, b, UP + h, 0.05); return; }
  k.panel(darkPane, a, UP, b, UP + h, 0.05);
  k.panel(glass, a, UP + h * 0.25, b, UP + h * 0.75, 0.08);
  for (let i = 0; i <= cols; i++) { const x = a + (w * i) / cols; k.panel(frame, x - 0.05, UP, x + 0.05, UP + h, 0.12); }
  rows.forEach((f, i) => { if (k.hi || i === 0 || i === 4) { const y = UP + h * f; k.panel(frame, a, y - 0.05, b, y + 0.05, 0.13); } });
  if (k.hi) k.relief(stone, a - 0.1, UP - 0.12, b + 0.1, UP, 0.22);
}

function longWall(k: Kit, e: Edge, low: (i: number) => 'win' | 'vent' | null) {
  const n = Math.max(2, Math.round(e.len / 3.3)), bw = e.len / n;
  k.on(e, () => {
    strip(k, stone, 0, e.len, -3, 0.5, 0.08);
    strip(k, stone, 0, e.len, UP - 0.5, UP - 0.08, 0.12);
    strip(k, stone, 0, e.len, H - 0.62, H + 0.1, 0.25);
    if (k.hi) k.relief(stone, 0, H - 0.12, e.len, H + 0.14, 0.36);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) * bw;
      upper(k, u);
      const l = e.clear(u, 2, 1.2) ? low(i) : null;
      if (l === 'win') {
        k.panel(glass, u - 0.85, 0.8, u + 0.85, 2.6, 0.05);
        if (k.mid) {
          for (const x of [-0.85, 0, 0.85]) k.panel(frame, u + x - 0.05, 0.8, u + x + 0.05, 2.6, 0.09);
          for (const y of k.hi ? [0.8, 1.4, 2.6] : [1.4]) k.panel(frame, u - 0.85, y - 0.05, u + 0.85, y + 0.05, 0.1);
        }
        strip(k, stone, u - 0.95, u + 0.95, 0.5, 0.8, 0.16);
      }
      if (l === 'vent') {
        k.panel(louver, u - 1.2, 0.6, u + 1.2, UP - 0.6, 0.06);
        k.panel(frame, u - 0.05, 0.6, u + 0.05, UP - 0.6, 0.1);
        if (k.hi) for (let y = 0.8; y < UP - 0.7; y += 0.25) k.panel(deck, u - 1.2, y, u + 1.2, y + 0.06, 0.08);
      }
    }
    if (k.mid) for (let i = 0; i <= n; i += 2) {
      const u = Math.min(e.len - 0.35, Math.max(0.35, i * bw));
      k.relief(brick, u - 0.35, -3, u + 0.35, H - 0.62, 0.3);
      strip(k, stone, u - 0.3, u + 0.3, H - 1.15, H - 0.9, 0.34);
      k.relief(stone, u - 0.4, H - 0.9, u + 0.4, H - 0.7, 0.42);
      if (k.hi) k.relief(stone, u - 0.38, -3, u + 0.38, 0.5, 0.34);
    }
  });
}

function seams(k: Kit, cx: number, y: number, r: number, rise: number, z0: number, z1: number, n: number, pitch = 1.5) {
  if (!k.hi) return;
  const a = arch(cx, y, r + 0.05, rise + 0.05, n), count = Math.round((z1 - z0) / pitch);
  for (let i = 0; i < count; i++) {
    const z = z0 + ((i + 0.5) * (z1 - z0)) / count;
    vaultZ(k, seam, a, z - 0.03, z + 0.03);
  }
}

function ring(k: Kit, m: Mat, cx: number, ys: number, r: number, t: number, rise: number, z0: number, d: number) {
  const n = k.pick(16, 10, 6), i0 = arch(cx, ys, r, rise, n), o0 = arch(cx, ys, r + t, rise + t, n);
  const at = (a: P2[], z: number) => a.map(([x, y]): V3 => [x, y, z]);
  k.grid(m, [at(o0, d), at(i0, d)]);
  vaultZ(k, m, o0, z0, d);
  if (k.hi) vaultZ(k, m, i0, z0, d, true);
}

function gableEnd(k: Kit, cx: number, r: number, z: number, nz: number, windows = true) {
  k.face(cx, z, 0, nz, () => {
    const a = arch(0, H, r, RISE, k.pick(16, 10, 6));
    k.poly(gableM, a.map(([x, y]): V3 => [x, y, 0]));
    ring(k, roofM, 0, H, r - 0.6, 0.72, RISE - 0.6, -0.05, 0.4);
    if (k.hi) ring(k, gableM, 0, H, r - 0.75, 0.2, RISE - 0.75, 0, 0.2);
    strip(k, gableM, -r + 0.5, r - 0.5, UP + 3.3, H + 0.25, 0.2);
    if (k.hi) for (let x = -r + 2; x < r - 1; x += 1.7) k.panel(joint, x - 0.025, UP + 3.3, x + 0.025, H + 0.25, 0.22);
    strip(k, stone, -r, r, -3, 0.5, 0.08);
    if (!windows) return;
    const w = r - 1.5;
    for (const sg of [-1, 1]) {
      const c = sg * (w / 2 + 0.55);
      if (k.lo) k.panel(glass, c - w / 2, UP, c + w / 2, UP + 3.3, 0.05);
      else { glaze(k, glass, frame, c - w / 2, UP, c + w / 2, UP + 2.5, 1.1, 0.85); glaze(k, darkPane, frame, c - w / 2, UP + 2.5, c + w / 2, UP + 3.3, 1.1, 0.8, 0.05); }
    }
    strip(k, stone, -r + 0.9, r - 0.9, UP - 0.55, UP, 0.15);
    if (k.mid) for (const sg of [-1, 1]) {
      k.relief(brick, sg * (r - 0.45) - 0.5, -3, sg * (r - 0.45) + 0.5, H - 0.3, 0.3);
      k.relief(stone, sg * (r - 0.45) - 0.55, H - 0.3, sg * (r - 0.45) + 0.55, H + 0.2, 0.45);
      k.relief(stone, sg * (r - 0.45) - 0.53, -3, sg * (r - 0.45) + 0.53, 0.5, 0.34);
    }
  });
}

function archedDoor(k: Kit, e: Edge, c: number, r: number, ys: number, rise: number, y0 = 0, lamp = true) {
  k.on(e, () => {
    const head = (x: number) => ys + rise * Math.sqrt(Math.max(0, 1 - (x / r) ** 2));
    const half = (y: number) => (y > ys ? r * Math.sqrt(Math.max(0, 1 - ((y - ys) / rise) ** 2)) : r);
    const outline: P2[] = [[c - r, y0], [c + r, y0], ...arch(c, ys, r, rise, k.pick(16, 10, 6))];
    k.poly(glass, outline.map(([x, y]): V3 => [x, y, 0.06]));
    if (k.lo) return;
    const top = y0 + 2.9, xs = [-r, -r * 0.66, -r * 0.2, r * 0.2, r * 0.66, r];
    for (const x of xs) bar(k, frame, c + x - 0.06, Math.abs(x) < r * 0.5 ? top : y0, c + x + 0.06, head(x), 0.16);
    if (k.hi) for (let i = 0; i < 5; i++) { const x = (xs[i] + xs[i + 1]) / 2; k.panel(frame, c + x - 0.035, ys - 0.9, c + x + 0.035, head(x), 0.12); }
    const rows = [top, top + 0.8];
    const span = ys - 0.9 - (top + 0.8), m = Math.max(1, Math.round(span / 1.7));
    for (let i = 1; i <= m; i++) rows.push(top + 0.8 + (span * i) / m);
    for (let y = ys; y < ys + rise - 0.5; y += 0.95) rows.push(y);
    for (const y of rows) { const h = half(y); bar(k, frame, c - h, y - 0.05, c + h, y + 0.05, 0.17); }
    for (const sg of [-1, 1]) for (const y of [y0 + 0.6, y0 + 1.4]) {
      const a = c + sg * r * 0.66, b = c + sg * r;
      k.panel(frame, Math.min(a, b), y - 0.05, Math.max(a, b), y + 0.05, 0.15);
    }
    const w = r * 0.66, dw = Math.min(1.1, w * 0.62);
    k.relief(frame, c - w, y0 + 2.45, c + w, top, 0.22);
    for (const sg of [-1, 1]) {
      k.relief(frame, c + sg * dw - 0.09, y0, c + sg * dw + 0.09, y0 + 2.5, 0.22);
      if (k.hi) k.relief(steel, c + sg * 0.2 - 0.02, y0 + 0.85, c + sg * 0.2 + 0.02, y0 + 1.35, 0.28);
    }
    k.relief(frame, c - 0.1, y0, c + 0.1, y0 + 2.5, 0.2);
    k.relief(frame, c - dw, y0, c + dw, y0 + 0.22, 0.18);
    k.relief(frame, c - dw, y0 + 2.3, c + dw, y0 + 2.45, 0.18);
    if (lamp) k.light([c, y0 + 3, 1.5], 0xffd2a0, 1.2, 14);
  });
}

function urnPost(k: Kit, x: number, z: number, g: number, y: number, crest: boolean) {
  const h = 0.5;
  k.cbox(brick, x, g - 0.8, z, 2 * h, y - g + 0.8, 2 * h);
  k.cbox(stone, x, y, z, 2 * h + 0.14, 0.14, 2 * h + 0.14, k.hi ? '' : 'b');
  k.solid(x - h, g - 0.8, z - h, x + h, y + 0.14, z + h);
  if (k.lo) { k.cbox(stone, x, y + 0.14, z, 0.9, 0.75, 0.9); return; }
  k.cbox(stone, x, y + 0.14, z, 0.86, 0.1, 0.86);
  const prof: P2[] = k.hi
    ? [[0.3, 0], [0.2, 0.08], [0.19, 0.16], [0.36, 0.24], [0.5, 0.36], [0.56, 0.46], [0.58, 0.5], [0.5, 0.55], [0.49, 0.68], [0.54, 0.71], [0.54, 0.76], [0.44, 0.76], [0.42, 0.68]]
    : [[0.26, 0], [0.22, 0.16], [0.56, 0.46], [0.52, 0.76]];
  k.lathe(stone, x, y + 0.24, z, prof, 10, { cap: true });
  if (!crest) return;
  const cy = y - 0.42;
  const shield = (sc: number, d: number, m: Mat) => k.poly(m, ([[0, -0.46], [0.22, -0.34], [0.36, -0.14], [0.38, 0.4], [-0.38, 0.4], [-0.36, -0.14], [-0.22, -0.34]] as P2[]).map(([a, b]): V3 => [x + a * sc, cy + b * sc, z + h + d]));
  shield(0.85, 0.02, stone); shield(0.76, 0.04, navy);
  k.panel(stone, x - 0.06, cy - 0.08, x + 0.06, cy + 0.2, z + h + 0.06);
  k.panel(stone, x - 0.13, cy + 0.16, x + 0.13, cy + 0.23, z + h + 0.07);
  k.panel(stone, x - 0.13, cy - 0.1, x + 0.13, cy - 0.03, z + h + 0.07);
  if (k.hi) for (let i = -2; i <= 2; i++) k.panel(stone, x + i * 0.09 - 0.02, cy - (Math.abs(i) === 2 ? 0.18 : 0.27), x + i * 0.09 + 0.02, cy - 0.12, z + h + 0.06);
}

function cheek(k: Kit, m: Mat, x0: number, x1: number, za: number, zb: number, ya: number, yb: number, lo: number | [number, number]) {
  const [la, lb] = typeof lo === 'number' ? [lo, lo] : lo;
  k.polyTo(m, [[x0, la, za], [x0, lb, zb], [x0, yb, zb], [x0, ya, za]], [-1, 0, 0]);
  k.polyTo(m, [[x1, la, za], [x1, lb, zb], [x1, yb, zb], [x1, ya, za]], [1, 0, 0]);
  k.polyTo(m, [[x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]], [0, 1, 0]);
  k.polyTo(m, [[x0, lb, zb], [x1, lb, zb], [x1, yb, zb], [x0, yb, zb]], [0, 0, 1]);
  k.polyTo(m, [[x0, la, za], [x1, la, za], [x1, ya, za], [x0, ya, za]], [0, 0, -1]);
}

function cheekRun(k: Kit, x0: number, x1: number, za: number, zb: number, ya: number, yb: number) {
  const H0 = 0.42, C = 0.54, o = 0.05, la = ya - 2, lb = yb - 2;
  const sides = (m: Mat, a: number, b: number, l0: number, l1: number, t0: number, t1: number, under = false) => {
    k.polyTo(m, [[a, l0, za], [a, l1, zb], [a, t1, zb], [a, t0, za]], [-1, 0, 0]);
    k.polyTo(m, [[b, l0, za], [b, l1, zb], [b, t1, zb], [b, t0, za]], [1, 0, 0]);
    if (under) k.polyTo(m, [[a, t0, za], [b, t0, za], [b, t1, zb], [a, t1, zb]], [0, 1, 0]);
  };
  if (k.lo) sides(conc, x0, x1, la, lb, ya + C, yb + C, true);
  else {
    sides(conc, x0, x1, la, lb, ya + H0, yb + H0);
    sides(stone, x0 - o, x1 + o, ya + H0, yb + H0, ya + C, yb + C, true);
  }
  k.solid(x0, lb, za, x1, (ya + yb) / 2 + C, zb);
}

function handrail(k: Kit, x: number, za: number, zb: number, ya: number, yb: number, h: number) {
  k.beam(railM, [x, ya + h, za], [x, yb + h, zb], 0.09);
  if (!k.hi) return;
  const n = Math.max(1, Math.round((zb - za) / 2.1)), t = 0.035;
  for (let i = 0; i <= n; i++) { const z = za + ((zb - za) * i) / n, y = ya + ((yb - ya) * i) / n; k.box(railM, x - t, y - 0.15, z - t, x + t, y + h, z + t, 'bt'); }
}

function midRail(k: Kit, za: number, zb: number, ya: number, yb: number) {
  const h = 0.92, e = 0.35;
  for (const x of k.hi ? [-0.17, 0.17] : [0]) {
    handrail(k, x, za, zb, ya, yb, h);
    if (!k.hi) continue;
    for (const [z, y, d] of [[za, ya + h, -e], [zb, yb + h, e]]) {
      k.beam(railM, [x, y, z], [x, y, z + d], 0.09);
      k.beam(railM, [x, y + 0.04, z + d], [x, y - 0.3, z + d], 0.08);
      k.beam(railM, [x, y - 0.3, z + d], [x, y - 0.3, z], 0.07);
    }
  }
}

const jit = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function shrub(k: Kit, x: number, z: number, r: number, h: number, id: number) {
  const g = k.terrain(x, z), N = k.hi ? 10 : 6;
  const prof: P2[] = k.hi ? [[0.7, -0.15], [0.97, 0.25], [1, 0.5], [0.86, 0.75], [0.55, 0.93], [0.12, 1]] : [[0.9, -0.15], [0.95, 0.6], [0.2, 1]];
  const rows = prof.map(([f, v], j) => Array.from({ length: N + 1 }, (_, i): V3 => {
    const q = i % N, a = (q / N) * Math.PI * 2 + id, w = 1 + (k.hi ? 0.13 : 0.06) * Math.sin(q * 2.4 + j * 1.9 + id * 3.1);
    return [x + Math.cos(a) * r * f * w, g + v * h * (1 + 0.06 * Math.sin(q * 1.7 + id)), z - Math.sin(a) * r * f * w];
  }));
  k.grid(shrubs[id % 3], rows, { wrap: true, uv: [r * 5, h * 1.2] });
  if (k.hi) k.poly(shrubs[id % 3], rows[rows.length - 1].slice(0, N));
}

function grassClump(k: Kit, x: number, z: number, r: number, h: number, id: number) {
  const g = k.terrain(x, z) - 0.05;
  const leaf = (m: Mat, a: number, r0: number, r1: number, y0: number, y1: number, w: number, droop: number) => {
    const c = Math.cos(a), s = Math.sin(a);
    const P = (rr: number, y: number, o: number): V3 => [x + c * rr - s * o, g + y, z + s * rr + c * o];
    const rm = r0 + (r1 - r0) * 0.45, ym = y0 + (y1 - y0) * (0.6 + droop);
    const A = P(r0, y0, -w), B = P(r0, y0, w), C = P(rm, ym, w * 0.8), D = P(rm, ym, -w * 0.8), E = P(r1, y1, 0);
    k.quad2(m, A, B, C, D);
    k.poly(m, [D, C, E]); k.poly(m, [E, C, D]);
  };
  if (!k.hi) {
    k.lathe(blade, x, g, z, [[r * 0.6, 0], [r, h * 0.45]], 8);
    k.lathe(plume, x, g + h * 0.4, z, [[r * 0.8, 0], [r * 0.3, h * 0.55]], 8);
    return;
  }
  k.lathe(core, x, g, z, [[r * 0.35, 0], [r * 0.6, h * 0.22], [r * 0.35, h * 0.4], [0, h * 0.45]], 8);
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4 + id, u = jit(i + id * 50), v = jit(i * 3.3 + id);
    leaf(i % 3 ? blade : blade2, a, r * 0.4 * u, r * (0.75 + 0.45 * v), 0, h * (0.28 + 0.35 * u), 0.04, 0.3);
  }
  for (let i = 0; i < 48; i++) {
    const a = i * 2.4 + id * 2, u = jit(i * 1.9 + id * 7), v = jit(i * 5.1 + id);
    const r1 = r * (0.2 + 0.8 * u), top = h * (0.72 + 0.33 * v) - 0.2 * u * h;
    leaf(i % 2 ? plume : plume2, a, r1 * 0.35, r1 * 1.1, h * 0.25, top, 0.028, 0.05);
  }
}

function cover(k: Kit, m: Mat, x0: number, x1: number, za: number, zb: number, lift: number, n: number, rim: number, flare = 0) {
  const rows: V3[][] = [];
  const row = (z: number, f: number, y: number, out: number) => {
    const a = x0 - f, b = x1 + f, c = (a + b) / 2;
    rows.push(([[a - out, -0.06], [a, y], [c, y], [b, y], [b + out, -0.06]] as P2[]).map(([x, d]): V3 => [x, k.terrain(x, z) + d, z]));
  };
  for (let i = 0; i <= n; i++) row(za + ((zb - za) * i) / n, (flare * i) / n, lift, rim);
  row(zb + rim, flare, -0.06, rim);
  k.grid(m, rows, { flip: true });
  return rows;
}

function spill(m: Mat, z: number, share = 1): Mat {
  const left = Math.max(0, 1 - (z - 10) / 14);
  return left > 0 ? { ...m, glow: 0.17 * share * left ** 1.5 } : m;
}

function approach(k: Kit) {
  const Y = 0.6, W = 3.1, T = 10.5, RUN = 0.6, N = 7, LAND = 2.4;
  const A = T + N * RUN, B = A + LAND, END = B + N * RUN;
  const LIFT = 0.1, G = Math.max(...[-W, 0, W].map((x) => k.terrain(x, END))) + LIFT, base = G - 0.8;
  const M = Math.max((Y + G) / 2, k.terrain(0, A) + 0.15, k.terrain(W, A) + 0.15, k.terrain(-W, A) + 0.15);
  k.box(conc, -3.45, -0.8, 0, 3.45, Y, 2.4, 'bn');
  k.solid(-3.45, -0.8, 0, 3.45, Y, 2.4);
  k.box(conc, -W, -1.2, 2.4, W, Y, T, 'bn');
  k.solid(-W, -1.2, 2.4, W, Y, T);
  k.light([0, Y + 3.6, 3], 0xffd2a0, 0.5, 26);
  k.at(W, 0, 4, Math.PI / 2, () => {
    const L = 8, g = Math.min(k.terrain(-1.15, L), k.terrain(1.15, L)) - 0.06;
    cheek(k, conc, -1.15, 1.15, 0, L, Y, g, -0.8);
    k.ramp(-1.15, 1.15, 0, L, Y, g);
  });
  const flight = (za: number, zb: number, ya: number, yb: number) => {
    k.ramp(-W, W, za, zb, ya, yb);
    if (k.lo) { k.polyTo(tread, [[-W, ya, za], [W, ya, za], [W, yb, zb], [-W, yb, zb]], [0, 1, 0]); return; }
    const r = (ya - yb) / N;
    for (let i = 0; i < N; i++) {
      const z0 = za + i * RUN, y = ya - i * r - r / 2;
      const face = spill(riser, z0 + RUN, 0.6);
      k.polyTo(spill(tread, z0 + RUN / 2), [[-W, y, z0], [W, y, z0], [W, y, z0 + RUN], [-W, y, z0 + RUN]], [0, 1, 0]);
      k.panel(face, -W, i === N - 1 ? yb : y - r, W, y, z0 + RUN);
      if (i === 0) k.panel(spill(riser, z0, 0.6), -W, y, W, ya, z0 + 0.01);
    }
  };
  flight(T, A, Y, M);
  k.polyTo(k.mid ? spill(tread, (A + B) / 2) : tread, [[-W, M, A], [W, M, A], [W, M, B], [-W, M, B]], [0, 1, 0]);
  k.solid(-W, base, A, W, M, B);
  flight(B, END, M, G);
  const court = cover(k, paving, -4.2, 4.2, END, 26.2, LIFT, 4, 0.9, 0.4);
  for (let i = 0; i + 1 < court.length; i++) for (let j = 0; j < 4; j++) k.solidQuad(court[i][j], court[i][j + 1], court[i + 1][j + 1], court[i + 1][j]);
  if (k.hi) for (let i = 1; i < 4; i++) for (let j = 1; j < 3; j++) {
    const p = court[i][j], q = court[i][j + 1];
    k.polyTo(riser, [[p[0], p[1] + 0.012, p[2] - 0.025], [q[0], q[1] + 0.012, q[2] - 0.025], [q[0], q[1] + 0.012, q[2] + 0.025], [p[0], p[1] + 0.012, p[2] + 0.025]], [0, 1, 0]);
  }
  const line: [number, number][] = [[T, Y], [A, M], [B, M], [END, G]];
  for (const sg of [-1, 1]) {
    const x0 = Math.min(sg * W, sg * (W + 0.45)), x1 = x0 + 0.45, z0 = sg > 0 ? 5.15 : 2.4;
    k.box(conc, x0, -1.2, z0, x1, Y + 0.42, T, 'bts');
    k.box(stone, x0 - 0.05, Y + 0.42, z0, x1 + 0.05, Y + 0.54, T, 'bs');
    k.solid(x0, -1.2, z0, x1, Y + 0.54, T);
    for (let i = 0; i < 3; i++) cheekRun(k, x0, x1, line[i][0], line[i + 1][0], line[i][1], line[i + 1][1]);
    const px = sg * (W + 0.3);
    urnPost(k, px, T - 0.2, k.terrain(px, T), Y + 0.62, false);
    urnPost(k, px, END + 0.3, G, G + 0.86, true);
    if (k.mid) {
      for (let i = 0; i < 3; i++) handrail(k, sg * (W + 0.12), line[i][0] + (i ? 0 : 0.4), line[i + 1][0] - (i === 2 ? 0.3 : 0), line[i][1] + 0.5, line[i + 1][1] + 0.5, 0.42);
      const bz = sg > 0 ? 6 : 3.2, inner = W + 0.5, rows: V3[][] = [], nb = k.hi ? 16 : 4;
      for (let i = 0; i <= nb; i++) {
        const t = i / nb, z = bz + (END + 0.9 - bz) * t, edgeIn = Math.min(z - bz, END + 0.9 - z), wide = 3.0 + 1.2 * t * t - 1.4 * Math.max(0, 1 - edgeIn / 1.8) ** 2;
        const row = ([[0, -0.1], [0.1, 0.1], [wide / 2, 0.1], [wide, 0.1], [wide + 0.4, -0.08]] as P2[]).map(([d, y]): V3 => [sg * (inner + d), k.terrain(sg * (inner + d), z) + y, z]);
        rows.push(sg > 0 ? row : row.reverse());
      }
      rows.push(rows[nb].map(([x, , z]): V3 => [x, k.terrain(x, z + 0.4) - 0.08, z + 0.4]));
      k.grid(mulch, rows, { flip: true });
      const count = Math.round((END - 2.6 - bz) / (k.hi ? 1.9 : 3.2));
      for (let i = 0; i < count; i++) {
        const id = i + (sg > 0 ? 20 : 0), z = bz + 1.1 + ((END - 3.4 - bz) * i) / (count - 1);
        shrub(k, sg * (inner + 1.25 + 0.5 * jit(id)), z, 1.0 + 0.3 * jit(id + 0.5), 1.05 + 0.35 * jit(id + 0.7), id);
        if (k.hi && i % 2) shrub(k, sg * (inner + 2.6), z + 0.6, 0.7, 0.75, id + 1);
      }
      grassClump(k, sg * (inner + 2.7), END - 0.5, 1.05, 1.9, sg > 0 ? 1 : 2);
      if (k.hi) { grassClump(k, sg * (inner + 1.6), END - 1.3, 0.75, 1.55, sg > 0 ? 3 : 4); shrub(k, sg * (inner + 0.9), END - 2.4, 0.8, 0.9, sg > 0 ? 41 : 42); }
    }
  }
  if (k.mid) for (const i of [0, 2]) midRail(k, line[i][0], line[i + 1][0], line[i][1], line[i + 1][1]);
}

export default {
  key: 'athletics_bielfeldt', name: 'Bielfeldt Athletic Administration Building', ids: ['osm:way/138048550'], match: /(?!)/,
  ref: [-443, 1221.3, -401.8, 1297.1], view: [-1, -0.8], height: 9, ownCollision: true,
  doors: [{ at: [-441, 1244.75], main: true }],
  build(k, s) {
    const n = k.pick(16, 10, 6);
    const WX = -428.2, RX = -408.9, R = 7;
    const w = s.adopt(sides(WX - R, 1228, WX + R, 1297), 1.5);
    k.box(brick, WX - R, -3, 1228, WX + R, H, 1297, 'btn');
    k.solid(WX - R, -3, 1228, WX + R, H, 1297);
    vaultZ(k, roofM, arch(WX, H, R + 0.1, RISE, n), 1228, 1297);
    seams(k, WX, H, R + 0.1, RISE, 1228, 1297, n);
    const half = { a0: 0, a1: Math.PI };
    const dome: P2[] = Array.from({ length: n / 2 + 1 }, (_, i) => { const a = (Math.PI / 2) * (i / (n / 2)); return [Math.cos(a) * (R + 0.1), Math.sin(a) * RISE]; });
    k.lathe(roofM, WX, H, 1228, dome, 24, half);
    if (k.hi) for (let i = 1; i < 24; i++) {
      const a = (Math.PI * i) / 24, side = (o: number) => dome.slice(0, -1).map(([r, y]): V3 => { const q = a + o / Math.max(r, 1); return [WX + Math.cos(q) * (r + 0.06), H + y + 0.04, 1228 - Math.sin(q) * (r + 0.06)]; });
      const A = side(-0.04), B = side(0.04);
      k.grid(seam, A.map((p, j) => [p, B[j]]));
    }
    k.lathe(stone, WX, H - 0.62, 1228, [[R - 0.2, 0], [R + 0.3, 0], [R + 0.3, 0.5], [R + 0.4, 0.5], [R + 0.4, 0.76], [R, 0.76]], 24, half);
    k.lathe(brick, WX, -3, 1228, [[R, 0], [R, H + 3]], 24, half);
    const F = 5;
    for (let i = 0; i < F; i++) {
      const a = (Math.PI * (i + 0.5)) / F;
      k.face(WX + Math.cos(a) * R, 1228 - Math.sin(a) * R, Math.cos(a), -Math.sin(a), () => {
        const g = 1.25, y0 = 0.95, y1 = H - 0.62;
        k.panel(glass, -g, y0, g, y1, 0.06);
        if (k.lo) return;
        k.panel(darkPane, -g, y1 - 0.95, g, y1, 0.09);
        for (const x of [-g, 0, g]) k.panel(frame, x - 0.06, y0, x + 0.06, y1, 0.13);
        for (const f of k.hi ? [0, 0.09, 0.25, 0.4, 0.52, 0.64, 0.72] : [0, 0.25, 0.4, 0.52, 0.72]) k.panel(frame, -g, y0 + (y1 - y0) * f - 0.05, g, y0 + (y1 - y0) * f + 0.05, 0.14);
        k.panel(frame, -g, y1 - 1, g, y1 - 0.9, 0.14);
        k.box(stone, -g - 0.15, 0.7, -0.4, g + 0.15, y0, 0.4, 'n');
        for (const sg of [-1, 1]) k.box(brick, sg * g, 0.7, -0.4, sg * (g + 0.12), y1, 0.14, 'bn');
      });
    }
    if (k.mid) for (const i of [0, 2, 3, 5]) {
      const a = (Math.PI * i) / F;
      k.face(WX + Math.cos(a) * R, 1228 - Math.sin(a) * R, Math.cos(a), -Math.sin(a), () => {
        k.box(brick, -0.35, -3, -0.4, 0.35, H - 0.62, 0.3, 'bn');
        k.box(stone, -0.42, H - 0.95, -0.4, 0.42, H - 0.75, 0.42, 'n');
        k.box(stone, -0.39, -3, -0.4, 0.39, 0.7, 0.42, 'bn');
      });
    }
    k.lathe(stone, WX, -3, 1228, [[R + 0.35, 0], [R + 0.35, 3.7], [R - 0.2, 3.7]], 24, half);
    k.solidPrism(Array.from({ length: 11 }, (_, i): P2 => [WX + Math.cos((i / 10) * Math.PI) * R, 1228 - Math.sin((i / 10) * Math.PI) * R]), -3, H);
    gableEnd(k, WX, R, 1297, 1);

    const ZV = 1244.75, RV = 2.95, XV = -441, YS = H - 0.1, RI = RV - 0.1, RO = RV + 0.5;
    for (const d of s.doors) if (d.at[0] < -434 && d.at[1] > 1240 && d.at[1] < 1250) d.done = true;
    k.at(XV, 0, ZV, -Math.PI / 2, () => {
      const D = 14, out = arch(0, YS, RO, RO, n), inn = arch(0, YS, RI, RI, n);
      vaultZ(k, roofM, out, -D, 2.2);
      vaultZ(k, soffit, inn, -0.1, 2.2, true);
      const at = (a: P2[], z: number) => a.map(([x, y]): V3 => [x, y, z]);
      k.grid(stone, [at(out, 2.2), at(inn, 2.2)]);
      if (k.mid) {
        ring(k, roofM, 0, YS, RO - 0.2, 0.24, RO - 0.2, 2.1, 2.32);
        ring(k, soffit, 0, YS, RI - 0.05, 0.25, RI - 0.05, 2.1, 2.3);
        for (const z of [0.7, 1.4]) if (k.hi) vaultZ(k, stone, arch(0, YS, RI - 0.04, RI - 0.04, n), z, z + 0.08, true);
      }
      k.box(darkPane, -RV, -3, -6, RV, YS, -0.02, 'bts');
      k.panel(brick, -RV, 0, RV, YS, 0);
      for (const sg of [-1, 1]) {
        const px = sg * (RV + 0.3);
        k.box(brick, px - 0.4, -3, 1.4, px + 0.4, YS, 2.2); k.box(stone, px - 0.5, YS - 0.45, 1.3, px + 0.5, YS + 0.05, 2.35, ''); k.solid(px - 0.4, -3, 1.4, px + 0.4, H, 2.2);
        k.box(stone, sg * (RI - 0.05), YS - 0.4, -6, sg * RO, YS + 0.02, 2.2, '');
        if (k.mid) {
          k.box(stone, px - 0.44, -3, 1.36, px + 0.44, 0.9, 2.24);
          k.face(sg * RV, -3, sg, 0, () => {
            glaze(k, glass, frame, -2.7, 0.9, 2.7, YS - 0.45, 1.35, 1.6);
            k.relief(stone, -2.9, -3, 2.9, 0.9, 0.1);
            k.relief(frame, -2.85, 0.9, -2.65, YS - 0.4, 0.14); k.relief(frame, 2.65, 0.9, 2.85, YS - 0.4, 0.14);
          });
        }
      }
      k.solid(-RV, -3, -6, RV, H, 0);
      approach(k);
    });
    archedDoor(k, wallFace([XV, ZV - RV], [XV, ZV + RV], -1, 0), RV, RI, YS, RI, 0.6, false);

    for (const d of w.W.doors) d.done = true;
    longWall(k, w.W.sub(w.W.u(0, ZV + RV + 0.5), w.W.len), () => 'win');
    longWall(k, w.W.sub(0, w.W.u(0, ZV - RV - 0.5)), (i) => (i % 2 ? 'win' : null));
    longWall(k, w.E.sub(0, w.E.u(0, 1287.4)), () => null);
    k.on(w.E, () => strip(k, stone, w.E.u(0, 1233.5), w.E.len, H - 0.62, H + 0.1, 0.25));

    const e = s.adopt(sides(RX - R, 1231, RX + R, 1292.4), 1.5);
    block(k, brick, RX - R, 1231, RX + R, 1292.4, H, deck);
    vaultZ(k, roofM, arch(RX, H, R + 0.1, RISE, n), 1231, 1292.4);
    seams(k, RX, H, R + 0.1, RISE, 1231, 1292.4, n);
    gableEnd(k, RX, R, 1231, -1); gableEnd(k, RX, R, 1292.4, 1);
    longWall(k, e.E, (i) => (i === 3 || i === 4 ? 'vent' : i > 9 && i < 14 ? 'win' : null));

    block(k, brick, WX + R, 1233.5, RX - R, 1287.4, 7.9, deck);
    const sp = s.adopt(sides(WX + R, 1233.5, RX - R, 1287.4), 1.5);
    for (const d of sp.N.doors) d.done = true;
    const nr = sp.N.len / 2 - 0.45;
    archedDoor(k, sp.N, sp.N.len / 2, nr, 5.6, 1.8);
    k.on(sp.N, () => { ring(k, stone, sp.N.len / 2, 5.6, nr, 0.3, 1.8, 0, 0.22); strip(k, stone, 0, sp.N.len, 7.7, 8, 0.2); });
    k.on(sp.S, () => {
      strip(k, stone, 0, sp.S.len, 7.6, 8, 0.2);
      k.panel(louver, sp.S.len / 2 - 1.4, 4.4, sp.S.len / 2 + 1.4, 6.8, 0.06);
      if (k.hi) for (let y = 4.6; y < 6.8; y += 0.25) k.panel(deck, sp.S.len / 2 - 1.4, y, sp.S.len / 2 + 1.4, y + 0.06, 0.08);
    });
    k.band(stone, rect(WX + R, 1233.5, RX - R, 1287.4), -3, 0.5, 0.06);
    k.hvac(-418.5, 7.9, 1248, 2.4, 3); k.hvac(-418.5, 7.9, 1265, 2.4, 3);
    serviceDoors(k, s, louver, stone, () => true, (x) => x > -436 && x < -421);
  },
} satisfies Model;

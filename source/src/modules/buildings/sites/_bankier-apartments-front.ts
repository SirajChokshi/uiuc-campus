import { ALL, B, L, R, T, hash } from '../realism/mf-parts-core.ts';
import { SURF, mixc, shade, type P3, type Surf } from './_api.ts';
import { lettering, type Lettering } from './_bankier-apartments-letters.ts';
import { BRONZE, BRONZE_IN, GASKET, LAMP, PAPER, SLAB, STEEL, noise, sf, type Pen } from './_bankier-apartments-pen.ts';

export const FLOOR = 0.05, SILL = 0.6, HEAD = 2.4, REVEAL = 0.22, FALL = 0.03;
export const WIN_W = 3.8, WIN_AT = 4.35;
export const ENTRY_HALF = 1.35, DEPTH = 0.95, MOUTH = 2.52;
const DOOR_H = 2.15, PIER_HALF = 0.27, PIER_OUT = 0.14;
export const LEAF_W = ENTRY_HALF - PIER_HALF, LEAF_AT = PIER_HALF + LEAF_W / 2;
export const AWN_LO = 2.6, AWN_HI = 3.42, AWN_OUT = 0.85;
export const COURSE = 0.18, COURSE_OUT = 0.06, UP_REVEAL = 0.2, ARRIS = 0.012, UP_ARRIS = 0.01;

const SASH_C = 0x5e5246, SASH = sf(0x54493e), SASH_IN = sf(0x6c5f51), SASH_LOW = sf(0x5a4e43);
const CLOTH = 0x1f3c8c, SHEEN = 0x7d93c9, LINING = 0xe4e0d6, INK = sf(0xf1efe8), VINYL = sf(0xa9a8a3), FAINT = sf(0x74736f);
const TUBE = sf(0x8e9092, SURF.metal);
const BLIND = sf(0x5f8a80), BLINDS = [[1, 0.85], [0, 0], [1, 0], [0, 0]];

function blind(g: Pen, s0: number, s1: number, y0: number, y1: number, o: number) {
  g.use(BLIND).tone(s0, s1, y0, y1, o, 0.92, 0.8, 0.8);
  if (!g.close) return;
  g.use(BLIND, 0.8);
  for (let y = y0 + 0.08; y < y1 - 0.04; y += 0.1) g.front(s0, s1, y, y + 0.012, o + 0.004, 0.8);
}

function decal(g: Pen, s: number, y: number, o: number, width: number, line: Lettering) {
  g.use(VINYL);
  const h = g.text('smallMark', s, y, o, width), r = y - h / 2 - width * 0.05;
  g.front(s - width * 0.46, s + width * 0.46, r - 0.005, r + 0.005, o);
  const w = width * 0.86, lh = lettering(line).h * w;
  g.use(FAINT).text(line, s, r - width * 0.06 - lh / 2, o, w);
}

export function shopWindow(g: Pen, wall: Surf, s0: number, s1: number) {
  const o = -REVEAL;
  g.reveal(wall, s0, s1, SILL, HEAD, o, FALL, ARRIS);
  g.glass(s0, s1, SILL, HEAD, o);
  if (!g.hi) return;
  const t = 0.05, f = o + 0.06, tr = HEAD - 0.32, bay = WIN_W / 3, ao = 0.95, m = 0.05;
  g.use(BRONZE).sash(s0, s1, SILL, HEAD, t, f, o, ao);
  for (let j = 1; j < 3; j++) g.post(s0 + j * bay, m, SILL + t, HEAD - t, f + 0.01, o, ao);
  for (let j = 0; j < 3; j++) {
    const a = s0 + j * bay + (j ? m / 2 : t), c = s0 + (j + 1) * bay - (j < 2 ? m / 2 : t);
    g.mould(a, c, [[o, tr - 0.03, -0.3, 0.85], [f, tr - 0.018, 0, 0.95], [f, tr + 0.018, 0, 1.05], [o, tr + 0.03, 0.3, 1]], false);
  }
  if (!g.close) return;
  const v = o + 0.015;
  decal(g, (s0 + s1) / 2, 1.68, v, 0.98, 'web');
  g.use(VINYL);
  g.text('residential', s0 + bay / 2, 1.64, v, 0.6);
  g.text('commercial', s1 - bay / 2, 1.64, v, 0.6);
}

export function sashWindow(g: Pen, wall: Surf, s0: number, s1: number, y0: number, y1: number, i: number) {
  const o = -UP_REVEAL, mid = (y0 + y1) / 2, [bu, bl] = BLINDS[i] ?? [0, 0];
  g.reveal(wall, s0, s1, y0, y1, o, 0, UP_ARRIS);
  if (!g.hi) {
    g.glass(s0, s1, y0, y1, o, SASH_C);
    if (bu && g.k.lod < 2) g.use(BLIND).front(s0 + 0.08, s1 - 0.08, mid - bl * (mid - y0), y1 - 0.08, o + 0.03, 0.8);
    return;
  }
  const t = 0.045, f = o + 0.12, a = s0 + t, c = s1 - t, lo = y0 + t, hi = y1 - t, up = o + 0.095, dn = o + 0.035, w = 0.055, ao = 0.95;
  g.glass(s0, s1, mid, y1, up - 0.025, SASH_C);
  g.glass(s0, s1, y0, mid, o, SASH_C);
  if (bu) blind(g, a + w, c - w, hi - w - bu * (hi - w - mid), hi - w, up - 0.017);
  if (bl) blind(g, a + w, c - w, mid - 0.03 - bl * (mid - lo), mid - 0.03, o + 0.01);
  g.use(SASH).sash(s0, s1, y0, y1, t, f, o, ao);
  g.use(SASH_IN).sash(a, c, mid - 0.03, hi, w, up, up - 0.025, ao, ALL, 0.065);
  g.use(SASH_LOW);
  g.sash(a, c, lo, mid - 0.03, w, dn, o, 0.85, L | R | B, 0.075);
  g.mould(a, c, [[dn, mid - 0.075, 0, 0.95], [dn, mid - 0.05, 0, 0.8], [up, mid - 0.03, -0.3, 0.7]], false);
  if (!g.close) return;
  g.use(STEEL, 0.7).front((s0 + s1) / 2 - 0.03, (s0 + s1) / 2 + 0.03, mid - 0.012, mid + 0.012, up + 0.006, ao);
}

function door(g: Pen, s0: number, s1: number, k: number) {
  const o = -DEPTH, top = FLOOR + DOOR_H, f = o + 0.06, j = 0.045, st = 0.085, ao = 0.85;
  g.use(BRONZE).frame(s0, s1, FLOOR, top, j, f + 0.025, o, ao, L | R | T, 0);
  const a = s0 + j, c = s1 - j, head = top - j;
  g.use(BRONZE_IN).frame(a, c, FLOOR + 0.012, head, st, f, o, ao, ALL, 0.2);
  g.use(STEEL).run(s0, s1, [[o, FLOOR], [o + 0.14, FLOOR], [o + 0.1, FLOOR + 0.014], [o, FLOOR + 0.014]], false, 0.9);
  const h = k > 0 ? a + 0.045 : c - 0.045, hinge = k > 0 ? c : a, y0 = FLOOR + 0.86, y1 = FLOOR + 1.24;
  g.use(STEEL);
  if (!g.close) { g.block(h - 0.016, h + 0.016, y0, y1, f, f + 0.07, 0, ao); return; }
  g.tube([[h, y0, f], [h, y0, f + 0.04], [h + k * 0.03, y0, f + 0.07], [h + k * 0.03, y1, f + 0.07], [h, y1, f + 0.04], [h, y1, f]], 0.015, 6, false, ao);
  g.disc(h, FLOOR + 0.76, f, f + 0.012, 0.018, 10, ao);
  g.use(GASKET).front(h - 0.003, h + 0.003, FLOOR + 0.75, FLOOR + 0.77, f + 0.016);
  g.frame(a + st, c - st, FLOOR + 0.212, head - st, 0.01, o + 0.025, o, ao, ALL, 0.01, false);
  g.use(BRONZE);
  for (const y of [0.3, 1.1, 1.85]) g.cyl(hinge, f + 0.012, FLOOR + y, FLOOR + y + 0.11, 0.012, 6, 0.012, false);
  g.use(BRONZE_IN).front(a + st, c - st, FLOOR + 0.98, FLOOR + 1.02, o + 0.008, ao);
}

function notice(g: Pen, s: number, y: number, o: number, ink: number, head: Lettering, seed: number, w = 0.216, h = 0.28) {
  const x0 = s - w / 2, x1 = s + w / 2;
  g.use(PAPER).tone(x0, x1, y, y + h, o, 0.9, 1, 0.9);
  if (!g.close) return;
  const f = o + 0.006, m = 0.024, a = x0 + m, b = x1 - m;
  g.use(sf(ink)).text(head, s, y + h - 0.04, f, w * 0.5);
  g.front(a, b, y + h - 0.068, y + h - 0.063, f);
  g.use(sf(0x9a9b9c));
  let v = y + h - 0.088;
  for (let i = 0; v > y + 0.03; i++) {
    const last = i % 5 === 4;
    g.front(a, last ? a + (b - a) * (0.35 + 0.4 * hash(i, seed)) : b, v - 0.006, v, f);
    v -= last ? 0.026 : 0.016;
  }
  g.use(sf(0xcfcabd));
  for (const [x, k] of [[x0, 1], [x1, -1]]) g.quad([x - k * 0.012, y + h - 0.012, f, x, y + h - 0.024, f, x + k * 0.024, y + h, f, x + k * 0.012, y + h + 0.012, f], 0, 0, 1);
}

export function entry(g: Pen, wall: Surf, c: number) {
  const s0 = c - ENTRY_HALF, s1 = c + ENTRY_HALF, o = -DEPTH, top = FLOOR + DOOR_H, q = o + PIER_OUT, e = ARRIS;
  g.wall(wall);
  const n = 1;
  const arc = (i: number): [number, number, number] => { const t = (i / n) * Math.PI / 2; return [e * (1 - Math.sin(t)), -e * (1 - Math.cos(t)), Math.cos(t)]; };
  const steps = Array.from({ length: n + 1 }, (_, i) => arc(i).concat((e * i) / n));
  for (const [s, k] of [[s0, 1], [s1, -1]]) g.sheetOf(steps.map(([d, z, f, u]) => {
    const x = s - k * d, gs = k * Math.sqrt(1 - f * f);
    return [[x, -0.5, z, gs, 0, f, 1, x + k * u, -0.5], [x, MOUTH + d, z, gs, 0, f, 1, x + k * u, MOUTH + d]];
  }), [k, 0, 1]);
  g.sheetOf(steps.map(([d, z, f, u]) => {
    const gy = -Math.sqrt(1 - f * f);
    return [[s0 - d, MOUTH + d, z, 0, gy, f, 1, s0 - d, MOUTH + d - u], [s1 + d, MOUTH + d, z, 0, gy, f, 1, s1 + d, MOUTH + d - u]];
  }), [0, -1, 1]);
  const rows: [number, number][] = [[-0.3, 0.94], [0.5, 1], [top - 0.5, 1], [MOUTH, 0.92]];
  const cols: [number, number][] = g.hi ? [[-e, 1], [-0.35, 0.92], [o, 0.74]] : [[-e, 1], [o, 0.78]];
  for (const [s, k] of [[s0, 1], [s1, -1]]) g.sheetOf(cols.map(([z, a]) => rows.map(([y, b]) => [s, y, z, k, 0, 0, a * b, s - k * z, y])), [k, 0, 0], 0.85);
  const ceil = top + 0.02, fa = -0.26, fb = -0.34, step = ceil + 0.07;
  g.flat(s0, s1, MOUTH, -e, fa, -1, 0.85, 0.7);
  if (g.hi) {
    g.flat(s0, s1, ceil, fb, o, -1, 0.8, 0.65);
    g.mould(s0, s1, [[fb, ceil, -0.7, 0.82], [fb + 0.015, ceil + 0.015, -0.2, 0.95], [fb + 0.015, step, 0, 0.9], [fa - 0.015, step + 0.01, -0.6, 0.82], [fa, step + 0.025, -0.1, 0.97], [fa, MOUTH, 0, 0.9]], false);
  } else {
    g.front(s0, s1, ceil, MOUTH, fa, 0.8); g.flat(s0, s1, ceil, fa, o, -1, 0.7);
  }
  g.wall(wall);
  g.front(s0, s1, top - 0.02, ceil, o, 0.6);
  g.front(s0, s1, -0.5, FLOOR, o, 0.6);
  g.block(c - PIER_HALF, c + PIER_HALF, FLOOR, ceil, o, q, 0.015, 0.8, L | R, 0.7);
  g.use(SLAB).flat(s0 - e, s1 + e, FLOOR, 0, o, 1, 1, 0.55);
  g.front(s0 - e, s1 + e, -0.3, FLOOR, 0);
  g.glass(s0, s1, FLOOR, top, o);
  if (!g.hi) return;
  door(g, s0, c - PIER_HALF, -1);
  door(g, c + PIER_HALF, s1, 1);
  for (const d of [-0.8, 0, 0.8]) {
    const z = -0.62;
    g.use(sf(0xf2efe8)).lathe(c + d, z, [[0.075, ceil - 0.012], [0.105, ceil - 0.004], [0.105, ceil]], 10);
    g.use(LAMP).lathe(c + d, z, [[0, ceil - 0.035], [0.06, ceil - 0.024], [0.078, ceil - 0.008]], 10);
  }
  const y = FLOOR + 1.72, pw = 0.25, ph = 0.15, pf = q + 0.016;
  g.use(sf(0xb9b8b2, SURF.metal)).block(c - pw, c + pw, y - ph, y + ph, q, pf, 0, 0.9);
  g.use(sf(0x232428)).front(c - pw + 0.014, c + pw - 0.014, y - ph + 0.014, y + ph - 0.014, pf + 0.008, 0.9);
  if (g.close) {
    g.use(sf(0xe4e2dc)).text('number', c, y + 0.052, pf + 0.016, 0.22);
    g.text('street', c, y - 0.072, pf + 0.016, 0.4);
  }
  const l = (s0 + c - PIER_HALF) / 2, r = (s1 + c + PIER_HALF) / 2, v = o + 0.03;
  if (g.close) for (const m of [l, r]) decal(g, m, FLOOR + 1.72, v, 0.78, 'both');
  notice(g, l + 0.04, FLOOR + 1.08, v, 0x2c4a6e, 'office', 1);
  notice(g, r + 0.04, FLOOR + 1.08, v, 0x2c4a6e, 'office', 2);
  notice(g, l - 0.2, FLOOR + 0.7, v, 0xa8841c, 'notice2', 3, 0.19, 0.23);
}

export function awning(g: Pen, s0: number, s1: number, named: boolean) {
  const rise = AWN_HI - AWN_LO, run = Math.hypot(AWN_OUT, rise), ny = AWN_OUT / run, no = rise / run;
  const W = s1 - s0, n = Math.max(2, Math.round(W / 0.95)), mid = (s0 + s1) / 2;
  const put = (s: number, t: number, d = 0): P3 => [s, AWN_LO + rise * t + ny * d, AWN_OUT * (1 - t) + no * d];
  const slope = (a: number, b: number, t0: number, t1: number, d: number, k = 1) => g.q(put(a, t0, d), put(b, t0, d), put(b, t1, d), put(a, t1, d), [0, ny * k, no * k]);
  g.satin(CLOTH);
  if (g.hi) {
    const cols = g.close ? n * 2 : n, rows = g.close ? 4 : 1, i0 = g.m.nv;
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      const u = i / cols, t = j / rows, s = s0 + W * u;
      const band = Math.exp(-(((t - 0.62 - 0.18 * (u - 0.5)) / 0.3) ** 2));
      const drift = noise(s * 0.8, t * 1.5 + 4);
      g.m.col = mixc(CLOTH, SHEEN, 0.03 + 0.16 * band * (0.55 + 0.6 * drift) + 0.04 * t);
      const [x, y, o] = put(s, t), lean = (u - 0.5) * 0.12;
      g.v(x, y, o, lean, ny + (t - 0.5) * 0.08, no, 1, s * 0.15, t * 0.1);
    }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const a = i0 + i * (rows + 1) + j; g.m.q(a, a + rows + 1, a + rows + 2, a + 1); }
    g.satin(shade(CLOTH, 0.92));
  } else slope(s0, s1, 0, 1, 0);
  g.face([[s0, AWN_LO, 0], [s0, AWN_LO, AWN_OUT], [s0, AWN_HI, 0]], [-1, 0, 0]);
  g.face([[s1, AWN_LO, 0], [s1, AWN_LO, AWN_OUT], [s1, AWN_HI, 0]], [1, 0, 0]);
  if (g.k.lod > 1) return;
  const i = 0.012, back = (s: number, t: number, k: number) => [...put(s, t, -i), 0, -0.25, 0.97, k];
  g.use(sf(LINING));
  g.skin([back(s0 + i, 0.01, 1), back(s1 - i, 0.01, 1), back(s1 - i, 0.99, 0.82), back(s0 + i, 0.99, 0.82)], [0, -ny, -no]);
  for (const [s, k] of [[s0 + i, 1], [s1 - i, -1]]) g.face([[s, AWN_LO, 0], [s, AWN_LO, AWN_OUT - 0.02], [s, AWN_HI - 0.02, 0]], [k, 0, 0], 0.9);
  if (named) {
    const d = g.hi ? 0.008 : 0.025;
    g.use(INK).mark(g.close ? 'mark' : g.hi ? 'midMark' : 'farMark', mid, 2.2, (v) => { const q = put(0, 0.5 + v / run, d); return [q[1], q[2]]; }, ny, no);
  }
  if (!g.hi) return;
  g.satin(shade(CLOTH, 0.85));
  g.tone(s0, s1, AWN_LO - 0.03, AWN_LO, AWN_OUT, 0.85, 1);
  g.flat(s0, s1, AWN_LO - 0.03, AWN_OUT - 0.035, AWN_OUT, -1, 0.7);
  g.quad([s0, AWN_LO - 0.03, AWN_OUT - 0.035, s1, AWN_LO - 0.03, AWN_OUT - 0.035, s1, AWN_LO + 0.01, AWN_OUT - 0.035, s0, AWN_LO + 0.01, AWN_OUT - 0.035], 0, 0, -1, 0.7);
  for (const [s, k] of [[s0, -1], [s1, 1]]) {
    g.side(s, AWN_LO - 0.03, AWN_LO, 0, AWN_OUT, k);
    g.side(s - k * i, AWN_LO - 0.03, AWN_LO, 0, AWN_OUT, -k, 0.7);
  }
  g.use(TUBE);
  const r = 0.014, fy = AWN_LO - 0.012, fo = AWN_OUT - 0.05;
  g.bar([s0 + i, fy, fo], [s1 - i, fy, fo], r * 2, r * 2);
  for (let j = 0; j <= n; j++) {
    const s = s0 + 0.035 + ((W - 0.07) * j) / n;
    if (j === 0 || j === n || g.close) g.bar([s, fy, 0], [s, fy, fo], r * 2, r * 2);
    if (g.close && j > 0 && j < n) g.bar(put(s, 0.06, -0.03), put(s, 0.95, -0.03), r * 2, r * 2);
    if (g.close) g.block(s - 0.035, s + 0.035, fy - 0.05, fy + 0.05, 0, 0.012, 0, 0.9, 0);
  }
  if (g.close) {
    g.bar([s0 + 0.035, fy, 0.03], [s1 - 0.035, fy, 0.03], r * 2, r * 2);
    if (!named) { g.satin(mixc(CLOTH, SHEEN, 0.13)); for (let j = 1; j < n; j++) { const s = s0 + (W * j) / n; slope(s - 0.012, s + 0.012, 0, 1, 0.004); } }
  }
  g.use(sf(0xc3cadb));
  for (const [s, k] of [[s0, -1], [s1, 1]]) {
    const w = 0.018, d = 0.006;
    g.q(put(s + k * d, 0, d), put(s - k * w, 0, d), put(s - k * w, 1, d), put(s + k * d, 1, d), [0, ny, no]);
    const x = s + k * d;
    g.q([x, AWN_LO, AWN_OUT + d], [x, AWN_HI + d, 0], [x, AWN_HI - w * 1.4, 0], [x, AWN_LO, AWN_OUT - w * 1.4], [k, 0, 0]);
  }
}

export function courses(g: Pen, wall: Surf, c0: number, c1: number, lo: number, hi: number) {
  const d = COURSE_OUT, e = 0.18, H = COURSE;
  g.wall(wall, 1.03);
  for (const y of [lo - H, hi]) g.band(c0 - e, c1 + e, y, y + H, d);
  for (const [a, b] of [[c0 - e, c0], [c1, c1 + e]]) {
    g.front(a, b, lo, hi, d);
    g.side(a, lo, hi, d, 0, -1, 0.95, 0.85); g.side(b, lo, hi, d, 0, 1, 0.95, 0.85);
  }
}

export function plate(g: Pen, x: number) {
  const x0 = x - 0.15, x1 = x + 0.15, y0 = 1.475, y1 = 1.925, f = 0.012, blue = sf(0x1d3f8f), white = sf(0xf2f1ec);
  g.use(white).block(x0, x1, y0, y1, 0, f, 0);
  g.use(blue);
  g.front(x0, x1, y1 - 0.117, y1, f + 0.006); g.front(x0, x1, y0, y0 + 0.054, f + 0.006);
  if (!g.close) return;
  g.text('tow', x, 1.73, f + 0.006, 0.21);
  g.text('zone', x, 1.61, f + 0.006, 0.23);
  g.use(white).text('notice', x, y1 - 0.058, f + 0.012, 0.25);
}

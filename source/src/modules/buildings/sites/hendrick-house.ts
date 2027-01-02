
import { material, mixc, shade } from './_api.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { draw as drawSign, letters, set as setType, type LetterOpts } from '../realism/mf-craft-signs-draw.ts';
import { glyphOf, type Glyph, type Placed } from '../realism/mf-craft-signs-type.ts';
import { ALL, B, DARK, L, P, R, SIDES, SIDES_TOP, STEEL, SURF, T, TRIM, edgeAB, exposed, hash, laid, leaves, louvre, paint, pt2, reader, roofFan, roofUnit, wallPack, type Door, type Edge, type Lay, type P2, type P3, type Pen, type Side, type Skin, type Surf, type Win } from './_hendrick-house-kit.ts';

const F = 3.3, Y0 = 4.7, ROWS = 5, WH = 1.85, UNDER = 1.37, PIER = 0.45, TOP = Y0 + ROWS * F + 0.1;
const TF = 3.0, TY = 4.9, TROWS = 9, TTOP = TY + TROWS * TF, GS = 0.8, GH = 1.92;
const BLACK = 0x2c2e31, BUFF = 0xd8ccb0, WASHED = 0x8c7f6a, BRONZE = 0x26211e;
const FRAME = paint(BLACK, SURF.metal), PANEL = paint(BRONZE, SURF.metal), LIP = paint(0x3a332e, SURF.metal), WHITE = paint(0xe0ddd5, SURF.concrete_precast), CAPSTONE = paint(0xd6d0c2);
const BRONZE_FRAME = paint(0x1f1b19, SURF.metal);
let PRECAST = paint(BUFF), PLINTH = paint(0xa8a092);
const CANOPY = paint(0x2b2826, SURF.metal), SOFFIT = paint(0xdcd7cc), ROSE = paint(0xa84850), ROOF = paint(0x5a5a5e, SURF.membrane);
const LENS = paint(0xf4f1ea, SURF.lamp), KERB = paint(0xbdb8ae), BLIND = paint(0x8a877f);
const LOOK: Partial<Win> = { cols: 1, rows: 1, frame: BLACK, frameW: 0.07, recess: 0.2, trimBits: TRIM.spandrel, accent: BUFF, trim: BUFF, lit: 0.55 };
const LOBBY: Partial<Win> = { cols: 3, rows: 1, frame: BLACK, frameW: 0.07, recess: 0.2, lit: 0.85 };
const SLOT: Partial<Win> = { cols: 1, rows: 1, frame: BLACK, frameW: 0.05, recess: 0.2, trimBits: TRIM.spandrel, accent: 0x3a3c3e, lit: 0.4 };
const BAY: Partial<Win> = { cols: 2, rows: 1, frame: 0x1f1b19, frameW: 0.07, recess: 0.08, trimBits: TRIM.spandrel, accent: BRONZE, trim: BRONZE, glass: 0x2c333a, lit: 0.55 };

interface Ctx { f: Lay; brick: Surf }
type Dir = 'N' | 'E' | 'S' | 'W';

function coping(C: Ctx, W: Side) {
  const y = W.top + 0.5, runs = exposed(C.f, W, W.top);
  C.f.on(W.i, W.e, (g) => {
    g.use(WHITE);
    for (const r of runs) g.course(r.s0, r.s1, g.lod > 1 ? [[0.06, y - 0.2], [0.06, y + 0.04]] : !g.hi ? [[0.05, y - 0.16], [0.05, y + 0.05], [-0.34, y + 0.05]] : [[0, y - 0.16], [0.05, y - 0.16], [0.05, y + 0.05], [-0.34, y + 0.05], [-0.34, y - 0.1]], r.c0, r.c1);
  });
}


function cloud(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

function tinted(g: Pen, a: number, b: number, lo: number, hi: number, o: number, nx: number, ny: number, clean: number, dirt: number, at: (u: number, v: number) => number) {
  const s0 = g.m.nv;
  for (let x = 0; x <= nx; x++) for (let y = 0; y <= ny; y++) {
    g.m.col = mixc(clean, dirt, clamp01(at(x / nx, y / ny)));
    g.v(a + ((b - a) * x) / nx, lo + ((hi - lo) * y) / ny, o, 0, 0, 1);
  }
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) { const q = s0 + x * (ny + 1) + y; g.m.q(q, q + ny + 1, q + ny + 2, q + 1); }
}

function patch(g: Pen, cx: number, cy: number, rx: number, ry: number, box: [number, number, number, number], o: number, seed: number, core: number, rim: number, n: number) {
  const s0 = g.m.nv, put = (x: number, y: number, c: number) => { g.m.col = c; return g.v(Math.min(box[1], Math.max(box[0], x)), Math.min(box[3], Math.max(box[2], y)), o, 0, 0, 1); };
  put(cx, cy, core);
  for (let i = 0; i < n; i++) {
    const an = ((i + 0.5 * hash(seed, i)) / n) * 6.2832, k = 0.65 + 0.6 * hash(seed + 3, i * 1.3), dx = Math.cos(an) * rx * k, dy = Math.sin(an) * ry * k;
    const trail = dy < 0 ? 1.5 : 0.8;
    put(cx + dx * 0.72, cy + dy * trail * 0.72, mixc(core, rim, 0.15 + 0.3 * hash(seed, i + 9)));
    put(cx + dx, cy + dy * trail, rim);
  }
  for (let i = 0; i < n; i++) {
    const p = s0 + 1 + 2 * i, q = s0 + 1 + 2 * ((i + 1) % n);
    g.m.tri(s0, p, q); g.m.q(p, p + 1, q + 1, q);
  }
}

function precast(g: Pen, u: number, v: number, lo: number, hi: number, o: number, seed: number, parts = 2, rich = true) {
  const pw = (v - u) / parts, h = hi - lo;
  const age = clamp01((lo - Y0 - 1) / 9), depth = age * (0.55 + 0.6 * hash(seed + 3.1, lo * 1.7));
  g.use(PRECAST);
  for (let i = 0; i < parts; i++) {
    const a = u + i * pw, b = a + pw, q = hash(seed + i * 4.1, lo * 1.1), own = clamp01(depth * (0.4 + 1.1 * q));
    const clean = shade(PRECAST.c, 0.97 + 0.06 * hash(seed + i, lo + 0.5)), X = a + seed * 3;
    const base = mixc(clean, WASHED, 0.3 * own);
    if (own > 0.15 && h > 0.6 && (g.close || rich)) {
      const nx = g.close ? 3 : 1, ny = g.close ? 3 : 1;
      tinted(g, a, b, lo, hi, o, nx, ny, clean, WASHED, (s, t) => {
        const n = cloud((X + s * pw) * 2.2, lo * 0.7 + t * 2.2);
        return own * (0.1 + 0.5 * clamp01((n - 0.35) * 2.5)) + 0.12 * own * t;
      });
      const count = g.close ? (own > 0.5 ? 3 : 2) : own > 0.55 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const r1 = hash(X + k * 2.9, lo), r2 = hash(lo + k * 1.7, X), r3 = hash(X * 0.7 + k, lo + 5);
        const rx = pw * (0.22 + 0.25 * r3), ry = h * (0.18 + 0.2 * r1);
        patch(g, a + pw * (0.15 + 0.7 * r1), lo + h * (0.45 + 0.5 * r2), rx, ry, [a + 0.01, b - 0.01, lo + 0.01, hi - 0.01], o + 0.008 + 0.004 * k, X + k * 7 + lo,
          mixc(clean, WASHED, 0.45 + 0.5 * own), mixc(clean, WASHED, 0.3 * own), g.close ? 8 : 5);
      }
    } else g.paint(base, PRECAST.s).front(a, b, lo, hi, o, 1, 1 - 0.3 * own);
    if (i && (g.close || rich)) g.use(PRECAST, 0.8).front(a - 0.01, a + 0.01, lo, hi, o + 0.022);
  }
}

const SPLIT = [0, 0.25, 0.75, 1];

function sashes(g: Pen, u: number, w: number, y: number, z: number, seed: number, full: boolean) {
  const l = u + w * SPLIT[1], r = u + w * SPLIT[2];
  g.use(FRAME);
  if (!full || !g.close) { g.front(l - 0.045, l + 0.045, y, y + WH, z + 0.05); g.front(r - 0.045, r + 0.045, y, y + WH, z + 0.05); }
  else for (const x of [l, r]) g.post(x, 0.09, y + 0.05, y + WH - 0.05, z + 0.08, z, 1, false);
  const q = hash(seed + 9.1, y * 2.7);
  if (!full || q > (g.close ? 0.25 : 0.15)) return;
  for (let i = 0; i < 3; i++) {
    const k = hash(seed + i * 2.3, y), drop = 0.3 + 1.0 * (q < 0.15 ? q * 5 : k);
    g.use(BLIND, 0.85 + 0.2 * k).front(u + w * SPLIT[i] + 0.05, u + w * SPLIT[i + 1] - 0.05, y + WH - 0.06 - drop, y + WH - 0.06, z + 0.012, 0.92, 0.7);
  }
}

interface Bays { skip?: [number, number];   stop?: number; fine?: boolean; rich?: boolean;   solid?: [number, number][] }

function bays(C: Ctx, W: Side, t0: number, t1: number, n: number, ground: number, opt: Bays = {}) {
  const { f } = C, [a, b] = W.span(t0, t1), p = (b - a) / n, half = 0.22, w = p - 2 * half, fine = opt.fine ?? true;
  f.grid(W, a, Y0, n, ROWS - 1, { w, h: WH, pitch: p, floorH: F, sill: UNDER, look: LOOK });
  f.grid(W, a, Y0 + (ROWS - 1) * F, n, 1, { w, h: WH, pitch: p, floorH: TOP - Y0 - (ROWS - 1) * F, sill: UNDER, look: LOOK });
  const gh = Y0 - ground, cut = opt.skip ? W.span(opt.skip[0], opt.skip[1]) : null;
  const open = Array.from({ length: n }, (_, k) => !cut || a + (k + 1) * p < cut[0] + 0.3 || a + k * p > cut[1] - 0.3);
  const fills = (opt.solid ?? []).map(([q, r]) => W.span(q, r));
  const filled = open.map((o, k) => { const c = a + (k + 0.5) * p; return o && fills.some(([q, r]) => c > q && c < r); });
  const glazed = (k: number) => open[k] && !filled[k];
  for (let k = 0; k < n;) {
    if (filled[k]) f.coat(W, a + k * p, a + (k + 1) * p, ground - 0.1, Y0, PRECAST);
    if (!glazed(k)) { k++; continue; }
    let j = k; while (j < n && glazed(j)) j++;
    f.grid(W, a + k * p, ground - 0.1, j - k, 1, { w, h: gh, pitch: p, floorH: gh + 0.1, sill: 0.1, look: LOBBY });
    k = j;
  }
  const feet = open.map((_, k) => f.ground(W.e, a + (k + 0.5) * p, 0.3));
  const cap = W.top + 0.55, seed = W.e.a[0] * 0.37 + W.e.a[1] * 0.11;
  f.on(W.i, W.e, (g) => {
    g.use(C.brick);
    for (let k = 0; k <= n; k++) {
      const x = a + k * p, l = Math.max(0, x - half), r = Math.min(W.e.len, x + half);
      const foot = (k > 0 && open[k - 1]) || (k < n && open[k]) ? -2.5 : opt.stop ?? Y0;
      if (g.col) { if (foot < 0) g.solid(l, r, foot, Y0, 0, PIER); continue; }
      if (g.lod > 1) { g.front(l, r, foot, TOP, PIER); continue; }
      g.block(l, r, foot, TOP, 0, PIER, 0.015, 1, SIDES | (foot > 0 ? B : 0), 0.6);
    }
    if (g.col) return;
    const l = Math.max(0, a - half), r = Math.min(W.e.len, b + half);
    g.block(l, r, TOP, cap - 0.16, 0, PIER, 0.02, 1, SIDES | B, 0.6);
    if (g.lod > 1) { g.use(WHITE).front(l, r, cap - 0.2, cap, PIER + 0.05); return; }
    g.use(WHITE).block(l - (l > 0 ? 0.05 : 0), r + (r < W.e.len ? 0.05 : 0), cap - 0.16, cap, 0, PIER + 0.05, 0.01);
    if (!g.hi) return;
    const z = g.carved ? -0.2 : 0, ch = g.carved ? -0.03 : 0.03, rich = opt.rich ?? fine;
    for (let k = 0; k < n; k++) {
      const c = a + (k + 0.5) * p, u = c - w / 2, v = c + w / 2;
      if (open[k]) {
        const y0 = Math.min(feet[k], ground - 0.2) - 0.3, y1 = ground - 0.1, parts = fine ? 3 : 2, pw = w / parts;
        for (let i = 0; i < parts; i++) {
          const q = hash(seed + k * 3 + i, 1.3), m = u + i * pw;
          g.use(PLINTH, 0.94 + 0.1 * q);
          if (g.close) {
            const c0 = g.m.col;
            tinted(g, m, m + pw, y0, y1, 0.08, 3, 2, c0, shade(c0, 0.7), (s, t) => (1 - t) * (0.5 + 0.7 * cloud((m + s * pw + seed * 3) * 1.8, t * 1.5 + k)));
          } else g.front(m, m + pw, y0, y1, 0.08, 0.3 + 0.4 * q, 0.8 + 0.2 * hash(q, 2));
          if (i) g.use(PLINTH, 0.65).front(m - 0.01, m + 0.01, y0, y1, 0.088);
        }
        g.use(PLINTH, 1.08).run(u, v, [[0.08, ground - 0.1], [0.12, ground - 0.1], [0.12, ground - 0.01], [filled[k] ? 0 : z, ground + 0.02]], false);
        if (filled[k]) {
          const cutY = ground + gh * 0.62;
          precast(g, u, v, ground, cutY, 0.02, seed + k * 5);
          precast(g, u, v, cutY, Y0, 0.02, seed + k * 5 + 1);
        }
      }
      const head = Y0 + (ROWS - 1) * F + UNDER + WH;
      for (let j = 0; j < ROWS; j++) {
        const y = Y0 + j * F + UNDER, lo = j ? y - (F - WH) : Y0;
        precast(g, u, v, lo, y, ch, seed + k, fine || (rich && g.close) ? 3 : rich && j > 1 ? 2 : 1, rich);
        if (g.carved) {
          g.use(FRAME);
          g.front(u, v, y - 0.07, y + 0.09, ch + 0.03);
          if (fine || g.close) g.lid(u, v, y + 0.09, z, ch + 0.03);
          if (g.close) g.lid(u, v, y - 0.07, ch, ch + 0.03, -1, 0.8);
          if (j && (fine || g.close)) g.lid(u, v, lo - 0.03, z, ch, -1, 0.8);
        } else if (fine || g.close) g.use(FRAME).front(u, v, y - 0.07, y + 0.06, ch + 0.03);
        sashes(g, u, w, y, z, seed + k, g.carved && (fine || g.close));
      }
      g.use(PRECAST, 0.96).front(u, v, head, TOP + 0.02, ch);
      if (g.carved && (fine || g.close)) g.use(FRAME).lid(u, v, head - 0.03, z, ch, -1, 0.8);
    }
  }, true);
}

function endWall(C: Ctx, W: Side, t: number, y0: number, rows: number, proud: [number, number][], d = 0.6) {
  const { f } = C, c = W.s(t), w = 0.6, top = y0 + rows * F;
  f.grid(W, c - 0.5, y0, 1, rows, { w, h: F - 0.5, pitch: 1.0, floorH: F, sill: 0.25, look: SLOT });
  const spans = proud.map(([p, q]) => W.span(p, q)), cap = W.top + 0.55;
  f.on(W.i, W.e, (g) => {
    for (const [a, b] of spans) {
      g.use(C.brick).mass(a, b, -2.5, g.lod > 1 ? cap : cap - 0.16, 0, d, SIDES);
      if (!g.col && g.lod < 2) g.use(WHITE).block(a - 0.05, b + 0.05, cap - 0.16, cap + 0.01, 0, d + 0.05, 0.01);
    }
    if (g.col || g.lod > 1) return;
    g.use(C.brick, 0.85).block(c - 0.5, c + 0.5, top, cap - 0.16, 0, 0.05, 0, 1, B);
    if (g.hi) { g.use(WHITE, 0.8); for (let k = 1; k < rows; k++) g.box(c - w / 2, c + w / 2, y0 + k * F - 0.2, y0 + k * F + 0.2, g.carved ? -0.2 : 0, g.carved ? -0.12 : 0.03, 0, 0); }
  }, true);
  f.on(W.i, W.e, (g) => { if (g.lod < 2) g.use(WHITE).block(c - 0.6, c + 0.6, top - 0.05, top + 0.2, 0, 0.1, 0.01); });
}


function bayFace(g: Pen, e: Edge, G: Skin, n: number, y0: number, rows: number, seed: number) {
  g.to(e).skin(0, y0, 0, G, n, rows, seed);
  if (!g.hi) return;
  const p = G.pitch, w = G.w;
  for (let k = 0; k < rows; k++) {
    const y = y0 + k * TF, lo = y + GS, hi = lo + GH;
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * p, u = c - w / 2, v = c + w / 2;
      g.use(BRONZE_FRAME);
      g.frame(u - 0.04, v + 0.04, lo - 0.04, hi + 0.04, 0.09, 0.07, 0, 1, ALL, 0.09, g.close);
      if (w > 1.5) { if (g.close) g.post(c, 0.08, lo, hi, 0.06, 0); else g.front(c - 0.04, c + 0.04, lo, hi, 0.06); }
      if (g.close) {
        g.use(BRONZE_FRAME).front(u, v, lo + 0.425, lo + 0.475, 0.05);
        const q = hash(seed + i * 3.3, k * 1.9);
        if (q < 0.3) g.use(BLIND, 0.85).front(u + 0.06, v - 0.06, hi - 0.4 - 3 * q, hi - 0.06, 0.012, 0.9, 0.75);
      }
    }
  }
  g.use(BRONZE_FRAME);
  for (let i = 1; i < n; i++) g.post(i * p, 0.22, y0, y0 + rows * TF, 0.1, 0, 1, false);
}

function glassBay(C: Ctx, W: Side, a: number, b: number, n: number, d: number, first: number, seed: number, openL = true, openR = true) {
  const { f } = C, e = W.e, p = (b - a) / n, y0 = TY + first * TF, rows = TROWS - first;
  const G = f.glazing({ w: p - 0.3, h: GH, pitch: p, floorH: TF, sill: GS, look: { ...BAY, cols: p > 1.8 ? 2 : 1 } }, PANEL);
  const H = f.glazing({ w: d - 0.3, h: GH, pitch: d, floorH: TF, sill: GS, look: { ...BAY, cols: 1 } }, PANEL);
  const front = edgeAB(pt2(e, a, d), pt2(e, b, d)), left = edgeAB(pt2(e, a, 0), pt2(e, a, d)), right = edgeAB(pt2(e, b, d), pt2(e, b, 0));
  f.on(W.i, e, (g) => {
    bayFace(g, front, G, n, y0, rows, seed);
    if (openL) bayFace(g, left, H, 1, y0, rows, seed + 3);
    if (openR) bayFace(g, right, H, 1, y0, rows, seed + 7);
    g.to(e);
    const l = openL ? a - 0.08 : a, r = openR ? b + 0.08 : b;
    g.use(PANEL).block(l, r, TTOP, TTOP + 0.5, 0, d + 0.08, 0.01, 1, ALL);
    g.block(l, r, y0 - 0.35, y0 + 0.02, 0, d + 0.08, 0.01, 1, ALL);
    for (let k = 1; k <= rows; k++) {
      const y = y0 + k * TF, rose = k >= rows - 2, r0 = y - 0.22, r1 = y - 0.07;
      if (g.lod > 1) { if (rose) g.use(ROSE).front(l, r, r0 - 0.05, r1 + 0.03, d + 0.1); continue; }
      if (!g.hi) {
        if (k < rows) g.use(LIP).front(l, r, y - 0.05, y + 0.25, d + 0.08);
        if (rose) { g.use(ROSE).front(l, r, r0, r1, d + 0.11); if (openL) g.side(l - 0.02, r0, r1, 0, d + 0.11, -1); if (openR) g.side(r + 0.02, r0, r1, 0, d + 0.11, 1); }
        continue;
      }
      if (k < rows) g.use(LIP).block(l, r, y - 0.05, y + 0.25, 0, d + 0.08, 0.01, 1, g.close ? ALL : SIDES | B);
      if (rose) g.use(ROSE).block(l - (openL ? 0.03 : 0), r + (openR ? 0.03 : 0), r0, r1, 0, d + 0.11, 0, 1, SIDES | B | T);
    }
    if (g.lod > 1) return;
    g.use(BRONZE_FRAME);
    if (openL) g.cube(a - 0.06, a + 0.12, y0, TTOP, d - 0.12, d + 0.06, 0, SIDES);
    if (openR) g.cube(b - 0.12, b + 0.06, y0, TTOP, d - 0.12, d + 0.06, 0, SIDES);
    if (g.hi) g.use(ROOF).lid(a, b, TTOP + 0.51, 0, d);
  });
}

function gardenWall(C: Ctx, i: number, x0: number, z0: number, x1: number, z1: number, h: number) {
  const e = edgeAB([x0, z0], [x1, z1]), len = e.len;
  const y = Math.max(...[0, 0.25, 0.5, 0.75, 1].map((t) => C.f.ground(e, t * len, 0))) + h, foot = y - h - 1.5;
  C.f.on(i, e, (g) => {
    g.use(C.brick);
    if (g.lod > 1) { g.front(0, len, foot, y + 0.14, 0.18); g.back(0, len, foot, y + 0.14, -0.18); return; }
    g.free(0, len, foot, y, -0.18, 0.18, SIDES, 0);
    g.free(len - 0.6, len + 0.1, foot, y + 0.2, -0.32, 0.32, SIDES, 0);
    if (g.col) return;
    g.use(CAPSTONE).cube(-0.04, len - 0.6, y, y + 0.16, -0.24, 0.24, 0.015);
    g.cube(len - 0.66, len + 0.16, y + 0.2, y + 0.36, -0.38, 0.38, 0.015);
    if (g.close) {
      g.use(CAPSTONE, 0.75);
      for (let x = 1.5; x < len - 0.9; x += 1.5) { g.lid(x - 0.01, x + 0.01, y + 0.165, -0.24, 0.24); g.front(x - 0.01, x + 0.01, y, y + 0.16, 0.245); g.back(x - 0.01, x + 0.01, y, y + 0.16, -0.245); }
    }
  }, true);
}

function screen(C: Ctx, i: number, x0: number, z0: number, x1: number, z1: number, slot = 0, low = 4.0, high = 4.0) {
  const e = edgeAB([x0, z0], [x1, z1]), L = e.len, foot = Math.min(C.f.ground(e, 0, 0), C.f.ground(e, L, 0)) - 1;
  const runs: [number, number, number][] = slot ? [[0, slot - 0.22, low], [slot - 0.22, slot + 0.22, Math.min(low, high) - 1.6], [slot + 0.22, L, high]] : [[0, L, low]];
  C.f.on(i, e, (g) => {
    if (g.col) { g.solid(0, L, foot, Math.max(low, high), -0.2, 0.2); return; }
    for (const [a, b, y] of runs) {
      g.use(C.brick);
      if (g.lod > 1) { g.front(a, b, foot, y + 0.15, 0.2); g.back(a, b, foot, y + 0.15, -0.2); continue; }
      g.cube(a, b, foot, y, -0.2, 0.2, 0, SIDES);
      g.use(WHITE).cube(a - 0.03, b + 0.03, y, y + 0.16, -0.24, 0.24, 0.01);
    }
  }, true);
}

function tower(C: Ctx) {
  const { f } = C, ws = f.walls(1), top = ws[0].top, i0 = ws[0].i;
  const at = (d: Dir, t: number) => f.wall(1, d, t)!;
  ([[at('W', -377), 1.0, 1.0], [at('S', 593), 0.7, 1.0], [at('N', 593), 0.8, 0.8]] as [Side, number, number][]).forEach(([w, m, d], k) => {
    const mid = w.e.len / 2;
    glassBay(C, w, m, w.e.len - m, 2, d, 0, k * 4);
    f.one(w, mid, TTOP + 0.9, 0.45, top - TTOP - 1.3, { cols: 1, frame: BLACK, recess: 0.12 }, undefined, 0.2);
    f.on(w.i, w.e, (g) => { if (g.lod < 2) g.use(WHITE).frame(mid - 0.4, mid + 0.4, TTOP + 0.75, top - 0.25, 0.16, 0.03, 0, 1, ALL, 0.16, false); });
  });
  const se = at('E', -370), ne = at('E', -383);
  glassBay(C, se, ...se.span(-373, -371.3), 1, 1.1, 1, 2, true, false);
  glassBay(C, ne, ...ne.span(-382.5, -380.8), 1, 1.1, 1, 6, false, true);
  const E = at('E', -377), c = E.e.len / 2, s0 = 6.6, rows = 9, sh = (top - s0 - 0.1) / rows;
  f.grid(E, c - 0.5, s0, 1, rows, { w: 0.5, h: sh - 0.1, pitch: 1.0, floorH: sh, sill: 0.05, look: { ...SLOT, recess: 0.12 } });
  f.on(E.i, E.e, (g) => {
    g.use(WHITE);
    for (const d of [-1, 1]) g.box(c + d * 0.36 - 0.1, c + d * 0.36 + 0.1, s0, top + 0.3, 0, 0.04, 0, SIDES);
  });
  const pw = at('S', 586), pc = pw.s(585.8), py = TTOP - 3.6;
  f.on(pw.i, pw.e, (g) => {
    for (const d of [-0.62, 0.62]) {
      g.use(PANEL).box(pc + d - 0.58, pc + d + 0.58, py, py + 1.4, 0, 0.1, 0.01);
      if (g.lod < 2) g.use(FRAME).box(pc + d - 0.5, pc + d + 0.5, py - 0.5, py - 0.15, 0, 0.08, 0.01);
    }
  });
  for (const w of ws) {
    coping(C, w);
    const runs = exposed(f, w, top - 0.5);
    f.on(w.i, w.e, (g) => { if (g.lod < 2) for (const r of runs) g.use(WHITE).course(r.s0, r.s1, g.hi ? [[0, top - 0.1], [0.03, top - 0.1], [0.03, top + 0.4], [0, top + 0.4]] : [[0.03, top - 0.1], [0.03, top + 0.36]], r.c0, r.c1); });
  }
  const S = at('S', 593), Wf = at('W', -377);
  for (const [w, m] of [[S, 0.7], [Wf, 1.0]] as [Side, number][]) {
    const c = w.e.len / 2, gw = w.e.len - 2 * m - 0.4, y = Math.max(0.1, f.ground(w.e, c, 0.5) + 0.08), head = TY - 0.45;
    f.one(w, c, y, gw, head - y, { ...LOBBY, cols: 4 }, undefined, 0.05);
    f.on(w.i, w.e, (g) => {
      if (g.lod > 1) return;
      const z = g.carved ? -0.2 : 0;
      g.use(BRONZE_FRAME).rail(head - 0.8, 0.08, c - gw / 2, c + gw / 2, z + 0.07, z, 1, !g.close);
      if (g.hi) g.rail(y + 0.08, 0.16, c - gw / 2, c + gw / 2, z + 0.06, z, 1, !g.close);
    });
  }
  f.on(se.i, se.e, (g) => wallPack(g, se.s(-369.5), 3.6));
  f.world(i0, (g) => {
    g.use(C.brick).cube(589.8, 595.8, top - 0.1, top + 2.4, -379.8, -374, 0, SIDES);
    g.use(WHITE).cube(589.7, 595.9, top + 2.3, top + 2.5, -379.9, -373.9, 0.01);
    if (g.lod > 1) return;
    g.use(ROOF).lid(590, 595.6, top + 2.51, -379.6, -374.2);
    roofUnit(g, 585.6, -377, top, 2, 1.6, 1.2);
    if (g.hi) {
      g.use(STEEL).cyl(594.5, -378.5, top + 2.5, top + 7, 0.05, 6);
      g.cyl(591, -375.5, top + 2.5, top + 5.5, 0.04, 6);
      louvre(g, 591, 594.5, top + 0.8, top + 1.9, paint(0x8a8580, SURF.metal), -374);
    }
  });
  screen(C, i0, 584.2, -373, 584.2, -367.9, 1.0, 2.6, 3.6);
  screen(C, i0, 584.0, -367.9, 588.8, -367.9, 3.9, 3.6, 4.3);
  screen(C, i0, 584.2, -380.8, 584.2, -386.4, 1.0, 2.6, 3.6);
  screen(C, i0, 584.0, -386.4, 588.8, -386.4, 3.9, 3.6, 4.3);
  screen(C, i0, 596.8, -367.9, 601.6, -367.9, 0.9, 4.3, 3.6);
  screen(C, i0, 601.4, -367.9, 601.4, -371, 0, 3.6, 3.6);
  gardenWall(C, i0, 583, -355.6, 627.6, -355.6, 0.95);
  const gy = f.groundAt(577.5, -363);
  f.world(i0, (g) => {
    g.use(CANOPY);
    for (const z of [-365.2, -360.8]) g.free(577.35, 577.65, gy - 0.5, gy + 2.6, z - 0.15, z + 0.15, SIDES);
    if (g.col) return;
    g.cube(577.35, 577.65, gy + 2.6, gy + 3.0, -365.35, -360.65, 0.01);
    if (g.close) Signs.lettering(Signs.frame(g.k, edgeAB([577.35, -365.2], [577.35, -360.8])), 'CLEARANCE 8\'-6"', 2.2, gy + 2.8, { face: 'bold', style: 'flat', h: 0.17, color: 0xe6e2d8 });
  }, true);
}


function downlight(g: Pen, x: number, z: number, y: number, r = 0.13) {
  if (!g.close) { g.use(LENS).lathe(x, z, [[0, y - 0.01], [r, y - 0.01]], 6); return; }
  g.use(paint(0xe8e5de)).lathe(x, z, [[r, y - 0.012], [r + 0.035, y - 0.012], [r + 0.04, y]], 14);
  g.use(paint(0x6d6a64)).lathe(x, z, [[0, y - 0.006], [r, y - 0.006]], 14);
  g.use(LENS).lathe(x, z, [[0, y - 0.009], [r * 0.62, y - 0.009]], 14);
}

function slab(g: Pen, x0: number, x1: number, z0: number, z1: number, y: number, h = 0.75, tucked = false) {
  if (g.col) { g.solid(x0, x1, y, y + h, z0, z1); return; }
  g.use(CANOPY).cube(x0, x1, y, y + h, z0, z1, 0, SIDES);
  g.use(SOFFIT).lid(x0, x1, y, z0, z1, -1, 0.95);
  g.use(ROOF).lid(x0, x1, y + h, z0, z1);
  if (g.lod > 1) return;
  const west = (d: number) => (tucked ? x0 - 0.2 : x0 - d);
  g.use(CANOPY, 1.6).cube(west(0.08), x1 + 0.08, y + h - 0.14, y + h + 0.04, z0 - 0.08, z1 + 0.08, 0.01, ALL);
  g.use(ROOF).lid(x0 + 0.2, x1 - 0.2, y + h + 0.05, z0 + 0.2, z1 - 0.2);
  g.use(CANOPY, 1.4).cube(west(0.05), x1 + 0.05, y - 0.03, y + 0.1, z0 - 0.05, z1 + 0.05, 0, SIDES);
  if (!g.hi) return;
  if (!tucked) g.use(CANOPY, 1.5).cube(x0 - 0.04, x1 + 0.04, y + h - 0.26, y + h - 0.2, z0 - 0.04, z1 + 0.04, 0, SIDES | B);
  if (g.close) {
    g.use(CANOPY, 0.6);
    for (let x = x0 + 1.5; x < x1 - 0.5; x += 1.5) g.front(x - 0.01, x + 0.01, y + 0.1, y + h - 0.26, z1 + 0.004);
  }
  const nx = Math.max(1, Math.round((x1 - x0) / 3.6)), nz = Math.max(1, Math.round((z1 - z0) / 4));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) downlight(g, x0 + ((i + 0.5) * (x1 - x0)) / nx, z0 + ((j + 0.5) * (z1 - z0)) / nz, y);
}

function garden(g: Pen, y: number) {
  if (g.col || g.lod > 1) return;
  const edge = paint(0xb9b2a4, SURF.concrete);
  g.use(paint(0x3a3a3c, SURF.concrete)).lid(602.5, 621, y + 0.1, -379, -377.6);
  g.lid(611, 612.4, y + 0.1, -377.6, -372);
  const beds: [number, number, number, number][] = [[603, 610.6, -377.2, -372.4], [612.8, 620.6, -377.2, -372.4], [603, 610, -384.8, -379.4], [610.6, 616.5, -384.8, -379.4]];
  beds.forEach(([x0, x1, z0, z1], k) => {
    g.use(g.hi ? paint(0x6e6252, SURF.gravel) : paint(0x5f6a40, SURF.foliage), 0.9 + 0.1 * (k % 2)).cube(x0, x1, y, y + (g.hi ? 0.2 : 0.22), z0, z1, 0, SIDES_TOP);
    if (!g.hi) return;
    g.use(edge).cube(x0 - 0.1, x1 + 0.1, y, y + 0.26, z1, z1 + 0.1, 0, SIDES_TOP);
    g.cube(x0 - 0.1, x1 + 0.1, y, y + 0.26, z0 - 0.1, z0, 0, SIDES_TOP);
    for (const x of [x0 - 0.1, x1]) g.cube(x, x + 0.1, y, y + 0.26, z0, z1, 0, SIDES_TOP);
    for (const d of g.close ? [0.3, 0.72] : [0.5]) {
      const x = x0 + (x1 - x0) * d, z = (z0 + z1) / 2 + (d < 0.5 ? -1 : 1);
      g.use(WHITE).cube(x - 0.5, x + 0.5, y + 0.2, y + 0.6, z - 0.5, z + 0.5, 0, SIDES_TOP);
      g.use(paint(0xaab6bc, SURF.glass)).lathe(x, z, [[0.42, y + 0.6], [0.36, y + 0.8], [0.2, y + 0.92], [0, y + 0.95]], 10);
    }
  });
  roofUnit(g, 618.8, -382.5, y, 2.4, 1.8, 1.4);
  if (g.hi) for (const z of [-371.15, -385.85]) g.railing([[597.2, y + 0.5, z], [621.8, y + 0.5, z]], { kind: g.close ? 'picket' : 'bars', h: 0.8, pitch: 2.4 }, false);
}

function link(C: Ctx, o: Door | undefined) {
  const { f } = C, S = f.wall(0, 'S', 610)!, N = f.wall(0, 'N', 610)!, roof = S.top;
  if (o) o.ground = Math.min(o.ground, f.ground(S.e, o.s, 0.1) + f.m.base);
  const gr = o ? f.floor(o) : 1.1, ceil = gr + 3.7;
  const glazing = (W: Side, t0: number, t1: number, n: number, y: number, h: number) => {
    const [a, b] = W.span(t0, t1), p = (b - a) / n, w = p - 0.5;
    f.grid(W, a, y - 0.1, n, 1, { w, h, pitch: p, floorH: h + 0.2, sill: 0.1, look: LOBBY });
    f.on(W.i, W.e, (g) => {
      if (!g.hi) return;
      const z = g.carved ? -0.2 : 0;
      for (let k = 0; k < n; k++) {
        const c = a + (k + 0.5) * p;
        g.use(FRAME).rail(y + h - 0.6, 0.08, c - w / 2 + 0.05, c + w / 2 - 0.05, z + 0.07, z, 1, !g.close);
        g.use(KERB).box(c - w / 2 - 0.05, c + w / 2 + 0.05, y - 0.1, y, 0, 0.08, 0.01);
      }
    });
  };
  glazing(S, 601.8, 612.4, 3, gr + 0.5, 2.4);
  glazing(S, 618.6, 621.9, 1, gr + 0.5, 2.4);
  const [n0, n1] = N.span(598.5, 620.5), nb = 8, np = (n1 - n0) / nb, nw = np - 0.5, gy = 0.3, gh = 2.7;
  f.coat(N, n0, n1, 0, 4.7, PRECAST);
  f.grid(N, n0, gy - 0.1, nb, 1, { w: nw, h: gh, pitch: np, floorH: gh + 0.2, sill: 0.1, look: { ...LOBBY, cols: 2 }, wall: PANEL });
  f.on(N.i, N.e, (g) => {
    if (g.lod > 1) return;
    const hood = paint(0x2a2826, SURF.metal), top = gy + gh + 0.12, D = 1.3;
    g.use(PANEL).box(n0, n1, -2, gy - 0.1, 0, 0.1, 0, T);
    for (let k = 0; k <= nb; k++) g.use(PANEL).box(n0 + k * np - 0.2, n0 + k * np + 0.2, -2, top + 0.5, 0, 0.35, 0, SIDES_TOP);
    g.use(hood).box(n0 - 0.2, n1 + 0.2, top + 0.3, top + 0.55, 0, 0.4, 0, SIDES | B);
    for (let k = 0; k < nb; k++) {
      const a = n0 + k * np + 0.2, b = a + np - 0.4;
      g.use(hood);
      g.quad([a, top + 0.3, 0, b, top + 0.3, 0, b, top, D, a, top, D], 0, 1, 0.2);
      g.quad([a, top + 0.22, 0, b, top + 0.22, 0, b, top - 0.08, D, a, top - 0.08, D], 0, -1, 0, 0.7);
      g.front(a, b, top - 0.4, top, D);
      if (g.hi) g.back(a, b, top - 0.4, top - 0.08, D - 0.01);
      for (const [x, d] of [[a, -1], [b, 1]]) g.face([[x, top + 0.3, 0], [x, top, D], [x, top - 0.4, D], [x, top - 1.3, 0]], [d, 0, 0]);
      if (g.hi) for (const [x, d] of [[a + 0.01, 1], [b - 0.01, -1]]) g.face([[x, top + 0.3, 0], [x, top, D], [x, top - 0.4, D], [x, top - 1.3, 0]], [d, 0, 0], 0.7);
      if (!g.hi) continue;
      const z = g.carved ? -0.2 : 0;
      g.use(FRAME).front(a, b, gy + gh - 0.75, gy + gh - 0.67, z + 0.06);
      g.use(KERB, 0.9).box(a, b, gy - 0.12, gy, 0, 0.14, 0, T | B);
      if (g.close) { g.use(hood, 1.5); for (let x = a + 0.3; x < b - 0.1; x += 0.3) g.quad([x - 0.015, top + 0.31, 0.02, x + 0.015, top + 0.31, 0.02, x + 0.015, top + 0.01, D, x - 0.015, top + 0.01, D], 0, 1, 0.2); }
    }
    if (g.hi) precast(g, n0, n1, top + 0.55, 4.7, 0.02, 77, 8, false);
  });
  if (o) {
    f.plainDoor(o, BLACK);
    const c = o.s, X = 2.3, D = 1.2, top = gr + 3.1;
    f.recess(S, o, c - X, c + X, top, D, C.brick);
    f.on(S.i, S.e, (g) => {
      leaves(g, o, paint(BLACK), { run: [c - X, c + X], bay: 1.4, base: 0.25, transom: { h: top - gr - o.h - 0.16, lights: 4, whole: true }, closer: true, handle: 'pull' });
      if (g.col) return;
      if (g.lod > 1) return;
      g.use(SOFFIT).lid(c - X, c + X, top - 0.01, -D, 0, -1, 0.85);
      g.use(paint(0xa9a397, SURF.concrete)).lid(c - X, c + X, gr + 0.01, -D, 0);
      g.front(c - X, c + X, gr - 1, gr + 0.01, 0);
      g.use(FRAME).block(c - X - 0.15, c + X + 0.15, top, top + 0.2, 0, 0.12, 0.01, 1, SIDES | B);
      for (const d of [-1, 1]) { const x = c + d * (X + 0.075); g.block(x - 0.075, x + 0.075, gr - 0.5, top + 0.02, 0, 0.115, 0, 1, SIDES); }
      g.use(DARK).lid(c - 1.2, c + 1.2, gr + 0.02, -D + 0.35, -0.15);
      reader(g, c + X + 0.5, gr);
      g.part((w) => { P.intercom(w, c - X - 0.5, gr + 1.4, { buttons: 4, over: true }); });
      Signs.plaque(Signs.frame(g.k, S.e), '904', c + X + 0.5, gr + 1.8, { kind: 'number', w: 0.4, h: 0.2 });
      if (g.hi) for (const d of [-1.2, 1.2]) downlight(g, c + d, -0.6, top - 0.01, 0.11);
    });
  }
  coping(C, S); coping(C, N);
  const x0 = 611.5, x1 = 622.5, z1 = -359.2;
  const posts: P3[] = [[618.4, z1 - 1.1], [621.0, z1 - 1.1]].map(([x, z]) => [x, f.groundAt(x, z), z]);
  const wy = f.groundAt(x0 + 0.8, -368.6);
  f.world(S.i, (g) => {
    g.use(C.brick);
    for (const [x, y, z] of posts) g.free(x - 0.75, x + 0.75, y - 0.6, ceil, z - 0.35, z + 0.35, SIDES);
    g.free(x0 + 0.5, x0 + 1.1, wy - 0.6, ceil, -370.2, -367.4, SIDES);
    if (!g.col && g.hi) {
      g.use(CANOPY);
      for (const [x, , z] of posts) g.cube(x - 0.8, x + 0.8, ceil - 0.1, ceil, z - 0.4, z + 0.4, 0, SIDES | B);
      g.cube(x0 + 0.45, x0 + 1.15, ceil - 0.1, ceil, -370.25, -367.35, 0, SIDES | B);
    }
    slab(g, x0, x1, -371, z1, ceil, 1.05);
    slab(g, x1, 643.6, -370.1, -367.0, ceil, 0.55, true);
    garden(g, roof);
  }, true);
  kerb(C, S.i, [[606.6, -367.6], [630.5, -367.6]]);
  kerb(C, S.i, [[633, -367.6], [639.8, -367.6]]);
  gardenWall(C, S.i, 643.5, -367.6, 639.8, -367.6, 0.8);
  gardenWall(C, S.i, 601.6, -367.6, 606.5, -367.6, 0.7);
  kerb(C, S.i, [[639.8, -367.6], [639.8, -360], [640.2, -356.5], [640.2, -352.6]]);
  kerb(C, S.i, [[616.6, -355.8], [616.6, -361.1], [623, -361.1], [628.5, -360.2], [631.8, -358.2], [633.1, -355], [633.1, -352.4]]);
  kerb(C, S.i, [[574, -365.3], [578, -365.3]]);
  kerb(C, S.i, [[574, -360.7], [580, -360.7], [583, -355.6]]);
  f.world(S.i, (g) => {
    Signs.postSign(Signs.stand(g.k, 629.6, -353.6, 'S'), { text: ['HENDRICK', 'HOUSE'], bg: 0x1d1e20, fg: 0xf0ece2, face: 'bold', pad: 0.08, head: { text: '904 W GREEN', bg: 0x2c4a8a, fg: 0xffffff, h: 0.3, face: 'bold' } }, { w: 1.9, h: 1.2, clear: 1.0, frame: 0x2a2c2e });
    Signs.board(Signs.frame(g.k, edgeAB([x0, z1], [x1, z1])), { text: 'CLEARANCE 8\'-0"', bg: 0xe8e4da, fg: 0x1c1c1c, face: 'bold', pad: 0.1 }, 3.4, ceil + 0.42, 3.0, 0.56, { depth: 0.06, frame: 0x1c1c1c, o: 0.02 });
    g.k.castLight(g.W(617, ceil - 0.5, -366), { color: 0xffd6a8, intensity: 9, range: 18 });
    g.k.castLight(g.W(633, ceil - 1.2, -365.5), { color: 0xffd6a8, intensity: 2.5, range: 12 });
    Lights.strip(g.k, g.W(623.5, ceil - 0.1, -368.5), g.W(643, ceil - 0.1, -368.5), { color: 0xffd6a8, range: 6, intensity: 1.3, lift: [0, -1.5, 0] });
  }, true);
}

const heavy = new Map<Glyph, Glyph>();
function embolden(q: Glyph): Glyph {
  let r = heavy.get(q);
  if (r) return r;
  r = glyphOf(q.ch, q.adv, q.shapes.map((s) => {
    const xy = new Float32Array(s.xy.length), P = s.xy;
    let a = 0;
    for (const b of s.ends) {
      const n = b - a;
      const nrm = (i: number, j: number): P2 => { const x = P[2 * j] - P[2 * i], y = P[2 * j + 1] - P[2 * i + 1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; };
      for (let k = 0; k < n; k++) {
        const i = a + k, m = nrm(a + ((k + n - 1) % n), i), w = nrm(i, a + ((k + 1) % n)), f = 1 / Math.max(0.5, 1 + m[0] * w[0] + m[1] * w[1]);
        const y = P[2 * i + 1] + (m[1] + w[1]) * f * 0.03;
        xy[2 * i] = P[2 * i] + (m[0] + w[0]) * f * 0.05 + 0.08 * y; xy[2 * i + 1] = y;
      }
      a = b;
    }
    return { ...s, xy };
  }));
  heavy.set(q, r);
  return r;
}

function wallSign(g: Pen, s: number, y: number, brick: Surf) {
  if (g.col) return;
  const look: LetterOpts = { face: 'italic', style: 'channel', color: 0x2c6e4c, side: 0x153a28, depth: 0.14, gap: 0.06, on: brick, lit: false, keep: g.lod > 1 ? 1.2 : 0.4, track: 0.05, stretch: 1.0 };
  const small = 0.9, big = 1.4, drop = 1.5;
  drawSign(Signs.frame(g.k, g.e), [s - 4.5, s + 4.5, y - 1.8, y + 1.8, 0, 0.25], {}, (p) => {
    const glyphs: Placed[] = [], words: { x0: number; x1: number; y0: number; y1: number; line: number }[] = [];
    let width = 0;
    ['ENDRICK', 'OUSE'].forEach((rest, line) => {
      const base = (line ? -drop : 0.15), H = setType(p, 'H', { ...look, h: big, align: 'left' }), R = setType(p, rest, { ...look, h: small, align: 'left' });
      const off = H.x1 - R.x0 - 0.08;
      for (const q of H.glyphs) glyphs.push({ ...q, g: embolden(q.g), y: base, line });
      for (const q of R.glyphs) glyphs.push({ ...q, g: embolden(q.g), x: q.x + off, y: base, line });
      words.push({ x0: 0, x1: off + R.x1, y0: base, y1: base + small, line });
      width = Math.max(width, off + R.x1 + 0.15);
    });
    letters(p, { glyphs, words, x0: 0, x1: width, y0: -drop, y1: 1.55, cap: small, turn: 0, text: ['HENDRICK', 'HOUSE'] }, s - width / 2, y, 0, look, brick);
  });
}

function rounded(path: P2[], r = 1.2): P2[] {
  const out: P2[] = [path[0]];
  for (let i = 1; i + 1 < path.length; i++) {
    const [p, c, q] = [path[i - 1], path[i], path[i + 1]], l0 = Math.hypot(c[0] - p[0], c[1] - p[1]), l1 = Math.hypot(q[0] - c[0], q[1] - c[1]);
    const d = Math.min(r, l0 / 2, l1 / 2), A: P2 = [c[0] + ((p[0] - c[0]) * d) / l0, c[1] + ((p[1] - c[1]) * d) / l0], Bq: P2 = [c[0] + ((q[0] - c[0]) * d) / l1, c[1] + ((q[1] - c[1]) * d) / l1];
    for (let k = 0; k <= 4; k++) { const t = k / 4, s = 1 - t; out.push([s * s * A[0] + 2 * s * t * c[0] + t * t * Bq[0], s * s * A[1] + 2 * s * t * c[1] + t * t * Bq[1]]); }
  }
  out.push(path[path.length - 1]);
  return out;
}

function kerb(C: Ctx, i: number, path: P2[], h = 0.15) {
  const line = rounded(path), pts: P2[] = [line[0]];
  for (let k = 1; k < line.length; k++) {
    const p = line[k - 1], q = line[k], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4));
    const ts = Array.from({ length: n }, (_, j) => (j + 1) / n), len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (k === 1 && len / n > 1.2) ts.unshift(0.6 / len);
    if (k === line.length - 1 && len / n > 1.2) ts.splice(ts.length - 1, 0, 1 - 0.6 / len);
    for (const t of ts) pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  }
  const N = pts.length, ys = pts.map(([x, z], j) => C.f.groundAt(x, z) + (j === 0 || j === N - 1 ? -0.03 : h));
  const side = pts.map((_, j): P2 => {
    const p = pts[Math.max(0, j - 1)], q = pts[Math.min(N - 1, j + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  });
  C.f.world(i, (g) => {
    if (g.lod > 1) return;
    g.use(KERB);
    const step = g.hi ? 1 : 3;
    for (let j = 0; j < N - 1; j += step) {
      const k = Math.min(N - 1, j + step), [ax, az] = pts[j], [bx, bz] = pts[k], [ux, uz] = side[j], [vx, vz] = side[k], w = 0.1, ya = ys[j], yb = ys[k];
      g.quad([ax - ux * w, ya, az - uz * w, bx - vx * w, yb, bz - vz * w, bx + vx * w, yb, bz + vz * w, ax + ux * w, ya, az + uz * w], 0, 1, 0);
      for (const d of [-w, w]) g.quad([ax + ux * d, ya - 0.5, az + uz * d, bx + vx * d, yb - 0.5, bz + vz * d, bx + vx * d, yb, bz + vz * d, ax + ux * d, ya, az + uz * d], ux * d, 0, uz * d, 0.7, 0.95);
    }
  });
}


const ENAMEL = paint(0xe4e2dc), GALV = paint(0xa9adb0, SURF.metal), SLAB = paint(0xb5b0a6, SURF.concrete), YELLOW = paint(0xd8a820);

function exhaust(g: Pen, x: number, y: number, r = 0.3) {
  g.use(ENAMEL);
  if (!g.hi) { g.block(x - r, x + r, y - r, y + r, 0, 0.7, 0); return; }
  const n = g.close ? 14 : 8, o = 0.55;
  g.use(GALV).block(x - r, x + r, y - r, y + r, 0, 0.04, 0);
  g.use(ENAMEL, 0.92).disc(x, y, 0.04, o, r * 0.6, n);
  g.use(ENAMEL).lathe(x, o, [[r * 1.15, y - r * 0.7], [r * 1.15, y - r * 0.5], [r * 0.8, y + r * 0.5], [r * 0.45, y + r * 0.9], [0, y + r]], n);
  g.use(DARK).lathe(x, o, [[0, y - r * 0.6], [r * 1.15, y - r * 0.7]], n);
}

function post(g: Pen, s: number, o: number, y: number) {
  if (g.col) { g.solid(s - 0.1, s + 0.1, y, y + 1.1, o - 0.1, o + 0.1); return; }
  if (g.lod > 1) return;
  g.use(YELLOW);
  if (g.close) g.cyl(s, o, y - 0.2, y + 1.1, 0.1, 10); else g.cube(s - 0.09, s + 0.09, y - 0.2, y + 1.1, o - 0.09, o + 0.09, 0, SIDES_TOP);
}

function loadingBay(C: Ctx, W: Side, t0: number, t1: number, D: number, rise: number, drive: number, dock: boolean) {
  const { f } = C, [a, b] = W.span(t0, t1), c = (a + b) / 2, gr = f.ground(W.e, c, 0.4), y = gr + rise, top = Y0 - 0.4;
  const r = Garage.recess(f.city, f.m, { wall: W.w, s: c }, { width: b - a, h: top - gr, depth: D });
  if (!r) return;
  const inner = paint(0xb4b0a8, SURF.block), end = f.ground(W.e, c, drive) - 0.03;
  f.on(W.i, W.e, (g) => {
    if (drive) {
      g.use(SLAB).slopeO(a, b, y, end, 0, drive, gr - 1.5);
      for (const x of [a, b - 0.25]) g.use(SLAB, 1.05).slopeO(x, x + 0.25, y + 0.2, end + 0.05, 0, drive, gr - 1.5);
    }
    for (const x of [a + 0.45, b - 0.45]) post(g, x, drive ? 0.6 : 0.5, drive ? y - 0.05 : gr);
    if (g.col) return;
    g.use(inner).front(a, b, y - 0.5, top, -D, 0.75, 0.65);
    g.ring(a, b, y - 0.5, top, 0, 0, -D, true, 0.95, 0.6, SIDES | T);
    g.use(SLAB, 0.9).lid(a, b, y, -D, 0, 1, 0.8);
    g.front(a, b, gr - 1, y, 0);
    g.use(CAPSTONE, 0.9).block(a - 0.2, b + 0.2, top, Y0, 0, PIER, 0, 1, SIDES | B);
    if (g.lod > 1) return;
    const at = Garage.frame(g.k, W.e);
    if (dock) {
      const dy = y + 1.1, face = -D + 1.8;
      g.use(SLAB).block(a, b, y, dy, -D, face, 0.01, 1, T);
      g.use(DARK);
      for (const d of [-1.1, 1.1]) g.block(c + d - 0.15, c + d + 0.15, dy - 0.5, dy - 0.05, face, face + 0.12, 0);
      g.use(YELLOW).front(a, b, dy - 0.06, dy, face + 0.005);
      Garage.garageDoor(at, c, { kind: 'rollup', width: 2.8, h: Math.min(2.7, top - dy - 0.3), y: dy, recess: D - 0.03, frame: FRAME, over: true });
    } else {
      Garage.garageDoor(at, a + 1.7, { kind: 'rollup', width: 2.6, h: 2.9, y, recess: D - 0.03, frame: FRAME, over: true });
      if (g.hi) Garage.serviceDoor(at, b - 0.9, { kind: 'steel', width: 0.95, y, recess: D - 0.03, surf: paint(0x6e6a64, SURF.metal), frame: FRAME, lamp: false, over: true });
      g.use(SLAB, 0.95).block(b - 1.0, b, y, y + 0.9, -D + 1.6, -0.8, 0.01, 1, L | T);
      g.use(GALV).cube(a, b, top - 0.6, top - 0.2, -2.6, -2.0, 0);
      if (g.hi) g.use(paint(0x2f4a3a)).cube(b - 0.9, b - 0.2, y + 0.9, y + 1.9, -2.4, -1.6, 0.02);
    }
    Lights.wash(Lights.frame(g.k, W.e), c, top - 0.5, -D / 2, { range: 6, intensity: 1.5, back: D });
    if (!g.hi) return;
    Lights.allDay(g.m, 0xfff0d8, 0.75);
    for (const q of [-1.5, -D + 1.2]) g.lid(c - 0.7, c + 0.7, top - 0.03, q - 0.08, q + 0.08, -1);
    g.use(paint(0x9a3a2c)).bar([a + 0.3, top - 0.25, -0.2], [a + 0.3, top - 0.25, -D], 0.08);
    if (drive) {
      g.use(SLAB, 0.75);
      for (let q = 2.5; q < drive - 1; q += 2.5) { const h = y + ((end - y) * q) / drive + 0.008; g.lid(a + 0.25, b - 0.25, h, q - 0.012, q + 0.012); }
    }
  }, true);
}

function yard(C: Ctx, W: Side) {
  kerb(C, W.i, [[658.4, -386.2], [658.4, -396]], 0.18);
  kerb(C, W.i, [[594.6, -399.6], [636, -399.8]], 0.15);
}

function service(C: Ctx) {
  const { f } = C, N = f.wall(4, 'N')!, E = f.wall(4, 'E')!, W = f.wall(4, 'W')!;
  const y = f.ground(N.e, 3, 0.5), metal = paint(0x8d9092, SURF.metal);
  f.one(N, 1.5, 1.5, 1.0, 1.4, { cols: 1, frame: BLACK, recess: 0.15 });
  f.on(E.i, E.e, (g) => {
    if (g.lod > 1) return;
    g.use(GALV);
    for (const d of [0, 0.25]) g.bar([1.2 + d, -1, 0.15], [1.2 + d, 4.2, 0.15], 0.1);
    g.bar([1.2, 4.2, 0.15], [4.2, 4.2, 0.15], 0.1);
    louvre(g, 2.4, 3.8, 1.8, 3.0, metal);
  });
  f.on(N.i, N.e, (g) => {
    post(g, 0.4, 0.6, y); post(g, N.e.len - 0.4, 0.6, y);
    if (g.col || g.lod > 1) return;
    exhaust(g, 3.6, 3.7, 0.34); exhaust(g, 4.9, 3.75, 0.3); exhaust(g, 5.9, 3.6, 0.25);
    g.use(ENAMEL, 0.95);
    const n = g.close ? 8 : 5;
    g.tube([[3.6, 3.2, 0.2], [3.6, 1.0, 0.2], [3.6, 0.8, 0.35], [3.6, 0.8, 0.7], [3.6, y - 0.2, 0.7]], 0.07, n, false);
    g.tube([[4.9, 3.3, 0.18], [4.9, 2.4, 0.18], [4.2, 2.4, 0.18], [4.2, 1.2, 0.18], [4.2, 1.0, 0.4], [4.2, 1.0, 0.6], [4.2, y - 0.2, 0.6]], 0.05, n, false);
    g.use(GALV).tube([[5.9, 3.2, 0.15], [5.9, 2.0, 0.15], [6.4, 2.0, 0.15], [6.4, y - 0.2, 0.15]], 0.05, n, false);
    g.use(paint(0x8a8e90, SURF.metal)).block(4.8, 5.6, 0.8, 1.9, 0, 0.25, 0.01);
    if (g.hi) g.part((w) => { P.meter(w, 2.7, 1.3, { kind: 'electric', count: 2, over: true }); P.conduit(w, [[2.7, 1.6], [2.7, 4.7]], { over: true }); });
  }, true);
  const wy = f.ground(W.e, 2.2, 0.5);
  f.on(W.i, W.e, (g) => {
    if (g.lod > 1) return;
    Garage.serviceDoor(Garage.frame(g.k, W.e), 2.0, { kind: 'steel', y: wy, surf: paint(0x6e6a64, SURF.metal), frame: FRAME, canopy: 1.1, lamp: false, over: true });
    louvre(g, 3.1, 4.1, 2.4, 3.4, metal);
  });
}

function build(f: Lay) {
  if (f.m.masses.length !== 5 || !f.wall(2, 'W', -378) || !f.wall(2, 'W', -365) || !f.wall(1, 'E', -370) || !f.wall(4, 'N')) return;
  const C: Ctx = { f, brick: f.m.detail![0].style.wall };
  PRECAST = material('cast_stone_smooth', '#dccfb4', PRECAST);
  PLINTH = material('cast_stone_smooth', '#b0a894', PLINTH);
  f.strip();
  tower(C);
  link(C, f.m.doors?.find((o) => o.main));
  service(C);

  const at = (d: Dir, t: number) => f.wall(2, d, t)!;
  const S = at('S', 630), W2 = at('W', -365), end = at('S', 650), E = at('E', -375), N = at('N', 640), W1 = at('W', -378);
  bays(C, S, 623, 643.6, 6, 1.6);
  bays(C, W2, -369.4, -360.6, 3, 1.2);
  bays(C, E, -385, -361, 7, 1.2, { fine: false, solid: [[-386, -374.5]] });
  bays(C, N, 623, 652.2, 9, 0.8, { skip: [639.2, 658], stop: Y0, fine: false, rich: true, solid: [[636, 639.2], [623, 626.3]] });
  yard(C, N);
  const nc = N.s(655.2);
  f.grid(N, nc - 1.2, Y0, 1, ROWS, { w: 1.9, h: WH, pitch: 2.4, floorH: F, sill: UNDER, look: { ...LOOK, cols: 3, trimBits: 0, trim: BLACK } });
  loadingBay(C, N, 652.6, 657.2, 6, 0.7, 9, false);
  loadingBay(C, N, 639.8, 645.1, 5, 0.05, 0, true);
  endWall(C, end, 646.6, Y0, ROWS, [[644, 646.1]], 0.6);
  endWall(C, W1, -374.5, Y0 + F, ROWS - 1, [[-386, -375], [-374, -370]], 0.5);
  const [e0, e1] = end.span(656.4, 658);
  f.on(end.i, end.e, (g) => {
    g.use(C.brick).mass(e0, e1, -2.5, end.top + 0.39, 0, 0.35, SIDES);
    if (g.col) return;
    const sc = end.s(652.4);
    wallSign(g, sc, 8.6, C.brick);
    const lit = Lights.frame(g.k, end.e);
    for (const d of [-2.6, 0, 2.6]) {
      if (g.lod < 2) { g.use(CANOPY).bar([sc + d, 11.2, 0], [sc + d, 11.4, 0.9], 0.05); g.cube(sc + d - 0.2, sc + d + 0.2, 11.25, 11.42, 0.8, 1.1, 0); g.use(LENS).lid(sc + d - 0.16, sc + d + 0.16, 11.24, 0.84, 1.06, -1); }
    }
    Lights.strip(lit, [sc - 3.2, 11.1, 0.9], [sc + 3.2, 11.1, 0.9], { shape: 'down', range: 7, spread: 120, intensity: 2.2, color: 0xffdcb0 });
    for (const d of [-3, 3]) Lights.wash(lit, end.e.len / 2 + d, 0.6, 0.6, { shape: 'up', range: 8, spread: 70, intensity: 1.6 });
    g.use(WHITE).block(e0 - 0.05, e1 + 0.05, end.top + 0.39, end.top + 0.56, 0, 0.4, 0.01);
  }, true);
  for (const p of [2, 3, 4]) for (const w of f.walls(p)) coping(C, w);

  const grey = paint(0x8a8580, SURF.metal);
  for (const w of f.walls(3)) f.on(w.i, w.e, (g) => {
    const m = w.e.len / 2;
    louvre(g, m - 2.4, m - 0.4, w.foot + 1.2, w.foot + 3, grey);
    louvre(g, m + 0.4, m + 2.4, w.foot + 1.2, w.foot + 3, grey);
  });
  const r = S.top;
  f.world(S.i, (g) => {
    roofUnit(g, 628, -374.5, r, 3, 1.8, 1.5); roofUnit(g, 654, -372, r, 2.4, 1.5, 1.2);
    if (g.close) for (const [x, z] of [[625, -382], [637, -373], [648, -366]]) roofFan(g, x, z, r);
    if (g.hi) {
      g.use(paint(0x8a8884, SURF.concrete));
      g.lid(624, 640, r + 0.02, -378.6, -377.8); g.lid(650.6, 651.4, r + 0.02, -373, -362);
      g.use(STEEL).cyl(648.5, -378.5, 25.4, 30, 0.05, 6); g.cyl(641.5, -378.5, 25.4, 29, 0.05, 6);
    }
  });
}

export default laid('osm:way/265351154', (st) => { st.parapet = 0.5; st.trim = WHITE; }, build);

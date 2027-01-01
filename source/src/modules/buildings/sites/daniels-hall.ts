
import { material, mixc, shade } from './_api.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { ALL, B, Craft, DARK, L, P, PAVING, R, SIDES, SIDES_TOP, SURF, T, TRIM, WORLD, edgeAB, exposed, hash, laid, leaves, louvre, minus, paint, reader, roofFan, roofUnit, wallPack, type Door, type Lay, type P3, type P2, type Pen, type Side, type Surf, type Win } from './_daniels-hall-kit.ts';

const F = 2.65, WW = 1.85, WH = 1.6, S1 = 2.6, UNDER = 0.95;
const LOW = 0.35, LOWH = 1.35;
const sill = (k: number) => (k ? S1 + (k - 1) * F : LOW);
const FRAME = 0xd4d6d6, BUFF = 0xc6b593, REC = 0.22, GRIME = 0x80674c;
const ALU = paint(FRAME), SPAN = paint(BUFF), RAIL = paint(0x34373a, SURF.metal), PICKET = paint(0x55585b), CONC = paint(0xcfc6b3, SURF.concrete_precast), PLINTH = paint(0xa39d92, SURF.concrete);
let PALE = paint(0xd2c8b0), CAST = paint(0xd6cdba, SURF.dressed);
const SOFFIT = paint(0xfffaf0), ASHLAR = paint(0xd9d2c2);
const INFILL = paint(0x8e8c86), BLIND = paint(0xa8a396), KICK = paint(0x4a3a34);
const LOOK: Partial<Win> = { cols: 2, rows: 1, frame: FRAME, frameW: 0.055, recess: REC, trimBits: TRIM.spandrel | TRIM.transom, accent: BUFF, trim: FRAME, lit: 0.55 };
const HEADROOM = 0.08;
const PLAIN: Partial<Win> = { cols: 2, rows: 1, frame: FRAME, frameW: 0.045, recess: 0.2, trimBits: TRIM.transom, lit: 0.5 };

interface Ctx { f: Lay; brick: typeof ALU }

interface Cols { ledge?: boolean; under?: number; w?: number;   court?: boolean }

function cloud(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

function tinted(g: Pen, a: number, b: number, lo: number, hi: number, o: number, us: number[], vs: number[], clean: number, dirt: number, at: (u: number, v: number) => number) {
  const s0 = g.m.nv, ny = vs.length;
  for (const u of us) for (const v of vs) {
    g.m.col = mixc(clean, dirt, clamp01(at(u, v)));
    g.v(a + (b - a) * u, lo + (hi - lo) * v, o, 0, 0, 1);
  }
  for (let x = 0; x + 1 < us.length; x++) for (let y = 0; y + 1 < ny; y++) { const q = s0 + x * ny + y; g.m.q(q, q + ny, q + ny + 1, q + 1); }
}
const even = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

const FW = 0.065;

const ageOf = (seed: number, lo: number) => clamp01(0.15 + 1.1 * (0.6 * cloud(seed * 0.23, lo * 0.21) + 0.4 * hash(seed, lo * 1.3)) - 0.2);

function spandrel(g: Pen, l: number, r: number, lo: number, hi: number, o: number, seed: number, wear: number) {
  const a = l + FW, b = r - FW, y0 = lo + 0.05, y1 = hi - 0.05;
  g.use(ALU).front(a, r - FW, lo, y0, o); g.front(a, b, y1, hi, o);
  g.front(l, a, lo, hi, o); g.front(b, r, lo, hi, o);
  if (hi - lo < 0.5) { g.use(SPAN, 0.97).front(a, b, y0, y1, o); return; }
  const n = r - l < 1.5 ? 2 : 3, w = (b - a) / n, age = ageOf(seed, lo) * wear;
  for (let i = 0; i < n; i++) {
    const u = a + i * w, v = u + w, q = hash(seed + i * 1.7, lo * 2.3), X = seed * 2.3 + i * 5.1, Y = lo * 1.9;
    const clean = shade(BUFF, 0.97 + 0.06 * q);
    const body = clamp01(age * (0.5 + 0.8 * hash(X, Y + 3)) + wear * 0.1);
    g.use(SPAN);
    if (wear < 0.3) {
      const c0 = mixc(clean, GRIME, body + 0.06), c1 = mixc(clean, GRIME, body * 0.7);
      tinted(g, u, v, y0, y1, o, [0, 1], [0, 1], c0, c1, (_, t) => t);
    } else {
      const fine = g.close, side = (j: number) => { const r = hash(X + j * 3.3, Y + j); return r < 0.4 ? 0 : (r - 0.4) * 0.75; };
      const L0 = side(1), R0 = side(2), B0 = 0.1 + side(3), T0 = side(4), reach = 0.3 + 0.35 * q;
      const lean = hash(X + 7, Y) - 0.5, fall = hash(X, Y + 11) - 0.5;
      const near = (d: number) => clamp01(1 - d / reach);
      tinted(g, u, v, y0, y1, o, fine ? [0, 0.12, 0.35, 0.65, 0.88, 1] : [0, 0.5, 1], fine ? [0, 0.12, 0.35, 0.65, 0.88, 1] : [0, 0.4, 1], clean, GRIME, (s, t) => {
        const edge = L0 * near(s) + R0 * near(1 - s) + B0 * near(t) + T0 * near(1 - t);
        const m = cloud(X + s * 1.8, Y + t * 2.2) - 0.5, streak = fine ? cloud(X + s * 5, Y + t * 1.2) - 0.5 : 0;
        return body + wear * (edge * (0.5 + m + 0.3) + 0.35 * m + 0.22 * streak + 0.3 * lean * (s - 0.5) + 0.3 * fall * (t - 0.5));
      });
    }
    if (i && g.close) g.use(SPAN, 0.72).front(u - 0.008, u + 0.008, y0, y1, o + 0.004);
    else if (i && wear >= 0.3) g.use(SPAN, 0.7).front(u - 0.01, u + 0.01, y0, y1, o + 0.006);
  }
}

function blind(g: Pen, u: number, v: number, top: number, drop: number, o: number, tone: number) {
  const y = top - drop;
  g.use(BLIND, tone);
  const c = shade(BLIND.c, tone);
  if (g.close) {
    const n = Math.max(3, Math.round(drop / 0.07));
    tinted(g, u, v, y + 0.03, top, o, [0, 1], even(n), c, shade(c, 0.8), (_, t) => (Math.round(t * n) % 2) * 0.35 + 0.7 * t * t);
  } else tinted(g, u, v, y + 0.03, top, o, [0, 1], [0, 1], c, shade(c, 0.8), (_, t) => t * 0.8);
  g.use(BLIND, tone * 0.85).front(u, v, y, y + 0.03, o + 0.006);
}

function columns(C: Ctx, W: Side, t0: number, n: number, pitch: number, k0: number, k1: number, opt: Cols = {}) {
  const { ledge = false, under = UNDER, w: WW = 1.85, court = false } = opt;
  const { f } = C, a = W.s(t0), b = W.s(t0 + (n - 1) * pitch), s0 = Math.min(a, b) - pitch / 2;
  const doors = f.doorsOn(W), mid = (i: number) => s0 + (i + 0.5) * pitch;
  const free = (i: number, k: number) => !doors.some((o) => Math.abs(o.s - mid(i)) < o.w / 2 + WW / 2 + 0.25 && f.floor(o) + o.h + 0.3 > sill(k));
  const idx = Array.from({ length: n }, (_, i) => i);
  const runs = (k: number) => {
    const out: [number, number][] = [];
    for (let i = 0; i < n;) {
      if (!free(i, k)) { i++; continue; }
      let j = i; while (j < n && free(j, k)) j++;
      out.push([s0 + i * pitch, j - i]); i = j;
    }
    return out;
  };
  if (k0 === 0) for (const [x, m] of runs(0)) f.grid(W, x, LOW - 0.1, m, 1, { w: WW, h: LOWH, pitch, floorH: 0.1 + LOWH + HEADROOM, sill: 0.1, look: LOOK });
  for (let k = Math.max(1, k0); k <= k1;) {
    let e = k;
    while (e < k1 && idx.every((i) => free(i, e + 1) === free(i, k))) e++;
    for (const [x, m] of runs(k)) {
      const last = e === k1 ? e - 1 : e;
      const deep = F - WH - HEADROOM;
      const own = under < deep - 0.05 && last >= k;
      if (own) f.grid(W, x, sill(k) - under, m, 1, { w: WW, h: WH, pitch, floorH: under + WH + HEADROOM, sill: under, look: LOOK });
      const k2 = own ? k + 1 : k;
      f.grid(W, x, sill(k2) - deep, m, last - k2 + 1, { w: WW, h: WH, pitch, floorH: F, sill: deep, look: LOOK });
      const foot = under < deep && e > k0 ? deep : under;
      if (e === k1) f.grid(W, x, sill(e) - foot, m, 1, { w: WW, h: WH, pitch, floorH: foot + WH + 0.06, sill: foot, look: LOOK });
    }
    k = e + 1;
  }
  const seed0 = W.e.a[0] * 0.31 + W.e.a[1] * 0.17;
  const wear = court ? 1 : 0.2, seen = court || under < 0.5;
  f.on(W.i, W.e, (g) => {
    if (g.lod > 1) return;
    const glass = -REC, z = -0.025;
    for (const i of idx) {
      const c = mid(i), l = c - WW / 2, r = c + WW / 2, seed = seed0 + c;
      if (ledge && free(i, k0)) g.use(CAST).box(l - 0.03, r + 0.03, sill(k0) - under - 0.09, sill(k0) - under, 0, 0.07, 0.012, g.hi ? ALL : 0);
      for (let k = k0; k <= k1; k++) {
        if (!free(i, k)) continue;
        const y = sill(k), h = k ? WH : LOWH, below = k > k0 && free(i, k - 1), above = k < k1 && free(i, k + 1);
        const lo = below ? sill(k - 1) + (k > 1 ? WH : LOWH) : y - under;
        if (!g.hi || !g.carved) {
          if (k && (g.hi || seen) && y - lo > 0.1) g.paint(mixc(BUFF, GRIME, below ? 0.12 * wear + 0.8 * ageOf(seed, lo) * wear : 0.05)).front(l + 0.04, r - 0.04, lo + 0.04, y - 0.04, 0.04);
          continue;
        }
        const tr = y + h - Math.min(h * 0.25, 0.6), half = (y + 0.05 + tr) / 2, o = z - 0.015, back = glass + 0.08;
        const shut = !k && court;
        if (shut) for (const [u, v] of [[l + 0.05, c - 0.04], [c + 0.04, r - 0.05]]) {
          g.use(INFILL, 0.94 + 0.1 * hash(seed + u, 3)).front(u, v, y + 0.05, tr - 0.04, glass + 0.03, 0.85, 1);
          if (g.close) g.use(INFILL, 0.8).frame(u + 0.1, v - 0.1, y + 0.15, tr - 0.14, 0.015, glass + 0.035, glass + 0.03, 1, ALL, 0.015, false);
        }
        const room = hash(seed * 1.3, k * 3.1);
        if (!shut && room < (court ? 0.3 : g.close || seen ? 0.42 : 0.25)) {
          const drop = 0.2 + 0.75 * hash(seed, k * 7.7), tone = 0.88 + 0.16 * hash(k, seed);
          for (let j = 0; j < 2; j++) {
            const q = hash(seed + j * 0.7, k * 5.3), u = j ? c + 0.04 : l + 0.05, v = j ? r - 0.05 : c - 0.04;
            if (room < 0.12) blind(g, u, v, y + h - 0.05, y + h - tr - 0.1, glass + 0.03, tone);
            blind(g, u, v, tr - 0.04, Math.min(tr - y - 0.12, drop * (0.75 + 0.5 * q)), glass + 0.03, tone);
          }
        }
        g.use(ALU);
        g.front(l, l + FW, y, y + h, z); g.front(r - FW, r, y, y + h, z);
        g.front(l + FW, r - FW, y, y + FW, z); g.front(l + FW, r - FW, y + h - FW, y + h, z);
        if (g.close) {
          g.ring(l + FW, r - FW, y + FW, y + h - FW, z, 0, glass, true, 1, 0.9, ALL, 1);
          g.post(c, 0.085, y + FW, y + h - FW, o + 0.006, glass); g.rail(tr, 0.1, l + FW, r - FW, o, glass);
          g.rail(half, shut ? 0.06 : 0.04, l + FW, r - FW, back + 0.02, glass, 1, false);
        } else {
          g.front(c - 0.042, c + 0.042, y + FW, y + h - FW, o + 0.006); g.front(l + FW, r - FW, tr - 0.05, tr + 0.05, o);
          g.front(l + FW, r - FW, half - (shut ? 0.03 : 0.02), half + (shut ? 0.03 : 0.02), back + 0.02);
        }
        if (!above) g.front(l, r, y + h, y + h + (k === k1 ? 0.06 : HEADROOM), z);
        if (!k) {
          g.use(PLINTH).front(l, r, 0.1, y, 0.012, 0.85, 1); g.lid(l, r, y, z, 0.012);
          continue;
        }
        if (y - lo > 0.1) spandrel(g, l, r, lo, y, z, seed, below ? wear : 0.1);
        else g.front(l, r, lo, y, z);
      }
    }
  });
}

function stair(C: Ctx, W: Side, t: number, k0: number, k1: number, w = 1.5, h = 1.4) {
  const c = W.s(t), { f } = C, w2 = w;
  f.grid(W, c - w / 2 - 0.2, sill(k0) - 0.3, 1, k1 - k0 + 1, { w, h, pitch: w + 0.4, floorH: F, sill: 0.3, look: PLAIN });
  const look = { kind: 'stone' as const, surf: CONC, h: 0.1, d: 0.06, ext: 0.06, over: true };
  f.on(W.i, W.e, (g) => g.part((w) => { for (let k = k0; k <= k1; k++) P.sill(w, { s0: c - w2 / 2, s1: c + w2 / 2, y0: sill(k), y1: sill(k) + h }, look); }));
}

function ribbon(C: Ctx, W: Side, s0: number, s1: number, y0: number, y1: number) {
  const w = s1 - s0, n = Math.max(1, Math.round(w / 1.9));
  C.f.one(W, (s0 + s1) / 2, y0, w, y1 - y0, { cols: n, rows: 1, frame: FRAME, frameW: 0.06, recess: 0.2, lit: 0.9 }, undefined, 0.06);
  C.f.on(W.i, W.e, (g) => {
    if (g.lod > 1) return;
    const z = g.carved ? -0.2 : 0.005, o = z + (g.carved ? 0.1 : 0.03), kick = y0 + 0.42, y = y0 + 0.9;
    g.use(KICK).front(s0 + 0.05, s1 - 0.05, y0 + 0.05, kick, z + 0.02, 0.9, 1);
    g.use(ALU);
    if (!g.carved) { g.front(s0, s1, y - 0.04, y + 0.04, o); return; }
    g.rail(y, 0.06, s0 + 0.06, s1 - 0.06, o, z, 1, !g.close);
    g.rail(kick, 0.06, s0 + 0.06, s1 - 0.06, o, z, 1, !g.close);
    for (let i = 0; i < n; i++) {
      const a = s0 + (w * i) / n + 0.05, b = s0 + (w * (i + 1)) / n - 0.05, m = (a + b) / 2;
      if (i) g.post(a - 0.05, 0.09, y0 + 0.05, y1 - 0.05, o + 0.01, z, 1, !g.close);
      g.post(m, 0.05, kick, y, o - 0.01, z, 1, !g.close);
      for (const [u, v] of [[a, m - 0.025], [m + 0.025, b]]) g.frame(u, v, kick + 0.03, y - 0.03, 0.035, z + 0.07, z, 0.95, ALL, 0.035, g.close);
    }
  });
}

function plinth(C: Ctx, W: Side, top: number, gaps: [number, number][] = []) {
  const runs = exposed(C.f, W, -1);
  const cut: [number, number][] = [...gaps, ...C.f.doorsOn(W).map((o): [number, number] => [o.s - o.w / 2 - 0.12, o.s + o.w / 2 + 0.12])];
  C.f.on(W.i, W.e, (g) => {
    g.use(PLINTH);
    for (const r of runs) for (const [a, b] of minus(r.s0, r.s1, cut)) {
      const c0 = a === r.s0 ? r.c0 : 0, c1 = b === r.s1 ? r.c1 : 0;
      g.course(a, b, g.hi ? [[0.08, -2.5], [0.08, top - 0.06], [0, top]] : [[0.08, -2.5], [0.08, top], [0, top]], c0, c1);
      if (!g.close || top < 0.8) continue;
      g.use(PLINTH, 0.72);
      for (let x = a + 2.8; x < b - 0.5; x += 5.6) g.front(x - 0.008, x + 0.008, 0, top - 0.06, 0.084);
      g.use(PLINTH);
    }
  });
}

function vents(C: Ctx, W: Side, ts: number[], y: number, hw = 0.85, h = 0.5) {
  const xs = ts.map((t) => W.s(t)), dark = paint(0x26282a), slat = paint(0x4c4e50);
  C.f.on(W.i, W.e, (g) => {
    if (g.lod > 1) return;
    xs.forEach((x, i) => {
      const q = hash(x * 1.3, y + 0.7), kind = (i * 7 + Math.floor(q * 3)) % 6;
      const spans: [number, number][] = kind === 0 ? [[x - hw, x - 0.15], [x + 0.15, x + hw]] : kind === 1 ? [[x - hw * 0.6, x + hw * 0.6]] : [[x - hw, x + hw]];
      for (const [a, b] of spans) {
        const shut = kind === 5;
        g.use(shut ? PLINTH : dark, shut ? 0.86 : 0.9 + 0.3 * q).front(a, b, y, y + h, 0.095, 0.9, 0.7);
        if (!g.hi) continue;
        g.use(PLINTH, 0.95).frame(a - 0.06, b + 0.06, y - 0.06, y + h + 0.06, 0.06, 0.13, 0.08, 1, ALL, 0.06, g.close);
        if (shut) continue;
        g.use(slat, 0.85 + 0.3 * q);
        const step = g.close ? 0.075 : 0.125;
        for (let v = y + step * 0.6; v < y + h - 0.02; v += step) g.quad([a, v - 0.02, 0.118, b, v - 0.02, 0.118, b, v + 0.02, 0.098, a, v + 0.02, 0.098], 0, 0.6, 1);
      }
    });
  });
}

function cornice(C: Ctx, W: Side) {
  const y = W.top + 0.3, runs = exposed(C.f, W, W.top);
  C.f.on(W.i, W.e, (g) => {
    g.use(CONC);
    for (const r of runs) {
      if (g.lod > 1) { g.course(r.s0, r.s1, [[0.3, y - 0.35], [0.3, y + 0.05]], r.c0, r.c1); continue; }
      g.course(r.s0, r.s1, g.hi
        ? [[0, y - 0.42], [0.08, y - 0.42], [0.08, y - 0.32], [0.3, y - 0.26], [0.34, y - 0.22], [0.34, y + 0.04], [0.3, y + 0.08], [-0.34, y + 0.08], [-0.34, y - 0.12], [-0.28, y - 0.12]]
        : [[0, y - 0.4], [0.34, y - 0.26], [0.34, y + 0.08], [-0.34, y + 0.08]], r.c0, r.c1);
    }
  });
}

function bin(g: Pen, s: number, o: number, y: number) {
  if (g.col) { g.solid(s - 0.3, s + 0.3, y, y + 1, o - 0.3, o + 0.3); return; }
  if (g.lod > 1) return;
  const frame = paint(0x3e3630, SURF.metal);
  g.use(frame).cube(s - 0.28, s + 0.28, y - 0.2, y + 0.8, o - 0.28, o + 0.28, 0.01, SIDES);
  g.cube(s - 0.31, s + 0.31, y + 0.8, y + 0.85, o - 0.31, o + 0.31, 0.01);
  g.use(DARK).cube(s - 0.2, s + 0.2, y + 0.85, y + 0.99, o - 0.2, o + 0.2, 0, SIDES);
  g.use(frame);
  if (!g.hi) { g.cube(s - 0.31, s + 0.31, y + 0.99, y + 1.08, o - 0.31, o + 0.31, 0); return; }
  g.cheek([[o - 0.32, y + 0.99], [o + 0.32, y + 0.99], [o + 0.32, y + 1.03], [o + 0.2, y + 1.1], [o, y + 1.13], [o - 0.2, y + 1.1], [o - 0.32, y + 1.03]], s - 0.32, s + 0.32, 1, true);
  for (const i of [-1, 1]) for (const j of [-1, 1]) g.bar([s + i * 0.27, y + 0.85, o + j * 0.27], [s + i * 0.27, y + 1.0, o + j * 0.27], 0.06);
  g.use(paint(0xa88a66, SURF.concrete));
  g.front(s - 0.22, s + 0.22, y + 0.12, y + 0.72, o + 0.286); g.back(s - 0.22, s + 0.22, y + 0.12, y + 0.72, o - 0.286);
  for (const i of [-1, 1]) g.side(s + i * 0.286, y + 0.12, y + 0.72, o - 0.22, o + 0.22, i);
}

function bench(g: Pen, s: number, o: number, y: number) {
  if (g.col) { g.solid(s - 1.1, s + 1.1, y, y + 0.45, o - 0.3, o + 0.3); return; }
  if (g.lod > 1) return;
  g.use(CONC, 0.95).cube(s - 1.1, s + 1.1, y + 0.3, y + 0.46, o - 0.3, o + 0.3, 0.02);
  g.use(CONC, 0.85);
  for (const d of [-0.7, 0.7]) g.cube(s + d - 0.15, s + d + 0.15, y - 0.2, y + 0.3, o - 0.22, o + 0.22, 0.01, SIDES);
}

function bowl(g: Pen, x: number, z: number, y: number) {
  if (g.col) { g.solid(x - 0.6, x + 0.6, y, y + 0.45, z - 0.6, z + 0.6); return; }
  if (g.lod > 1) return;
  g.use(paint(0xa89c88, SURF.concrete)).lathe(x, z, [[0.5, y - 0.15], [0.68, y + 0.12], [0.76, y + 0.3], [0.76, y + 0.45], [0.66, y + 0.45], [0.66, y + 0.38]], 18);
  g.use(paint(0x4a3a2c, SURF.gravel)).lathe(x, z, [[0.67, y + 0.4], [0, y + 0.4]], 12);
}

const SLIM = { frameW: 0.05, stile: 0.07, bottom: 0.2, rail: 0.06, kick: false, depth: 0.1 };

function sideDoor(C: Ctx, W: Side, o: Door, rise = 0, hood = false, land = 1.4, lamp = true, single = false) {
  const { f } = C, hw = o.w / 2, c = o.s;
  f.plainDoor(o, FRAME);
  if (o.leaf === 'metal') o.color = 0x5a4a42;
  if (!rise) o.ground = Math.min(o.ground, f.ground(W.e, c, 0.2) + f.m.base);
  const gr = o.ground - f.m.base;
  f.raise(o, rise);
  const y = gr + rise, a = Math.max(0.02, c - hw - 0.5), b = Math.min(W.e.len - 0.02, c + hw + 0.5);
  const low = f.ground(W.e, c, land + 1.2), frame = o.leaf === 'metal' ? paint(0x4a3e38, SURF.metal) : ALU;
  const side = c + hw + 0.6 < W.e.len - 0.2 ? 1 : -1;
  f.on(W.i, W.e, (g) => {
    leaves(g, o, frame, o.leaf === 'metal' ? { lights: [1, 2], handle: 'pull' } : single
      ? { ...SLIM, leaves: 1, width: 1.0, at: c + 0.35, run: [c - hw - 0.2, c + hw + 0.06], base: 0.7, baseColor: KICK, transom: { h: CEIL - 0.25 - y - o.h - 0.12, lights: 1, whole: true } }
      : SLIM);
    if (rise > 0.08) {
      g.use(PAVING).deck(a, b, y, 0, land, gr - 1.5);
      const end = g.flight(a, b, y, low, land);
      if (rise > 0.3) for (const x of [a + 0.06, b - 0.06]) g.handrail([[x, y, 0.05], [x, y, land], [x, low, end + 0.34]], { surf: RAIL, fill: g.hi ? 'mid' : 'none', ends: ['join', g.hi ? 'loop' : 'post'], ext: [0, 0.25] });
    }
    if (g.col) return;
    if (hood) g.part((w) => { P.canopy(w, c - hw - 0.4, c + hw + 0.4, y + o.h + 0.3, { depth: 1.2, thick: 0.2, surf: CAST, under: SOFFIT, rods: false, lights: true, over: true }); });
    if (!hood && lamp && !single) wallPack(g, c, y + o.h + 0.3);
    if (g.hi && !single && lamp) g.part((w) => { P.lintel(w, { s0: c - hw, s1: c + hw, y0: y, y1: y + o.h + 0.08 }, { kind: 'steel', ext: 0.15, over: true }); });
    reader(g, c + side * (hw + 0.3), y);
  }, true);
}


const FLOOR = 1.25, CEIL = 4.1, DECK = 5.0, HALF = 3.5;

function entrance(C: Ctx, W: Side, o: Door) {
  const { f } = C, c = o.s, head = FLOOR + o.h;
  o.s = c + 0.45; o.w = 1.8;
  const g0 = c - 2.4, g1 = c + 1.41, px = c + 1.96;
  f.plainDoor(o, FRAME);
  f.raise(o, FLOOR - (o.ground - f.m.base));
  f.coat(W, c - 2.5, c + 2.5, 0, CEIL, PALE);
  const deckSurf = paint(0xb9b3a8, SURF.concrete);
  const low = f.ground(W.e, c, DECK + 1.4);
  const r0 = c + HALF, r1 = r0 + 4.6, q0 = 2.6, q1 = 4.2, mid = FLOOR - 0.2, foot = 11.2, end = f.ground(W.e, r1 + 0.8, foot);
  const binY = f.ground(W.e, c, DECK + 1.8);
  f.on(W.i, W.e, (g) => {
    const a = c - HALF, b = c + HALF;
    g.use(deckSurf).deck(a, b, FLOOR, 0, DECK, FLOOR - 2);
    const sw = 1.6, se = g.flight(c - sw, c + sw, FLOOR, low, DECK);
    g.slopeS(r0, r1, FLOOR, mid, q0, q1, FLOOR - 2);
    g.deck(r1, r1 + 1.6, mid, q0, q1, FLOOR - 2);
    g.slopeO(r1, r1 + 1.6, mid, end - 0.02, q1, foot, FLOOR - 2);
    const i = 0.08, rail = { kind: 'picket' as const, h: 1.0, pitch: g.hi ? 1.8 : 3, gap: 0.16, round: true, surf: RAIL, infill: PICKET };
    g.railing([[a + i, FLOOR, 0.1], [a + i, FLOOR, DECK - i], [c - sw, FLOOR, DECK - i]], rail);
    g.railing([[b - i, FLOOR, 0.1], [b - i, FLOOR, q0 + i], [r1 + 1.6 - i, mid, q0 + i], [r1 + 1.6 - i, mid, q1], [r1 + 1.6 - i, end, foot]], rail);
    g.railing([[c + sw, FLOOR, DECK - i], [b - i, FLOOR, DECK - i], [b - i, FLOOR, q1 - i], [r1 + i, mid, q1 - i], [r1 + i, end, foot]], rail);
    if (g.hi) {
      const grip = { surf: RAIL, h: 0.86, wall: -0.08, ext: 0.15, pitch: 1.8 };
      g.handrail([[b + 0.1, FLOOR - 0.004, q0 + i + 0.08], [r1 + 1.6 - i - 0.08, mid, q0 + i + 0.08], [r1 + 1.6 - i - 0.08, mid, q1], [r1 + 1.6 - i - 0.08, end + 0.02, foot - 0.2]], grip);
      g.handrail([[r1 + i + 0.08, end + 0.02, foot - 0.2], [r1 + i + 0.08, mid, q1 - i - 0.08], [b + 0.1, FLOOR - 0.004, q1 - i - 0.08]], grip);
    }
    for (const x of [c - sw + 0.05, c + sw - 0.05]) g.handrail([[x, FLOOR, DECK - i], [x, low, se + 0.34]], { surf: RAIL, fill: g.hi ? 'mid' : 'none', ends: g.hi ? ['loop', 'loop'] : ['post', 'post'], ext: 0.3 });
    for (const d of [-1, 1]) bin(g, c + d * 2.3, DECK + 1.8, binY);
    g.use(C.brick);
    for (const d of [-1, 1]) {
      const x = c + d * 2.75;
      g.free(x - 0.4, x + 0.4, FLOOR, CEIL, DECK - 1.4, DECK - 0.7, SIDES);
      g.mass(x - 0.25, x + 0.25, FLOOR, CEIL, 0, 1.8, SIDES);
    }
    if (g.col) { g.solid(a - 0.3, b + 0.3, CEIL, CEIL + 0.6, 0, DECK + 0.3); return; }
    const top = CEIL + 0.62, ca = a - 0.3, cb = b + 0.3, co = DECK + 0.3;
    g.use(CAST).block(ca, cb, CEIL, top, 0, co, 0, 1, SIDES);
    g.lid(ca, cb, top, 0, co);
    soffit(g, ca, cb, CEIL, co);
    if (g.lod > 1) return;
    g.use(paint(0x6c6a68, SURF.membrane)).lid(ca + 0.15, cb - 0.15, top + 0.01, 0, co - 0.15);
    g.use(ALU, 0.9).wrap(ca, cb, co, [[0, top - 0.06], [0.03, top - 0.06], [0.03, top + 0.03], [0, top + 0.03]]);
    if (g.hi) {
      g.use(deckSurf, 1.04);
      for (const [u, v] of [[a - 0.03, c - sw], [c + sw, b + 0.03]]) g.cube(u, v, FLOOR - 0.12, FLOOR + 0.002, DECK - 0.05, DECK + 0.03, 0.01);
      g.cube(a - 0.03, a + 0.05, FLOOR - 0.12, FLOOR + 0.002, 0, DECK - 0.05, 0.01);
      g.use(deckSurf, 0.7);
      for (const x of [c - 1.75, c, c + 1.75]) g.lid(x - 0.008, x + 0.008, FLOOR + 0.004, 0, DECK - 0.02);
      for (const q of [1.8, 3.4]) g.lid(a + 0.02, b - 0.02, FLOOR + 0.005, q - 0.008, q + 0.008);
      g.use(CAST, 0.72);
      g.front(ca, cb, CEIL + 0.1, CEIL + 0.115, co + 0.004);
      for (let k = 1; k < 6; k++) { const x = ca + ((cb - ca) * k) / 6; g.front(x - 0.008, x + 0.008, CEIL + 0.02, top - 0.07, co + 0.004); }
      for (let k = 1; k < 4; k++) { const q = (co * k) / 4; g.side(ca - 0.004, CEIL + 0.02, top - 0.07, q - 0.008, q + 0.008, -1); g.side(cb + 0.004, CEIL + 0.02, top - 0.07, q - 0.008, q + 0.008, 1); }
      g.use(CAST, 0.95);
      g.cube(ca, cb, CEIL - 0.08, CEIL, co - 0.3, co, 0, B | SIDES);
      for (const x of [ca, cb - 0.3]) g.cube(x, x + 0.3, CEIL - 0.08, CEIL, 0, co - 0.3, 0, B | SIDES);
      for (const d of [-1.4, 1.4]) for (const q of [2.2, 3.8]) downlight(g, c + d, CEIL, q);
    }
    leaves(g, o, ALU, { ...SLIM, run: [g0, g1], bay: 1.0, base: 0.3, baseColor: KICK, transom: { h: CEIL - head - 0.2, lights: 4, whole: true }, closer: true, handle: 'pull' });
    g.use(ASHLAR).block(c - 2.5, g1, CEIL - 0.1, CEIL + 0.02, 0, 0.03, 0, 1, B);
    g.use(ASHLAR, 0.72).front(g1, c + 2.5, FLOOR, CEIL, 0.02);
    const rows = 5, rh = (CEIL - FLOOR) / rows;
    for (let k = 0; k < rows; k++) {
      const y0 = FLOOR + k * rh, cut = k % 2 ? px + 0.08 : g1;
      for (const [u, v] of cut > g1 ? [[g1, cut], [cut, c + 2.5]] : [[g1, c + 2.5]]) {
        g.use(ASHLAR, 0.97 + 0.05 * hash(u, k));
        if (g.hi) g.block(u + 0.005, v - 0.005, y0 + 0.005, y0 + rh - 0.005, 0.02, 0.03, 0.004, 1, ALL, 0.95);
        else g.front(u, v, y0, y0 + rh, 0.03);
      }
    }
    if (g.hi) g.use(DARK).lid(o.s - 1.1, o.s + 1.1, FLOOR + 0.012, 0.2, 1.3);
    if (g.hi) {
      const py = FLOOR + 1.72;
      g.use(paint(0x8a7448, SURF.metal)).block(px - 0.36, px + 0.36, py - 0.25, py + 0.25, 0.03, 0.05, 0.006);
      g.use(paint(0x1c1a18)).front(px - 0.34, px + 0.34, py - 0.23, py + 0.23, 0.056);
      Signs.lettering(Signs.frame(g.k, W.e), [{ text: 'DANIELS' }, { text: 'HALL' }, { text: '1010', size: 0.85, gap: 0.3 }], px, py, { face: 'bold', style: 'flat', h: 0.085, w: 0.58, box: 0.38, track: 0.06, lead: 1.45, color: 0xf2e6c8, o: 0.066 });
    }
    reader(g, px, FLOOR, 0.03);
    g.k.castLight(g.W(c, CEIL - 0.7, DECK + 0.4), { color: 0xffc890, intensity: 4.5, range: 16 });
  }, true);
}

function soffit(g: Pen, a: number, b: number, y: number, d: number) {
  g.use(SOFFIT).lid(a, b, y, 0, d, -1);
}

function downlight(g: Pen, s: number, y: number, o: number) {
  g.use(paint(0xe8e5de)).lathe(s, o, [[0.12, y - 0.012], [0.155, y - 0.012], [0.16, y]], 12);
  g.use(paint(0x6d6a64)).lathe(s, o, [[0, y - 0.006], [0.12, y - 0.006]], 12);
  g.use(paint(0xf4f1ea, SURF.lamp)).lathe(s, o, [[0, y - 0.009], [0.075, y - 0.009]], 12);
}

function southPorch(C: Ctx, W: Side, o: Door) {
  const c = o.s, fl = C.f.floor(o), y = fl + o.h + 0.4, a = c - 2.8, b = c + 1.45, D = 4.2;
  C.f.on(W.i, W.e, (g) => {
    g.use(C.brick).mass(a + 0.15, a + 0.6, fl - 1, y, 0, 2.8, SIDES);
    if (g.col) return;
    g.use(CAST).block(c - o.w / 2 - 0.1, c + o.w / 2 + 0.1, fl + o.h, y, 0, 0.04, 0.01, 1, SIDES);
    g.use(CAST).block(a, b, y, y + 0.45, 0, D, 0, 1, SIDES_TOP);
    soffit(g, a, b, y, D);
    g.k.castLight(g.W(c, y - 0.5, 2.6), { color: 0xffc890, intensity: 3, range: 10 });
    if (g.lod > 1) return;
    g.use(ALU, 0.9).wrap(a, b, D, [[0, y + 0.4], [0.025, y + 0.4], [0.025, y + 0.47], [0, y + 0.47]]);
    g.use(paint(0x6c6a68, SURF.membrane)).lid(a + 0.12, b - 0.12, y + 0.46, 0, D - 0.12);
    if (!g.hi) return;
    g.use(CAST, 0.95);
    g.cube(a, b, y - 0.07, y, D - 0.25, D, 0, B | SIDES);
    for (const x of [a, b - 0.25]) g.cube(x, x + 0.25, y - 0.07, y, 0, D - 0.25, 0, B | SIDES);
    g.use(CAST, 0.75);
    for (let k = 1; k < 4; k++) { const x = a + ((b - a) * k) / 4; g.front(x - 0.008, x + 0.008, y, y + 0.39, D + 0.004); }
    for (const x of [c - 1.3, c + 0.4]) for (const q of [1.3, 3.0]) downlight(g, x, y, q);
  }, true);
}


function table(g: Pen, x: number, z: number, y: number) {
  if (g.col) { g.solid(x - 0.6, x + 0.6, y, y + 0.78, z - 0.6, z + 0.6); return; }
  if (g.lod > 1) return;
  const stone = paint(0xc4b0a2, SURF.concrete), rim = paint(0xb09a8c, SURF.concrete);
  if (!g.hi) {
    g.use(stone).lathe(x, z, [[0.18, y - 0.1], [0.18, y + 0.7], [0.62, y + 0.7], [0.62, y + 0.78], [0, y + 0.78]], 8);
    for (let k = 0; k < 4; k++) { const an = k * 1.5708 + 0.4; g.lathe(x + Math.cos(an) * 0.95, z + Math.sin(an) * 0.95, [[0.24, y + 0.46], [0, y + 0.46]], 6); }
    return;
  }
  g.use(stone).lathe(x, z, [[0.34, y - 0.1], [0.26, y + 0.12], [0.17, y + 0.4], [0.2, y + 0.6], [0.36, y + 0.69], [0.6, y + 0.7]], 16);
  g.use(rim).lathe(x, z, [[0.6, y + 0.7], [0.63, y + 0.72], [0.63, y + 0.78], [0.6, y + 0.79]], 16);
  g.use(stone, 1.05).lathe(x, z, [[0.6, y + 0.79], [0, y + 0.79]], 16);
  for (let k = 0; k < 4; k++) {
    const an = k * 1.5708 + 0.4, cs = Math.cos(an), sn = Math.sin(an), sx = x + cs * 0.92, sz = z + sn * 0.92;
    g.use(stone).lathe(sx, sz, [[0, y + 0.34], [0.1, y + 0.34], [0.23, y + 0.4]], 12);
    g.use(rim).lathe(sx, sz, [[0.23, y + 0.4], [0.25, y + 0.42], [0.25, y + 0.46]], 12);
    g.use(stone, 1.05).lathe(sx, sz, [[0.25, y + 0.46], [0, y + 0.46]], 12);
    g.use(stone, 0.92);
    const leg = (r: number, h: number): P3 => [x + cs * r, y + h, z + sn * r];
    g.tube([leg(0.15, 0.16), leg(0.4, 0.07), leg(0.64, 0.06), leg(0.82, 0.13), leg(0.91, 0.25), leg(0.92, 0.36)], 0.06, 8, false);
  }
}

function brickWall(g: Pen, brick: typeof ALU, x0: number, z0: number, x1: number, z1: number, top: number, butt = false) {
  const ew = Math.abs(x1 - x0) > Math.abs(z1 - z0), t = 0.2, l = 0.05;
  const a = Math.min(x0, x1) - (ew ? 0 : t), b = Math.max(x0, x1) + (ew ? 0 : t), p = Math.min(z0, z1) - (ew ? t : 0), q = Math.max(z0, z1) + (ew ? t : 0);
  if (g.col) { g.solid(a, b, -1, top, p, q); return; }
  g.use(brick).cube(a, b, -1, top - 0.2, p, q, 0, SIDES);
  const cap = paint(0xbdb8ae, SURF.concrete);
  g.use(cap);
  if (butt) g.cube(ew ? a + l : a - l, ew ? b - l : b + l, top - 0.2, top, ew ? p - l : p + l, ew ? q + l : q - l, 0, SIDES_TOP | B);
  else g.cube(a - l, b + l, top - 0.2, top, p - l, q + l, 0.02);
  if (!g.close) return;
  g.use(cap, 0.7);
  const len = ew ? b - a : q - p;
  for (let d = 1.5; d < len - 0.4; d += 1.5) {
    if (ew) { const x = a + d; g.lid(x - 0.008, x + 0.008, top + 0.004, p - l, q + l); g.front(x - 0.008, x + 0.008, top - 0.2, top, q + l + 0.004); g.back(x - 0.008, x + 0.008, top - 0.2, top, p - l - 0.004); }
    else { const z = p + d; g.lid(a - l, b + l, top + 0.004, z - 0.008, z + 0.008); g.side(b + l + 0.004, top - 0.2, top, z - 0.008, z + 0.008, 1); g.side(a - l - 0.004, top - 0.2, top, z - 0.008, z + 0.008, -1); }
  }
}

function stained(g: Pen, wall: Surf, a: P2, b: P2, foot: number, top: number) {
  const e = edgeAB(a, b), len = e.len, seed = a[0] * 0.7 + a[1] * 1.3;
  const clean = shade(wall.c, 1.12), dirt = 0x5a554c;
  g.to(e);
  g.use(wall);
  const us = [0], step = g.close ? 0.09 : 0.18;
  for (let x = step, i = 0; x < len - step * 0.5; x += step * (0.6 + 0.8 * hash(i++, seed))) us.push(x / len);
  us.push(1);
  const vs = g.close ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.35, 0.7, 1];
  const col = new Map(us.map((u, i) => [u, i]));
  tinted(g, 0, len, foot, top, 0.004, us, vs, clean, dirt, (u, v) => {
    const x = u * len + seed, i = col.get(u)!, q = hash(i * 1.7, seed), s = i % 2 ? 0 : clamp01((q - 0.25) * 1.6), reach = 0.4 + 0.8 * hash(i, seed + 2);
    const run = s * clamp01(1.15 - (1 - v) / reach) * (0.55 + 0.7 * cloud(x * 0.5, 3.3));
    const damp = clamp01(1 - v * 3) * (0.15 + 0.35 * cloud(x * 0.7, 5.5));
    return 0.85 * run + damp + 0.2 * cloud(x * 0.35, v * 1.5);
  });
  if (g.close) { g.use(wall, 0.7); for (let x = 3; x < len - 1; x += 3) g.front(x - 0.01, x + 0.01, foot, top, 0.008); }
  g.to(WORLD);
}

const LITTER = [0xb07a40, 0xc89450, 0x94643a, 0xd0aa68, 0xa0603a].map((c) => paint(c));
function litter(g: Pen, x0: number, x1: number, z0: number, z1: number, y: number) {
  const n = Math.round((x1 - x0) * (z1 - z0) * (g.close ? 34 : 10)), big = g.close ? 1.2 : 1.6;
  for (let i = 0; i < n; i++) {
    const x = x0 + 0.12 + (x1 - x0 - 0.24) * hash(i, x0), z = z0 + 0.12 + (z1 - z0 - 0.24) * hash(i, z0 + 4.4), q = hash(i * 1.1, 9.2);
    if (cloud(x * 0.8, z * 0.8) < 0.25 + 0.35 * q) continue;
    const r = (0.05 + 0.05 * hash(i, 2.2)) * big, an = q * 40, cs = Math.cos(an) * r, sn = Math.sin(an) * r, h = y + 0.04 + 0.012 * q;
    g.use(LITTER[i % LITTER.length], 0.85 + 0.3 * q).quad([x - cs, h, z - sn, x - sn * 0.6, h + 0.015, z + cs * 0.6, x + cs, h + 0.01, z + sn, x + sn * 0.6, h, z - cs * 0.6], 0, 1, 0);
  }
}

function build(f: Lay) {
  if (f.m.masses.length !== 4 || !f.wall(0, 'E', -415) || !f.wall(3, 'N', 452) || !f.wall(2, 'E', -380) || !f.wall(2, 'W', -366)) return;
  const st = f.m.detail![0].style;
  CAST = material('cast_stone_smooth', '#ddd5c4', CAST);
  PALE = material('cast_stone_smooth', '#d8d0be', PALE);
  const C: Ctx = { f, brick: st.wall };
  f.strip();
  const W = (p: number, d: 'N' | 'E' | 'S' | 'W', t?: number) => f.wall(p, d, t)!;
  const door = (w: Side, t: number) => f.doorsOn(w).find((o) => Math.abs(o.s - w.s(t)) < 1.5);

  const nS = W(0, 'S'), nN = W(0, 'N'), nW = W(0, 'W'), nE = W(0, 'E');
  const lW = W(1, 'W'), lE = W(1, 'E');
  const sS = W(2, 'S', 470), sN = W(2, 'N', 470), sW = W(2, 'W', -366), sE = W(2, 'E', -380), eW = W(2, 'W', -380), eN = W(2, 'N', 497), eS = W(2, 'S', 498);
  const each = (w: Side, t: number, fn: (o: Door) => void) => { const o = door(w, t); if (o) fn(o); };
  each(lW, -384, (o) => entrance(C, lW, o));
  each(lW, -405.5, (o) => sideDoor(C, lW, o, 0.5));
  each(lW, -372.1, (o) => sideDoor(C, lW, o, 0.45, false, 1.4, true, true));
  each(lE, -406, (o) => sideDoor(C, lE, o, 0.3));
  each(nW, -411.5, (o) => sideDoor(C, nW, o, 0, true));
  each(nE, -415, (o) => sideDoor(C, nE, o, 0, true));
  each(sE, -390.5, (o) => sideDoor(C, sE, o, 0.3));
  each(sN, 462.15, (o) => { o.s = sN.s(462.15); sideDoor(C, sN, o, 0.15); });
  each(sS, 458.1, (o) => { sideDoor(C, sS, o, 0.1, false, 1.4, false); southPorch(C, sS, o); });

  columns(C, nS, 406.4, 16, 2.78, 1, 7);
  columns(C, nS, 463.2, 2, 2.6, 1, 7);
  columns(C, nS, 452.2, 3, 3.3, 5, 7);
  columns(C, nN, 405.6, 16, 2.8, 1, 7);
  columns(C, nN, 457.6, 3, 2.8, 1, 7);
  stair(C, nW, -410.6, 2, 7);
  stair(C, nE, -410.6, 2, 7);
  plinth(C, nS, sill(1) - UNDER);
  plinth(C, nN, 1.3);
  for (const w of [nW, nE]) plinth(C, w, 0.9);
  vents(C, nN, [...Array.from({ length: 16 }, (_, i) => 405.6 + i * 2.8), 457.6, 460.4, 463.2], 0.5);
  vents(C, nS, Array.from({ length: 16 }, (_, i) => 406.4 + i * 2.78), 0.8, 0.8, 0.6);

  const tN = W(3, 'N');
  stair(C, tN, 454.2, 1, 7, 1.4, 1.3);
  f.one(tN, tN.s(454.2), 22.4, 1.2, 1.0, PLAIN);
  const roof0 = nS.top, top3 = tN.top + 0.3;
  f.world(nS.i, (g) => {
    g.use(CONC).cube(449.5, 455.7, top3 - 0.2, top3 + 0.06, -419.7, -413.1, 0.01);
    if (g.lod < 2) g.use(paint(0x6c6a68, SURF.membrane)).lid(449.8, 455.4, top3 + 0.07, -419.4, -413.4);
    if (g.hi) {
      g.use(paint(0x5a4a42, SURF.metal)).front(451, 452, roof0, roof0 + 2.1, -413.18);
      louvre(g, 453, 454.8, roof0 + 1, roof0 + 2.2, paint(0x8a8580, SURF.metal), -413.2);
    }
  });

  const P = 2.85, z0 = -402.6;
  columns(C, lW, z0, 10, P, 2, 3, { ledge: true, under: 0.08 });
  columns(C, lW, z0 + 10 * P, 1, 2.2, 2, 3, { ledge: true, under: 0.08, w: 1.3 });
  columns(C, lE, z0, 11, P, 2, 3, { ledge: true, under: 0.08 });
  const gy0 = FLOOR + 0.15, gy1 = CEIL - 0.25;
  for (const [w, spans] of [[lW, [[-403.6, -399.2], [-398.2, -393.6], [-392.6, -387.8], [-380.2, -377.6], [-376.6, -373.2]]], [lE, [[-403.6, -399.2], [-398.2, -393.6], [-392.6, -388], [-387, -382.4], [-381.4, -376.8], [-375.8, -372.4]]]] as [Side, number[][]][]) {
    const ss = spans.map(([a, b]) => w.span(a, b)).sort((p, q) => p[0] - q[0]);
    for (const [a, b] of ss) ribbon(C, w, a, b, gy0, gy1);
    for (let i = 0; i + 1 < ss.length; i++) {
      const a = ss[i][1], b = ss[i + 1][0];
      if (b - a > 1.5 || b - a < 0.3) continue;
      f.on(w.i, w.e, (g) => {
        g.use(PALE).box(a, b, gy0 - 0.05, gy1 + 0.05, 0, g.lod > 1 ? 0.05 : 0.02, 0, SIDES);
        if (g.hi) { g.use(PALE, 0.78); for (const v of [0.8, 1.65]) g.front(a, b, gy0 + v, gy0 + v + 0.012, 0.024); }
      });
    }
    plinth(C, w, FLOOR - 0.05, w === lW ? [w.span(-373.3, -372.5)] : []);
    const [a, b] = w.span(-407.5, -404.1);
    f.coat(w, a, b, 0, w.top, PALE);
    f.grid(w, a, sill(2) - 0.4, 1, 2, { w: 2.0, h: WH, pitch: b - a, floorH: F, sill: 0.4, look: PLAIN, wall: PALE });
    f.on(w.i, w.e, (g) => {
      if (g.lod > 1) return;
      g.use(ALU);
      for (const x of [a + 0.08, b - 0.08]) g.box(x - 0.06, x + 0.06, FLOOR, w.top - 0.1, 0, 0.06, 0, SIDES);
    });
  }

  columns(C, sN, 463.0, 11, 2.72, 0, 4, { court: true });
  columns(C, sN, 452.2, 3, 3.3, 4, 4);
  columns(C, eW, -390.4, 7, 2.8, 0, 4, { court: true });
  columns(C, sE, -387.8, 8, 2.8, 0, 4);
  columns(C, sS, 461.6, 11, 2.8, 0, 4);
  columns(C, sS, 447.0, 1, 2.8, 1, 4);
  columns(C, sS, 453.5, 1, 2.8, 2, 4);
  columns(C, sW, -368.0, 2, 3.0, 2, 4, { ledge: true, under: 0.08 });
  stair(C, sW, -366.5, 1, 1, 1.5, 1.7);
  columns(C, eS, 498.4, 1, 2.8, 1, 4);
  columns(C, eN, 494.6, 1, 2.8, 1, 4);
  for (const w of f.walls(2)) plinth(C, w, w.e === sW.e ? 0.95 : 0.2);

  for (const p of [0, 1, 2]) for (const w of f.walls(p)) cornice(C, w);

  f.world(nS.i, (g) => {
    if (g.hi) for (let x = 408; x < 466; x += 5.6) if (x < 448 || x > 457) roofFan(g, x, -412.8, roof0);
    roofUnit(g, 420, -410.5, roof0, 2.2, 1.2, 1);
  });
  f.world(lW.i, (g) => {
    if (g.hi) for (let z = -400; z < -374; z += 5.7) roofFan(g, 455.5, z, lW.top, 0.3);
    roofUnit(g, 454, -404.5, lW.top, 2.4, 1.3, 1.1);
  });
  f.world(sS.i, (g) => {
    for (let x = 463; x < 492; x += g.hi ? 5.6 : 11.2) roofFan(g, x, -366.8, sS.top, 0.3);
    for (let z = -388; z < -372; z += g.hi ? 5.6 : 11.2) roofFan(g, 496.8, z, sS.top, 0.3);
    g.use(C.brick).cube(456, 459, sS.top - 0.1, sS.top + 2.6, -366.5, -363.5, 0, SIDES);
    g.use(CONC).cube(455.9, 459.1, sS.top + 2.5, sS.top + 2.72, -366.6, -363.4, 0.01);
    roofUnit(g, 450, -366.8, sS.top);
  });

  const benches = [-400.5, -397.3, -392.5].map((z) => [lW.s(z), f.ground(lW.e, lW.s(z), 5.2)]);
  f.on(lW.i, lW.e, (g) => { for (const [s, y] of benches) bench(g, s, 5.2, y); }, true);
  const bowls: P3[] = [[411, -395], [419.6, -395.2], [428.6, -395]].map(([x, z]) => [x, f.groundAt(x, z), z]);
  const at = (x: number, z: number): P3 => [x, f.groundAt(x, z), z];
  const [bx0, by0, bz0] = at(474.2, -399.9);
  const T3 = [at(467.6, -401.2), at(471.6, -398.4), at(467.9, -396.9), at(478.6, -397.4)];
  const [gx, gy, gz] = at(476.4, -399.6), [mx, my, mz] = at(475.6, -396.3);
  f.world(lW.i, (g) => {
    for (const [x, y, z] of T3) table(g, x, z, y);
    for (const [x, y, z] of bowls) bowl(g, x, z, y);
    bin(g, bx0, bz0, by0);
    const hi = 1.6, lo = 0.95, fill = 0.85;
    brickWall(g, C.brick, 468.95, -405.0, 468.95, -402.8, hi);
    brickWall(g, C.brick, 469.15, -403.0, 472.15, -403.0, hi, true);
    brickWall(g, C.brick, 472.35, -403.2, 472.35, -400.6, hi);
    brickWall(g, C.brick, 472.55, -400.8, 486.8, -400.8, lo, true);
    brickWall(g, C.brick, 487.0, -402.9, 487.0, -400.6, lo);
    brickWall(g, C.brick, 475.6, -402.7, 486.8, -402.7, lo, true);
    brickWall(g, C.brick, 475.4, -405.0, 475.4, -402.5, lo);
    brickWall(g, C.brick, 469.15, -404.8, 475.2, -404.8, lo, true);
    if (g.col) { g.solid(469, 475.4, -1, fill, -404.8, -403); g.solid(472.35, 487, -1, fill, -403, -400.8); }
    else { g.use(paint(0x4a3a2c, SURF.gravel)); g.lid(469, 475.4, fill - 0.02, -404.8, -403); g.lid(472.35, 487, fill - 0.02, -403, -400.8); }
    const bx = 463.0, z0 = -401, z1 = -378, soil = 1.12, cap = soil + 0.08, wall = paint(0xb0aba1, SURF.concrete), earth = paint(0x4a3a2c, SURF.gravel);
    g.use(wall);
    if (g.col) g.solid(461, bx, -1, cap, z0, z1);
    else {
      g.cube(bx - 0.22, bx, -1, cap, z0, z1, 0, SIDES_TOP);
      for (const z of [z0, z1 - 0.22]) g.cube(461, bx - 0.22, -1, cap, z, z + 0.22, 0, SIDES_TOP);
      g.use(earth).lid(461, bx - 0.22, soil - 0.02, z0 + 0.22, z1 - 0.22);
      if (g.hi) {
        stained(g, wall, [bx, z1], [bx, z0], 0.2, cap);
        stained(g, wall, [461, z1], [bx, z1], 0.2, cap);
        stained(g, wall, [bx, z0], [461, z0], 0.2, cap);
        litter(g, 461, bx - 0.22, z0 + 0.22, z1 - 0.22, soil);
      }
    }
    if (g.hi) { Craft.extra(g.at, [gx, gy, gz], 'grill', { face: [0, 1] }); Craft.table(g.at, [mx, my, mz], { kind: 'round', size: 0.55 }); }
  }, true);
  f.world(sS.i, (g) => {
    const ex = 488.9, e0 = -386.4, sx = 474, s0 = -374.2, es = 0.42, ec = es + 0.06, t = 0.2;
    const wall = paint(0xb0aba1, SURF.concrete), earth = paint(0x4a3a2c, SURF.gravel);
    g.use(wall);
    if (g.col) { g.solid(ex, 492, -1, ec, e0, -371); g.solid(sx, ex, -1, ec, s0, -371); }
    else {
      g.cube(ex, ex + t, -1, ec, e0, s0 + t, 0, SIDES_TOP);
      g.cube(ex + t, 492, -1, ec, e0, e0 + t, 0, SIDES_TOP);
      g.cube(sx, ex, -1, ec, s0, s0 + t, 0, SIDES_TOP);
      g.cube(sx, sx + t, -1, ec, s0 + t, -371, 0, SIDES_TOP);
      g.use(earth);
      g.lid(ex + t, 492, es - 0.02, e0 + t, -371); g.lid(sx + t, ex + t, es - 0.02, s0 + t, -371);
      if (g.hi) {
        stained(g, wall, [ex, e0], [ex, s0], -0.25, ec);
        stained(g, wall, [492, e0], [ex, e0], -0.25, ec);
        stained(g, wall, [ex, s0], [sx, s0], -0.25, ec);
        stained(g, wall, [sx, s0], [sx, -371], -0.25, ec);
        litter(g, ex + t, 492, e0 + t, -371, es); litter(g, sx + t, ex + t, s0 + t, -371, es);
      }
    }
  }, true);
}

export default laid('osm:way/142439010', (st) => { st.parapet = 0.3; st.trim = CONC; }, build);

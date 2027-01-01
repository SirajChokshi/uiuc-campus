
import type { RoofPlan } from '../roof.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import { GLOW, MODE, edgeAB, hash, P, PAVING, SIDES, STEEL, SURF, T, exposed, laid, leaves, minus, paint, pt2, reader, roofFan, roofUnit, wallPack, type Door, type Lay, type P2, type P3, type Pen, type Side, type Surf, type Win } from './_astronomy-building-kit.ts';

const EAVE = 8.4, RISE = 2.1, RUN = 4.6, OVER = 0.1;
const SKIN = 0.08;
const SILL = [0.95, 5.6], WH = [1.8, 1.6], REC = 0.22;
const FRAME = 0xc9c3b5;
const APRON = paint(0xb3aea4, SURF.concrete), LAMPGLASS = paint(0xd8b27a, SURF.lamp);
const STONE = paint(0xdccfb6, SURF.dressed), CREAM = paint(0xe2dccd), WHITE = paint(0xe8e8e4, SURF.metal), GUTTER = paint(0x6f6a64, SURF.metal);
const HUNG: CW.WindowOpts = { kind: 'hung', grid: [1, 1], frame: FRAME, frameW: 0.05, mullion: 0.08, depth: REC, sill: false, blinds: 0.4, blindKind: 'fine', blindSurf: 0xc8c3b6, lit: 0.45 };
const SASH = paint(FRAME);

interface Ctx { f: Lay; brick: Surf; roof: Surf; glass: Win;   holes: Map<Side, [number, number, number, number][]> }
const hole = (C: Ctx, W: Side, a: number, b: number, y0: number, y1: number) => { const l = C.holes.get(W) ?? []; l.push([a, b, y0, y1]); C.holes.set(W, l); };

const CLINKER = paint(0x241c1a);
const LONG = 0.2032, HIGH = LONG / 3, JOINT = 0.005;
function headers(C: Ctx, W: Side, a: number, b: number, o: number, per = 1.7, lo = 1.0, hi = EAVE - 0.32, roof?: (x: number) => number) {
  const holes = C.holes.get(W) ?? [], seed = W.e.a[0] * 0.37 + W.e.a[1] * 0.11 + a + lo, lift = o ? C.f.m.base : 0;
  const n = Math.round((b - a) * (hi - lo) * per), list: P3[] = [], used = new Set<number>();
  for (let i = 0; i < n; i++) {
    const row = Math.floor((lo + (hi - lo) * hash(seed, i * 1.3) + lift) / HIGH), shift = (((row % 2) + 2) % 2) * 0.5;
    const col = Math.floor((a + (b - a) * hash(i, seed)) / LONG + shift), q = hash(i * 0.7, seed + 3);
    const x = (col - shift + (q < 0.5 ? 0 : 0.5)) * LONG, y = row * HIGH - lift, key = row * 4096 + col;
    if (used.has(key) || x < a + 0.02 || x + LONG / 2 > b - 0.02 || y < lo - 0.03 || y + HIGH > hi + 0.03) continue;
    if (roof && y + HIGH > Math.min(roof(x), roof(x + LONG / 2))) continue;
    if (!roof && COURSES.some(([y0, y1]) => y + HIGH > y0 && y < y1)) continue;
    if (holes.some(([p, r, l, h]) => x + LONG / 2 > p && x < r && y + HIGH > l && y < h)) continue;
    used.add(key);
    list.push([x, y, (q * 2) % 1]);
  }
  C.f.on(W.i, W.e, (g) => {
    if (!g.hi) return;
    for (const [x, y, q] of list) g.use(CLINKER, 0.8 + 0.8 * q).front(x + JOINT, x + LONG / 2 - JOINT, y + JOINT, y + HIGH - JOINT, o + 0.006);
  });
}

function sashBars(g: Pen, a: number, b: number, y: number, h: number, n: number, o = 0) {
  if (!g.hi) return;
  const z = o - REC + 0.035, fw = 0.05, mw = 0.08, w = (b - a - 2 * fw - (n - 1) * mw) / n, mid = y + h / 2, t = g.close ? 0.013 : 0.018;
  g.use(SASH);
  for (let i = 0; i < n; i++) {
    const l = a + fw + i * (w + mw), r = l + w, c = (l + r) / 2;
    g.front(c - t, c + t, y + fw, y + h - fw, z);
    for (const v of [y + h / 4, y + (3 * h) / 4]) g.front(l, r, v - t, v + t, z + 0.006);
    g.rail(mid, 0.08, l, r, o - REC + 0.09, z, 1, !g.close);
  }
}

function windows(C: Ctx, W: Side, list: [number, number][], floors = [0, 1], out = 0) {
  for (const [c, w] of list) for (const k of floors) {
    const y = SILL[k], h = WH[k], a = c - w / 2, b = c + w / 2;
    hole(C, W, a - 0.03, b + 0.03, y, y + h + 0.03);
    CW.place(C.f.m, W.w, { s0: a, s1: b, y0: y, y1: y + h }, { ...HUNG, lights: w > 1.8 ? 2 : 1, reveal: C.brick, ...(out ? { mount: 'open' as const, o: out } : {}) });
    C.f.on(W.i, W.e, (g) => {
      g.off = out;
      sashBars(g, a, b, y, h, w > 1.8 ? 2 : 1);
      if (g.hi) g.use(STONE).lid(a, b, y + 0.012, -REC + 0.04, 0);
      g.off = 0;
    });
  }
}

const COURSES: [number, number, number, boolean][] = [[-2.5, 0.95, 0.06, true], [SILL[0] + WH[0], SILL[0] + WH[0] + 0.18, 0.025, true], [SILL[1] - 0.45, SILL[1], 0.04, false], [SILL[1] + WH[1], SILL[1] + WH[1] + 0.18, 0.025, false], [EAVE - 0.3, EAVE - 0.14, 0.02, false]];

function bands(C: Ctx, W: Side, gaps: [number, number][] = [], short = false, grow: [number, number] = [0, 0]) {
  const runs = exposed(C.f, W, 4).map((r) => ({ ...r, s0: r.s0 < 0.05 ? r.s0 - grow[0] : r.s0, s1: r.s1 > W.e.len - 0.05 ? r.s1 + grow[1] : r.s1 }));
  const doors = C.f.doorsOn(W).map((o): [number, number] => [o.s - o.w / 2 - 0.12, o.s + o.w / 2 + 0.12]);
  const list = COURSES;
  C.f.on(W.i, W.e, (g) => {
    g.use(STONE);
    list.forEach(([y0, y1, d0, low], i) => {
      const d = d0 + (short ? SKIN : 0);
      const cut = [...(i ? gaps : []), ...(low && !short ? doors : [])];
      if (short && i === 0) cut.push(...gaps);
      if (short && (i === 1 || i === 3)) cut.push([1.4, W.e.len - 1.4]);
      if (short && i === 4) return;
      for (const r of runs) for (const [a, b] of minus(r.s0, r.s1, cut)) {
        const c0 = a === r.s0 ? r.c0 : 0, c1 = b === r.s1 ? r.c1 : 0;
        if (g.lod > 1) { if (i === 2 || i === 0) g.front(a, b, y0, y1, 0.06); continue; }
        g.course(a, b, i === 0 ? [[d, y0], [d, y1 - 0.05], [0, y1]] : [[0, y0], [d, y0], [d, y1], [0, y1]], c0, c1);
        if (g.close && i < 4) {
          g.use(STONE, 0.72);
          const lo = i ? y0 : 0, hi = i ? y1 : y1 - 0.05, step = i ? 1.5 : 1.2;
          for (let x = a + step; x < b - 0.2; x += step) g.front(x - 0.007, x + 0.007, lo, hi, d + 0.006);
          if (i === 0) g.front(a, b, 0.62, 0.632, d + 0.006);
          g.use(STONE);
        }
      }
    });
  });
}

const STEP = 0.35, PAV = 9.6;

function pavilion(C: Ctx, W: Side, a: number, b: number, list: [number, number][], gabled = false) {
  const holes = [...list].sort((p, q) => p[0] - q[0]).map(([c, w]): [number, number] => [c - w / 2, c + w / 2]);
  windows(C, W, list, [0, 1], STEP);
  const top = EAVE + 0.1;
  const first = a < 0.01;
  C.f.square(W, first ? a : b);
  C.f.on(W.i, W.e, (g) => {
    if (g.col) { g.solid(a, b, -2.5, top, 0, STEP); return; }
    g.use(C.brick);
    g.side(a, -2.5, top, first ? -0.3 : 0, STEP, -1); g.side(b, -2.5, top, first ? 0 : -0.3, STEP, 1);
    g.front(a, b, -2.5, SILL[0], STEP);
    g.front(a, b, SILL[0] + WH[0], SILL[1], STEP);
    g.front(a, b, SILL[1] + WH[1], top, STEP);
    for (const k of [0, 1]) for (const [u, v] of minus(a, b, holes)) g.front(u, v, SILL[k], SILL[k] + WH[k], STEP);
    if (!gabled) eave(C, g, a - OVER, b + OVER);
    g.use(STONE);
    COURSES.forEach(([y0, y1, d], i) => {
      if (g.lod > 1) { if (i === 2 || i === 0) g.front(a, b, y0, y1, STEP + 0.06); return; }
      g.wrap(a, b, STEP, i === 0 ? [[d, y0], [d, y1 - 0.05], [0, y1]] : [[0, y0], [d, y0], [d, y1], [0, y1]]);
      if (!g.close || i === 4) return;
      g.use(STONE, 0.72);
      const lo = i ? y0 : 0, hi = i ? y1 : y1 - 0.05, step = i ? 1.5 : 1.2;
      for (let x = a + step; x < b - 0.2; x += step) g.front(x - 0.007, x + 0.007, lo, hi, STEP + d + 0.003);
      if (i === 0) g.front(a, b, 0.62, 0.632, STEP + d + 0.003);
      g.use(STONE);
    });
  }, true);
}

function eave(C: Ctx, g: Pen, a0: number, b0: number) {
  const fall = RISE / RUN, ev = STEP + OVER, yE = EAVE - ev * fall, yW = EAVE + 0.3 * fall + 0.02;
  g.use(C.roof).quad([a0, yE, ev, b0, yE, ev, b0, yW, -0.3, a0, yW, -0.3], 0, 1, fall);
  if (g.lod > 1) return;
  g.use(GUTTER).front(a0, b0, yE - 0.09, yE + 0.01, ev);
  for (const [x, d] of [[a0, -1], [b0, 1]]) g.quad([x, yE - 0.09, ev, x, yE - 0.09, 0, x, EAVE + 0.02, 0, x, yE + 0.01, ev], d, 0, 0);
  g.use(CREAM, 0.9).lid(a0, b0, yE - 0.09, 0, ev, -1, 0.7);
}

function gable(C: Ctx, W: Side, a: number, b: number, knee: number, top: number, back: number, skin?: [number, number, number], fwd = 0) {
  const c = (a + b) / 2, out: P2[] = [[a, knee], [c, top], [b, knee]], t = 0.52, kw = 0.42, drop = 0.2;
  const slope = (top - knee) / (c - a);
  const inner: P2[] = [[a + kw, knee + kw * slope - t], [c, top - t], [b - kw, knee + kw * slope - t]];
  C.f.on(W.i, W.e, (g) => {
    g.off = fwd;
    g.use(C.brick).slab([[a, EAVE - 0.4], [b, EAVE - 0.4], [b, knee], [c, top], [a, knee]], -back, 0, true);
    if (skin && g.lod < 2) {
      const [l, r, h] = skin;
      g.sheet([[a, 0.9], [l, 0.9], [l, h], [r, h], [r, 0.9], [b, 0.9], [b, knee], [c, top], [a, knee]], SKIN);
      g.side(a, 0.9, knee, 0, SKIN, -1); g.side(b, 0.9, knee, 0, SKIN, 1);
    }
    const o = (g.lod > 1 ? 0.08 : 0.06) + (skin ? SKIN : 0);
    g.use(STONE);
    for (let i = 0; i < 2; i++) {
      const [p, q, r, s] = [out[i], out[i + 1], inner[i + 1], inner[i]];
      const low = knee - t - drop;
      if (i === 0) { g.poly([[a, low], [s[0], low], [s[0], knee + kw * slope], p], o); g.poly([s, r, q, [s[0], knee + kw * slope]], o); }
      else { g.poly([[r[0], low], [b, low], q, [r[0], knee + kw * slope]], o); g.poly([s, r, [r[0], knee + kw * slope], p], o); }
      if (g.lod < 2) {
        g.quad([s[0], s[1], o, r[0], r[1], o, r[0], r[1], 0, s[0], s[1], 0], 0, -1, 0, 0.7);
        g.quad([p[0], p[1], o, q[0], q[1], o, q[0], q[1], -0.4, p[0], p[1], -0.4], 0, 1, 0);
        const x = i ? r[0] : s[0], edge = i ? b : a;
        g.lid(Math.min(x, edge), Math.max(x, edge), low, 0, o, -1, 0.7);
        g.side(x, low, low + drop, 0, o, i ? -1 : 1);
        g.use(C.roof).quad([p[0], p[1] + 0.01, -0.4, q[0], q[1] + 0.01, -0.4, q[0], q[1] + 0.01, -back, p[0], p[1] + 0.01, -back], 0, 1, 0);
        g.use(STONE);
      }
      if (!g.hi) continue;
      const lip = 0.12, lo2 = o + 0.035;
      g.use(STONE, 1.04);
      g.poly([[p[0], p[1] - lip], [q[0], q[1] - lip], q, p], lo2);
      g.quad([p[0], p[1] - lip, lo2, q[0], q[1] - lip, lo2, q[0], q[1] - lip, o, p[0], p[1] - lip, o], 0, -1, 0, 0.7);
      g.quad([p[0], p[1], lo2, q[0], q[1], lo2, q[0], q[1], o, p[0], p[1], o], 0, 1, 0);
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, depth = t * Math.abs(ux);
      g.use(STONE, 0.7);
      for (const u of [0.3, 0.55, 0.8]) {
        const x = p[0] + dx * u, y = p[1] + dy * u, ex = x + uy * depth, ey = y - ux * depth, w = 0.009;
        g.quad([x - ux * w, y - uy * w, o + 0.004, x + ux * w, y + uy * w, o + 0.004, ex + ux * w, ey + uy * w, o + 0.004, ex - ux * w, ey - uy * w, o + 0.004], 0, 0, 1);
      }
      g.use(STONE);
    }
    if (g.lod < 2) { g.side(a - 0.01, knee - t - drop, knee, -0.4, o, -1); g.side(b + 0.01, knee - t - drop, knee, -0.4, o, 1); }
    g.off = 0;
  });
}

function lantern(g: Pen, s: number, y: number) {
  if (g.lod > 1) return;
  const o = 0.42, r = 0.2, hex = (p: P2[]) => g.lathe(s, o, p.map(([q, v]): P2 => [q, y + v]), 6, 1, true);
  g.use(CREAM);
  g.block(s - 0.06, s + 0.06, y - 0.56, y - 0.4, 0, SKIN + 0.04, 0.01);
  g.bar([s, y - 0.48, SKIN], [s, y - 0.48, o + 0.025], 0.05, 0.05, 1, true);
  g.bar([s, y - 0.56, o], [s, y - 0.28, o], 0.05, 0.05, 1, true);
  hex([[0, -0.34], [0.05, -0.33], [0.07, -0.27], [0.21, -0.19], [0.23, -0.19], [0.23, -0.15], [0.19, -0.15]]);
  hex([[0.19, 0.15], [0.24, 0.15], [0.24, 0.19], [0.08, 0.29], [0.04, 0.3], [0.03, 0.35], [0, 0.37]]);
  g.use(LAMPGLASS); hex([[r, -0.15], [r, 0.15]]);
  if (!g.hi) return;
  g.use(CREAM);
  for (let k = 0; k < 6; k++) { const i = Math.cos(k * 1.0472) * r, j = Math.sin(k * 1.0472) * r; g.bar([s + i, y - 0.16, o + j], [s + i, y + 0.16, o + j], 0.028); }
}

const HW = 0.95, JAMB = 0.38;

function entry(C: Ctx, W: Side, o: Door) {
  const { f } = C, c = W.e.len / 2, hw = HW, fw = 0.07;
  o.w = 2 * (hw - 0.05 - fw); o.s = c; o.h = 2.15; o.rise = 0; o.leaf = 'glass';
  f.plainDoor(o, FRAME);
  const y = f.floor(o), ceil = y + 2.95, D = 2.1, J = JAMB, face = 0.1 + SKIN;
  f.recess(W, o, c - hw, c + hw, ceil, D, C.brick);
  const mouth = f.ground(W.e, c, face) + 0.03, sillY = Math.max(y, f.ground(W.e, c, -D), mouth - 0.06) + 0.08;
  const w0 = SILL[1], w1 = 8.45, w2 = 9.1, ww = hw, X = hw + J;
  const pane = f.styleId({ ...C.glass, mode: MODE.punched, w: 2 * ww, h: w2 - w0, floorH: w2 - w0, sill: 0, recess: 0.05, cols: 1, rows: 1, trimBits: 0, frameW: 0.07, lift: 0, fit: 0, uneven: 0, band: 0, group: 1, lit: 0.5, base: undefined, keep: undefined, slab: undefined, splay: undefined });
  f.on(W.i, W.e, (g) => {
    leaves(g, o, CREAM, {
      kind: 'glazed', frame: CREAM, metal: STEEL, handle: 'pull', kick: false, frameW: fw, bottom: 0.22, rail: 0.16, stile: 0.1, leaves: 2,
      layout: [{ h: 0.58, glass: [2, 3] }, { h: 0.42, glass: [2, 2] }], transom: { h: ceil - y - o.h - 0.16, lights: 2, whole: true },
    });
    if (g.col) return;
    const rake = (w2 - w1) / ww, lift = J * Math.hypot(1, rake), pk = w2 + lift, up = pk - X * rake;
    g.use(STONE);
    g.front(c - X, c - hw, y - 1, w1, face); g.front(c + hw, c + X, y - 1, w1, face); g.front(c - hw, c + hw, ceil, w0, face);
    g.poly([[c - X, w1], [c - ww, w1], [c - X, up]], face);
    g.poly([[c + ww, w1], [c + X, w1], [c + X, up]], face);
    g.poly([[c - ww, w1], [c, w2], [c, pk], [c - X, up]], face);
    g.poly([[c, w2], [c + ww, w1], [c + X, up], [c, pk]], face);
    g.frameOn([[c - X, y - 1], [c - X, up], [c, pk], [c + X, up], [c + X, y - 1]], [[0, face], [0, 0]]);
    g.ring(c - hw, c + hw, y - 1, ceil, face, 0, -0.0, true, 1, 0.9, SIDES | T);
    g.use(STONE, 0.9).lid(c - hw, c + hw, ceil - 0.01, -D, 0, -1, 0.7);
    g.use(C.brick).ring(c - hw + 0.02, c + hw - 0.02, 1.0, ceil - 0.01, 0, 0, -D, true, 0.95, 0.8, SIDES);
    g.use(STONE).ring(c - hw + 0.05, c + hw - 0.05, y - 1, 1.05, 0, 0, -D, true, 0.95, 0.8, SIDES);
    g.front(c - hw, c - hw + 0.05, y - 1, 1.05, 0); g.front(c + hw - 0.05, c + hw, y - 1, 1.05, 0);
    g.lid(c - hw, c - hw + 0.05, 1.05, -D, 0); g.lid(c + hw - 0.05, c + hw, 1.05, -D, 0);
    g.use(APRON).quad([c - hw, sillY, -D, c + hw, sillY, -D, c + hw, mouth, face, c - hw, mouth, face], 0, 1, 0, 0.8, 1);
    const z = 0.02 + SKIN;
    const B0 = w0 + g.base, B1 = w1 + g.base + 0.05, B2 = w2 + g.base + 0.05;
    g.m.paint(STONE, pane, 2 * ww).wall(W.e, c - ww, c, B0, B1, 0, 0, z, B2);
    g.m.wall(W.e, c, c + ww, B0, B2, ww, 0, z, B1);
    g.use(STONE);
    g.frameOn([[c - ww, w0], [c - ww, w1], [c, w2], [c + ww, w1], [c + ww, w0]], [[0, z], [0, face]]);
    g.quad([c - ww, w0 + 0.03, z, c + ww, w0 + 0.03, z, c + ww, w0, face, c - ww, w0, face], 0, 1, 0.2);
    if (g.lod > 1) return;
    g.use(CREAM);
    const fo = z + 0.05, tier = (w1 - w0 - 0.3) / 2;
    g.frameOn([[c - ww + 0.08, w0], [c - ww + 0.08, w1 - 0.03], [c, w2 - 0.1], [c + ww - 0.08, w1 - 0.03], [c + ww - 0.08, w0]], [[0, fo], [0.08, fo]]);
    g.post(c, 0.12, w0, w2 - 0.05, fo + 0.015, z, 1, !g.hi);
    for (const v of [w0 + 0.07, w0 + tier, w0 + 2 * tier]) g.rail(v, 0.09, c - ww, c + ww, fo - 0.01, z, 1, !g.hi);
    for (const d of [-1, 1]) g.front(c + (d * ww) / 2 - 0.016, c + (d * ww) / 2 + 0.016, w0, (w1 + w2) / 2 - 0.05, z + 0.02);
    g.use(CREAM, 0.95).front(c - hw, c + hw, y - 0.5, ceil, -D + 0.006, 0.85);
    if (g.hi) {
      g.use(STONE, 0.75);
      for (const d of [-1, 1]) for (const q of [-1.4, -0.7]) g.side(c + d * (hw - 0.056), y, 1.05, q - 0.007, q + 0.007, -d);
    }
    reader(g, c + X + 0.18, y, SKIN);
    if (g.hi) {
      const ph = (w0 - 0.45 - ceil) / 3, pw = (2 * hw) / 3, jo = face + 0.008, j = 0.007;
      g.use(STONE, 0.7);
      for (let i = 1; i < 3; i++) g.front(c - hw + i * pw - j, c - hw + i * pw + j, ceil, w0, jo);
      for (let k = 1; k < 3; k++) g.front(c - hw, c + hw, ceil + k * ph - j, ceil + k * ph + j, jo);
      g.front(c - X, c + X, w0 - 0.45 - j, w0 - 0.45 + j, jo);
      for (const d of [-1, 1]) g.front(c + d * hw - j, c + d * hw + j, ceil, w0, jo);
      for (const d of [-1, 1]) {
        const x = c + d * (hw + J / 2);
        for (const v of [1.0, 1.75, 2.5, ceil, ceil + ph, ceil + 2 * ph, w0, w0 + 0.95, w0 + 1.9, w1]) g.front(x - J / 2, x + J / 2, v, v + 2 * j, jo);
        const m = c + (d * ww) / 2, v = (w1 + w2) / 2; g.front(m - j, m + j, v, v + lift, jo);
      }
      g.use(CREAM).lathe(c, -0.9, [[0.12, ceil - 0.025], [0.17, ceil - 0.025], [0.17, ceil - 0.01]], 12);
      g.use(GLOW).lathe(c, -0.9, [[0, ceil - 0.04], [0.12, ceil - 0.025]], 12);
    }
    const lit = Lights.frame(g.k, W.e);
    for (const d of [-1, 1]) {
      lantern(g, c + d * (X + 0.36), ceil + 0.3);
      Lights.wash(lit, c + d * (X + 0.36), ceil + 0.3, 0.45, { range: 5, intensity: 2 });
    }
    Lights.downlight(lit, c, ceil - 0.1, -0.9, { range: 6, spread: 120, intensity: 1.6, back: 2.6 });
    g.k.castLight(g.W(c, ceil - 0.4, 2.2), { color: 0xffc890, intensity: 4.5, range: 16 });
  });
}

function landing(C: Ctx, W: Side) {
  const { f } = C, c = W.e.len / 2, y0 = f.ground(W.e, c, 0.2) + 0.03, y1 = f.ground(W.e, c, 0.9) - 0.02;
  f.on(W.i, W.e, (g) => g.use(APRON).slopeO(c - HW, c + HW, y0, y1, 0.1, 0.9, y0 - 0.5), true);
}

const BAY_C = 14.6, BAY_W = 1.3, BAY_D = 0.9;
const PIPE = { kind: 'picket' as const, h: 1.05, gap: 0.13, pitch: 2.0, round: true, surf: WHITE, infill: paint(0xe2e2de) };
const TOP = 0.6;

function rearPier(C: Ctx, W: Side) {
  const l = BAY_C - BAY_W, r = BAY_C + BAY_W, d = BAY_D, top = EAVE - 0.1;
  C.f.on(W.i, W.e, (g) => {
    if (g.col) { g.solid(l, r, -2, top, 0, d); return; }
    g.use(C.brick).block(l, r, -2, top, 0, d, 0, 1, SIDES);
    g.use(STONE);
    for (const [v0, v1, p] of [...COURSES.slice(0, 4), [top - 0.32, top, 0.06]]) {
      if (g.lod > 1) g.front(l, r, v0, v1, d + 0.06); else g.wrap(l, r, d, [[0, v0], [p, v0], [p, v1], [0, v1]]);
    }
    g.use(C.roof).lid(l, r, top, -0.4, d);
  }, true);
}

function dock(C: Ctx, W: Side) {
  const { f } = C, doors = f.doorsOn(W), top = TOP, D = 3.8, len = W.e.len;
  for (const o of doors) {
    f.plainDoor(o, FRAME);
    o.leaf = 'metal'; o.color = 0xd8d4ca;
    o.rise = top - (o.ground - f.m.base);
    (f.m.terraces ??= []).push({ at: pt2(W.e, o.s, 1), tx: W.e.tx, tz: W.e.tz, hw: 1.5, hd: 1.5, top: o.ground + o.rise });
  }
  const a = len - 6.2, st0 = 0.5, st1 = 2.5, sl = f.ground(W.e, a - 2.2, 1.5);
  const side = edgeAB(pt2(W.e, a, 0), pt2(W.e, a, D)), at = doors.length ? doors[0].s : len - 1.5;
  f.on(W.i, W.e, (g) => {
    g.use(PAVING).deck(a, len, top, 0, D, -2);
    g.deck(-STEP, BAY_C - BAY_W, top, 0, WALK, -2);
    const end = a - g.to(side).flight(st0, st1, top, sl, 0);
    g.to(W.e);
    if (!g.col && g.hi) {
      g.use(PAVING, 0.72);
      for (let x = 2.4; x < len - 0.5; x += 2.4) {
        if (x > BAY_C - BAY_W - 0.2 && x < a + 0.5) continue;
        const q = x < a ? WALK : D;
        g.front(x - 0.01, x + 0.01, -1, top - 0.02, q + 0.006);
        g.lid(x - 0.01, x + 0.01, top + 0.006, 0.05, q - 0.02);
      }
    }
    const i = D - 0.08;
    g.railing([[a + 0.08, top, st1], [a + 0.08, top, i], [len - 0.08, top, i], [len - 0.08, top, 0.1]], PIPE);
    g.railing([[a + 0.08, top, 0.1], [a + 0.08, top, st0]], PIPE);
    for (const q of [st0, st1]) g.handrail([[a + 0.08, top, q], [end - 0.34, sl, q]], { fill: 'picket', surf: WHITE, ends: ['join', 'loop'] });
    g.k.castLight(g.W(at, top + 2.4, 1.0), { intensity: 1.5, range: 8 });
    for (const o of doors) {
      leaves(g, o, CREAM, { leaves: 1 });
      wallPack(g, o.s, top + o.h + 0.3, 0.03);
    }
  }, true);
}

const WALK = 1.8;

function eastRamp(C: Ctx, W: Side) {
  const { f } = C, top = TOP, D = STEP + 1.8, head = W.e.len, end = head + WALK, foot = head - 11, low = f.ground(W.e, foot, 0.9);
  f.on(W.i, W.e, (g) => {
    g.use(PAVING).deck(head, end, top, 0, D, -2);
    g.slopeS(foot, head, low - 0.02, top, 0, D, -2);
    const i = D - 0.08, rail = PIPE;
    g.railing([[foot, low, i], [head, top, i], [end - 0.08, top, i], [end - 0.08, top, -1.5]], rail);
    g.railing([[foot, low, STEP + 0.1], [head - 0.3, top - 0.03, STEP + 0.1]], rail);
    if (g.col || !g.hi) return;
    g.use(PAVING, 0.72);
    for (let x = foot + 2.2; x < head - 0.5; x += 2.2) g.front(x - 0.01, x + 0.01, -1, low + ((top - low) * (x - foot)) / (head - foot) - 0.02, D + 0.004);
  }, true);
}

function build(f: Lay) {
  const { i, d } = f.mass(-1);
  if (!d || d.walls.length !== 8) return;
  const st = d.style, C: Ctx = { f, brick: st.wall, roof: st.roof, glass: { ...f.like, frame: FRAME }, holes: new Map() };
  f.strip();
  d.gables = undefined;
  const ws = f.walls(-1), find = (nx: number, nz: number, lo: number, hi: number) => ws.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9 && w.e.len > lo && w.e.len < hi)!;
  const bay = find(0, 1, 6, 8.2), E = find(1, 0, 20, 50), N = find(0, -1, 20, 50), Wf = find(-1, 0, 20, 50);
  const fronts = ws.filter((w) => w.e.nz > 0.9 && w.e.len > 8.2);
  if (!bay || !E || !N || !Wf) return;

  const base = f.m.base, E0 = E.e, LEN = E0.len, WID = N.e.len;
  const at = (u: number, v: number, h: number): P3 => { const [x, z] = pt2(E0, u, -v); return [x, base + h, z]; };
  const lo = EAVE - (OVER * RISE) / RUN, hi = EAVE + RISE, o = -OVER, r = RUN;
  const K: P2[] = [pt2(E0, 0, 0), pt2(E0, LEN, 0), pt2(Wf.e, 0, 0), pt2(Wf.e, Wf.e.len, 0)];
  const inset = (k: number, d: number): P2 => {
    const p = K[k], n = K[(k + 1) % 4], q = K[(k + 3) % 4], l1 = Math.hypot(n[0] - p[0], n[1] - p[1]), l2 = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [p[0] + d * ((n[0] - p[0]) / l1 + (q[0] - p[0]) / l2), p[1] + d * ((n[1] - p[1]) / l1 + (q[1] - p[1]) / l2)];
  };
  const A = [0, 1, 2, 3].map((k): P3 => { const [x, z] = inset(k, o); return [x, base + lo, z]; });
  const I = [0, 1, 2, 3].map((k): P3 => { const [x, z] = inset(k, r); return [x, base + hi, z]; });
  const roof: RoofPlan = {
    shape: 'hipped', skirt: 'all', decked: true, eave: base + EAVE, top: base + hi,
    faces: [0, 1, 2, 3].map((k) => [A[k], A[(k + 1) % 4], I[(k + 1) % 4], I[k]]),
    walls: [], flat: [[I.map((p): [number, number] => [p[0], p[2]])]], flatY: base + hi, ridges: [], eaves: [], box: d.roof.box,
    heightAt: (x, z) => { const dx = x - E0.a[0], dz = z - E0.a[1], u = dx * E0.tx + dz * E0.tz, v = -(dx * E0.nx + dz * E0.nz); return base + EAVE + Math.max(0, Math.min(RUN, u, v, LEN - u, WID - v)) * (RISE / RUN); },
  };
  d.roof = roof;
  const ring = [0, 1, 2, 3].map((k) => inset(k, o)), inn = [0, 1, 2, 3].map((k) => inset(k, 0.3));
  f.on(i, E0, (g) => CW.drawPlaced(g.k));
  f.world(i, (g) => {
    for (let k = 0; k < 4; k++) {
      const [p, n] = [ring[k], ring[(k + 1) % 4]], [s, t] = [inn[k], inn[(k + 1) % 4]];
      const dx = n[1] - p[1], dz = p[0] - n[0], sg = dx * (p[0] - s[0]) + dz * (p[1] - s[1]) > 0 ? 1 : -1;
      g.use(GUTTER).quad([p[0], lo - 0.1, p[1], n[0], lo - 0.1, n[1], n[0], lo + 0.01, n[1], p[0], lo + 0.01, p[1]], dx * sg, 0, dz * sg);
      g.use(CREAM, 0.9).quad([p[0], lo - 0.1, p[1], n[0], lo - 0.1, n[1], t[0], lo - 0.1, t[1], s[0], lo - 0.1, s[1]], 0, -1, 0, 0.7);
    }
  });

  const main = f.doorsOn(bay)[0];
  if (main) { entry(C, bay, main); landing(C, bay); }
  dock(C, N);
  rearPier(C, N);

  for (const w of fronts) { const l: [number, number][] = [[w.e.len * 0.3, 2.3], [w.e.len * 0.74, 2.3]]; windows(C, w, l); }
  const ends = (w: Side, north: boolean, list: [number, number][]) => {
    const first = (w.e.tz < 0) !== north, L0 = w.e.len;
    pavilion(C, w, first ? 0 : L0 - PAV, first ? PAV : L0, list.map(([x, v]): [number, number] => [first ? x : L0 - x, v]), north && w === E);
  };
  for (const w of [E, Wf]) {
    ends(w, false, [[2.8, 2.2], [7.0, 2.2]]);
    ends(w, true, [[2.4, 1.3], [6.6, 2.2]]);
    windows(C, w, [[12.4, 1.3], [17, 2.2], [21.6, 1.3]]);
  }
  eastRamp(C, E);
  windows(C, N, [[2.6, 2.2], [6.8, 2.2], [11.0, 2.2]]);
  windows(C, N, [[18.0, 1.9], [20.9, 1.9], [23.8, 1.9]], [1]);

  hole(C, bay, bay.e.len / 2 - HW - JAMB - 0.05, bay.e.len / 2 + HW + JAMB + 0.05, -1, 9.3);
  hole(C, N, BAY_C - BAY_W - 0.05, BAY_C + BAY_W + 0.05, -1, 20);
  for (const o of f.doorsOn(N)) hole(C, N, o.s - o.w / 2 - 0.2, o.s + o.w / 2 + 0.2, -1, TOP + o.h + 0.6);
  headers(C, bay, 0, bay.e.len, SKIN, 2, 1.0, EAVE);
  const peak = (l: number, r: number, knee: number, top: number) => (x: number) => top - 0.6 - (Math.abs(x - (l + r) / 2) * (top - knee)) / ((r - l) / 2);
  headers(C, bay, 0.5, bay.e.len - 0.5, SKIN, 2, EAVE, EAVE + 2.3, peak(0, bay.e.len, EAVE + 0.8, EAVE + 2.9));
  headers(C, E, E.e.len - PAV + 0.5, E.e.len - 0.5, STEP, 1.4, EAVE, EAVE + 2.5, peak(E.e.len - PAV, E.e.len, EAVE + 0.5, EAVE + 3.1));
  for (const w of fronts) headers(C, w, 0, w.e.len, 0, 2);
  headers(C, N, 0, N.e.len, 0, 1.4);
  for (const w of [E, Wf]) {
    headers(C, w, 0, PAV, STEP, 1.3); headers(C, w, w.e.len - PAV, w.e.len, STEP, 1.3);
    headers(C, w, PAV, w.e.len - PAV, 0, 0.9);
  }
  for (const w of ws) if (w.e.len < 4) headers(C, w, 0, w.e.len, 0, 2);

  for (const w of ws) {
    const c = w.e.len / 2;
    if (w === bay) bands(C, w, [[c - HW - JAMB, c + HW + JAMB]], true);
    else if (w === E || w === Wf) bands(C, w, [[-1, PAV], [w.e.len - PAV, w.e.len + 1]]);
    else if (w === N) bands(C, w, [[BAY_C - BAY_W, BAY_C + BAY_W]], false, [STEP, STEP]);
    else if (fronts.includes(w)) bands(C, w, [], false, w.t0 < 530 ? [STEP, 0] : [0, STEP]);
    else bands(C, w);
  }
  gable(C, bay, 0, bay.e.len, EAVE + 0.8, EAVE + 2.9, 8, main ? [bay.e.len / 2 - HW - 0.2, bay.e.len / 2 + HW + 0.2, f.floor(main) + 3.4] : undefined);
  gable(C, E, E.e.len - PAV, E.e.len, EAVE + 0.5, EAVE + 3.1, 6.4, undefined, STEP);
  const pipe = { kind: 'box' as const, y0: 0.1, y1: lo - 0.12, out: OVER - 0.04, o: 0.04, surf: paint(0xc9c3b6, SURF.metal) };
  const spouts = (w: Side, at: number[], more = {}) => f.on(i, w.e, (g) => g.part((k) => { for (const s of at) P.downspout(k, s, { ...pipe, ...more }); }));
  for (const w of fronts) spouts(w, [w.t0 < 530 ? w.e.len - 0.3 : 0.3]);
  spouts(Wf, [PAV + 0.3, 19.4, Wf.e.len - PAV - 0.3]); spouts(E, [PAV + 0.3, 19.4]);
  spouts(N, [0.3], { y0: TOP + 0.05 });

  const [cx, , cz] = at(LEN / 2, WID / 2, 0);
  f.world(i, (g) => {
    roofUnit(g, cx - 1, cz - 4, hi, 3, 1.8, 1.4); roofUnit(g, cx + 1.5, cz + 3, hi, 2.2, 1.4, 1.1);
    roofFan(g, cx - 3, cz + 5, hi); roofFan(g, cx + 3, cz - 7, hi);
    if (!g.col && g.k.lod < 2) { P.condenser(g.kit, cx + 3.5, cz - 1, { y: hi }); P.condenser(g.kit, cx + 3.5, cz + 0.3, { y: hi }); }
  });
}

export default { ...laid('osm:way/142439014', (st) => { st.trim = STONE; }, build), noPosters: true };

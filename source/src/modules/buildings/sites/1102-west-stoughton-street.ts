import * as Lights from '../realism/mf-craft-lights2.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { lettering, plaque } from '../realism/mf-craft-signs.ts';
import { drawPlaced, type WindowOpts } from '../realism/mf-craft-windows.ts';
import { downspout, meter, vent } from '../realism/mf-parts.ts';
import { site, type KitWall } from '../realism/mf-site-kit.ts';
import { SURF, type P3 } from './_api.ts';
import { bicycle, cooler, dome, gapEaves, glaze, openings } from './_1102-west-stoughton-street-fine.ts';
import { ALL, B, L, Layout, MAT, R, T, door, guard, gableRoof, groundOn, hash, paint, pen, shut, type Brush, type Kind } from './_1102-west-stoughton-street-kit.ts';

const FH = 2.8, TOP = 8.4, D = 1.55, S = 2.75, RUN = 3.5, LAND = 1.5, FOOT = 1.15, END = LAND + RUN + FOOT, EDGE = 0.27, RAIL = 1.02;
const STEEL = paint(0xa9aeb0), PICKET = paint(0xb4b8ba), TREAD = paint(0x9c9a94, SURF.concrete), UNDER = paint(0x8f9294);
const BROWN = paint(0x6e564a, SURF.siding), TRIM = paint(0x5e463c), SOFFIT = paint(0x6a5448), ROOF = paint(0x6e6664, SURF.shingle);
const STONE = paint(0xeee8da, SURF.concrete);
const WIN: WindowOpts = { kind: 'hung', frame: 0x5c4c44, frameW: 0.05, depth: 0.13, sill: 'slim', trim: STONE, blinds: 0.75, lit: 0.55 };
const BLINDS = [0xd8d2c4, 0xc9c2b2, 0xe0ddd6, 0xa89c88, 0x8e9aa0];
const DOOR = { kind: 'steel' as const, color: 0xd2d2cc, frame: 0x5a4a42, casing: 'none' as const, handle: 'lever' as const, kick: false };
const REAR: Kind = { w: 1.4, h: 1.35, cols: 2, frame: 0x5c4c44, trim: 0xd6cbb4, recess: 0.12, fw: 0.05 };
const SMALL: Kind = { ...REAR, w: 0.75, h: 0.95, cols: 1 };
const floorOf = (f: number) => f * FH + 0.1;

const UNITS: [number, number, number][] = [[1.2, 3.35, 1.5], [7.2, 9.4, 1.3], [14.6, 12.4, 1.3], [16.5, 18.7, 1.3], [24.0, 21.75, 1.3], [25.9, 28.1, 1.3], [32.4, 30.75, 1.0]];
const COOLERS = [4.6, 5.25, 10.575, 11.225, 19.9, 20.55];

const hasDoor = (i: number, f: number) => f > 0 || i > 0;
const hasWin = (i: number, f: number) => !(i === 5 && f === 0);

function rail(w: KitWall, path: P3[], ends: 'post' | 'butt' = 'post') {
  if (w.kit.lod > 0) { pen(w, (g) => { for (let i = 1; i < path.length; i++) guard(g, STEEL, path[i - 1], path[i], { h: RAIL, far: 1.0 }); }); return; }
  craft.guard(w, path, { kind: 'picket', h: RAIL, surf: STEEL, infill: PICKET, gap: 0.14, pitch: 2.1, ends, over: true, solid: false });
}

function flight(g: Brush, s0: number, y0: number, s1: number, y1: number, o0: number, o1: number) {
  const dir = Math.sign(s1 - s0), n = Math.round((y1 - y0) / 0.185), t = (s1 - s0) / n, r = (y1 - y0) / n;
  g.use(STEEL);
  for (const o of [o0, o1]) {
    g.use(STEEL).bar([s0 - dir * 0.05, y0 - 0.06, o], [s1, y1 - 0.1, o], 0.03, 0.13, 1, true);
    if (g.hi) g.use(paint(0x7c7e7c)).cube(s0 - 0.12, s0 + 0.12, y0 - 0.05, y0 + 0.03, o - 0.07, o + 0.07, 0, L | R | T);
  }
  g.use(TREAD);
  if (g.hi) for (let i = 1; i < n; i++) {
    const a = s0 + t * (i - 0.5), b = a + t, y = y0 + r * i;
    g.use(TREAD, 0.9 + 0.12 * hash(i, s0));
    g.block(Math.min(a, b), Math.max(a, b), y - 0.045, y, o0, o1, 0, 1, g.close ? ALL : T | L | R, 0.9);
  } else g.q([s0, y0, o0], [s1, y1, o0], [s1, y1, o1], [s0, y0, o1], [0, 1, 0]);
}

function bulkhead(g: Brush, s: number, y: number) {
  if (!g.hi) return;
  g.use(paint(0x3a3632, SURF.metal)).disc(s, y, 0, 0.05, 0.11, 10);
  g.use(paint(0xffe2b0, SURF.lamp)).disc(s, y, 0.05, 0.1, 0.085, 10);
}

function cabinet(g: Brush, s: number, y: number) {
  if (g.lod > 1) return;
  const W = 0.95, H = 1.25, a = s - W / 2, d = 0.3, body = paint(0x9a9c9a, SURF.metal);
  g.use(body, 0.8).box(a, a + W, y, y + H, 0, d, 0.01);
  g.use(body, 0.9).box(a - 0.02, a + W + 0.02, y + H, y + H + 0.05, 0, d + 0.03, 0);
  if (!g.hi) return;
  g.use(paint(0x3c3e40)).front(a + 0.05, a + W - 0.05, y + 0.05, y + H - 0.05, d + 0.004);
  const cw = (W - 0.1) / 3, ch = 0.11;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) {
    const x = a + 0.05 + i * cw, v = y + H - 0.05 - (j + 1) * ch;
    g.use(body, 1.12).front(x + 0.008, x + cw - 0.008, v + 0.008, v + ch - 0.008, d + 0.01);
    if (g.close) g.use(MAT.dark).front(x + cw - 0.06, x + cw - 0.04, v + 0.045, v + 0.065, d + 0.014);
  }
  for (const i of [0, 1]) g.use(body, 1.05).front(a + 0.058 + i * 0.425, a + 0.467 + i * 0.425, y + 0.058, y + H - 0.05 - 8 * ch - 0.008, d + 0.01);
}

function dress(w: KitWall, x: number, y: number, i: number) {
  const o = { over: true, solid: false, seed: i * 7 + 3 };
  const cloth = paint([0x6a8fb4, 0xc0604e, 0x7aa080, 0xc8c8c4, 0xd0a850][i % 5]);
  switch ((i * 5 + Math.floor(i / 3)) % 9) {
    case 0: craft.seat(w, [x - 0.35, y, 0.55], { ...o, kind: 'folding', cloth, face: [0.3, 1] }); craft.seat(w, [x + 0.4, y, 0.6], { ...o, kind: 'folding', cloth, face: [-0.3, 1] }); break;
    case 1: craft.extra(w, [x - 0.4, y, 0.35], 'pot', o); craft.extra(w, [x + 0.1, y, 0.4], 'pot', { ...o, seed: i + 40 }); break;
    case 2: const white = paint(0xdcdad4); craft.table(w, [x, y, 0.6], { ...o, kind: 'bistro', size: 0.28, surf: white }); craft.seat(w, [x - 0.6, y, 0.6], { ...o, kind: 'bistro', surf: white, face: [1, 0] }); craft.seat(w, [x + 0.6, y, 0.6], { ...o, kind: 'bistro', surf: white, face: [-1, 0] }); break;
    case 3: craft.seat(w, [x, y, 0.5], { ...o, kind: 'slat', width: 1.2, surf: paint(0xb09a7c) }); break;
    case 4: craft.extra(w, [x + 0.3, y, 0.35], 'cooler', { ...o, surf: cloth }); craft.seat(w, [x - 0.4, y, 0.55], { ...o, kind: 'adirondack', surf: paint(0xcfcac0) }); break;
    case 5: craft.seat(w, [x, y, 0.55], { ...o, kind: 'rocker', surf: paint(0xc8c0b0) }); craft.extra(w, [x + 0.65, y, 0.35], 'pot', o); break;
    case 6: craft.table(w, [x + 0.3, y, 0.6], { ...o, kind: 'bistro', size: 0.28, surf: paint(0xdcdad4) }); craft.seat(w, [x - 0.35, y, 0.6], { ...o, kind: 'folding', cloth, face: [1, 0.3] }); break;
    default: break;
  }
}

export default site({
  id: 'osm:way/557571002',
  far: true,
  noPosters: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0x5c4c44);
    for (const o of m.doors ?? []) { o.rise = 0; o.ramp = false; o.kind = 'flush'; }
    let n = 0;
    for (const f of lay.walls()) {
      f.dry();
      const put = (s: number, y: number, W: number, H: number, more: WindowOpts = {}) => {
        n++;
        glaze(m, f.w, s, y, W, H, { ...WIN, blindSurf: BLINDS[Math.floor(hash(n, 3) * BLINDS.length)], seed: n, ...more });
      };
      if (f.side === 'S') {
        gapEaves(m, f.mass, f.w, -1, f.L + 1);
        UNITS.forEach(([, x, W], i) => { for (let fl = 0; fl < 3; fl++) if (hasWin(i, fl)) put(x, floorOf(fl) + (i === 6 ? 0.6 : 0.75), W, i === 6 ? 1.6 : 1.4, W > 1.25 ? { lights: 2 } : {}); });
        put(1.3, floorOf(0) + 1.1, 0.8, 1.05);
      } else if (f.side === 'N') {
        for (let i = 0; i < 8; i++) {
          const c = ((i + 0.5) * f.L) / 8, sg = i % 2 ? -1 : 1;
          f.col(c - 0.75 * sg, 0.95, REAR, 3, FH);
          if (i !== 4) f.col(c + 1.15 * sg, 1.35, SMALL, 3, FH);
        }
      } else for (let fl = 0; fl < 3; fl++) {
        if (f.side === 'W') {
          put(f.L / 2 - 2.3, floorOf(fl) + 0.85, 1.5, 1.35, { lights: 2, ac: fl === 1 ? { at: 0 } : false });
          if (fl) put(f.L / 2 + 2.3, floorOf(fl) + 1.15, 0.85, 1.05);
        } else {
          put(f.L / 2 + 2.0, floorOf(fl) + 0.8, 1.0, 1.45, { ac: fl === 2 ? { at: 0 } : false });
          put(f.L / 2 - 2.6, floorOf(fl) + 0.95, 1.3, 1.25, { lights: 2 });
        }
      }
      f.done();
    }
  },
  draw: drawPlaced,
  build(k) {
    const w = k.wall('S');
    if (!w) return;
    const LEN = w.length, ends: [number, number][] = [[0, 1], [LEN, -1]];
    const r = D - 0.06, ro = S - 0.06, ri = D + 0.1;
    const posts: [number, number][] = [8.5, 11.3, 14.1, 16.9, 19.7, 22.5, 25.3].map((x) => [x, D + 0.04]);
    const gallery = posts.length;
    for (const [e, dir] of ends) for (const t of [0.08, LAND, LAND + RUN, END]) posts.push([e + dir * t, S - 0.05]);
    for (const [e, dir] of ends) posts.push([e + dir * 0.08, D - 0.05]);
    for (const d of w.doors) door(w, d, { ...DOOR, width: 0.92, height: 2.08, lit: false });
    w.castLight(LEN * 0.28, 4.2, 5.5, { intensity: 1.4, range: 20 }); w.castLight(LEN * 0.72, 4.2, 5.5, { intensity: 1.4, range: 20 });
    for (let f = 0; f < 3; f++) UNITS.forEach(([x, wx], i) => { if (hasDoor(i, f)) Lights.downlight(w, (x + wx) / 2, floorOf(f) + 2.4, 0.85, { intensity: 1.2, range: 3.2, spread: 120 }); });

    const spots: [number, number, number, number][] = [];
    UNITS.forEach(([x, wx], i) => { for (let f = 0; f < 3; f++) if (hasDoor(i, f)) {
      const y = f ? floorOf(f) : groundOn(k, w, x, 0.3) + 0.02, real = f === 0 && w.doors.some((d) => Math.abs(d.s - x) < 1);
      spots.push([x, y, i * 3 + f, Math.sign(wx - x)]);
      if (!real && k.lod === 0) shut(w, x, y, { ...DOOR, latch: wx > x ? 'right' : 'left' });
    } });

    pen(w, (g) => {
      g.use(STEEL);
      posts.forEach(([x, o], i) => { if (g.lod < 2 || o > D) g.cube(x - 0.045, x + 0.045, -0.4, i < gallery ? floorOf(2) + RAIL + 0.06 : TOP - 0.1, o - 0.045, o + 0.045, 0, i < gallery ? L | R | T : L | R); });
      if (g.hi) for (const [x, o] of posts) { const y = groundOn(k, w, x, o); g.use(paint(0x80827f)).cube(x - 0.1, x + 0.1, y - 0.1, y + 0.05, o - 0.1, o + 0.1, 0, L | R | T); }
      g.use(ROOF).q([-0.3, TOP + 0.02, -0.05], [LEN + 0.3, TOP + 0.02, -0.05], [LEN + 0.3, TOP - 0.12, D + 0.35], [-0.3, TOP - 0.12, D + 0.35], [0, 1, 0.07]);
      g.use(TRIM).block(-0.3, LEN + 0.3, TOP - 0.32, TOP - 0.12, 0, D + 0.35, 0, 1, L | R, 0.9);
      g.use(SOFFIT).q([-0.3, TOP - 0.32, -0.05], [LEN + 0.3, TOP - 0.32, -0.05], [LEN + 0.3, TOP - 0.32, D + 0.35], [-0.3, TOP - 0.32, D + 0.35], [0, -1, 0], 0.85);
      for (const [e, dir] of ends) {
        const a = Math.min(e, e + dir * (END + 0.1)), b = Math.max(e, e + dir * (END + 0.1));
        g.use(TRIM).block(a, b, TOP - 0.34, TOP - 0.1, D + 0.3, S + 0.15, 0, 1, L | R, 0.9);
        g.use(SOFFIT).q([a, TOP - 0.34, D + 0.3], [b, TOP - 0.34, D + 0.3], [b, TOP - 0.34, S + 0.15], [a, TOP - 0.34, S + 0.15], [0, -1, 0], 0.85);
        gableRoof(g, a, b, TOP - 0.08, S + 0.15, 1.15, ROOF, BROWN, TRIM, 0.25, 0, 1.3, true);
        const c = (a + b) / 2, kk = 1.15 / ((b - a) / 2 - 1.3), yo = TOP - 0.08 - 0.25 * kk + 0.16, yt = TOP - 0.08 + 1.31;
        if (g.lod < 2) g.use(TRIM).poly([[a, TOP - 0.1], [b, TOP - 0.1], [c + 1.3, yt - 0.04], [c - 1.3, yt - 0.04]], S + 0.12);
        g.use(ROOF).q([c - 1.3, yt, -4.2], [c + 1.3, yt, -4.2], [c + 1.3, yt, 0], [c - 1.3, yt, 0], [0, 1, 0]);
        for (const sd of [-1, 1]) {
          const x = sd < 0 ? a - 0.25 : b + 0.25, p = c + sd * 1.3;
          g.face([[x, yo, -0.1], [x, yo, 0.01], [p, yt, 0.01], [p, yt, -4.2]], [sd * kk, 1, 0]);
        }
        if (g.hi) for (let x = a + 0.6; x < b - 0.3; x += 1.2) g.use(TRIM).block(x - 0.04, x + 0.04, TOP - 0.46, TOP - 0.32, 0, S + 0.1, 0, 1, L | R | B, 0.9);
      }
      const deckAt = (a: number, b: number, y: number, o0: number, o1: number, sides: number) => {
        g.use(STEEL).block(a, b, y - EDGE, y, o0, o1, 0, 1, sides | T, 0.92);
        if (!g.hi) { g.use(UNDER).q([a, y - EDGE, o0], [b, y - EDGE, o0], [b, y - EDGE, o1], [a, y - EDGE, o1], [0, -1, 0], 0.85); return; }
        const u = y - 0.08, n = Math.max(2, Math.round((b - a) / 0.9));
        g.use(UNDER, 0.8).q([a, u, o0], [b, u, o0], [b, u, o1], [a, u, o1], [0, -1, 0], 0.8);
        g.use(STEEL, 0.9);
        for (let i = 0; i < n; i++) { const x = a + ((b - a) * (i + 0.5)) / n; g.box(x - 0.03, x + 0.03, y - EDGE + 0.04, u, o0, o1 - 0.02, 0, L | R | B); }
        g.q([a, y - EDGE, o1 - 0.02], [b, y - EDGE, o1 - 0.02], [b, u, o1 - 0.02], [a, u, o1 - 0.02], [0, 0, -1], 0.8);
        g.q([a, y - EDGE, o1 - 0.02], [b, y - EDGE, o1 - 0.02], [b, y - EDGE, o1], [a, y - EDGE, o1], [0, -1, 0], 0.8);
      };
      for (let f = 1; f < 3; f++) {
        const y = floorOf(f);
        deckAt(0, LEN, y, 0, D, L | R);
        for (const [e, dir] of ends) {
          const X = (t: number) => e + dir * t, span = (p: number, q: number): [number, number] => [Math.min(X(p), X(q)), Math.max(X(p), X(q))];
          deckAt(...span(0, LAND), y, D, S, L | R);
          const foot = f === 1 ? groundOn(k, w, X(LAND + RUN), 2.1) : y - FH;
          if (g.lod < 2) flight(g, X(LAND + RUN), foot, X(LAND), y, ri, ro);
          if (f === 2 && g.lod < 2) deckAt(...span(LAND + RUN, END), y - FH, D, S, L | R);
        }
      }
      const bx = 15.5, by = floorOf(1) + 0.18;
      const sag = (t: number, v: number): P3 => [bx - 1.0 + 2.0 * t, by + v * 0.78 - 0.03 * Math.sin(t * Math.PI), r + 0.04];
      if (g.lod < 2) {
        g.use(paint(0x2f8a4a));
        for (let i = 0; i < 4; i++) g.q(sag(i / 4, 0.25), sag(i / 4 + 0.25, 0.25), sag(i / 4 + 0.25, 1), sag(i / 4, 1), [0, 0, 1], 0.94 + 0.06 * (i % 2));
        g.use(paint(0xeeeeea));
        for (let i = 0; i < 4; i++) g.q(sag(i / 4, 0), sag(i / 4 + 0.25, 0), sag(i / 4 + 0.25, 0.25), sag(i / 4, 0.25), [0, 0, 1]);
      }
      if (g.lod === 2) return;
      const glow = paint(0xffe2b0, SURF.lamp);
      for (let f = 0; f < 3; f++) {
        const cy = f < 2 ? floorOf(f + 1) - EDGE : TOP - 0.32;
        UNITS.forEach(([x, wx], i) => { if (hasDoor(i, f) || i % 2 === 0) dome(g, (x + wx) / 2, cy, 0.85, 0.15, glow); });
        for (const [e, dir] of ends) dome(g, e + dir * 0.8, f < 2 ? cy : TOP - 0.34, (D + S) / 2, 0.15, glow);
      }
      for (const [x, y, , sd] of spots) {
        if (!g.hi) { g.use(paint(0x5a4a42)).front(x - 0.52, x + 0.52, y, y + 2.14, 0.03); g.use(paint(0xd2d2cc)).front(x - 0.46, x + 0.46, y, y + 2.08, 0.05); }
        bulkhead(g, x + sd * 0.78, y + 1.9);
        g.use(STONE).box(x - 0.65, x + 0.65, y + 2.16, y + 2.36, 0, 0.04, 0, g.hi ? L | R | B : 0);
      }
      for (const h of openings(w)) g.use(STONE).box(h.s0 - 0.2, h.s1 + 0.2, h.y1, h.y1 + 0.26, 0, 0.04, 0);
      for (let f = 0; f < 3; f++) for (const x of COOLERS) cooler(g, x, floorOf(f) + 1.95, 0.56, 0.38, 0.12);
      cooler(g, 29.4, 0.9, 0.56, 0.38, 0.12);
      cabinet(g, UNITS[5][1] - 0.3, 0.85);
      const gy = groundOn(k, w, LEN - 1.6, 0.4);
      bicycle(g, LEN - 1.7, gy, 0.3, 0xc8a020);
      bicycle(g, 2.4, groundOn(k, w, 2.4, 0.4), 0.3, 0x8a2f2a, -1);
      bicycle(g, 18.7, floorOf(2), 0.25, 0x2f5d7a);
    }, (g) => {
      for (const [x, o] of posts) g.solid(x - 0.05, x + 0.05, 0, 3, o - 0.05, o + 0.05);
      for (const [e, dir] of ends) {
        const x0 = e + dir * (LAND + RUN), x1 = e + dir * LAND;
        for (let i = 0; i < 4; i++) { const p = x0 + ((x1 - x0) * i) / 4, q = x0 + ((x1 - x0) * (i + 1)) / 4; g.solid(Math.min(p, q), Math.max(p, q), (i * FH) / 4 - (i ? 0 : 0.3), ((i + 1) * FH) / 4 + 0.6, D + 0.1, S); }
      }
    });

    for (const [e, dir] of ends) {
      const X = (t: number) => e + dir * t, y1 = floorOf(1), y2 = floorOf(2), H = LAND, F = LAND + RUN;
      const g0 = groundOn(k, w, X(F), 2.1);
      rail(w, [[X(F), g0, ro], [X(H), y1, ro], [X(0.06), y1, ro], [X(0.06), y1, 0.02]]);
      rail(w, [[X(F), g0, ri], [X(H), y1, ri], [X(H), y1, r], [X(F), y1, r], [X(F), y1, ri], [X(H), y2, ri], [X(H), y2, r]]);
      rail(w, [[X(F), y1, ro], [X(H), y2, ro], [X(0.06), y2, ro], [X(0.06), y2, 0.02]]);
      if (dir > 0) {
        const Z = (t: number) => LEN - t;
        rail(w, [[X(F), y1, ro], [X(END - 0.06), y1, ro], [X(END - 0.06), y1, r], [Z(END - 0.06), y1, r], [Z(END - 0.06), y1, ro], [Z(F), y1, ro]], 'butt');
        rail(w, [[X(H), y2, r], [Z(H), y2, r]], 'butt');
      }
    }
    if (k.lod === 2) return;
    if (k.close) for (const [x, y, i] of spots) {
      const u = UNITS[Math.floor(i / 3)];
      if (hash(i, 9) < 0.6) craft.extra(w, [x, y, 0.5], 'mat', { over: true, surf: paint([0x7a6244, 0x4a4c50, 0x6a3a30, 0x3e5a44][i % 4]) });
      if (y > 1 && !(y < 4 && Math.abs(u[1] - 15.5) < 1.5) && u[1] > END + 0.8 && u[1] < LEN - END - 0.8 && i !== 11) dress(w, u[1], y, i);
    }
    lettering(w, 'NOW LEASING', 15.5, floorOf(1) + 0.66, { w: 1.7, box: 0.26, face: 'bold', color: '#ffffff', style: 'flat', o: r + 0.05, over: true });
    plaque(w, '1102', 7.2 + 0.78, 1.6, { kind: 'number', size: 0.09 });

    for (const x of k.walls) {
      if (x === w) continue;
      pen(x, (g) => {
        g.use(paint(0x9d998f, SURF.concrete)).box(-0.03, x.length + 0.03, -0.6, 0.55, 0, 0.03, 0, L | R | T);
        for (const h of openings(x)) g.use(STONE).box(h.s0 - 0.15, h.s1 + 0.15, h.y1, h.y1 + 0.24, 0, 0.035, 0);
      });
      if (x.side === 'N') {
        for (const s of [0.3, x.length - 0.3]) downspout(x, s, { surf: TRIM, y1: TOP - 0.2, out: 0.5, kind: 'box' });
        const c = (4.5 * x.length) / 8 + 1.15;
        meter(x, c, 1.6, { count: 4, ground: 0.2 });
      } else {
        vent(x, x.length / 2, TOP + 0.8, { kind: 'louvre', width: 0.7, h: 0.4, surf: paint(0xb8ac96) });
        if (x.side === 'E') meter(x, x.length / 2 - 0.3, 1.5, { kind: 'gas' });
        else vent(x, x.length / 2 + 2.3, 1.6, { kind: 'louvre', width: 0.6, h: 0.4, surf: paint(0xb8ac96) });
      }
    }
  },
});

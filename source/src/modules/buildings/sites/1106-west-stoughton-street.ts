import * as Lights from '../realism/mf-craft-lights2.ts';
import { plaque } from '../realism/mf-craft-signs.ts';
import { dropTrimBand } from '../realism/mf-craft-trimband.ts';
import { drawPlaced, refit, type WindowOpts } from '../realism/mf-craft-windows.ts';
import * as P from '../realism/mf-parts.ts';
import { site, type KitWall } from '../realism/mf-site-kit.ts';
import type { Surf } from './_api.ts';
import { dome, glaze, meterSet, penOn, plane, slatCooler } from './_1106-west-stoughton-street-fine.ts';
import { B, L, Layout, MAT, R, T, door, groundOn, holes, lift, paint, pen, shut, slab, type Brush, type Kind } from './_1106-west-stoughton-street-kit.ts';

const TOP = 7.8, FH = 2.75, Y1 = 3.05, Y0 = 0.4, PITCH = 1.45, FL = 0.33, H = 1.3, LOW = 0.8, EDGE = 0.1;
const WHITE = paint(0xe9e6de), CREAM = paint(0xd9cfb6), MOULD = paint(0xddd4bd), RED = paint(0x8e3a2c), GREY = paint(0xa8a8a4), STEP = paint(0xb4b8b6);
const WIN: WindowOpts = { kind: 'fixed', lights: 2, frame: 0xe6e2d8, frameW: 0.045, mullion: 0.05, depth: 0.1, sill: false, blinds: 0.5, blindKind: 'fine', reveal: CREAM };
const SIDE: WindowOpts = { kind: 'slide', lights: 1, frame: 0xe6e2d8, frameW: 0.045, sill: false, blinds: 0.5, blindKind: 'fine', plain: true };
const TIERS: [number, number][] = [[Y0, LOW], [Y1, H], [Y1 + FH, H]];
const kinds = new Map<string, Kind>();
const kindOf = (w: number, h: number): Kind => { const key = `${w}x${h}`; let q = kinds.get(key); if (!q) kinds.set(key, (q = { w, h, cols: w < 1.1 ? 1 : 2, recess: 0.14, sill: true, trim: 0xb8a898 })); return q; };
const shape = (len: number, west: boolean) => { const n = west ? 4 : 3, p = west ? 1.35 : PITCH; return { n, p, c: west ? len / 2 + 0.2 : len - 2.85, hw: (n * p) / 2 + EDGE / 2 }; };

function moulded(g: Brush, surf: Surf, a: number, b: number, y0: number, y1: number, t = 0.12, d = 0.035, o = 0) {
  if (g.lod > 1) return;
  const ring = (i: number, w: number, z: number) => {
    const p = a + i, q = b - i, lo = y0 + i, hi = y1 - i, P = p + w, Q = q - w, L0 = lo + w, H0 = hi - w, f = o + z;
    g.q([p, hi, f], [P, H0, f], [Q, H0, f], [q, hi, f], [0, 0, 1]); g.q([p, lo, f], [q, lo, f], [Q, L0, f], [P, L0, f], [0, 0, 1]);
    g.q([p, lo, f], [P, L0, f], [P, H0, f], [p, hi, f], [0, 0, 1]); g.q([q, lo, f], [q, hi, f], [Q, H0, f], [Q, L0, f], [0, 0, 1]);
    if (!g.hi || i) return;
    g.q([p, hi, o], [q, hi, o], [q, hi, f], [p, hi, f], [0, 1, 0]); g.q([p, lo, o], [q, lo, o], [q, lo, f], [p, lo, f], [0, -1, 0], 0.7);
    g.q([p, lo, o], [p, hi, o], [p, hi, f], [p, lo, f], [-1, 0, 0]); g.q([q, lo, o], [q, hi, o], [q, hi, f], [q, lo, f], [1, 0, 0]);
  };
  g.use(surf); ring(0, t, d);
  if (g.hi) { g.use(surf, 0.8); ring(t, 0.025, d + 0.006); g.use(surf, 1.04); ring(t + 0.025, 0.04, d + 0.006); }
}

const STRIPS = [3.5, 12.9].map((c) => ({ n: 1, p: 1.6, c, hw: 0.8 + EDGE / 2 }));

function panels(w: KitWall, { n, p, c, hw }: ReturnType<typeof shape>, west = false) {
  const a = c - hw, b = c + hw;
  pen(w, (g) => {
    g.use(CREAM).box(a, b, Y1 + FH + H, TOP - 0.18, 0, 0.05, 0, L | R | B);
    for (const [y0, y1] of [[Y0 + LOW + 0.01, Y1 - 0.01], [Y1 + H + 0.01, Y1 + FH - 0.01]]) {
      if (g.lod > 1) { g.use(CREAM).front(a, b, y0, y1, 0.03); continue; }
      moulded(g, MOULD, a, b, y0, y1, 0.13, 0.045);
    }
    if (g.lod > 1) return;
    g.use(MOULD);
    TIERS.forEach(([y, h], t) => {
      g.box(a, a + EDGE, y, y + h, 0, 0.04, 0, L | R); g.box(b - EDGE, b, y, y + h, 0, 0.04, 0, L | R);
      for (let i = 1; i < n; i++) { const x = c + (i - n / 2) * p; g.box(x - 0.05, x + 0.05, y, y + h, 0, 0.025, 0, L | R); }
      const v = c - p;
      if (west && t === 0 && g.hi) { g.use(paint(0x6a665e)).disc(v, y + h * 0.6, 0, 0.02, 0.08, 12); g.use(MAT.dark).disc(v, y + h * 0.6, 0.02, 0.026, 0.055, 12); g.use(MOULD); }
    });
  });
}

function rafters(g: Brush, m: number, y: number, o: number) {
  const hw = 1.05, r = 1.2, t = 0.22, o0 = o - 0.09, o1 = o + 0.09;
  for (const dir of [-1, 1]) {
    const x = m + dir * hw, at = (u: number, v: number): [number, number] => [x - dir * (u * hw + v * t * (1 - u)), y + u * (r - v * t * 1.15)];
    const seg = (u0: number, u1: number) => [at(u0, 0), at(u1, 0), at(u1, 1), at(u0, 1)];
    g.use(RED).slab(seg(0, 0.1), o0, o1, true);
    g.use(WHITE).slab(seg(0.1, 0.88), o0 + 0.005, o1 - 0.005, true);
    g.use(RED).slab(seg(0.88, 1), o0, o1, true);
  }
}

export default site({
  id: 'osm:way/557571005',
  noPosters: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; st.parapet = 0; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0xe8e5dc);
    lay.shed = 1.0;
    for (const o of m.doors ?? []) lift(m, o, FL);
    let n = 0;
    for (const f of lay.walls()) {
      f.dry(); dropTrimBand(f.w);
      const col = (c: number, w = 1.8, low = true, tag = '') => {
        f.col(c, Y1, kindOf(w, w < 1.1 ? 1.1 : 1.2), 2, FH, undefined, tag);
        if (low) f.col(c, 0.75, kindOf(w, 0.75), 1, 1.2);
      };
      if (f.side === 'S') {
        const west = !f.doors.length, { n: cnt, p, c, hw } = shape(f.L, west);
        f.coat(c - hw, c + hw, CREAM, Y0 - 0.08, TOP);
        TIERS.forEach(([y, h], t) => {
          for (let i = 0; i < cnt; i++) if (!(west && i === 1)) glaze(m, f.w, c + (i - (cnt - 1) / 2) * p, y, p - 0.1, h, { ...WIN, seed: ++n, ...(t ? {} : { blinds: 0.8 }) });
        });
        if (!west) glaze(m, f.w, 1.4, 4.3, 2.2, 2.2, { ...WIN, kind: 'fixed', lights: 2, frame: 0xd8d6d0, blinds: 0, lit: 1, reveal: undefined });
      } else if (f.side === 'W' && f.L > 12) {
        for (const { p, c, hw } of STRIPS) {
          f.coat(c - hw, c + hw, CREAM, Y0 - 0.08, TOP);
          TIERS.forEach(([y, h], t) => glaze(m, f.w, c, y, p - 0.1, h, { ...WIN, seed: ++n, ...(t ? {} : { blinds: 0.8 }) }));
        }
      } else {
        if (f.side === 'N' && f.L > 9.1) { col(2.4); f.col(6.6, Y1 + FH, kindOf(0.9, 1.1)); }
        else if (f.side === 'N' && f.L > 6) { col(2.4, 1.8, true, 'ac'); col(6.4, 1.4); }
        else if (f.L > 12) { col(3.0); col(6.6, 0.9, false); col(9.8, 1.4, false, 'ac'); col(13.4); }
      }
      f.done();
    }
  },
  draw: drawPlaced,
  build(k) {
    for (const w of k.walls) {
      const west = !w.doors.length;
      pen(w, (g) => {
        g.use(WHITE).box(-0.12, w.length + 0.12, TOP - 0.18, TOP + 0.08, -0.4, 0.12, 0);
        if (w.side !== 'S' && k.lod < 2) g.use(GREY).q([-0.015, -0.6, 0.015], [w.length + 0.015, -0.6, 0.015], [w.length + 0.015, 0.45, 0.015], [-0.015, 0.45, 0.015], [0, 0, 1], 0.55, 1);
      });
      if (w.side === 'S') {
        panels(w, shape(w.length, west), west);
        P.downspout(w, west ? w.length - 0.8 : 3.45, { surf: WHITE, y1: TOP - 0.18, kind: 'box' });
        continue;
      }
      const strips = w.side === 'W' && w.length > 12;
      if (strips) for (const q of STRIPS) panels(w, q);
      if (k.lod === 2) continue;
      if (k.lod === 0) holes(w).forEach((h, i) => refit(w, h, { ...SIDE, seed: i + 1, ...(h.kind.w < 1.1 ? { kind: 'hung', lights: 1 } : {}), ...(h.tag === 'ac' ? { ac: 0.5 } : {}) }));
      if (w.length > 12) {
        P.downspout(w, 0.5, { surf: WHITE, y1: TOP - 0.18, kind: 'box' });
        if (strips) continue;
        for (const r of [0, 1]) { P.vent(w, 5.0, Y1 + 0.9 + r * FH, { kind: 'hood', surf: WHITE }); P.vent(w, 11.6, Y1 + 0.9 + r * FH, { kind: 'round', width: 0.2, surf: WHITE }); }
        pen(w, (g) => { for (const r of [0, 1]) slatCooler(g, 3.0, Y1 - 0.55 + r * FH, 0.64, 0.4, 0.12); });
        if (w.side === 'E') { P.meter(w, 8.2, 1.0, { kind: 'gas', ground: 0.2 }); P.conduit(w, [[8.0, 1.3], [8.0, 5.0]], { r: 0.03, box: true }); }
      }
      if (w.side === 'N' && w.length > 9.1) {
        const gy = groundOn(k, w, 6.6, 2.0);
        shut(w, 6.6, 0.5, { kind: 'steel', color: 0x6e5a4c, frame: 0xe8e5dc, casing: 'none', lights: [1, 1], handle: 'lever', kick: true });
        P.steps(w, 5.85, 7.35, 0.5, gy, { landing: 1.0, rails: 'none', surf: STEP });
        P.canopy(w, 5.8, 7.4, 2.85, { kind: 'metal', depth: 0.9, thick: 0.12, rods: true, surf: WHITE });
        P.sconce(w, 7.6, 2.4, { kind: 'cylinder' });
        pen(w, (g) => meterSet(g, 4.5, 1.6, 3, TOP - 0.3));
        w.castLight(6.6, 2.6, 1.2, { intensity: 1.6, range: 8 });
      }
    }
    const e = k.doors[0];
    if (!e) return;
    const { wall: w, door: d } = e, a = 0.05, b = 2.8, m0 = (a + b) / 2, D = 3.6, top = FL, y = top + 2.6, y2 = y + 1.3, mid = 1.75;
    door(w, d, { kind: 'storefront', color: 0xdcdad4, frame: 0xdcdad4, casing: 'none', frameW: 0.045, stile: 0.07 });
    const gy = groundOn(k, w, m0, D + 1.2);
    P.steps(w, m0 - 0.95, m0 + 0.95, top, gy, { tread: 0.4, landing: D + 0.08, rails: 'none', surf: STEP });
    const posts: [number, number][] = [[a + 0.15, D - 0.15], [b - 0.15, D - 0.15], [b - 0.15, mid]];
    pen(w, (g) => {
      g.use(CREAM).box(0.28, 2.52, 6.48, TOP - 0.18, 0, 0.05, 0);
      g.use(w.finish).box(a - 0.03, b + 0.03, -0.6, top - 0.12, 0, D + 0.03, 0, L | R);
      g.use(STEP).box(a - 0.06, b + 0.06, top - 0.12, top - 0.005, 0, D + 0.06, 0.01);
      for (const [x, o] of posts) {
        g.use(WHITE).cube(x - 0.08, x + 0.08, top, y, o - 0.08, o + 0.08, 0.008, L | R);
        g.cube(x - 0.12, x + 0.12, top, top + 0.6, o - 0.12, o + 0.12, 0.01, L | R | T);
        if (g.hi) { g.cube(x - 0.1, x + 0.1, top + 0.6, top + 0.65, o - 0.1, o + 0.1, 0, L | R | T);  }
      }
      slab(g, WHITE, a, b, y, y2, 0, D, paint(0xdcd9d0));
      moulded(g, WHITE, a, b, y, y2 - 0.1, 0.15, 0.04, D);
      g.use(WHITE).box(a - 0.07, b + 0.07, y2 - 0.1, y2 + 0.05, 0, D + 0.07, 0);
      dome(g, m0, y, D / 2, 0.18);
      rafters(g, m0, y2 + 0.05, D - 0.45); rafters(g, m0 + 0.15, y2 + 0.05, D - 1.9);
    }, (g) => { g.solid(a, m0 - 0.95, -0.5, top, 0, D); g.solid(m0 + 0.95, b, -0.5, top, 0, D); for (const [x, o] of posts) g.solid(x - 0.1, x + 0.1, top, y, o - 0.1, o + 0.1); });
    penOn(w, plane(w, [b, D], [b, 0]), (g) => { const s = D - mid; moulded(g, WHITE, 0.04, s, y, y2 - 0.1, 0.15, 0.04); moulded(g, WHITE, s, D, y, y2 - 0.1, 0.15, 0.04); });
    penOn(w, plane(w, [a, 2.8], [a, D]), (g) => moulded(g, WHITE, 0, 0.76, y, y2 - 0.1, 0.12, 0.04));
    Lights.downlight(w, m0, y - 0.1, D / 2, { intensity: 1.2, range: 4.5, spread: 110 });
    P.intercom(w, 3.08, 1.75, { buttons: 6, over: true });
    plaque(w, '1106', 3.08, 2.2, { kind: 'number', size: 0.08, over: true });
  },
});

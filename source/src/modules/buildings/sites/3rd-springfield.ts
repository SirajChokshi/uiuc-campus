import { site, type KitWall, type KitWindow, type SiteKit } from '../realism/mf-site-kit.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import { bareEntry, cutRecess, recessOf } from '../realism/mf-craft-entry2.ts';
import { lettering } from '../realism/mf-craft-signs.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as P from '../realism/mf-parts.ts';
import { dim, hideDoorLamp, paint, worldPart, type Brush } from '../realism/mf-parts-core.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import { SURF, type Model, type P3 } from './_api.ts';
import { TIMBER, boarding, can, glulam, joinery, planks, stained } from './_3rd-springfield-finish.ts';
import { B, CONCRETE, L, R, SOIL, T, each, ground, ledge, on, relight, seat } from './_3rd-springfield-kit.ts';

const WHITE = paint(0xe6e7e3), BRONZE = paint(0x5b4a42, SURF.metal), ALU = paint(0xc9cdcc, SURF.metal);
const SHADE = paint(0x74a67c), COPE = paint(0x8d8a84, SURF.metal), DARK = paint(0x2c2e30, SURF.metal), CAST = paint(0xc4bba9, SURF.concrete), CAP = paint(0x3a615b, SURF.metal);
const X0 = 4.6, BAYS = 12, BAY = 5.8, LINES = [4.6, 8.4, 12.2], OUT = 0.85, DEEP = 1.15;
const IN = 3.0, BACK = 3.0, FLOOR = 0.5, SOFFIT = 3.85, EHEAD = 3.6, GLASS_END = 7.6;

function band(g: Brush, a: number, b: number, y: number, slats: boolean, d: number, wrapL: boolean, wrapR: boolean, drop = 0.22) {
  const a1 = a, b1 = wrapR ? b + d : b, y0 = y - drop, y1 = y + 0.24;
  g.use(WHITE);
  if (g.lod > 1) { g.front(a, b, y0, y1, 0.1); return; }
  if (!slats || !g.hi) {
    g.block(a1, b1, y0, y1, 0, d, 0.03, 1, (wrapL ? 0 : L) | R | B | T);
  } else {
    g.cube(a1, b1, y0, y1, d - 0.16, d, 0.03, (wrapL ? 0 : L) | (wrapR ? 0 : R) | B | T);
    g.box(a, b, y0 + 0.04, y1 - 0.04, 0, 0.1, 0, B | T);
    g.use(WHITE, 0.82);
    for (const o of g.close ? [0.24, 0.4, 0.56, 0.72, 0.88] : [0.3, 0.55, 0.8]) g.cube(a, wrapR ? b + o : b, y - 0.04, y + 0.04, o - 0.045, o + 0.045, 0, B | T);
    g.use(WHITE, 0.9);
    for (const s of P.spaced(a, b, g.close ? 1.74 : 3.48)) g.box(s - 0.04, s + 0.04, y - 0.14, y - 0.04, 0.1, d - 0.16, 0, L | R | B);
    if (wrapR) g.bar([b, y - 0.08, 0], [b1 - 0.1, y - 0.08, d - 0.1], 0.08);
  }
  if (!g.hi) return;
  if (d > 0.5) stained(g, WHITE, a1, b1, () => y0 + 0.03, () => y1 - 0.03, d + 0.006, 0.45, g.close ? 0.8 : 1.6, y);
  for (let s = a1; s < b1 - 0.05; s += 2.32) {
    if (s > a1) g.use(WHITE, 0.7).front(s - 0.01, s + 0.01, y0 + 0.03, y1 - 0.03, d + 0.01);
  }
}

function upper(w: KitWall, v: KitWindow, plain: boolean) {
  each('u3', w, v, (g, W, H) => {
    g.use(BRONZE);
    if (!g.hi) { g.front(-0.03, W + 0.03, -0.6, 0, 0.03); return; }
    g.box(-0.03, W + 0.03, -0.6, 0, 0, 0.025, 0, L | R | T);
    g.front(-0.03, 0, 0, H + 0.03, 0.02); g.front(W, W + 0.03, 0, H + 0.03, 0.02);
    if (g.close) g.use(BRONZE, 0.65).front(0.05, W - 0.05, -0.26, -0.245, 0.03);
  });
  if (!plain && w.kit.lod === 0 && v.s1 - v.s0 < 1 && P.hash(Math.round(v.s * 2), Math.round(v.y0)) < 0.1) each('aw3', w, v, (g, W) => {
    g.use(BRONZE).cheek([[0, 0.7], [0.26, 0.1], [0.3, 0.12], [0.04, 0.72]], 0.04, W - 0.04, 1, true);
    g.use(paint(0x55646e, SURF.glass)).q([0.09, 0.16, 0.285], [W - 0.09, 0.16, 0.285], [W - 0.09, 0.66, 0.075], [0.09, 0.66, 0.075], [0, 0.5, 1]);
  });
  if (plain && w.kit.lod > 0) return;
  each('t3', w, v, (g, W, H) => {
    g.use(BRONZE);
    if (!g.hi) return;
    g.rail(0.74, 0.07, 0, W, 0.04, -0.02, 1, !g.close);
    if (!g.close) return;
    g.post(0.025, 0.05, 0, H, 0.035, -0.02); g.post(W - 0.025, 0.05, 0, H, 0.035, -0.02);
    g.rail(0.025, 0.05, 0.05, W - 0.05, 0.035, -0.02); g.rail(H - 0.025, 0.05, 0.05, W - 0.05, 0.035, -0.02);
  }, seat(w, v));
}

function shop(w: KitWall, v: KitWindow, cols: number, shaded: boolean, transom = true) {
  const o = seat(w, v), W = v.s1 - v.s0, t = v.y1 - 0.6;
  on(w, (g) => {
    g.use(ALU);
    if (g.lod > 1) return;
    if (g.hi) {
      if (transom) g.rail(t, 0.08, v.s0, v.s1, o + 0.06, o - 0.02);
      ledge(g, v.s0 - 0.04, v.s1 + 0.04, v.y0 - 0.06, v.y0 + 0.02, 0.07, 0.02);
      if (g.close || !transom) for (let i = 1; i < cols; i++) g.post(v.s0 + (W * i) / cols, 0.09, v.y0, v.y1, o + 0.06, o - 0.02);
    } else if (transom) g.front(v.s0, v.s1, t - 0.05, t + 0.05, 0.03);
    if (!shaded) return;
    const bay = Math.round(v.s0), r = P.hash(bay, 3), room = t - v.y0 - 0.12;
    const most = r < 0.8 ? 0.62 + r * 0.12 : 0.35;
    for (let i = 0; i < cols; i++) {
      const a = v.s0 + (W * i) / cols + 0.1, b = v.s0 + (W * (i + 1)) / cols - 0.1, y = t - room * (most + 0.06 * (P.hash(bay, i + 7) - 0.5));
      g.use(SHADE, 0.97 + P.hash(i, v.s0) * 0.05).front(a, b, y, t - 0.04, o + 0.02, 1, 0.9);
      if (g.hi) g.use(ALU, 0.75).box(a - 0.01, b + 0.01, y - 0.03, y + 0.015, o + 0.01, o + 0.04, 0, B | T);
    }
  });
}

function planter(k: SiteKit, w: KitWall, a: number, b: number, d: number, top: number) {
  const foot = Math.min(ground(k, w, a, d), ground(k, w, b, d)) - 0.5;
  on(w, (g) => {
    g.use(CAST);
    if (g.lod > 1) return;
    cast(g, a, b, foot, top, 0, d, L | R);
    g.use(SOIL).q([a + 0.15, top + 0.025, 0], [b - 0.15, top + 0.025, 0], [b - 0.15, top + 0.025, d - 0.15], [a + 0.15, top + 0.025, d - 0.15], [0, 1, 0]);
  }, (g) => g.solid(a, b, foot, top, 0, d));
}

function cast(g: Brush, a: number, b: number, y0: number, y1: number, o0: number, o1: number, sides: number, seams = true) {
  const c = g.hi ? 0.035 : 0, f = o1 - c, h = y1 - c, vis = Math.max(y0, y1 - 1.1);
  g.use(CAST);
  g.q([a, y1, o0], [b, y1, o0], [b, y1, f], [a, y1, f], [0, 1, 0]);
  if (c) g.q([a, h, o1], [b, h, o1], [b, y1, f], [a, y1, f], [0, 0.7, 0.7]);
  if (g.hi) {
    const n = seams ? Math.max(1, Math.round((b - a) / 1.5)) : 1, low = Math.min(h - 0.2, Math.max(vis, y0 + 0.5));
    if (seams) g.front(a, b, y0, low, o1, 0.5);
    for (let i = 0; i < n; i++) {
      const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n;
      if (seams) stained(g, dim(CAST, 0.95 + P.hash(p, 5) * 0.08), p, q, () => low, () => h, o1, 0.6, g.close ? 0.3 : 0.75, o1);
      else g.front(p, q, y0, h, o1, 0.6, 1);
    }
  } else g.front(a, b, y0, y1, o1, 0.6, 1);
  if (sides & L) g.q([a, y0, o0], [a, y0, o1], [a, h, o1], [a, h, o0], [-1, 0, 0], 0.6, 1);
  if (sides & R) g.q([b, y0, o0], [b, y0, o1], [b, h, o1], [b, h, o0], [1, 0, 0], 0.6, 1);
  if (!g.hi || !seams) return;
  g.use(CAST, 0.65);
  const n = Math.max(1, Math.round((b - a) / 1.5));
  for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; g.front(s - 0.012, s + 0.012, y0, h, o1 + 0.01); }
}

function openCorner(m: Model) {
  const o = m.doors?.find((q) => q.main), walls = m.detail?.[0]?.walls ?? [];
  const S = walls.find((w) => w.e.nz > 0.9), E = walls.find((w) => w.e.nx > 0.9);
  if (!o || !S || !E || o.wall !== E) return;
  for (const w of [S, E]) {
    const f = w.fit;
    if (!f) continue;
    for (const p of f.panels.filter((p) => p.depth < -2)) {
      f.panels = f.panels.filter((q) => q !== p);
      f.cuts = f.cuts.filter((c) => c.coat || Math.abs(c.s0 - p.s0) > 0.01 || Math.abs(c.s1 - p.s1) > 0.01 || Math.abs(c.y1 - p.y1) > 0.01);
    }
  }
  cutRecess(m, S, recessOf(S.e.len - IN, S.e.len + 0.5, FLOOR, SOFFIT, { depth: BACK }));
  cutRecess(m, E, recessOf(-0.5, BACK, FLOOR, SOFFIT, { depth: IN }));
  o.s = BACK / 2; o.seat = -IN; o.room = [0, BACK];
  o.ground = Math.min(o.ground, m.base + FLOOR); o.rise = m.base + FLOOR - o.ground;
  bareEntry(m, o);
}

function lights(w: KitWall, a: number, b: number, y0: number, y1: number, o: number, cols: number, bars: number[]) {
  w.pane(a, b, y0, y1, o + 0.02, { frame: '#c9cdcc', room: 'hall', over: true });
  on(w, (g) => {
    if (g.lod > 1) return;
    g.use(ALU);
    const bar = (s0: number, s1: number, lo: number, hi: number) => g.hi ? g.box(s0, s1, lo, hi, o, o + 0.08, 0) : g.front(s0, s1, lo, hi, o + 0.06);
    for (let i = 0; i <= cols; i++) { const s = a + ((b - a) * i) / cols; bar(Math.max(a, s - 0.04), Math.min(b, s + 0.04), y0, y1); }
    for (const y of [y0 + 0.04, y1 - 0.04, ...bars]) bar(a, b, y - 0.04, y + 0.04);
  });
}

function entrance(k: SiteKit, w: KitWall, e: KitWall) {
  const d = e.doors.find((q) => q.main);
  if (!d) return;
  const top = FLOOR, r0 = w.length - IN, r1 = w.length, edge = 1.25, head = 0.3, cw = 0.25, side = 1.2;
  const c = r0 - 0.5, a = c - 1.1, b = c + 1.1, L0 = X0 + 10 * BAY - 0.3, R0 = r1 + side;
  const g0 = Math.min(ground(k, w, c, 2.2), ground(k, w, R0, edge), ground(k, w, L0, edge)), foot = g0 - 0.6;

  const H = 2.15, T1 = top + H + 0.62, T2 = SOFFIT - 0.06;
  const fit = craftDoor(e, d, { kind: 'storefront', color: 0xc9cdcc, width: 1.3, leaves: 2, height: H, at: BACK / 2 + 0.05, handle: 'pull', run: [0.2, BACK - 0.02], bay: 1.3, base: 0.12, baseColor: ALU, transom: { h: T1 - top - H - 0.07, rows: 1 }, closer: true, over: true, keep: true });
  if (fit) lettering(e, '212', fit.s, (fit.head + 0.07 + T1) / 2, { h: 0.4, face: 'sans', style: 'flat', color: 0xf2f2ee, o: fit.glass + 0.03, over: true });
  const cells: [number, number][] = fit ? [...fit.fixed, [fit.a, fit.b]] : [[0.2, BACK]];
  for (const [p, q] of cells) e.pane(p, q, T1 + 0.06, T2, -IN + 0.02, { frame: '#c9cdcc', room: 'hall', over: true });
  lights(w, r0 + 0.1, r1 - 0.1, 1.05, SOFFIT - 0.02, -BACK, 2, [top + H + 0.03, T1 + 0.03]);

  const apron = Math.max(ground(k, w, a, 2.2), ground(k, w, b, 2.2), ground(k, w, c, 1.8)) + 0.07;
  const n = 5, r = (top - apron) / n, t = 0.3, end = head + (n - 1) * t;
  const cheek: [number, number][] = [[head, foot], [end + 0.05, foot], [end + 0.05, apron + r + 0.12], [end - 0.2, apron + r + 0.12], [head + 0.15, top], [head, top]];
  const z = edge - 0.1;
  for (const p of [[[a - 3.0, top, z], [a - cw - 0.05, top, z]], [[b + cw + 0.05, top, z], [Math.min(R0 - 0.3, b + 2.4), top, z]]] as P3[][]) craft.guard(w, p, { kind: 'picket', h: 1.05, surf: craft.FINISH.aluminium, over: true });
  for (const x of [a + 0.1, b - 0.1]) craft.handrail(w, [[x, top, head], [x, apron + r * 0.6, end - 0.1]], { fill: 'mid', ends: 'loop', ext: 0.2, surf: craft.FINISH.aluminium, over: true, solid: true });
  on(w, (g) => {
    cast(g, L0, a - cw, foot, top, 0, edge, L);
    cast(g, b + cw, R0, foot, top, 0, edge, R);
    cast(g, a - cw, b + cw, foot, top, 0, head, 0, false);
    g.use(CAST).q([r0, top, -BACK], [r1, top, -BACK], [r1, top, 0], [r0, top, 0], [0, 1, 0]);
    g.use(w.finish).front(r0, r1, top, SOFFIT, -BACK);
    planks(g, w.finish, r0, r1, top, 1.05, 2, [], -BACK + 0.012);
    g.use(WHITE).cube(r0 - 0.1, r0 + 0.05, top, SOFFIT, -0.2, 0.04, 0.01, L | R);
    g.cube(r1 - 0.1, r1 + 0.04, top, EHEAD, -BACK - 0.12, -BACK + 0.06, 0.01, L | R);
    for (let i = 1; i < n; i++) {
      const y = top - i * r, p = head + (i - 1) * t, q = p + t;
      g.use(CAST).q([a, y, p], [b, y, p], [b, y, q], [a, y, q], [0, 1, 0]);
      g.use(CAST, 0.9).front(a, b, i === n - 1 ? foot : y - r, y, q, 0.75, 1);
    }
    g.use(CAST, 0.97).cheek(cheek, a - cw, a); g.cheek(cheek, b, b + cw);
    cast(g, a - cw, b + cw, foot, apron, end, end + 0.75, L | R, false);
  }, (g) => {
    g.solid(r0, r1, foot, top, -BACK, 0); g.solid(L0, a - cw, foot, top, 0, edge); g.solid(b + cw, R0, foot, top, 0, edge); g.solid(a - cw, b + cw, foot, top, 0, head);
    g.ramp(a - cw, b + cw, top, apron, head, end + t);
    g.solid(a - cw, b + cw, foot, apron, end, end + 0.75);
    g.solid(r0 - 0.2, r0, foot, SOFFIT, -BACK - 0.2, 0); g.solid(r0, r1, foot, SOFFIT, -BACK - 0.2, -BACK);
  });
  on(e, (g) => {
    g.use(ALU, 0.8).front(0, BACK, top, SOFFIT, -IN);
    if (g.lod < 2) {
      g.use(ALU);
      const sorted = [...cells].sort((p, q) => p[0] - q[0]);
      g.front(0.2, BACK, T1, T1 + 0.08, -IN + 0.1); g.front(0.2, BACK, T2 - 0.02, SOFFIT, -IN + 0.1);
      for (let i = 0; i <= sorted.length; i++) {
        const p = i ? sorted[i - 1][1] : 0.2, q = i < sorted.length ? sorted[i][0] : BACK;
        g.front(Math.min(p, q - 0.06), Math.max(q, p + 0.06), T1, SOFFIT, -IN + 0.09);
      }
    }
    cast(g, 0, GLASS_END, foot, top, 0, side, R);
  }, (g) => g.solid(0, GLASS_END, foot, top, 0, side));
  const lamps: [number, number][] = [[r0 + 1.0, -0.9], [r0 + 1.8, -2.1]];
  joinery(w, (g) => {
    g.boards(TIMBER, 1).flat(r0, r1, SOFFIT, -BACK, 0.3, -1);
    for (const [s, o] of lamps) can(g, s, SOFFIT, o, 0.12);
  });
  for (const [s, o] of lamps) Lights.downlight(w, s, SOFFIT - 0.1, o, { range: 6, spread: 100, intensity: 1.8, back: 3.5 });
  w.castLight(r0 + 1.5, 3.0, -1.2, { intensity: 2.2, range: 9 });
}

function sideDoor(w: KitWall) {
  const d = w.doors.find((q) => !q.main);
  if (!d) return;
  hideDoorLamp(w, d.s0 - 1, d.s1 + 1, d.floor, d.y1 + 1, 1.5);
  const fit = craftDoor(w, d, { kind: 'storefront', color: 0x2c2e30, transom: { h: 0.7 }, closer: true, over: true });
  on(w, (g) => {
    g.use(DARK).q([10.2, 3.83, d.o], [12.4, 3.83, d.o], [12.4, 3.83, 0], [10.2, 3.83, 0], [0, -1, 0]);
    g.use(CONCRETE).q([10.2, d.floor + 0.02, d.o], [12.4, d.floor + 0.02, d.o], [12.4, d.floor + 0.02, 0.05], [10.2, d.floor + 0.02, 0.05], [0, 1, 0]);
  });
  joinery(w, (g) => can(g, d.s, 3.83, -0.35));
  if (fit) lettering(w, '409', fit.s, fit.head + 0.4, { h: 0.32, face: 'sans', style: 'flat', color: 0xeeeeea, o: fit.glass + 0.03, lit: true, over: true });
  P.intercom(w, 9.85, d.floor + 1.35, { o: 0.04, buttons: 12 });
  w.castLight(d.s, 3.0, 0.4, { intensity: 1.6, range: 8 });
}

export default site({
  id: 'curide:springfield-third-nw',
  far: true,
  arrange(city, model) { relight(city, model, 0.5); openCorner(model); },
  build(k: SiteKit) {
    const S = k.wall('S'), E = k.wall('E'), N = k.wall('N'), W = k.wall('W');
    if (!S || !E || !N || !W) return;
    const runs: [KitWall, number, number, boolean, boolean][] = [[S, X0, S.length, false, true], [E, 0, 12.4, true, false], [N, 5.4, 69.6, false, false]];
    for (const [w, a, b, wl, wr] of runs) {
      const back = w === N, d = back ? 0.4 : OUT, cut = w === S ? X0 + 10 * BAY : 0;
      const holes = w.windows.filter((v) => v.o < 0.1).map((v): [number, number, number, number] => [v.s0 - 0.02, v.s1 + 0.02, v.floor > 4 ? v.y0 - 0.6 : v.y0, v.y1 + 0.02]);
      if (w === S) holes.push([w.length - IN, w.length + 1, -1, SOFFIT]);
      on(w, (g) => {
        LINES.forEach((y, i) => {
          if (w === S && i === 0) { band(g, a, cut, y, false, 0.36, false, false, 0.02); band(g, cut, b, y, false, d, false, wr); return; }
          band(g, a, b, y, i > 0 && !back, i > 0 && !back ? DEEP : d, wl, wr);
        });
        if (g.lod > 1) return;
        g.use(CAP).box(a, wr ? b + 0.05 : b, w.top - 0.12, w.top + 0.05, -0.3, 0.05, 0);
        if (g.hi || !back) {
          for (const y of [LINES[0], LINES[1]]) planks(g, w.finish, a, b, y + 0.24, y + 3.58, 7, holes);
          planks(g, w.finish, a, b, 12.44, w.top - 0.12, 2, holes);
        }
        if (w === S) {
          planks(g, w.finish, a, b, 0.4, 3.85, 7, holes);
          g.use(w.finish, 0.95).box(a, cut, 3.85, 4.62, 0, 0.3, 0, B);
          planks(g, w.finish, a, cut, 3.85, 4.62, 2, [], 0.312);
        }
        if (back && g.hi) planks(g, w.finish, a, b, 1.0, 4.38, 7, holes);
      });
      if (!back) {
        const lamps = P.spaced(cut, b, 2.9);
        joinery(w, (g) => {
          if (w === E) {
            g.boards(TIMBER, 1).cube(0, b, EHEAD, 4.38, -0.25, 0.3, 0, B | R | L);
          } else g.boards(TIMBER, 1).cube(w.length - IN, b, SOFFIT, 4.38, -0.25, 0.01, 0, B);
          if (g.lod > 1) return;
          if (w === S) glulam(g, cut, b + 0.3, SOFFIT, 4.38, 0, 0.3, false, B | R);
          for (const s of lamps) can(g, s, 4.38, 0.58);
          if (w === E) boarding(g, GLASS_END, 12.4, 0.4, EHEAD, [[10.2, 12.4, 0, 3.85]]);
        });
        if (w === E) on(w, (g) => planks(g, w.finish, BACK, GLASS_END, 0.4, 1.05, 2, []));
        for (const s of lamps) Lights.downlight(w, s, 4.3, 0.6, { range: 7, spread: 110, intensity: 1.5 });
      }
      for (const v of w.windows) {
        if (v.o > 0.1) continue;
        if (v.floor > 4) upper(w, v, back);
        else if (back) shop(w, v, Math.round((v.s1 - v.s0) / 1.15), false);
        else if (w === E) shop(w, v, 3, false, false);
        else {
          const i = Math.floor((v.s - X0) / BAY);
          shop(w, v, i === BAYS - 1 ? 1 : 3, i < BAYS - 2);
        }
      }
    }
    joinery(S, (g) => {
      if (g.lod > 1) return;
      for (let i = 1; i < BAYS; i++) { const s = X0 + i * BAY; glulam(g, s - 0.2, s + 0.2, -0.6, 4.4, 0, 0.42, true, L | R); }
    });
    joinery(S, (g) => glulam(g, S.length - 0.25, S.length + 0.3, FLOOR, 4.4, -0.25, 0.3, true, L | R, true));
    on(S, () => {}, (g) => {
      for (let i = 1; i < BAYS; i++) { const s = X0 + i * BAY; g.solid(s - 0.2, s + 0.2, -0.6, 4.4, 0, 0.42); }
      g.solid(S.length - 0.25, S.length + 0.3, FLOOR, 4.4, -0.25, 0.3);
    });

    for (const w of [S, E, N, W]) {
      for (const v of w.windows) if (v.o > 0.1) each('b3s', w, v, (g, W, H) => { if (!g.hi) return; g.use(paint(0x8f897e, SURF.dressed)); ledge(g, -0.04, W + 0.04, -0.07, 0.01, 0.06, 0.02); g.use(DARK).box(-0.08, W + 0.08, H, H + 0.04, 0, 0.03, 0, B); });
      on(w, (g) => {
        if (g.lod > 1) return;
        for (const p of w.raw.fit?.panels ?? []) if (p.depth > 0.1 && p.y1 > k.raw.model.base + 12) {
          if (w === E && g.hi && p.s0 < 13) g.use(CONCRETE).box(12.4, 20.29, -0.8, 0.55, 0.25, 0.29, 0, L | R | T);
          if (g.hi && w !== E) for (const [c0, c1] of w.clear(-1, 0.6, p.s0, p.s1)) g.use(CONCRETE).box(c0, c1, -0.8, 0.55, p.depth, p.depth + 0.04, 0, L | R | T);
        }
      });
    }
    for (const [w, a, b] of [[S, X0, S.length - IN], [E, BACK, 12.4], [N, 5.4, 69.6]] as [KitWall, number, number][]) on(w, (g) => {
      if (g.lod > 1) return;
      const h = w === N ? 1.0 : 0.4;
      for (const [c0, c1] of w.clear(-1, h, a, b)) g.use(CONCRETE).box(c0, c1, -0.8, h, 0, 0.05, 0, L | R | T);
    });

    entrance(k, S, E);
    P.downspout(E, 12.25, { y0: 3.9, y1: 12.6, surf: CAP });
    sideDoor(E);
    for (let i = 0; i < 4; i++) { const a = X0 + 0.6 + i * 13.92; planter(k, S, a, a + 11.72, 1.5, 0.45); }

    const brick = k.surf('brick_wirecut', '#8a4a38');
    for (const [x, z, hw, hd] of [[-714.8, -599.6, 2.85, 3.95], [-784.2, -593.05, 2.45, 10.5]]) worldPart(k, x, z, 0, (g) => {
      g.use(brick).cube(-hw, hw, 13.3, 14.3, -hd, hd, 0, L | R);
      g.use(COPE).cube(-hw - 0.03, hw + 0.03, 14.3, 14.37, -hd - 0.03, hd + 0.03, 0, L | R | T | B);
    });
  },
});

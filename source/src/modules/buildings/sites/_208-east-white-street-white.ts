import type { KitWall, KitWindow, SiteKit } from '../realism/mf-site-kit.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as signs from '../realism/mf-craft-signs.ts';
import * as P from '../realism/mf-parts.ts';
import { hash, paint, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import { SURF, type P3, type Surf } from './_api.ts';
import { B, CONCRETE, GLOW, L, R, STEEL, T, each, ground, on, seat, slider } from './_208-east-white-street-kit.ts';
import { DECK, SOFFIT, WHITE, furnish, lamp, pot, rowlock, sash } from './_208-east-white-street-apt.ts';

const WOOD = paint(0x9a8670), BROWN = paint(0x5a3a30), SHINGLE = paint(0x6e6c6c, SURF.shingle), DUCT = paint(0xd8d8d4, SURF.metal);
const BRASS = paint(0xa8843e, SURF.metal), WALK = paint(0xb2ada2, SURF.concrete), GREEN = 0x1f6a48;

function board(g: Brush, p: P2, q: P2, y0: number, y1: number, t = 0.1) {
  const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
  const P0: P3 = [p[0], y0, p[1]], Q0: P3 = [q[0], y0, q[1]], Q1: P3 = [q[0], y1, q[1]], P1: P3 = [p[0], y1, p[1]];
  g.q(P0, Q0, Q1, P1, [nx, 0, nz], 0.92, 1);
  const i = (v: P3): P3 => [v[0] - nx * t, v[1], v[2] - nz * t];
  if (g.lod > 1) return;
  g.q(i(P1), i(Q1), Q1, P1, [0, 1, 0]);
  if (!g.hi) return;
  g.q(i(P0), i(Q0), i(Q1), i(P1), [-nx, 0, -nz], 0.8);
  g.q(i(P0), i(Q0), Q0, P0, [0, -1, 0], 0.6);
}

function boards(g: Brush, p: P2, q: P2, y0: number, y1: number, n: number) {
  const h = (y1 - y0) / n;
  if (!g.hi) { g.use(WOOD); board(g, p, q, y0, y1, 0.08); return; }
  const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
  for (let i = 0; i < n; i++) {
    const a = y0 + i * h + 0.01, b = y0 + (i + 1) * h - 0.01, tone = 0.92 + hash(p[0] + i, y0) * 0.14;
    g.use(WOOD, tone); board(g, p, q, a, b, 0.08);
    if (!g.close) continue;
    g.use(WOOD, tone * 0.9);
    for (let j = 0; j < 2; j++) {
      const y = a + (b - a) * (0.3 + 0.4 * j + 0.1 * hash(i, j + y0)), t0 = hash(j, i + p[0]) * 0.3, t1 = 0.6 + hash(i + j, y0) * 0.4;
      const A: P2 = [p[0] + dx * t0 + nx * 0.008, p[1] + dz * t0 + nz * 0.008], Z: P2 = [p[0] + dx * t1 + nx * 0.008, p[1] + dz * t1 + nz * 0.008];
      g.q([A[0], y, A[1]], [Z[0], y, Z[1]], [Z[0], y + 0.012, Z[1]], [A[0], y + 0.012, A[1]], [nx, 0, nz]);
    }
  }
}

function slabOf(g: Brush, plan: P2[], y: number, up: number, sf: Surf) {
  g.use(sf).face(plan.map(([s, o]): P3 => [s, y, o]), [0, up, 0], up > 0 ? 1 : 0.7);
}

function serviceDoor(k: SiteKit, w: KitWall, s: number) {
  const g0 = ground(k, w, s, 0.6), y = g0 + 0.06;
  craftDoor(w, { s0: s - 0.48, s1: s + 0.48, y0: y, y1: y + 2.1, o: 0 }, { kind: 'steel', color: 0x4a3a32, frame: BROWN, closer: true, over: true, solid: false });
  on(w, (g) => {
    if (g.lod > 1) return;
    g.use(WALK).block(s - 0.9, s + 0.9, g0 - 0.6, y, 0, 1.2, 0, 1, L | R | T);
    lamp(g, s, y + 2.45);
  });
}

function sideWall(k: SiteKit, w: KitWall) {
  const c = 15.2, m = 12.7;
  on(w, (g) => {
    if (g.lod > 1) return;
    g.use(WHITE).box(c - 0.05, c + 0.05, 0, w.top - 0.1, 0.02, 0.1, 0, L | R);
  });
  serviceDoor(k, w, 23.2);
  if (k.lod > 0) return;
  P.meter(w, m, ground(k, w, m, 0.6) + 1.2, { kind: 'gas', ground: ground(k, w, m, 0.6) });
}

function casements(w: KitWall, v: KitWindow) {
  if (w.kit.lod > 0) return;
  each('cs9', w, v, (g, W, H) => { g.use(WHITE).post(W / 2, 0.15, 0.04, H - 0.04, 0.02, -0.06); }, seat(w, v));
}

function siamese(g: Brush, s: number, y: number) {
  if (!g.hi) return;
  g.use(BRASS).disc(s, y, 0, 0.02, 0.16, 12);
  g.tube([[s, y, 0.02], [s, y, 0.16]], 0.07, 8);
  for (const sg of [-1, 1]) {
    g.use(BRASS).tube([[s, y, 0.14], [s + sg * 0.14, y - 0.06, 0.26]], 0.055, 8);
    g.use(BRASS, 0.8).tube([[s + sg * 0.14, y - 0.06, 0.26], [s + sg * 0.18, y - 0.077, 0.295]], 0.07, 8);
    if (g.close) g.use(STEEL).bar([s + sg * 0.16, y - 0.12, 0.27], [s + sg * 0.05, y - 0.2, 0.1], 0.012);
  }
}

function gapWall(k: SiteKit, w: KitWall, a: number, b: number, o: number, brick: Surf) {
  const g0 = ground(k, w, (a + b) / 2, o), lo = Math.min(ground(k, w, a, o), ground(k, w, b, o), g0) - 0.6, top = g0 + 2.0;
  on(w, (g) => {
    g.use(brick).cube(a, b, lo, top, o - 0.15, o + 0.15, 0, 0);
    g.use(CONCRETE).cube(a, b, top, top + 0.1, o - 0.19, o + 0.19, 0.01, B | T);
    if (g.hi) for (const t of [1 / 3, 2 / 3]) {
      const s = a + (b - a) * t;
      g.use(brick, 0.97).cube(s - 0.22, s + 0.22, lo, top + 0.15, o - 0.24, o + 0.24, 0, L | R);
      g.use(CONCRETE).cube(s - 0.26, s + 0.26, top + 0.15, top + 0.25, o - 0.28, o + 0.28, 0.01);
    }
  }, (g) => g.solid(a, b, lo, top, o - 0.15, o + 0.15));
}

export function whiteWalkup(k: SiteKit, num: string) {
  const east = num === '210', S = k.wall('S'), N = k.wall('N'), E = k.wall(east ? 'W' : 'E'), W = k.wall(east ? 'E' : 'W');
  if (!S || !N || !E || !W) return;
  const fs = (u: number) => (east ? S.length - u : u), fb = (u: number) => (east ? u : W.length - u);
  const brick = S.finish, H = S.top, F = H / 4;
  for (const w of [S, N, E, W]) for (const v of w.windows) {
    if (v.o < 0) slider('slw', w, v, WHITE);
    else if (v.s1 - v.s0 > 2) casements(w, v);
    else if (w === E) sash('sw', w, v, WHITE);
    else { rowlock('rw' + num, w, v, brick); if (v.s1 - v.s0 > 0.8) sash('sw', w, v, WHITE); }
  }
  sideWall(k, E);

  const roof = (s: number) => { const p = S.at(s, 0, -0.5); return k.roofAt(p[0], p[2]); };
  const a = Math.min(fs(0.6), fs(4.6)), b = Math.max(fs(0.6), fs(4.6)), ta = roof(a) + (east ? 0.9 : 0.4), tb = roof(b) + (east ? 0.4 : 0.9), PR = 0.2;
  on(S, (g) => {
    g.use(brick).slab([[a, F], [b, F], [b, tb], [a, ta]], -0.6, PR, true);
    if (g.lod < 2) g.use(paint(0x8a847c, SURF.metal)).bar([a - 0.03, ta, -0.2], [b + 0.03, tb, -0.2], 0.88, 0.08, 1, true);
  });
  signs.board(S, [{ text: `${num} E. White St.`, face: 'bold', size: 1 }, { text: '3 & 4 bdrm.', face: 'sans', size: 0.85, gap: 0.3 }], fs(2.1), F + 0.75, 1.15, 0.95, {
    o: PR, bg: GREEN, fg: 0xf4f4f0, depth: 0.02, pad: 0.08,
    head: { text: 'Green St. Realty', bg: 0xf4f4f0, fg: GREEN, h: 0.26, face: 'bold', mark: { kind: 'house', color: GREEN, color2: 0xf4f4f0 } },
    foot: { text: '217.356.8750', bg: 0xf4f4f0, fg: 0x222222, h: 0.2 },
  });

  const d = S.doors[0];
  if (d) {
    craftDoor(S, d, { kind: 'storefront', color: 0x4a3a32, height: 2.05, closer: true, over: true });
    const sg = east ? -1 : 1, x = d.s + sg * 1.1, top = d.floor + 0.01, end = 3.6, g1 = ground(k, S, d.s, end) + 0.02, w0 = d.s - (east ? 0.8 : 1.1), w1 = d.s + (east ? 1.1 : 0.8);
    on(S, (g) => {
      g.use(BROWN).box(d.s - 0.78, d.s + 0.78, 2.64, 2.7, 0, 0.03, 0, L | R | B);
      g.use(WALK).q([d.s - 0.7, top, -1], [d.s + 0.7, top, -1], [d.s + 0.7, top, 0], [d.s - 0.7, top, 0], [0, 1, 0]);
      g.q([w0, top, 0], [w1, top, 0], [w1, g1, end], [w0, g1, end], [0, 1, 0]);
      for (const e of [-1, 1]) { const s = e < 0 ? w0 : w1; g.q([s, -0.8, 0], [s, -0.8, end], [s, g1, end], [s, top, 0], [e, 0, 0], 0.9); }
      g.front(w0, w1, -0.8, g1, end, 0.9);
      if (g.hi) g.use(GLOW).box(d.s - 0.15, d.s + 0.15, 2.57, 2.63, -0.6, -0.4, 0, L | R | B);
      lamp(g, x, d.floor + 2.15);
      siamese(g, d.s + sg * 1.7, d.floor + 0.8);
    }, (g) => { g.solid(d.s - 0.7, d.s + 0.7, -0.8, top, -1, 0); g.ramp(w0, w1, top, g1, 0, end); });
    P.intercom(S, x, d.floor + 1.3);
    signs.board(S, 'FDC', d.s + sg * 1.7, d.floor + 1.75, 0.36, 0.28, { bg: 0xf4f4f0, fg: 0xc02020, face: 'bold', depth: 0.02, foot: { bg: 0xf4f4f0, h: 0.42 } });
    signs.mark(S, { kind: sg > 0 ? 'arrowLeft' : 'arrow' }, d.s + sg * 1.7, d.floor + 1.67, 0.11, { o: 0.025, color: 0xc02020 });
    S.castLight(d.s, 2.3, 0.6, { intensity: 1.8, range: 9 });
  }
  if (!east) gapWall(k, S, S.length - 0.1, S.length + 6.8, -1.6, brick);

  const blue = k.surf('siding_fiber_cement_lap', '#7d93ad');
  W.castLight(fb(8.8) + 0.4, 2.0, -0.6, { intensity: 1.5, range: 10 });
  for (const m of [fb(8.8), fb(23.8)]) {
    const edge: P2[] = [[m - 3.6, 0], [m - 2.0, 1.7], [m + 2.0, 1.7], [m + 3.6, 0]];
    const plan: P2[] = [[m - 3.6, -1.2], ...edge, [m + 3.6, -1.2]];
    const g0 = Math.max(0.1, ground(k, W, m, 1));
    furnish(W, m - 2.2, m - 0.2, -0.8, 1.4, F, 1); furnish(W, m + 0.2, m + 2.2, -0.8, 1.4, 2 * F, 1); furnish(W, m - 2.2, m - 0.2, -0.8, 1.4, 3 * F, 0.7);
    on(W, (g) => {
      slabOf(g, plan, g0, 1, DECK);
      g.use(DECK); for (let i = 0; i < 3; i++) board(g, edge[i], edge[i + 1], -1, g0);
      for (let f = 1; f < 4; f++) {
        const y = f * F;
        slabOf(g, plan, y, 1, DECK); slabOf(g, plan, y - 0.25, -1, SOFFIT);
        for (let i = 0; i < 3; i++) {
          g.use(WOOD, 0.9); board(g, edge[i], edge[i + 1], y - 0.3, y + 0.1);
          boards(g, edge[i], edge[i + 1], y + 0.35, y + 0.95, 3);
          if (g.hi) { g.use(WOOD, 1.1); board(g, edge[i], edge[i + 1], y + 0.95, y + 1.02, 0.14); }
        }
        if (g.hi) { g.use(WOOD, 0.85); for (const s of [m - 0.7, m + 0.7]) g.box(s - 0.05, s + 0.05, y + 0.1, y + 0.35, 1.6, 1.68, 0, L | R); }
      }
      slabOf(g, plan, H - 0.3, -1, SOFFIT);
      g.use(WOOD, 0.9); for (let i = 0; i < 3; i++) board(g, edge[i], edge[i + 1], H - 0.35, H - 0.05);
      g.use(SHINGLE);
      g.q([m - 2, H - 0.05, 1.7], [m + 2, H - 0.05, 1.7], [m + 3.6, H + 0.1, -0.2], [m - 3.6, H + 0.1, -0.2], [0, 1, 0.1]);
      g.use(WOOD, 0.85);
      for (const s of [m - 2, m + 2]) g.cube(s - 0.1, s + 0.1, -1, H - 0.3, 1.5, 1.7, 0.01, L | R);
      g.use(blue, 0.92).box(m - 0.08, m + 0.08, 0, H - 0.3, -1.2, 1.6, 0, L | R);
      for (let f = 0; f < 4; f++) { lamp(g, m - 0.4, f * F + 2.0, -1.2); lamp(g, m + 0.4, f * F + 2.0, -1.2); }
      if (m === fb(8.8)) pot(g, m + 1.3, F, 1.0); else pot(g, m - 1.3, 2 * F, 1.0);
    }, (g) => { g.solid(m - 2, m + 2, -1, g0, -1.2, 1.7); g.solid(m - 0.08, m + 0.08, -1, 3, -1.2, 1.6); });
  }
  on(W, (g) => {
    if (g.lod > 1) return;
    g.use(DUCT).tube([[fb(14.1), -0.5, 0.4], [fb(14.1), 3.2, 0.4], [fb(14.1), 4.4, 1.0], [fb(14.1), H - 0.6, 1.0], [fb(14.1), H + 0.4, 0.2]], 0.28, 8);
  });
  serviceDoor(k, N, 6.1);
  P.meter(N, 9, 1.6, { kind: 'electric', count: 5, ground: ground(k, N, 9) });
  if (k.lod === 0) for (const s of [6, 12, 19, 25]) for (const q of [0, 1.1]) { const p = E.at(s + q, 0, -3.5); P.condenser(k, p[0], p[2], { width: 0.8, depth: 0.8, h: 0.8 }); }
}

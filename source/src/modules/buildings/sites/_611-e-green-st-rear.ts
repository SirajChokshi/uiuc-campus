
import type { KitWall, P3, SiteKit, Surf } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import { ALL, B, L, R, T } from '../realism/mf-parts-core.ts';
import { fitOf } from '../realism/mf-craft-garage-core.ts';
import { SURF, type MassSite, type Model, type Wall } from './_api.ts';
import { OVER } from './_611-e-green-st-front.ts';
import { base } from './_611-e-green-st-sides.ts';
import { weather } from './_611-e-green-st-wear.ts';

const SOLID = { over: true };
const TIMBER: Surf = { s: SURF.wood, c: 0x8a745c };
const FRAMEWOOD: Surf = { s: SURF.wood, c: 0x74604c };
const CONCRETE: Surf = { s: SURF.concrete, c: 0xa09d96 };
const BASE: Surf = { s: SURF.concrete, c: 0x9a9892 };
const SILL: Surf = { s: SURF.concrete, c: 0xb3ada2 };
const STEEL: Surf = { s: SURF.metal, c: 0x9a9da0 };
const CABINET: Surf = { s: SURF.metal, c: 0x8d9296 };
const PVC: Surf = { s: SURF.plain, c: 0xd9d7d0 };
const DARK: Surf = { s: SURF.plain, c: 0x2b2c2e };
const DOOR: Surf = { s: SURF.plain, c: 0xb9b6ae };
const SASH: Surf = { s: SURF.plain, c: 0x3a3530 };
const BASE_TOP = 1.9;

const STAIR = { s0: 2.6, s1: 7.1, roof: 5.6, c: 3.3, w: 1.1, deck: 4.2, edge: 2.3, foot: 7.7 };
const DOORWAY = { s0: 4.3, s1: 5.25, y0: STAIR.deck, y1: STAIR.deck + 2.05 };
const RECESS = 0.14;

const isMain = (w: Wall, mass: number) => mass === 0 && w.e.nz > 0.9;

export function cutDoors(model: Model) {
  const Y = model.base, w = model.detail?.[0]?.walls.find((v) => isMain(v, 0));
  if (w) fitOf(w).cuts.push({ s0: DOORWAY.s0, s1: DOORWAY.s1, y0: Y + DOORWAY.y0, y1: Y + DOORWAY.y1 });
}

const ground = (k: SiteKit, w: KitWall, s: number, o = 0.5) => { const p = w.at(s, 0, o); return k.groundAt(p[0], p[2]); };

function door(w: KitWall) {
  const { s0, s1, y0, y1 } = DOORWAY, z = -RECESS, c = (s0 + s1) / 2;
  P.part(w, [s0, s1, y0, y1, z, 0], OVER, (g) => {
    g.use(w.finish, 0.9).ring(s0, s1, y0, y1, 0, 0, z, true, 0.9, 0.6, L | R | T);
    g.use(DOOR).front(s0, s1, y0, y1, z);
    g.use(DARK).front(c - 0.14, c + 0.14, y0 + 1.2, y0 + 1.8, z + 0.01);
    if (!g.hi) return;
    g.use(CABINET, 0.8).frame(s0, s1, y0, y1, 0.05, z + 0.03, z, 1, L | R | T);
    g.use(STEEL).box(s1 - 0.2, s1 - 0.08, y0 + 1.0, y0 + 1.03, z, z + 0.06, 0);
    g.use(SILL).front(s0, s1, y0, y0 + 0.03, z + 0.02);
  });
}

function windows(k: SiteKit, w: KitWall) {
  const Y = k.raw.model.base;
  for (const p of w.raw.fit?.panels ?? []) {
    if (p.depth >= 0) continue;
    const { s0, s1, n } = p, y0 = p.y0 - Y, y1 = p.y1 - Y, z = p.depth + 0.015, bay = (s1 - s0) / n;
    w.pane(s0, s1, y0, y1, z, { frame: '#3a3530', shape: 'punched', over: true });
    P.part(w, [s0, s1, y0 - 0.1, y1, z, 0.06], OVER, (g) => {
      g.use(w.finish, 0.9).ring(s0, s1, y0, y1, 0, 0, z, true, 0.9, 0.7, ALL);
      g.use(SASH).frame(s0, s1, y0, y1, 0.06, z + 0.04, z, 1, ALL, 0.06, false);
      for (let i = 1; i < n; i++) g.post(s0 + bay * i, 0.08, y0, y1, z + 0.05, z, 1, !g.hi);
      g.front(s0, s1, (y0 + y1) / 2 - 0.025, (y0 + y1) / 2 + 0.025, z + 0.03);
      g.use(SILL).box(s0 - 0.05, s1 + 0.05, y0 - 0.1, y0, 0, 0.05, 0, L | R | T | B);
    });
  }
}

function guard(g: P.Brush, a: P3, b: P3) {
  const H = 1.0, len = Math.hypot(b[0] - a[0], b[2] - a[2]), ns = -(b[2] - a[2]) / len, no = (b[0] - a[0]) / len;
  const A = (t: number, h: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
  g.use(TIMBER).bar(A(0, H), A(1, H), 0.12, 0.045);
  for (const h of g.hi ? [0.2, 0.48, 0.76] : [0.5]) {
    const q = [A(0, h - 0.07), A(1, h - 0.07), A(1, h + 0.07), A(0, h + 0.07)];
    g.q(q[0], q[1], q[2], q[3], [ns, 0, no]); g.q(q[0], q[1], q[2], q[3], [-ns, 0, -no]);
  }
  const bays = Math.max(1, Math.round(len / 1.9));
  g.use(FRAMEWOOD);
  for (let i = 0; i <= bays; i++) g.bar(A(i / bays, 0), A(i / bays, H - 0.02), 0.09);
}

function deck(k: SiteKit, w: KitWall) {
  const { s0, s1, roof, c, w: W, deck: y, edge, foot } = STAIR, g0 = ground(k, w, c, foot), under = ground(k, w, c, edge);
  const f0 = c - W / 2 - 0.025, f1 = c + W / 2 + 0.025, rise = y - g0, run = foot - edge;
  const n = Math.max(2, Math.round(rise / 0.175)), r = rise / n, t = run / n;
  const hi = 6.95, lo = 6.6, D = edge + 0.2, a = s0 - 0.1, roofY = (o: number) => hi + ((lo - hi) * o) / D;
  const po = edge - 0.08, head = roofY(po) - 0.1;
  const posts = [s0 + 0.08, f1 + 0.1, s1 - 0.3];
  const unit: [number, number] = [6.35, 0.7];

  const guards: [P3, P3][] = [
    ...[f0, f1].map((s): [P3, P3] => [[s, g0 + r, foot - t * 0.5], [s, y, edge + 0.06]]),
    [[s0 + 0.06, y, 0.05], [s0 + 0.06, y, edge - 0.06]],
    [[f1, y, edge - 0.06], [s1 - 0.05, y, edge - 0.06]],
  ];

  P.part(w, [a, s1, under - 0.5, hi + 0.1, 0, foot + 0.5], SOLID, (g) => {
    const l = c - W / 2, rt = c + W / 2;
    g.use(FRAMEWOOD);
    for (const s of [f0, f1]) g.bar([s, g0 + r * 0.5 - 0.07, foot], [s, y - 0.07, edge + t * 0.5], 0.05, 0.24);
    g.use(TIMBER);
    if (g.hi) for (let i = 1; i < n; i++) {
      const h = g0 + i * r, o0 = foot - i * t, o1 = foot - (i - 1) * t + 0.02;
      g.block(l, rt, h - 0.045, h, o0, o1, 0, 1, T | B);
    } else g.quad([l, g0 + r, foot, rt, g0 + r, foot, rt, y, edge + t, l, y, edge + t], 0, 1, 0.6);
    for (const [p, q] of guards) guard(g, p, q);

    g.use(FRAMEWOOD).box(s0, s1, y - 0.26, y, 0, edge, 0, L | B);
    g.use(TIMBER).quad([s0, y, 0, s1, y, 0, s1, y, edge, s0, y, edge], 0, 1, 0);
    for (const s of posts) {
      g.use(FRAMEWOOD).cube(s - 0.07, s + 0.07, under - 0.3, y - 0.26, po - 0.07, po + 0.07, 0, L | R);
      if (g.hi) g.use(CONCRETE).cube(s - 0.15, s + 0.15, under - 0.4, under + 0.15, po - 0.15, po + 0.15, 0, L | R | T);
    }
    const mo = edge + run * 0.45, my = y - rise * 0.45 - 0.15;
    g.use(FRAMEWOOD);
    for (const s of [f0, f1]) g.cube(s - 0.05, s + 0.05, g0 - 0.3, my, mo - 0.05, mo + 0.05, 0, L | R);
    g.use(CONCRETE).cube(c - 0.8, c + 0.8, g0 - 0.4, g0 + 0.03, foot - 0.4, foot + 0.8, 0, L | R | T);

    const tin: Surf = { s: SURF.metal, c: 0x9a9894 };
    g.use(tin).quad([a, hi, 0, roof, hi, 0, roof, lo, D, a, lo, D], 0, 1, 0.16);
    g.use(tin, 0.7).quad([a, hi - 0.03, 0, roof, hi - 0.03, 0, roof, lo - 0.03, D, a, lo - 0.03, D], 0, -1, -0.16, 0.8);
    g.use(STEEL, 0.9).front(a, roof, lo - 0.08, lo + 0.01, D);
    for (const [s, d] of [[a, -1], [roof, 1]]) g.quad([s, hi - 0.08, 0, s, lo - 0.08, D, s, lo + 0.01, D, s, hi + 0.01, 0], d, 0, 0);
    g.use(FRAMEWOOD, 0.97).cube(s0, roof - 0.05, head - 0.18, head, po - 0.06, po + 0.06, 0, L | R | B);
    g.use(FRAMEWOOD);
    for (const s of [s0 + 0.06, roof - 0.12]) g.cube(s - 0.055, s + 0.055, y, head - 0.18, po - 0.055, po + 0.055, 0, L | R);
    if (g.hi) for (let s = a + 0.15; s < roof; s += 0.95) g.use(FRAMEWOOD, 1.05).bar([s, roofY(0.05) - 0.08, 0.05], [s, roofY(D - 0.05) - 0.08, D - 0.05], 0.045, 0.12);
  }, (g) => {
    g.solid(s0, s1, y - 0.3, y, 0, edge);
    for (let i = 0; i < 14; i++) {
      const h = y - (rise * i) / 14;
      g.solid(c - W / 2, c + W / 2, i > 11 ? g0 - 0.3 : h - 0.5, h, edge + (run * i) / 14, edge + (run * (i + 1)) / 14);
    }
    for (const [p, q] of guards) {
      const side: P3[] = [p, q, [q[0], q[1] + 1, q[2]], [p[0], p[1] + 1, p[2]]], nx = -(q[2] - p[2]), no = q[0] - p[0];
      g.face(side, [nx, 0, no]); g.face(side, [-nx, 0, -no]);
    }
    for (const s of posts) g.solid(s - 0.08, s + 0.08, under - 0.3, y, po - 0.08, po + 0.08);
    g.solid(unit[0] - 0.4, unit[0] + 0.4, y, y + 0.9, unit[1] - 0.4, unit[1] + 0.4);
  });
  const p = w.at(unit[0], 0, unit[1]);
  P.condenser(k, p[0], p[2], { y, width: 0.8, h: 0.85, along: w });
}

function pipe(g: P.Brush, f: Surf, s: number, y0: number, y1: number, r: number, o = 0.12) {
  g.use(f);
  if (g.hi) g.cyl(s, o, y0, y1, r, 6, r, true);
  else g.front(s - r, s + r, y0, y1, o);
}

export function rear(k: SiteKit) {
  const U = k.wall('S', 0), S = k.wallNear(-218.2, -269.4), C = k.wallNear(-221.2, -272);
  if (U) {
    const y = ground(k, U, 1.8);
    windows(k, U);
    door(U);
    deck(k, U);
    P.part(U, [0, U.length, y - 0.5, U.crown + 0.6, 0, 0.6], OVER, (g) => {
      g.use(STEEL, 0.85).front(STAIR.s1, U.length, 6.4, 6.75, 0.025);
      const top0 = U.crown;
      g.use(U.finish).cube(2.6, 9.4, top0 - 0.25, top0 + 0.3, -0.36, 0.06, 0, L | R | B);
      g.use(SILL).cube(2.57, 9.43, top0 + 0.3, top0 + 0.38, -0.39, 0.09, 0, L | R | T);
      const s = 1.9, top = U.crown + 0.5;
      g.use({ s: SURF.metal, c: 0x4a3c36 }).cyl(s, 0.3, y - 0.3, top, 0.16, g.hi ? 8 : 5, 0.16, true);
    });
  }
  if (S) {
    const y = ground(k, S, 3);
    base(S, y - 0.4, BASE_TOP, BASE);
    P.part(S, [0, S.length, y - 0.5, S.crown, 0, 0.6], OVER, (g) => {
      pipe(g, PVC, 3.75, 2.6, 5.0, 0.05); pipe(g, PVC, 4.0, 2.6, 4.7, 0.05);
      g.use(CABINET).box(4.55, 5.15, 2.2, 3.2, 0, 0.22, 0);
      if (g.hi) g.use(CABINET, 0.85).front(4.6, 5.1, 2.25, 3.15, 0.225);
      pipe(g, STEEL, 4.85, y - 0.2, 2.2, 0.03, 0.1);
    });
  }
  if (C) base(C, ground(k, C, 4) - 0.4, BASE_TOP, BASE);
}

export function wearRear(k: MassSite) {
  if (k.lod > 0 || !k.fine) return;
  for (const w of k.detail.walls) if (isMain(w, k.index)) weather(k, w.e, w.style.wall, [], true);
}

export function roof(k: SiteKit, w: KitWall) {
  const y = w.top;
  P.part(w, [0, w.length, y - 0.1, y + 1, -26, 0], OVER, (g) => {
    const fan = (s: number, d: number, r: number) => {
      g.use(STEEL, 0.85).cube(s - r * 0.8, s + r * 0.8, y - 0.1, y + 0.4, -d - r * 0.8, -d + r * 0.8, 0, L | R | T);
      g.use(STEEL).lathe(s, -d, [[r, y + 0.4], [r, y + 0.62], [0, y + 0.78]], g.hi ? 8 : 6);
    };
    fan(11.8, 14.0, 0.38); fan(11.7, 16.2, 0.5);
    g.use({ s: SURF.metal, c: 0x7a5a48 }).cube(11.4, 12.2, y - 0.05, y + 0.5, -20.4, -18.4, 0, L | R | T);
    g.use(STEEL).cube(0.5, 1.3, y - 0.05, y + 0.6, -14.8, -13.0, 0, L | R | T);
    fan(0.9, 15.5, 0.45);
  });
}

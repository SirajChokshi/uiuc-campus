
import type { RoofPlan } from '../roof.ts';
import { SURF, type P3, type Surf } from './_api.ts';
import {
  B, Craft, DARK, FIN, GLOW, L, Parts, R, T, accessPlate, aged, between, condenser, cuts, door, drawRoof, ownRoof, eave, enamel, lap, layCourses, leader, metal, plaque, quiet, rake,
  reader, sf, shell, takeOver, wallPack, window_, type Kit, type Rect,
} from './_environmental-health-and-safety-kit.ts';

const X0 = 517.3, X1 = 548.5, ZN = -512.2, ZS = -502.2, ZR = -507.2, LX0 = 526.5, LX1 = 538.5, LZ = -514.3;
const E = 6.5, RISE = 2.3, P = RISE / 5, O = 0.8, RO = 0.35, FOOT = -1.5, LE = 3.0, LP = 0.5;
const roofY = (z: number) => E + RISE - Math.abs(z - ZR) * P;
const leanY = (z: number) => LE + (z - LZ) * LP;
const WHITE = enamel(0xeeeeea), BASE = sf(0x9a978f, SURF.concrete), SOFF = enamel(0xd8d8d4);
const siding = () => lap('#74797c');
const DOOR = sf(0x4a4e52), FIN_D = 0.76, FIN_W = 0.24, CHEEK = 0.4, NOSE = 0.4;

function plan(base: number, old: RoofPlan, i: number): RoofPlan {
  const Q = (x: number, y: number, z: number): P3 => [x, base + y, z];
  const common = { walls: [], flat: [], flatY: old.flatY, box: old.box, eaves: [] };
  if (i === 0) {
    const F = (z: number) => [Q(X0 - RO, roofY(z), z), Q(X1 + RO, roofY(z), z), Q(X1 + RO, E + RISE, ZR), Q(X0 - RO, E + RISE, ZR)];
    return { ...common, shape: 'gabled', eave: base + E, top: base + E + RISE, faces: [F(ZN - O), F(ZS + O)], ridges: [[Q(X0 - RO, E + RISE, ZR), Q(X1 + RO, E + RISE, ZR)]], heightAt: (_x, z) => base + roofY(z) };
  }
  const z = LZ - 0.3;
  return { ...common, shape: 'skillion', eave: base + LE, top: base + leanY(ZN), faces: [[Q(LX0 + CHEEK - 0.02, leanY(z), z), Q(LX1 - CHEEK + 0.02, leanY(z), z), Q(LX1 - CHEEK + 0.02, leanY(ZN), ZN), Q(LX0 + CHEEK - 0.02, leanY(ZN), ZN)]], ridges: [], heightAt: (_x, zz) => base + leanY(zz) };
}

type Win = [Rect, number];
const strip = (c: Kit, [r, n]: Win, plain = false) => window_(c, r, { frame: WHITE, reveal: WHITE, deep: 0.12, cols: n, fw: 0.06, mw: 0.08, casing: WHITE, cw: 0.09, tint: 0x3a464e, fit: { kind: 'fixed', blinds: 0.35, plain } });
const row = (a: number, b: number, y: number, n = 2, cols = 2, gap = 0.3, h = 0.8): Win[] => {
  const w = (b - a - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, i): Win => [[a + i * (w + gap), a + i * (w + gap) + w, y, y + h], cols]);
};
const UP = 5.1, LO = 1.15;
const trim = (c: Kit, a: number, b: number, lo: number, hi: number, d = 0.025, sides = L | R, o = 0) => (c.close ? c.g.box(a, b, lo, hi, o, o + d, 0, sides) : c.g.front(a, b, lo, hi, o + d));

function skin(c: Kit, s: Surf, holes: Rect[], top = E, corners = true) {
  const cut = cuts(c, holes);
  c.wall(BASE, 0, c.len, FOOT, 0.35, cut);
  c.wall(s, 0, c.len, 0.35, top, cut, 0, aged(0.35, top, 0.1, 0.06, 0.04, 8, 1.0));
  if (c.lod > 1) return;
  c.use(WHITE);
  if (c.hi) for (const [a, b] of between(0, c.len, 0.4, holes, 0.1)) trim(c, a, b, 0.35, 0.5, 0.025, T);
  if (corners) { trim(c, -0.03, 0.12, 0.35, top); trim(c, c.len - 0.12, c.len + 0.03, 0.35, top); }
}
function fin(c: Kit, s: Surf, m: number, y0: number, d = FIN_D) {
  const a = m - FIN_W, b = m + FIN_W, top = roofY(ZS + O) - 0.2, lo = Math.max(y0, 0.35);
  if (y0 < 0) c.solid(a, b, FOOT, E, 0, d);
  if (c.col || c.lod > 1) return;
  c.use(s).box(a, b, lo, top, 0, d, 0, L | R | (y0 > 0 ? B : 0));
  if (y0 < 0) c.use(BASE).box(a, b, FOOT, lo, 0, d, 0, L | R);
  c.use(WHITE);
  for (const x of [a - 0.02, b - 0.07]) if (c.hi) c.g.box(x, x + 0.09, lo, top, d - 0.07, d + 0.02, 0, L | R); else c.g.front(x, x + 0.09, lo, top, d + 0.02);
  if (c.hi && y0 < 0) c.g.box(a - 0.015, b + 0.015, lo, lo + 0.15, 0, d + 0.015, 0, L | R);
}
const stairWin = (c: Kit, r: Rect) => window_(c, r, { frame: WHITE, reveal: WHITE, deep: 0.16, cols: 3, rows: 3, fw: 0.08, mw: 0.09, casing: WHITE, cw: 0.12, lit: 0.8, tint: 0x3a464e, fit: { lights: undefined, stack: [{ across: 3 }, { across: 3 }, { across: 3 }] } });
function entry(c: Kit, r: Rect, deep: number, s: Surf, lamp: number) {
  const [a, b, y, t] = r, m = (a + b) / 2;
  const look = { glass: true, frame: DOOR, fit: { handle: 'pull' as const, metal: 0xc8cbcc, stile: 0.1, mid: 0 } };
  if (c.lod > 1) { door(c, r, look); return; }
  c.reveal(s, r, deep + 0.02, L | R);
  c.use(SOFF); c.flat(a, b, -deep - 0.02, 0, t, -1, 0.7);
  c.use(BASE); c.flat(a, b, -deep, 0, y + 0.01);
  c.g.q([a, y + 0.01, 0], [b, y + 0.01, 0], [b, c.gy(b, 0.8) + 0.01, 0.8], [a, c.gy(a, 0.8) + 0.01, 0.8], [0, 1, 0]);
  door(c, [a, b, y, t], { ...look, deep, transom: 0.45 });
  Craft.extra(c.craft(), [m, y + 0.012, -deep / 2], 'mat');
  if (c.hi) {
    c.use(GLOW); c.flat(m - 0.2, m + 0.2, -deep * 0.6, -deep * 0.6 + 0.2, t - 0.01, -1);
    c.use(WHITE).frame(a - 0.12, b + 0.12, y, t + 0.12, 0.12, 0.03, 0, 1, L | R | T, 0);
  }
  Parts.sconce(c.host(), lamp, y + 2.3, { kind: 'box', size: 1.4 });
  c.light(lamp, y + 2.2, 0.9, 1.6, 10);
  reader(c, b + 0.35, y + 1.15); accessPlate(c, b + 0.35, y + 1.55);
}

function build(c: Kit) {
  const s = siding();
  c.on([X0, ZS], [X1, ZS]);
  {
    const m = 539.7 - X0, y = c.gy(m) + 0.03, d: Rect = [m - 1.0, m + 1.0, y, y + 2.8];
    condenser(c, 27.6, 0.8); condenser(c, 29.2, 0.8);
    fin(c, s, m + 1.8, FOOT); fin(c, s, m - 3.3, FOOT);
    if (!c.col) {
      const w: Win[] = [];
      for (let i = 0; i < 5; i++) {
        const a = 1.2 + i * 6.1;
        if (i === 3) continue;
        w.push(...row(a, a + 4.6, UP));
        if (i < 3) w.push(...row(a + 0.2, a + 4.4, LO, 3, 1, 0.4));
      }
      const stair: Rect = [m - 1.0, m + 1.0, 3.55, UP + 0.8];
      skin(c, s, [d, stair, ...w.map((q) => q[0])]);
      w.forEach((q) => strip(c, q, q[0][0] < 12));
      stairWin(c, stair);
      entry(c, d, 1.0, s, m + 1.35);
      plaque(c, ['Environmental Health', 'and Safety Building'], '101 S. Gregory St., Urbana', m - 2.1, y + 1.8, 1.1);
      eave(c, -RO, c.len + RO, roofY(ZS + O), O, WHITE);
      for (const x of [0.4, 12.7, c.len - 0.4]) leader(c, x, roofY(ZS + O) - 0.18, O + 0.08, WHITE);
    }
  }
  c.on([X1, ZN], [X0, ZN]);
  {
    const S = (x: number) => X1 - x, m = S(524.9), y = c.gy(m) + 0.03, d: Rect = [m - 1.05, m + 1.05, y, y + 2.8];
    fin(c, s, S(523.2), FOOT); fin(c, s, S(547.3), FOOT);
    if (!c.col) {
      const stair: Rect = [m - 1.05, m + 1.05, 3.55, UP + 0.8];
      const w = [
        ...row(S(522.6), S(517.9), UP, 2, 2, 0.45), ...row(S(522.6), S(517.9), LO, 2, 2, 0.45),
        ...row(S(537.7), S(527.3), UP, 4),
        ...row(S(546.6), S(539.1), UP, 3, 2, 0.4), ...row(S(546.6), S(541.73), LO, 2, 2, 0.4),
      ];
      skin(c, s, [d, stair, ...w.map((q) => q[0])]);
      w.forEach((q) => strip(c, q));
      stairWin(c, stair);
      entry(c, d, 1.0, s, m + 1.35);
      fin(c, s, S(LX0 + CHEEK / 2), leanY(ZN) - 0.3, 0.6); fin(c, s, S(LX1 - CHEEK / 2), leanY(ZN) - 0.3, 0.6);
      Parts.vent(c.host(), S(544.2), 2.75, { kind: 'louvre', width: 0.35, h: 0.4, surf: DARK });
      eave(c, -RO, c.len + RO, roofY(ZN - O), O, WHITE);
      for (const x of [0.4, c.len - 0.4]) leader(c, x, roofY(ZN - O) - 0.18, O + 0.08, WHITE);
    }
  }
  if (c.col) return;
  for (const [a, b] of [[[X0, ZN], [X0, ZS]], [[X1, ZS], [X1, ZN]]] as [[number, number], [number, number]][]) {
    c.on(a, b);
    const w: Rect[] = [[4.75, 5.25, 1.0, 2.6], [4.75, 5.25, 4.3, 5.9]];
    skin(c, s, w);
    c.slope(s, 0, 5, E, E, E + RISE); c.slope(s, 5, 10, E, E + RISE, E);
    w.forEach((r) => window_(c, r, { frame: WHITE, reveal: WHITE, deep: 0.1, casing: WHITE, cw: 0.08 }));
    rake(c, -O, roofY(ZS + O), 5, E + RISE, RO, WHITE); rake(c, 5, E + RISE, 10 + O, roofY(ZS + O), RO, WHITE);
    wallPack(c, 5.0, 3.75, DARK);
    if (c.hi) { c.use(DARK).box(4.75, 5.25, 3.55, 3.95, 0, 0.06, 0); c.use(GLOW).front(4.86, 5.14, 3.7, 3.82, 0.25); }
    if (a[0] === X1) { Parts.meter(c.host(), 7.5, 1.5, { count: 2, ground: c.gy(7.5) }); Parts.meter(c.host(), 2.2, 0.8, { kind: 'gas', ground: c.gy(2.2) }); }
  }
  c.on([LX1, LZ], [LX0, LZ]);
  {
    const w = row(1.1, 3.9, 1.75, 1, 2, 0, 0.7);
    skin(c, s, [w[0][0]], LE, false);
    strip(c, w[0]);
    eave(c, CHEEK, c.len - CHEEK, leanY(LZ - 0.3), 0.3, WHITE, 0.2);
    leader(c, CHEEK + 0.3, leanY(LZ - 0.3) - 0.18, 0.38, WHITE);
  }
  for (const [x, dir] of [[LX0, 1], [LX1, -1]]) {
    const zf = LZ - NOSE;
    if (dir > 0) c.on([x, zf], [x, ZN]); else c.on([x, ZN], [x, zf]);
    const h = (t: number) => leanY(dir > 0 ? zf + t : ZN - t) + 0.4, n = c.len, i = -CHEEK, nose = dir > 0 ? 0 : n;
    c.slope(s, 0, n, 0.35, h(0), h(n)); c.wall(BASE, 0, n, FOOT, 0.35);
    c.use(s).q([0, FOOT, i], [n, FOOT, i], [n, h(n), i], [0, h(0), i], [0, 0, -1]);
    c.side(nose, i, 0, 0.35, h(nose), -dir);
    c.use(BASE); c.side(nose, i, 0, FOOT, 0.35, -dir);
    c.use(WHITE).q([0, h(0) + 0.02, 0.02], [n, h(n) + 0.02, 0.02], [n, h(n) + 0.02, i - 0.02], [0, h(0) + 0.02, i - 0.02], [0, 1, 0]);
    if (c.lod > 1) continue;
    for (const [o, f] of [[0.02, 1], [i - 0.02, -1]]) c.g.q([0, h(0) - 0.1, o], [n, h(n) - 0.1, o], [n, h(n) + 0.02, o], [0, h(0) + 0.02, o], [0, 0, f]);
    const t0 = dir > 0 ? -0.02 : n - 0.07;
    for (const o of [-0.07, i - 0.02]) c.g.cube(t0, t0 + 0.09, 0.35, h(nose) - 0.05, o, o + 0.09, 0, L | R);
    if (c.hi) c.g.front(0, n, 0.35, 0.5, 0.015);
  }
  if (c.lod < 2) {
    c.on([0, 0], [1, 0]); c.use(metal(0x55575a), 1, FIN.zinc);
    for (const x of [524, 541]) c.g.cyl(x, -506, roofY(-506) - 0.1, roofY(-506) + 0.5, 0.08, 8);
  }
}

export default shell('osm:way/274712210', {
  style(st) { quiet(st); st.wall = siding(); st.trim = sf(0xeeeeea); st.roof = sf(0x6e6a6a, SURF.shingle); },
  arrange(_city, model) { takeOver(model, (old, i) => plan(model.base, old, i)); ownRoof(model); },
  draw(c) { drawRoof(c); const v0 = c.k.m.nv; build(c); layCourses(c, siding(), v0, 0.115); }, collide(c) { drawRoof(c); build(c); },
});

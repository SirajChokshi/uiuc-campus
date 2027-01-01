
import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as P from '../realism/mf-parts.ts';
import { B, L, R, T, part, stamped, worldPart, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import { site, type KitWall, type P3, type SiteKit, type Surf } from '../realism/mf-site-kit.ts';
import { SURF } from './_api.ts';
import { TERRACE, sf, wallPack } from './_johnstowne-apartments-finish.ts';
import { northWalk, southGrounds, westGrounds } from './_johnstowne-apartments-grounds.ts';
import { EAVE, GAP, HALF, RISE, X0, X1, ZM, courts, openRoof, roofY } from './_johnstowne-apartments-roof.ts';

const ZS = -209.4, ZN = -240.2;
const FIRE = [-360.9, -343.4];
const STACKS = [-374, -365.2, -356.55, -347.75, -339.6, -331];
const ENTRY = 5;
const FLOORS = [1.1, 4.1, 7.1];
const NORTH = [0, 3.3, 6.6];
const HW = 1.95, FIN = 0.2, SIDE = 1.35, DEEP = 1.8, NOSE = 1.5;
const RAIL0 = -0.72, RAIL1 = 0.72, APRON = 0.36, GUARD = 1.1, BAND0 = 0.2;
const SOFFIT = EAVE - 0.36, REVEAL = 0.86;

const TRIM = sf(0xe6e2d8), BAND = sf(0xc2b08c), LAMP = sf(0xffd29a, SURF.lamp);
const IRON = sf(0x26282a, SURF.metal), SLAB = sf(0xa29d93, SURF.concrete), SPOUT = sf(0xd8d3c6, SURF.metal);
const WELL = sf(0x2c2e2f);
const OVER = { over: true };

interface Look { white: Surf; tan: Surf; gable: Surf; base: Surf }

function normal(a: P2, b: P2, c: number): P2 {
  const ns = a[1] - b[1], no = b[0] - a[0];
  return ns * ((a[0] + b[0]) / 2 - c) + no * ((a[1] + b[1]) / 2) < 0 ? [-ns, -no] : [ns, no];
}
function seg(g: Brush, a: P2, b: P2, y0: number, y1: number, c: number, dir = 1, ao = 1, ao1 = ao) {
  const [ns, no] = normal(a, b, c);
  g.quad([a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]], ns * dir, 0, no * dir, ao, ao1);
}
const flat = (g: Brush, pts: P2[], y: number, up: number, ao = 1) => g.face(pts.map(([s, o]): P3 => [s, y, o]), [0, up, 0], ao);
const lerp = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function storey(g: Brush, ground: boolean, M: Look, rich: boolean) {
  const i = HW - FIN, o: P2[] = [[-HW, SIDE], [-NOSE, DEEP], [NOSE, DEEP], [HW, SIDE]];
  const n: P2[] = [[-i, SIDE - 0.08], [-NOSE + 0.08, DEEP - 0.16], [NOSE - 0.08, DEEP - 0.16], [i, SIDE - 0.08]];
  const plan: P2[] = [[-HW, 0], ...o, [HW, 0]];
  const y0 = ground ? -4 : -0.3, t = (s: number) => (s + NOSE) / (2 * NOSE);
  const A: P2 = [RAIL0, DEEP], Z: P2 = [RAIL1, DEEP], a = lerp(n[1], n[2], t(RAIL0)), z = lerp(n[1], n[2], t(RAIL1));
  const runs: [P2, P2, P2, P2][] = [[o[0], o[1], n[0], n[1]], [o[1], A, n[1], a], [Z, o[2], z, n[2]], [o[2], o[3], n[2], n[3]]];
  g.use(M.white);
  g.front(-NOSE, NOSE, y0, APRON, DEEP, 0.94, 1);
  g.front(-NOSE, RAIL0, APRON, GUARD, DEEP); g.front(RAIL1, NOSE, APRON, GUARD, DEEP);
  seg(g, o[0], o[1], y0, GUARD, 0, 1, 0.94, 1); seg(g, o[2], o[3], y0, GUARD, 0, 1, 0.94, 1);
  const out: P2[] = [[-HW - 0.012, SIDE + 0.005], [-NOSE - 0.005, DEEP + 0.012], [NOSE + 0.005, DEEP + 0.012], [HW + 0.012, SIDE + 0.005]];
  g.use(BAND);
  for (let j = g.hi ? 0 : 1; j < (g.hi ? 3 : 2); j++) seg(g, out[j], out[j + 1], BAND0, APRON - 0.04, 0);
  if (g.hi && rich) for (const j of [0, 3]) seg(g, [out[j][0], 0], out[j], BAND0, APRON - 0.04, 0);
  if (g.hi) {
    g.use(M.white, 0.97);
    if (!ground) flat(g, plan, y0, -1, 0.8);
    g.use(SLAB); flat(g, plan, 0.08, 1, 0.85);
    for (const [p, q, pi, qi] of runs) {
      g.use(M.white); seg(g, pi, qi, 0.08, GUARD, 0, -1, 0.65, 0.92);
      if (g.close || rich) { g.use(TRIM); flat(g, [p, q, qi, pi], GUARD, 1); }
    }
    g.use(M.white);
    g.quad([A[0], APRON, A[1], a[0], APRON, a[1], a[0], GUARD, a[1], A[0], GUARD, A[1]], 1, 0, 0, 0.9);
    g.quad([Z[0], APRON, Z[1], z[0], APRON, z[1], z[0], GUARD, z[1], Z[0], GUARD, Z[1]], -1, 0, 0, 0.9);
    g.use(TRIM); flat(g, [A, Z, z, a], APRON, 1);
    if (g.close || rich) {
      g.use(M.white, REVEAL);
      const e = 0.006, r = 0.012;
      g.front(-NOSE, NOSE, BAND0 - 0.03, BAND0 - 0.012, DEEP + e);
      if (g.close) for (const s of [RAIL0, RAIL1]) g.front(s - r, s + r, ground ? -0.2 : y0, BAND0 - 0.03, DEEP + e);
      if (g.close) for (const d of [-1, 1]) {
        const x = d * (HW + e), y = 1.5;
        g.quad([x, y, 0, x, y, SIDE, x, y + 0.022, SIDE, x, y + 0.022, 0], d, 0, 0);
        const xi = d * (i - e);
        g.quad([xi, y, 0, xi, y, SIDE - 0.08, xi, y + 0.022, SIDE - 0.08, xi, y + 0.022, 0], -d, 0, 0);
      }
    }
  }
  if (g.lod > 1) return;
  const r = DEEP - 0.08, top = GUARD - 0.04;
  g.use(IRON);
  if (g.hi) {
    if (g.close && rich) g.block(RAIL0, RAIL1, top - 0.04, top, r - 0.03, r + 0.03, 0, 1, T | B); else g.front(RAIL0, RAIL1, top - 0.06, top + 0.01, r);
    if (g.close || rich) g.front(RAIL0, RAIL1, APRON + 0.06, APRON + 0.1, r);
    const cnt = g.close ? (rich ? 11 : 8) : rich ? 6 : 4;
    for (let j = 1; j < cnt; j++) {
      const s = RAIL0 + ((RAIL1 - RAIL0) * j) / cnt;
      if (g.close) g.strip(s, APRON + 0.1, top - 0.04, r, 0.022, 0, 1); else g.front(s - 0.0175, s + 0.0175, APRON + 0.1, top - 0.04, r);
    }
  } else if (rich) g.front(RAIL0, RAIL1, top - 0.07, top, r);
}

function cap(g: Brush, c: number, roof: Surf) {
  const w = HW + 0.18, d = DEEP + 0.2, f = NOSE + 0.08, sd = SIDE + 0.08, y = SOFFIT, t = y + 0.14;
  const o: P2[] = [[c - w, 0], [c - w, sd], [c - f, d], [c + f, d], [c + w, sd], [c + w, 0]];
  g.use(TRIM);
  for (let j = g.hi ? 0 : 1; j < (g.hi ? 5 : 4); j++) seg(g, o[j], o[j + 1], y, t, c);
  flat(g, o, y, -1, 0.85);
  const top = EAVE + 0.55, back = -((top - EAVE) / (RISE / HALF)) - 0.2, r = 0.9, ro = 0.5;
  const A: P3 = [c - r, top, ro], Bq: P3 = [c + r, top, ro];
  const E = (j: number): P3 => [o[j][0], t, o[j][1]];
  g.use(roof);
  g.face([E(2), E(3), Bq, A], [0, 1, 1]);
  g.face([E(1), E(2), A], [-1, 1, 1]);
  g.face([E(3), E(4), Bq], [1, 1, 1]);
  g.face([[c - w, t, back], E(1), A, [c - r, top, back]], [-1, 1, 0]);
  g.face([[c + w, t, back], E(4), Bq, [c + r, top, back]], [1, 1, 0]);
  g.face([A, Bq, [c + r, top, back], [c - r, top, back]], [0, 1, 0]);
}

function belongings(w: KitWall, c: number, y: number, i: number, f: number) {
  const o = { solid: false, over: true }, at = (s: number, d: number): P3 => [c + s, y, d];
  const chair = (s: number, d: number, face: P2, cloth: number) => craft.seat(w, at(s, d), { ...o, kind: 'folding', face, cloth: sf(cloth) });
  switch (i * 3 + f) {
    case 16: chair(-0.5, 0.8, [0.4, 1], 0x9a3a30); chair(0.5, 0.75, [-0.4, 1], 0x9a3a30); break;
    case 12: craft.extra(w, at(-0.4, 1.1), 'pot', o); break;
    case 13: craft.extra(w, at(-0.3, 0.9), 'grill', o); craft.extra(w, at(0.5, 1.1), 'cooler', o); break;
    case 14: chair(-0.55, 0.85, [1, 0.6], 0x2f5d8a); craft.table(w, at(0.2, 0.95), { ...o, kind: 'bistro', size: 0.26 }); break;
    case 10: chair(-0.3, 0.85, [0.3, 1], 0x5d6b4a); craft.extra(w, at(0.5, 1.2), 'pot', o); break;
  }
}

function stack(w: KitWall, c: number, i: number, south: boolean, entry: boolean, roof: Surf, M: Look) {
  const F = south ? FLOORS : NORTH, first = entry ? 1 : 0, foot = entry ? F[1] - 0.3 : -3;
  if (w.kit.lod > 1) {
    part(w, [c - HW, c + HW, foot, EAVE, 0, DEEP], OVER, (g) => {
      g.use(M.white).block(c - HW, c + HW, foot, EAVE, 0, DEEP - 0.2, 0, 1, south ? L | R : 0);
      g.use(WELL, 1.6).front(c - 1.6, c + 1.6, F[first] + 1.1, SOFFIT - 0.1, DEEP - 0.15);
    });
    return;
  }
  part(w, [c - HW, c + HW, foot, EAVE, 0, DEEP], entry ? OVER : undefined, (g) => {
    g.use(M.white);
    for (const [a, b] of [[c - HW, c - HW + FIN], [c + HW - FIN, c + HW]]) g.block(a, b, foot, SOFFIT, 0, SIDE, 0.015, 1, entry ? L | R | B : g.hi || south ? L | R : a < c ? L : R);
    cap(g, c, roof);
  }, entry ? undefined : (g) => g.solid(c - HW, c + HW, -3, F[0] + 2.8, 0, DEEP - 0.2));
  for (let f = first; f < 3; f++) {
    const gr = f === 0, y = F[f];
    stamped(w, `jt-storey${gr ? 0 : 1}|${south ? 1 : 0}`, c, y, [c - HW, c + HW, y - 0.3, y + GUARD, 0, DEEP], OVER, (g) => storey(g, gr, M, south));
    if (w.kit.close && south) belongings(w, c, y + 0.08, i, f);
  }
}

function portal(w: KitWall, c: number, s0: number, s1: number, head: number, M: Look) {
  const foot = FLOORS[1] - 0.3, hw = Math.max(c - s0, s1 - c), d = 0.3, top = Math.min(head, foot - 0.12);
  part(w, [c - HW, c + HW, -3, foot, 0, 1.4], OVER, (g) => {
    g.use(M.white);
    for (const [a, b] of [[c - HW, c - hw], [c + hw, c + HW]]) g.block(a, b, -3, top, 0, d, 0, 1, L | R);
    g.block(c - HW, c + HW, top, foot, 0, d, 0, 1, L | R | B);
    if (!g.hi) return;
    g.use(M.white, REVEAL);
    for (const [a, b] of [[c - HW, c - hw], [c + hw, c + HW]]) g.front(a, b, 2.6, 2.622, d + 0.006);
    const o = 1.0;
    g.use(IRON).cyl(c, o, foot - 0.07, foot, 0.27, 14, 0.27, false);
    g.use(IRON).lathe(c, o, [[0.2, foot - 0.07], [0.27, foot - 0.07]], 14);
    g.use(LAMP).lathe(c, o, [[0, foot - 0.2], [0.14, foot - 0.18], [0.21, foot - 0.12], [0.22, foot - 0.07]], 14);
  });
}

function fireWall(k: SiteKit, x: number, t: number, M: Look) {
  worldPart(k, x, 0, 0, (g) => {
    const h = t / 2, up = 0.65;
    for (const zs of [[ZN, ZN + HALF, ZM - 2.5], [ZM + 2.5, ZS - HALF, ZS]]) for (let j = 0; j < 2; j++) {
      const a = zs[j], b = zs[j + 1], ya = roofY(x, a), yb = roofY(x, b);
      g.use(M.white);
      for (const d of [-1, 1]) g.quad([d * h, ya - 0.3, a, d * h, yb - 0.3, b, d * h, yb + up, b, d * h, ya + up, a], d, 0, 0, 0.92);
      g.use(TRIM);
      if (g.lod > 1) continue;
      if (!g.hi) { g.quad([-h, ya + up, a, h, ya + up, a, h, yb + up, b, -h, yb + up, b], 0, 1, 0); continue; }
      g.quad([-h - 0.05, ya + up + 0.08, a, h + 0.05, ya + up + 0.08, a, h + 0.05, yb + up + 0.08, b, -h - 0.05, yb + up + 0.08, b], 0, 1, 0);
      for (const d of [-1, 1]) g.quad([d * (h + 0.05), ya + up - 0.04, a, d * (h + 0.05), yb + up - 0.04, b, d * (h + 0.05), yb + up + 0.08, b, d * (h + 0.05), ya + up + 0.08, a], d, 0, 0);
    }
    for (const [z, d] of [[ZS, 1], [ZN, -1]]) {
      const a = Math.min(z - d * 0.1, z + d * 0.3), b = Math.max(z - d * 0.1, z + d * 0.3);
      g.use(M.white);
      if (g.lod > 1) { const o = z + d * 0.3; g.quad([-h, -3, o, h, -3, o, h, EAVE + up, o, -h, EAVE + up, o], 0, 0, d); continue; }
      g.cube(-h, h, -3, EAVE + up, a, b, 0, L | R);
      if (g.hi) g.use(TRIM).cube(-h - 0.06, h + 0.06, EAVE + up, EAVE + up + 0.1, a - 0.06, b + 0.06, 0, L | R | T | B);
      if (g.hi) g.cube(-h - 0.04, h + 0.04, EAVE - 0.3, EAVE - 0.15, a - 0.04, b + 0.04, 0);
    }
  }, (g) => { g.solid(-t / 2, t / 2, -1, 3, ZS, ZS + 0.3); g.solid(-t / 2, t / 2, -1, 3, ZN - 0.3, ZN); });
}

function gableEnd(k: SiteKit, w: KitWall, M: Look) {
  const c = w.length / 2, top = EAVE + RISE + 1.0, h = 1.3, d = 0.3, gr = w.side === 'W' ? 1.15 : 0.95, sill = gr + 1.7, shoulder = sill + 0.45;
  const inner = Math.abs(w.at(0, 0)[2] - ZM) < 1 ? 1 : -1, g0 = inner > 0 ? GAP : 0, g1 = inner > 0 ? w.length : w.length - GAP, gi = inner > 0 ? g0 : g1;
  part(w, [0, w.length, -2, top + 0.5, -1.2, d + 0.4], undefined, (g) => {
    if (g.lod < 2) g.use(M.base).block(0, w.length, -3, gr + 0.5, 0, 0.06, 0, 1, g.hi ? L | R | T : 0);
    g.use(M.tan).block(c - h, c + h, g.lod < 2 ? shoulder : -3, top, 0, d, 0, 1, g.lod > 1 ? 0 : L | R);
    if (g.lod > 1) return;
    const th = 0.5, up = 0.45, Y = (s: number) => EAVE + (RISE * (HALF - Math.abs(s - c))) / HALF;
    for (const [a, b] of [[g0, c], [c, g1]]) {
      const ya = Y(a), yb = Y(b);
      g.use(M.gable).quad([a, ya - 0.3, 0.03, b, yb - 0.3, 0.03, b, yb + up, 0.03, a, ya + up, 0.03], 0, 0, 1);
      if (g.hi) g.use(M.white).quad([a, ya - 0.3, -th, b, yb - 0.3, -th, b, yb + up, -th, a, ya + up, -th], 0, 0, -1, 0.92);
      g.use(TRIM).quad([a, ya + up, 0.03, b, yb + up, 0.03, b, yb + up, -th, a, ya + up, -th], 0, 1, 0);
      if (g.hi) g.quad([a, ya + up - 0.14, 0.04, b, yb + up - 0.14, 0.04, b, yb + up, 0.04, a, ya + up, 0.04], 0, 0, 1);
    }
    const yi = Y(gi);
    g.use(M.gable).quad([gi, EAVE - 0.05, 0.03, gi, EAVE - 0.05, -th, gi, yi + up, -th, gi, yi + up, 0.03], -inner, 0, 0, 0.95);
    g.use(M.tan);
    g.cube(c - h, c + h, EAVE + RISE - 0.8, top, -1.2, 0, 0, L | R);
    const e = h + 0.18, f = d + 0.18;
    g.use(M.tan, 0.97).block(c - e, c + e, -3, sill - 0.12, 0, f, 0.015, 1, L | R);
    g.use(TRIM).block(c - e - 0.05, c + e + 0.05, sill - 0.12, sill, 0, f + 0.05, 0.02, 1, g.hi ? L | R | T | B : 0);
    if (g.hi) g.use(M.tan).cheek([[0, sill], [f - 0.02, sill], [d, shoulder], [0, shoulder]], c - h, c + h);
    else g.use(M.tan).quad([c - h, sill, f - 0.02, c + h, sill, f - 0.02, c + h, shoulder, d, c - h, shoulder, d], 0, 1, 1);
    const pa = c - 0.9, pb = c + 0.9, p0 = gr + 0.3, p1 = sill - 0.32;
    g.use(M.white, 0.93).front(pa, pb, p0, p1, f + 0.01, 0.85);
    g.use(TRIM);
    if (g.hi) {
      g.frame(pa - 0.04, pb + 0.04, p0 - 0.04, p1 + 0.04, 0.16, f + 0.07, f, 1, L | R | T | B);
      g.use(M.white, 0.97).block(pa + 0.24, pb - 0.24, p0 + 0.24, p1 - 0.24, f + 0.01, f + 0.035, 0.01, 1);
    }
    g.use(TRIM).cube(c - h - 0.1, c + h + 0.1, top, top + 0.16, -1.3, d + 0.1, 0.02, g.hi ? L | R | T | B : L | R | T);
    g.block(c - 0.32, c + 0.32, 7.4, top - 0.5, d, d + 0.03, 0, 1, g.hi ? L | R | B : 0);
    g.block(c - h - 0.01, c + h + 0.01, top - 0.5, top, d, d + 0.03, 0, 1, g.hi ? L | R | B : 0);
    g.block(g0, g1, EAVE - 0.2, EAVE + 0.1, 0, 0.2, 0, 1, g.hi ? T | B | (inner > 0 ? L : R) : 0);
    if (!g.hi) return;
    g.block(0, w.length, gr + 0.5, gr + 0.58, 0, 0.1, 0, 1, T | B);
    if (g.close) for (const q of [-0.4, 0.4]) g.cyl(c + q, -0.4, top + 0.16, top + 0.6, 0.13, 6);
    g.use(w.finish, REVEAL);
    const o = 0.008, r = 0.013, y0 = gr + 0.58, y1 = EAVE - 0.2, rows = 5;
    for (let j = 1; j < rows; j++) {
      const y = y0 + ((y1 - y0) * j) / rows, win = w.windows.find((q) => y > q.y0 - 0.15 && y < q.y1 + 0.05);
      if (win) { g.front(0, win.s0, y - r, y + r, o); g.front(win.s1, w.length, y - r, y + r, o); } else g.front(0, w.length, y - r, y + r, o);
    }
    const cols = g.close ? 12 : 0;
    for (let j = 1; j < cols; j++) {
      const s = (w.length * j) / cols;
      if (Math.abs(s - c) < h + 0.2) continue;
      const hit = w.windows.filter((q) => s > q.s0 - 0.1 && s < q.s1 + 0.1).sort((p, q) => p.y0 - q.y0);
      let y = y0;
      for (const q of hit) { g.front(s - r, s + r, y, q.y0 - 0.1, o + 0.002); y = q.y1; }
      g.front(s - r, s + r, y, y1, o + 0.002);
    }
    for (const q of w.side === 'W' ? [-4.4, 4.4] : [4.4]) wallPack(g, c + q, EAVE - 0.6);
  }, (g) => g.solid(c - h, c + h, -1, 3, 0, d));
}

function soldiers(g: Brush, brick: Surf) {
  const a = -0.55, b = 0.55, y = -0.22, d = 0.04;
  g.use(brick, 0.86).block(a, b, y, 0, 0, d, 0, 1, g.close ? L | R | T | B : 0);
}

function longSide(k: SiteKit, w: KitWall, south: boolean, M: Look) {
  const roof = k.masses[0].roofFinish, S = (x: number) => w.locate(x, south ? ZS : ZN).s, F = FLOORS;
  STACKS.forEach((x, i) => stack(w, S(x), i, south, south && i === ENTRY, roof, M));
  const grade = (s: number) => { const p = w.at(s, 0, 0.4); return k.groundAt(p[0], p[2]); };
  if (k.lod < 2) part(w, [0, w.length, -3, EAVE + 0.65, 0, 0.4], OVER, (g) => {
    for (const [a, b] of [[-0.15, 0.45], [w.length - 0.45, w.length + 0.15]]) {
      g.use(M.white).block(a, b, -3, EAVE + 0.65, 0, 0.25, 0, 1, L | R);
      g.use(TRIM).block(a - 0.05, b + 0.05, EAVE + 0.65, EAVE + 0.75, 0, 0.3, 0, 1, g.hi ? L | R | T | B : T);
    }
    if (!south) g.use(M.base).block(0.45, w.length - 0.45, -3, 0.05, 0, 0.03, 0, 0.95, 0);
    if (k.lod > 0) return;
    for (let i = 0; i < 6; i += 2) {
      const x = (STACKS[i] + STACKS[i + 1]) / 2;
      if (south) for (const d of [-0.5, 0.5]) wallPack(g, S(x + d), F[2] + 2.05);
    }
    if (south) wallPack(g, S(X1 - 1.3), F[2] + 1.9);
  });
  if (k.lod > 0) return;
  for (const win of w.windows) {
    if (win.s1 - win.s0 > 1.4) continue;
    const low = !south && win.y0 < 3;
    if (!south && !k.close) continue;
    if (low) continue;
    stamped(w, `jt-soldiers${south ? '' : 'n'}`, (win.s0 + win.s1) / 2, win.y0, [win.s0 - 0.05, win.s1 + 0.05, win.y0 - 0.22, win.y0, 0, 0.06], OVER, (g) => { if (south) soldiers(g, w.finish); else g.use(w.finish, 0.86).front(-0.55, 0.55, -0.22, 0, 0.03); });
  }
  const spout = (x: number) => { const s = S(x); P.downspout(w, s, { kind: 'box', out: 0.5, surf: SPOUT, y1: EAVE - 0.2, y0: (south ? (x > -338.6 ? TERRACE : grade(s)) : 0) - 0.05 }); };
  for (let i = 0; i < 6; i += 2) spout((STACKS[i] + STACKS[i + 1]) / 2);
  spout(X1 - 0.9);
}

export default site({
  id: 'osm:relation/12383501',
  far: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) {
      const gaps = [...STACKS.map((x): P2 => [x - HW, x + HW]), ...FIRE.map((x): P2 => [x - 0.3, x + 0.3])].sort((p, q) => p[0] - q[0]);
      const keep: P2[] = [];
      let at = X0 + 0.45;
      for (const [a, b] of gaps) { keep.push([at, a]); at = b; }
      keep.push([at, X1 - 0.45]);
      d.roof.eaves = d.roof.eaves.filter((e) => !e.rake && !e.inner).flatMap((e) => {
        const [A, Bq, C, D] = e.q, X = (p: P3, x: number): P3 => [x, p[1], p[2]], fwd = Bq[0] > A[0];
        return keep.map(([a, b]) => ({ ...e, q: [X(A, fwd ? a : b), X(Bq, fwd ? b : a), X(C, fwd ? b : a), X(D, fwd ? a : b)] }));
      });
      openRoof(d, model.base, sf(0xc4b698));
      for (const w of d.walls) if (w.fit && w.e.len > 40) w.fit.cuts.push({ s0: 0, s1: w.e.len, y0: model.base + 200, y1: model.base + 201 });
    }
  },
  build(k: SiteKit) {
    const white = k.surf('paint', '#e4e0d6');
    const M: Look = { white, tan: { s: white.s, c: 0xb8a27c }, gable: { s: white.s, c: 0xc4b698 }, base: k.surf('split_face_block', '#b9a582') };
    for (const x of FIRE) fireWall(k, x, 0.6, M);
    courts(k, white);
    for (const w of k.walls) {
      if (w.length > 40 && w.side === 'S') longSide(k, w, true, M);
      else if (w.length > 40 && w.side === 'N') { longSide(k, w, false, M); northWalk(w); }
      else if ((w.side === 'E' || w.side === 'W') && w.length > 10) {
        gableEnd(k, w, M);
        if (k.lod === 0) for (const win of w.windows) P.sill(w, win, { kind: 'stone', surf: TRIM });
      }
    }
    const e = k.doors[0];
    if (e) {
      const { wall: w, door: d } = e;
      southGrounds(k, w);
      const fit = craftDoor(w, { s0: d.s0, s1: d.s1, y0: TERRACE, y1: TERRACE + 2.05 }, { kind: 'storefront', color: 0x2e3134, leaves: 2, width: 1.7, height: 2.05, sidelights: 0.4, transom: { h: 0.2, whole: true }, handle: 'pull', closer: true, casing: 'none' });
      if (k.lod < 2) portal(w, d.s, fit?.s0 ?? d.s - 1.4, fit?.s1 ?? d.s + 1.4, fit?.y1 ?? 3.6, M);
    }
    const west = k.wallsOn('W').find((q) => q.at(q.length / 2)[2] > ZM);
    if (west) westGrounds(k, west);
  },
});

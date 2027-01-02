
import { emblemTag } from '../fixes/emblem.ts';
import { triangulate } from '../poly.ts';
import { JOINT as MASONRY, joints } from '../realism/brickwork-kit.ts';
import { FIN, Frame, UP, hash, poly, turnDeck } from '../realism/roofwork-kit.ts';
import * as G from '../realism/roofwork-gear.ts';
import { MODE, SURF as S, at, mixc, shade, type Detail, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';

const STONE = 0xd6cfc3, ZINC = 0xa4a8aa;
const CAB = 0xb4b1a6, COAT = 0xbdbcb6, JOINT = 0x2a2b2d, YELLOW = 0xcbb26a;
const COPING = 0x4c6a58, AWNING = 0x2a7556, LINING = 0x3f7d5a, BLOCK = 0x808284, MORTAR = 0x727376, GRIME = 0x6f6656;
const SEAT = 0.009;
const BASE = SEAT + 0.6;
const PROUD = 0.06;
const BACK = 16;

interface Ctx { k: MassSite; wall: Surf; near: boolean; close: boolean }

const stucco = (c: Ctx, f: Frame, t = 1) => { f.m.paint({ c: shade(c.wall.c, t), s: c.wall.s }, 0, c.k.model.base || 1e-3); return f; };
const zinc = (f: Frame, col = ZINC) => f.paint(col, FIN.zinc, S.metal);
const smooth = (f: Frame, col: number, t = 1) => f.surf(shade(col, t), S.plain);

function frame(c: Ctx, w: Wall) {
  const f = new Frame(c.k.m, w.e.a[0], c.k.model.base, w.e.a[1], w.e.tx, w.e.tz, c.close);
  f.lite = !c.near;
  return f;
}
const ground = (c: Ctx, f: Frame, a: number, b = 0.4) => { const p = f.P(a, 0, b); return c.k.groundY(p[0], p[2]) - c.k.model.base; };

const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const soiled = (col: number, k: number) => mixc(col, GRIME, clamp(k));

function grid(f: Frame, ni: number, nj: number, dir: P3, P: (i: number, j: number) => P3, tint: (i: number, j: number) => number, lean?: (i: number, j: number) => P3) {
  const m = f.m, col = m.col, v0 = m.nv, W = ni + 1;
  const a = P(0, 0), b = P(1, 0), d = P(0, 1), out = lean ? lean(0, 0) : dir;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const flip = (u[1] * v[2] - u[2] * v[1]) * out[0] + (u[2] * v[0] - u[0] * v[2]) * out[1] + (u[0] * v[1] - u[1] * v[0]) * out[2] < 0;
  for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
    const q = P(i, j), p = f.P(q[0], q[1], q[2]), l = lean ? lean(i, j) : dir, n = f.D(l[0], l[1], l[2]), s = 1 / Math.hypot(n[0], n[1], n[2]);
    m.col = tint(i, j);
    m.v(p[0], p[1], p[2], n[0] * s, n[1] * s, n[2] * s, q[0] + q[2], q[1]);
  }
  m.col = col;
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    const k = v0 + j * W + i;
    if (flip) m.q(k, k + W, k + W + 1, k + 1); else m.q(k, k + 1, k + W + 1, k + W);
  }
}

interface End { a: number; mitre: number; open: boolean;   joint?: number }
type Section = [number, number, number?][];

function sweep(f: Frame, l: End, r: End, sec: Section) {
  const L = (o: number) => l.a - l.mitre * o, R = (o: number) => r.a + r.mitre * o;
  for (let i = 0; i + 1 < sec.length; i++) {
    const [o0, h0, k0 = 1] = sec[i], [o1, h1, k1 = 1] = sec[i + 1];
    f.quad([[L(o0), h0, o0], [R(o0), h0, o0], [R(o1), h1, o1], [L(o1), h1, o1]], [0, o0 - o1, h1 - h0], [k0, k0, k1, k1]);
  }
  for (const [e, n] of [[l, -1], [r, 1]] as [End, number][]) if (e.open) f.quad(sec.map(([o, h]): P3 => [e.a, h, o]), [n, 0, 0], 0.85);
}

function ends(d: Detail, w: Wall, carries: (o: Wall) => boolean): [End, End] {
  const ws = d.walls, n = ws.length, i = ws.indexOf(w);
  const end = (o: Wall, a: number, left: boolean): End => {
    if (!carries(o)) return { a, mitre: 0, open: true };
    return { a, mitre: left ? -(o.e.nx * w.e.tx + o.e.nz * w.e.tz) : o.e.nx * w.e.tx + o.e.nz * w.e.tz, open: false };
  };
  return [end(ws[(i + n - 1) % n], 0, true), end(ws[(i + 1) % n], w.e.len, false)];
}

const UNIT = 0.19, COURSES = 4;
const splash = (a: number, h: number, seed: number) => {
  const tide = 0.2 + 0.1 * Math.sin(a * 1.7 + seed) + 0.06 * Math.sin(a * 4.3 + seed * 2);
  return 0.6 * clamp(1 - (h + 0.02) / (tide + 0.12)) ** 1.1;
};
function blockBase(c: Ctx, f: Frame, l: End, r: End, rich = false) {
  const top = BASE - 0.07, foot = -0.4, o = PROUD, j = 0.006, seed = f.x + f.z;
  const a0 = l.a - l.mitre * o, a1 = r.a + r.mitre * o;
  const W = l.joint ?? (a1 - a0) / Math.max(1, Math.round((a1 - a0) / UNIT)), n = Math.ceil((a1 - a0) / W - 0.05);
  if (c.close && rich) {
    smooth(f, MORTAR);
    const X: number[] = [a0];
    for (let i = 0; i < n; i++) X.push(a0 + i * W + (i || l.joint ? j : 0.0005), i < n - 1 ? a0 + (i + 1) * W - j : a1);
    const Y = [foot, -0.05, top - 2 * UNIT - j, top - 2 * UNIT + j, top - UNIT - j, top - UNIT + j, top];
    for (let k = 0; k < 3; k++) {
      const y0 = k ? Y[k * 2 + 1] : -0.08, y1 = Y[k * 2 + 2];
      if (k < 2) {
        const xs = steps(a0, a1, Math.max(1, Math.round((a1 - a0) / 0.8)));
        grid(f, xs.length - 1, 1, [0, 0, 1], (i, v) => [xs[i], v ? Y[k * 2 + 3] : y1, o], (i) => soiled(MORTAR, splash(xs[i], y1, seed) + 0.1));
      }
      for (let i = 0; i < n; i++) {
        const p = i || l.joint ? X[i * 2 + 1] : a0, q = X[i * 2 + 2], tone = shade(BLOCK, 0.96 + 0.07 * hash(i, k, seed));
        const lo = soiled(tone, splash(p, y0, seed)), hi = soiled(tone, splash(p, y1, seed));
        grid(f, 1, 1, [0, 0, 1], (u, v) => [u ? q : p, v ? y1 : y0, o], (_u, v) => (v ? hi : lo));
        if (i < n - 1) grid(f, 1, 1, [0, 0, 1], (u, v) => [u ? X[i * 2 + 3] : q, v ? y1 : y0, o], (_u, v) => soiled(MORTAR, splash(p, v ? y1 : y0, seed) + 0.1));
      }
    }
    smooth(f, soiled(BLOCK, 0.6)).panel(a0, foot, a1, -0.08, o);
  } else if (c.near) {
    smooth(f, soiled(MORTAR, 0.15)); sweep(f, l, r, [[o - 0.004, foot, 0.75], [o - 0.004, top, 1]]);
    const pitch = Math.round(W / 0.002) * 0.002, m = f.m;
    for (let row = 0; row < COURSES; row++) {
      const h1 = top - row * UNIT - j, h0 = row === COURSES - 1 ? foot : h1 - UNIT + 2 * j, v0 = m.nv;
      m.paint({ c: soiled(BLOCK, row === 2 ? 0.3 : row > 2 ? 0.5 : 0), s: S.plain }, joints(MASONRY.stone, pitch));
      f.panel(a0, h0, a1, h1, o, row > 1 ? [0.85, 0.85, 1.04, 1.04] : 1);
      for (let v = v0; v < m.nv; v++) {
        const q = v * 10, along = (m.f[q] - f.x) * f.ux + (m.f[q + 2] - f.z) * f.uz;
        m.f[q + 6] = ((along - a0) * pitch) / W;
        m.f[q + 7] += row * 0.37;
      }
    }
  } else { f.surf(BLOCK, S.plain); sweep(f, l, r, [[o, foot, 0.8], [o, top, 1]]); }
  f.surf(STONE, S.plain);
  sweep(f, l, r, c.near
    ? [[0, top, 0.6], [o + 0.02, top, 0.7], [o + 0.02, BASE - 0.025, 0.95], [o + 0.005, BASE - 0.01, 1.03], ...(c.close ? [[o - 0.08, BASE, 0.97] as [number, number, number]] : []), [0, BASE, 0.97]]
    : [[o + 0.02, top, 0.9], [o + 0.02, BASE, 1], [0, BASE, 1]]);
}

const CAP = { drop: 0.111, rise: 0.049, out: 0.05 };
function coping(c: Ctx, f: Frame, l: End, r: End, top: number) {
  smooth(f, COPING);
  const { drop: h, rise, out: o } = CAP;
  sweep(f, l, r, c.near
    ? [[0, top - h, 0.6], [o, top - h, 0.95], [o, top + rise - 0.01, 1], [o - 0.01, top + rise, 1.04], [-0.02, top + rise, 1], [-0.02, top - 0.01, 0.8]]
    : [[o, top - h, 1], [o, top + rise, 1]]);
}

const PIER = { out: 0.26, wide: 0.235, block: 0.225, unit: 0.1875, cap: 0.2 };
function cornerPier(c: Ctx, w: Wall, top: number) {
  const f = frame(c, w), { out, wide } = PIER;
  const s = f.at(-out, 0, 0, 1);
  stucco(c, f);
  f.quad([[-out, -0.4, 0], [0, -0.4, 0], [0, top, 0], [-out, top, 0]], [0, 0, 1], [0.92, 0.92, 1, 1]);
  s.panel(-wide, -0.4, 0, top, 0, [0.92, 0.92, 1, 1]);
  const from = (w: number): End => ({ a: -w, mitre: 0, open: false }), r: End = { a: 0, mitre: 1, open: false };
  if (c.k.lod === 2) {
    return;
  }
  blockBase(c, s, { ...from(PIER.block), joint: PIER.unit }, r, true);
  coping(c, s, from(PIER.cap), r, top);
  const y = top + CAP.rise;
  smooth(f, COPING).quad([[-out, y, -wide], [-out, y, 0], [0.05, y, 0], [0.05, y, -wide]], UP);
}

function bollard(c: Ctx, f: Frame, a: number, b: number, h = 1.0) {
  const g = ground(c, f, a, b);
  smooth(f, YELLOW);
  if (!c.near) { f.blk(a, g - 0.1, b, 0.14, h + 0.15, 0.14); return; }
  if (!c.close) { f.lathe(a, b, [[0.08, g - 0.1], [0.08, g + h], [0.06, g + h + 0.05], [0, g + h + 0.07]], 8, 0.75); return; }
  const n = 12, R = 0.08, ys = [-0.1, 0.1, 0.3, 0.4, 0.47, 0.54, 0.62, 0.7, h];
  const ang = (i: number) => (i / n) * Math.PI * 2;
  const rub = (t: number, y: number, t0: number, y0: number, wt: number, wy: number) => {
    const d = Math.atan2(Math.sin(t - t0), Math.cos(t - t0));
    return Math.exp(-((d / wt) ** 2) - (((y - y0) / wy) ** 2));
  };
  const s = a * 3 + b;
  grid(f, n, ys.length - 1, [0, 0, 1], (i, j) => [a + Math.cos(ang(i)) * R, g + ys[j], b + Math.sin(ang(i)) * R], (i, j) => {
    const t = ang(i % n), y = ys[j];
    const scuff = Math.max(rub(t, y, 1.4 + s, 0.47, 1.1, 0.08), 0.8 * rub(t, y, 3.6 + s, 0.62, 0.6, 0.05), 0.6 * rub(t, y, 5.5 + s, 0.42, 0.7, 0.04));
    return mixc(soiled(YELLOW, 0.5 * clamp(1 - y / 0.3)), 0x3a3834, 0.75 * scuff);
  }, (i) => [Math.cos(ang(i)), 0, Math.sin(ang(i))]);
  smooth(f, YELLOW).lathe(a, b, [[R, g + h], [0.06, g + h + 0.05], [0, g + h + 0.07]], n);
}


const FRAME = 0x232426;
const FLOOR = 1.384, SILL_H = 0.75, HEAD_H = 2.75;
const RECESS = 0.08;
const SIDE_WINDOWS = [{ z0: -313.45, z1: -316.0, decal: true }, { z0: -317.2, z1: -319.6, decal: false }];

const openings = (e: Edge) => SIDE_WINDOWS.map((o) => {
  const s = (z: number) => (z - e.a[1]) * e.tz;
  return { s0: s(o.z0), s1: s(o.z1), y0: FLOOR + SILL_H, y1: FLOOR + HEAD_H, decal: o.decal };
});

type Layer = [number, string, [number, number]?];

const DECAL: Layer[] = [
  [0xe4e0d4, '-1023,744,241,83,167,44,244,44,246,22,247,0,247,-22,246,-44,167,-44,241,-83,23,-20,4,-20,0,-564,-4,-21,-15,-15,-21,-4,-2020,0,-21,4,-15,15,-4,21,0,564,4,20', [0, 0.03]],
  [0x4a6656, '-1023,744,241,83,167,44,244,44,246,22,247,0,247,-22,246,-44,167,-44,241,-83,23,-20,4,-20,0,-564,-4,-21,-15,-15,-21,-4,-2020,0,-21,4,-15,15,-4,21,0,564,4,20', [0.03, 0.075]],
  [0xe4e0d4, '-1023,744,241,83,167,44,244,44,246,22,247,0,247,-22,246,-44,167,-44,241,-83,23,-20,4,-20,0,-564,-4,-21,-15,-15,-21,-4,-2020,0,-21,4,-15,15,-4,21,0,564,4,20', [0.075, 0.1]],
  [0x5a6e62, '-660,920,80,100,-80,80,290,53,0,-180;580,1020,80,-100,-290,53,0,180,290,-53'],
  [0x4a6656, '-370,950,740,0,0,290,-135,30,-67,10,-134,10,-135,-4,-67,-6,-135,-23,-67,-17'],
  [0xb8202a, '-44,169,-16,54,-5,-60,-30,0,0,296,32,0,3,-111,4,-26,9,-14,8,14,6,43,1,357,-34,-1,0,154,108,1,0,-155,-17,1,0,-346,-7,-132,-12,-60,-17,-30,-17,-3;583,162,-70,1,0,144,17,0,0,377,-17,2,0,145,78,-15,60,-380,0,228,-18,3,0,140,71,-17,0,-136,-17,3,0,-495,-61,0,-60,377,0,-234,17,-1;-980,707,111,34,14,-4,13,-11,18,-42,10,-113,-10,-115,-8,-27,-22,-38,-15,-10,-38,-8,0,-88,32,2,0,-126,-105,-1,0,119,18,1,0,314,-18,-5|-888,487,8,9,6,17,3,42,-3,41,-6,14,-7,6,-20,-4,0,-129;-654,802,41,-499,15,1,0,-142,-98,0,0,136,18,2,-5,69,-45,-4,-5,-69,18,1,0,-135,-72,-1,0,132,15,1,33,353,-23,-5,0,133|-704,658,-9,-117,-7,-77,30,3;-474,838,17,-1,14,-8,13,-15,18,-52,9,-80,-4,-144,-13,-67,-22,-42,-15,-11,-38,-6,0,-104,32,1,0,-146,-105,-1,0,143,17,1,0,375,-17,-3,0,143|-472,548,10,25,2,67,-5,39,-6,12,-9,4,-15,-2,0,-152;-350,855,108,11,41,-550,15,1,0,-154,-98,0,0,152,18,0,-5,77,-45,-2,-5,-76,18,0,0,-151,-73,0,0,149,16,1,33,394,-23,-2|-278,502,-8,127,-6,85,-16,-214;108,219,-21,103,-8,91,-2,161,5,98,11,82,24,88,21,33,26,9,13,-3,23,-24,20,-45,15,-64,10,-82,5,-98,-5,-205,-10,-81,-15,-63,-20,-44,-11,-14,-25,-11,-26,12,-11,13|182,358,7,110,-2,142,-8,91,-10,27,-5,4,-11,-13,-8,-41,-7,-159,7,-161,8,-40,11,-14,10,13;286,711,0,151,88,-10,0,-149,-15,1,0,-121,46,-4,0,120,-14,2,0,149,87,-13,0,-146,-17,2,0,-384,17,0,0,-146,-87,0,0,149,14,-1,0,127,-46,2,0,-127,15,-1,0,-149,-88,0,0,152,18,-1,0,395;874,179,-15,40,-6,-58,-30,0,0,201,41,-4,13,-71,19,-27,12,-1,9,10,5,22,-1,29,-10,25,-49,44,-20,35,-14,61,-5,96,4,76,13,56,21,32,18,6,19,-6,16,-14,12,-21,15,-44,5,53,30,-10,0,-178,-41,10,-9,54,-9,25,-11,14,-10,4,-7,-4,-8,-35,8,-38,52,-55,19,-36,15,-57,5,-87,-4,-73,-6,-30,-17,-46,-24,-24,-14,-3,-19,5;737,782,53,-15,-10,-284,-33,5'],
  [0xe4e0d4, '-290,1176,0,24,72,0,25,-11,15,-23,2,-38,-12,-25,-23,-14,-34,-1,0,-30,14,-4,0,-24,-59,0,0,24,14,4,0,114|-217,1121,10,13,-2,24,-12,10,-24,1,0,-50;-146,1172,-13,4,0,24,59,0,0,-24,-14,-4,0,-114,14,-4,0,-24,-59,0,0,24,13,4;-53,1169,-2,-22,-24,0,1,53,98,0,0,-25,-62,-114,40,0,2,20,24,0,-3,-51,-103,0,0,26,62,113;66,1147,-23,0,1,53,98,0,0,-25,-62,-114,40,0,2,20,24,0,-3,-51,-103,0,0,26,62,113,-33,0;281,1056,9,-2,0,-24,-49,0,0,24,8,2,-4,18,-42,0,-4,-18,9,-2,0,-24,-50,0,0,24,10,2,39,144,34,0|224,1161,-14,-58,29,0'],
];
const DECAL_MID: Layer[] = [
  [0xe4e0d4, '-1023,744,408,127,490,66,494,-22,413,-88,264,-103,0,-605,-36,-19,-2041,4,-19,36,0,564', [0, 0.03]],
  [0x4a6656, '-1023,744,408,127,490,66,494,-22,413,-88,264,-103,0,-605,-36,-19,-2041,4,-19,36,0,564', [0.03, 0.075]],
  [0xe4e0d4, '-1023,744,408,127,490,66,494,-22,413,-88,264,-103,0,-605,-36,-19,-2041,4,-19,36,0,564', [0.075, 0.1]],
  [0x5a6e62, '-660,920,80,100,-80,80,290,53,0,-180;580,1020,80,-100,-290,53,0,180,290,-53'],
  [0x4a6656, '-370,950,740,0,0,290,-336,50,-404,-50'],
  [0xb8202a, '-44,169,-16,54,-5,-60,-30,0,0,296,32,0,16,-151,14,57,1,357,-34,-1,0,154,108,1,-24,-632,-29,-90;583,162,-70,1,0,144,17,0,-17,524,78,-15,60,-380,-18,371,71,-17,-17,-628,-61,0,-60,377;-980,707,111,34,45,-57,0,-228,-30,-65,-53,-18,0,-88,32,2,0,-126,-105,-1,0,119,18,1|-907,483,36,72,-16,61,-20,-4;-654,802,56,-640,-98,0,13,207,-45,-4,13,-203,-72,-1,48,486,-23,-5,0,133|-704,658,-9,-117,-7,-77,30,3;-474,838,44,-24,18,-52,5,-224,-35,-109,-53,-17,0,-104,32,1,0,-146,-105,-1,0,143,17,1,-17,515|-472,548,12,92,-20,55,-15,-154;-350,855,108,11,56,-703,-98,0,13,229,-45,-2,13,-227,-73,0,49,544,-23,-2|-278,502,-8,127,-6,85,-16,-214;108,219,-29,194,3,259,35,170,47,42,36,-27,35,-109,10,-385,-56,-202,-51,1|164,304,23,306,-23,122,-26,-213;286,711,0,151,88,-10,-15,-269,46,-4,-14,271,87,-13,0,-146,-17,2,17,-530,-87,0,14,275,-46,2,15,-277,-88,0,0,152,18,-1,0,395;915,150,-56,69,-6,-58,-30,0,0,201,41,-4,32,-98,21,9,4,51,-79,104,-19,157,17,132,39,38,35,-20,27,-65,5,53,30,-10,0,-178,-41,10,-29,93,-25,-35,79,-129,20,-144,-27,-149;737,782,53,-15,-10,-284,-33,5'],
];
const decoded = new Map<Layer[], { c: number; tris: XZ[][] }[]>();
function outline(pts: XZ[], d0: number, d1: number): XZ[][] {
  const n = pts.length, area = pts.reduce((t, [x, y], i) => { const q = pts[(i + 1) % n]; return t + x * q[1] - q[0] * y; }, 0), sg = area > 0 ? 1 : -1;
  const inset = (d: number) => pts.map(([x, y], i): XZ => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const nrm = (p: XZ, q: XZ) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(-(q[1] - p[1]) / l) * sg, ((q[0] - p[0]) / l) * sg]; };
    const u = nrm(a, [x, y]), v = nrm([x, y], b), k = d / Math.max(0.5, 1 + u[0] * v[0] + u[1] * v[1]);
    return [x + (u[0] + v[0]) * k, y + (u[1] + v[1]) * k];
  });
  const A = inset(d0), B = inset(d1);
  return A.flatMap((p, i) => { const j = (i + 1) % n; return [[p, A[j], B[j]], [p, B[j], B[i]]]; });
}
function decalTris(layers: Layer[]) {
  let out = decoded.get(layers);
  if (!out) {
    out = layers.map(([c, text, band]) => ({
      c,
      tris: text.split(';').flatMap((shape) => {
        const rings = shape.split('|').map((ring) => {
          const v = ring.split(',').map(Number), pts: XZ[] = [];
          let x = 0, y = 0;
          for (let i = 0; i < v.length; i += 2) { x += v[i]; y += v[i + 1]; pts.push([x / 1000, y / 1000]); }
          return pts;
        });
        return band ? outline(rings[0], band[0], band[1]) : triangulate(rings);
      }),
    }));
    decoded.set(layers, out);
  }
  return out;
}

function sideWindow(c: Ctx, f: Frame, e: Edge, o: ReturnType<typeof openings>[number]) {
  const k = c.k, m = k.m, W = o.s1 - o.s0, H = o.y1 - o.y0, far = k.lod === 2;
  const h0 = o.y0 - k.model.base, h1 = o.y1 - k.model.base, back = far ? 0 : -RECESS;
  const v0 = m.nv;
  k.pane(e, o.s0, o.s1, o.y0, o.y1, back || 1e-4, { ...k.detail.style.win, frame: FRAME }, MODE.punched);
  if (far) return;
  const glazed = m.nv > v0;
  const g = v0 * 10, id = m.f[g + 9], bay = m.f[g + 8];
  const du = m.f[g + 6] - ((m.f[g] - e.a[0]) * e.tx + (m.f[g + 2] - e.a[1]) * e.tz) + o.s0, dv = m.f[g + 7] - m.f[g + 1] + o.y0;

  const lift = back + (c.near ? 0.02 : 0.03), layer = c.near ? 0.005 : 0.01;
  const behind = (x: number, y: number, up = 0) => m.v(...at(e, o.s0 + x, o.y0 + y, lift + up * layer), e.nx, 0, e.nz, du + x, dv + y);
  if (glazed && o.decal) {
    const foot = 0.42;
    decalTris(c.near ? DECAL : DECAL_MID).forEach((l, n) => {
      m.paint({ c: l.c, s: S.plain }, emblemTag(id), bay);
      for (const t of l.tris) {
        const v = t.map(([x, y]) => behind(W / 2 + x, foot + y, n));
        const turn = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
        if (turn > 0) m.tri(v[0], v[1], v[2]); else m.tri(v[0], v[2], v[1]);
      }
    });
  } else if (glazed) {
    const strip = (col: number, x0: number, y0: number, x1: number, y1: number) => {
      m.paint({ c: col, s: S.plain }, emblemTag(id), bay);
      m.q(behind(x0, y0), behind(x1, y0), behind(x1, y1), behind(x0, y1));
    };
    [0.95, 0.95, 0.95].forEach((low, i) => {
      const x0 = (W * i) / 3, x1 = (W * (i + 1)) / 3, hi = H - 0.04;
      if (!c.near) { strip(0xc9c6bc, x0, low, x1, hi); return; }
      strip(0xb5b2a8, x0, low, x1, low + 0.05);
      for (let y = low + 0.05; y < hi - 0.01; y += 0.06) {
        strip(0xd6d3c9, x0, y, x1, Math.min(hi, y + 0.046));
        strip(0x9d9a92, x0, y + 0.046, x1, Math.min(hi, y + 0.06));
      }
    });
  }


  const fr = 0.065, mu = 0.03, face = c.near ? 0.004 : lift + 0.09, deep = lift + 6 * layer, bev = 0.03;
  smooth(f, FRAME);
  const p = o.s0, q = o.s1, P0 = p + fr, Q0 = q - fr, L0 = h0 + fr, H0 = h1 - fr;
  const band = (A: number[], B: number[], oa: number, ob: number, ka: number, kb: number) => {
    const k = [ka, ka, kb, kb];
    f.quad([[A[0], A[1], oa], [A[2], A[1], oa], [B[2], B[1], ob], [B[0], B[1], ob]], [0, 0, 1], k);
    f.quad([[A[2], A[3], oa], [A[0], A[3], oa], [B[0], B[3], ob], [B[2], B[3], ob]], [0, 0, 1], k);
    f.quad([[A[0], A[3], oa], [A[0], A[1], oa], [B[0], B[1], ob], [B[0], B[3], ob]], [0, 0, 1], k);
    f.quad([[A[2], A[1], oa], [A[2], A[3], oa], [B[2], B[3], ob], [B[2], B[1], ob]], [0, 0, 1], k);
  };
  band([p - 0.01, h0 - 0.01, q + 0.01, h1 + 0.01], [P0, L0, Q0, H0], face, face, 1.1, 1.1);
  band([P0, L0, Q0, H0], [P0 + bev, L0 + bev, Q0 - bev, H0 - bev], face, deep, 1.5, 1.1);
  for (const i of [1, 2]) {
    const x = p + (W * i) / 3, o2 = face - 0.006, t = mu + bev * 0.6;
    f.panel(x - mu, L0 - 0.01, x + mu, H0 + 0.01, o2, 1.1);
    f.quad([[x - t, L0, deep], [x - mu, L0, o2], [x - mu, H0, o2], [x - t, H0, deep]], [0, 0, 1], [1.1, 1.5, 1.5, 1.1]);
    f.quad([[x + mu, L0, o2], [x + t, L0, deep], [x + t, H0, deep], [x + mu, H0, o2]], [0, 0, 1], [1.5, 1.1, 1.1, 1.5]);
  }
}

const HOOD = { foot: 2.94, knee: 3.28, head: 4.55, reach: 0.8, south: 0.08, north: 0.08 };

function awning(c: Ctx, f: Frame, L: number) {
  const y = SEAT, lo = y + HOOD.foot, knee = y + HOOD.knee, hi = y + HOOD.head, R = HOOD.reach;
  const a0 = HOOD.south, a1 = L - HOOD.north, far = c.k.lod === 2;
  const len = Math.hypot(hi - knee, R), nu = R / len, no = (hi - knee) / len, up: P3 = [0, nu, no];
  const on = (a: number, t: number, d = 0): P3 => [a, knee + (hi - knee) * t + nu * d, R * (1 - t) + no * d];
  const mid = AWNING;
  smooth(f, mid);
  f.quad([on(a0, 0), on(a1, 0), on(a1, 1), on(a0, 1)], up, [0.95, 0.95, 1, 1]);
  f.panel(a0, lo, a1, knee, R, 0.95);
  smooth(f, mid, 0.97);
  const cheek = (a: number, s = 0): P3[] => [[a, lo, 0], [a, lo, R - s], [a, knee, R - s], [a, hi - s, 0]];
  f.quad(cheek(a0), [-1, 0, 0], [0.92, 0.92, 1, 1.03]);
  f.quad(cheek(a1), [1, 0, 0], [0.92, 0.92, 1, 1.03]);
  if (far) return;

  smooth(f, LINING);
  f.quad([on(a0, 0, -0.03), on(a1, 0, -0.03), on(a1, 1.05, -0.03), on(a0, 1.05, -0.03)], [0, -nu, -no]);
  f.quad([[a0, hi - 0.22, -0.05], [a1, hi - 0.22, -0.05], [a1, hi - 0.22, 0.15], [a0, hi - 0.22, 0.15]], [0, -1, 0]);
  f.quad([[a0, lo, R - 0.012], [a1, lo, R - 0.012], [a1, knee, R - 0.012], [a0, knee, R - 0.012]], [0, 0, -1], 0.9);
  f.quad(cheek(a0 + 0.012, 0.012), [1, 0, 0]);
  f.quad(cheek(a1 - 0.012, 0.012), [-1, 0, 0]);
  if (!c.near) return;

  smooth(f, 0x8d9092);
  const i0 = R - 0.04, bar = lo + 0.035;
  f.box(a0 + 0.03, bar - 0.015, i0 - 0.015, a1 - 0.03, bar + 0.015, i0 + 0.015, 12, 0.9);
  if (c.close) f.bar(on(a0 + 0.02, 0.5, -0.05), on(a1 - 0.02, 0.5, -0.05), 0.03);
  const k = Math.round((a1 - a0) / 1.6);
  for (let i = 0; i <= k; i++) {
    const a = a0 + 0.05 + ((a1 - a0 - 0.1) * i) / k;
    f.box(a - 0.015, bar - 0.015, 0, a + 0.015, bar + 0.015, i0, BACK | 32, 0.9);
    if (!c.close) continue;
    f.box(a - 0.012, bar, i0 - 0.012, a + 0.012, knee - 0.01, i0 + 0.012, 3, 1);
    f.bar(on(a, 0.02, -0.06), on(a, 0.85, -0.06), 0.024);
    f.box(a - 0.035, bar - 0.07, 0, a + 0.035, bar + 0.07, 0.012, BACK, 1);
  }
}

const CORNER_POST = [0.05, 0.26];

function eastWall(c: Ctx, w: Wall) {
  const f = frame(c, w);
  for (const o of openings(w.e)) sideWindow(c, f, w.e, o);
  awning(c, f, w.e.len);
  bollard(c, f, CORNER_POST[0], CORNER_POST[1], 1.45);
}

const SLOT = 0.32;
function slot(c: Ctx, w: Wall) {
  const f = frame(c, w), L = w.e.len;
  f.paint(JOINT).box(0.05, -0.4, 0, L - 0.75, 4.45, SLOT, BACK | 1, 0.8);
}

const UNITS: [number, number, number, number, number, number][] = [
  [-929.5, -317.0, 2.2, 1.15, 1.3, 0.21],
  [-920.3, -317.0, 2.2, 1.15, 1.3, 0.75],
];

function gear(c: Ctx, x: number, z: number, ux: number, uz: number, draw: (f: Frame) => void) {
  const y = c.k.mass.y1, v0 = c.k.m.nv;
  draw(new Frame(c.k.m, x, y, z, ux, uz));
  if (c.close) draw(new Frame(c.k.m, x, y, z, ux, uz, true));
  const o = c.k.detail.roof.box;
  turnDeck(c.k.m, v0, o.ux, o.uz);
}

function roof(c: Ctx) {
  const k = c.k, m = k.m, deck = k.detail.style.deck, far = k.lod === 2;
  const y = far ? k.top : k.mass.y1;
  const v0 = m.nv, lift = far ? 0.05 : k.lod ? 0.03 : 0.015;
  m.paint({ c: COAT, s: S.membrane }, FIN.deck);
  const coat = (x0: number, z0: number, x1: number, z1: number) => poly(m, [[x0, y + lift, z0], [x1, y + lift, z0], [x1, y + lift, z1], [x0, y + lift, z1]], UP);
  if (far) coat(-931.2, -327.4, -927.2, -323.8);
  else { coat(-931.2, -327.4, -927.2, -325.8); coat(-929.9, -325.8, -927.2, -325.3); coat(-931.2, -325.3, -927.2, -323.8); }
  turnDeck(m, v0, k.detail.roof.box.ux, k.detail.roof.box.uz);

  for (const [x, z, sx, h, sz, seed] of UNITS) {
    const ux = G.rtuEnd(seed);
    if (c.near) gear(c, x, z, ux, 0, (f) => G.rtu(f, sx, h, sz, deck, 0, seed, CAB));
    else if (far) new Frame(m, x, y, z).paint(CAB).box(-sx / 2, -0.2, -sz / 2, sx / 2, 0.87, sz / 2);
    else G.rtuFar(new Frame(m, x, y, z, ux, 0), sx, h, sz, seed, CAB, 0);
  }
  const mid = new Frame(m, -924.8, y, -316.5);
  mid.paint(CAB).box(-1.0, far ? -0.2 : 0.15, -0.45, 1.0, 0.85, 0.45, 1, 0.85);
  if (far) return;
  mid.paint(0x3a3b3c).box(-0.94, 0, -0.4, 0.94, 0.15, 0.4, 3);
  mid.paint(shade(CAB, 0.95)).box(0.1, 0.25, -2.2, 0.8, 0.75, -0.45, 32, 0.85);
  mid.box(0.1, 0, -2.2, 0.8, 0.25, -1.6, 3, 0.8);
  if (!c.near) return;
  gear(c, -923.2, -320.3, 1, 0, (f) => f.paint(0xd8d8d2).lathe(0, 0, [[0.06, 0], [0.06, 0.45], [0, 0.45]], 6));
  gear(c, -919.0, -320.4, 1, 0, (f) => G.pipeRun(f, [[-2.2, 0], [0, 0], [0, 2.3]], 0xd8d8d2, 0.03, 0.08, false));
}

function lining(c: Ctx, w: Wall, top: number, deckY: number) {
  const f = frame(c, w), deck = c.k.detail.style.deck;
  f.m.paint({ c: shade(deck.c, 0.92), s: deck.s }, FIN.deck);
  f.quad([[0, deckY, -0.32], [w.e.len, deckY, -0.32], [w.e.len, top, -0.32], [0, top, -0.32]], [0, 0, -1]);
  const y = top + CAP.rise;
  smooth(f, COPING).quad([[0, y, 0.066], [w.e.len, y, 0.066], [w.e.len, y, -0.33], [0, y, -0.33]], UP);
}

function walls(d: Detail) {
  const ws = d.walls;
  const find = (x: number, z: number) => ws.find((w) => Math.hypot(w.e.a[0] - x, w.e.a[1] - z) < 0.3);
  return { east: find(-916.7, -313), west: find(-932.7, -327.9) };
}

const site: Site = {
  id: 'osm:way/545927602',
  style(st) { st.feat = new Set([...st.feat, 'no_clutter']); st.plinthH = 0; },
  arrange(_city, model) {
    const d = model.detail?.[0];
    if (!d) return;
    const W = walls(d), top = model.masses[0].y1 + d.style.parapet;
    d.roof = { ...d.roof, slab: { strips: [], depth: 0, y0: top, y1: top, side: d.style.trim, under: d.style.trim } };
    const cuts = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts;
    if (W.east) for (const { s0, s1, y0, y1 } of openings(W.east.e)) cuts(W.east).push({ s0, s1, y0, y1 });
    for (const w of d.walls) if (!w.front && w !== W.east && w !== W.west) cuts(w).push({ s0: 0, s1: w.e.len, y0: model.base - 0.9, y1: model.base - 0.8 });
  },
  draw(k) {
    if (k.index !== 0) return;
    const d = k.detail, st = d.style, W = walls(d);
    const c: Ctx = { k, wall: st.wall, near: k.lod === 0, close: k.close };
    const top = k.top - k.model.base, deckY = k.mass.y1 - k.model.base;
    roof(c);
    const open = (w: Wall) => !w.front && w !== W.west;
    if (k.lod === 2) {
      for (const w of d.walls) if (open(w)) {
        const f = frame(c, w);
        f.surf(BLOCK, S.plain).panel(0, -0.3, w.e.len, BASE, 0.06);
        smooth(f, COPING).panel(0, top - 0.15, w.e.len, top, 0.06);
        if (w === W.east) { for (const o of openings(w.e)) sideWindow(c, f, w.e, o); awning(c, f, w.e.len); cornerPier(c, w, top); }
      }
      return;
    }
    if (k.lod === 1 || !k.fine) for (const w of d.walls) lining(c, w, top, deckY);
    const turn: End = { a: -PIER.out, mitre: 1, open: false };
    for (const w of d.walls) {
      const f = frame(c, w);
      if (!w.front) { const [l, r] = ends(d, w, (o) => !o.front); coping(c, f, w === W.east ? turn : l, r, top); }
      if (!open(w)) continue;
      const [l, r] = ends(d, w, open);
      if (w === W.east) { blockBase(c, f, turn, r, true); cornerPier(c, w, top); }
      else blockBase(c, f, l, r);
    }
    if (W.east) eastWall(c, W.east);
    if (W.west) slot(c, W.west);
  },
  collide(k) {
    if (k.index !== 0) return;
    const W = walls(k.detail), b = k.model.base;
    if (W.east) {
      const [a, o] = CORNER_POST;
      k.m.ebox(W.east.e, a - 0.08, a + 0.08, b - 0.2, b + 1.5, o - 0.08, o + 0.08);
      k.m.ebox(W.east.e, -PIER.out, 0, b - 0.4, b + 4.9, -PIER.wide, 0);
    }
    if (W.west) k.m.ebox(W.west.e, 0.05, W.west.e.len - 0.75, b - 0.4, b + 4.45, 0, SLOT);
  },
};
export default site;

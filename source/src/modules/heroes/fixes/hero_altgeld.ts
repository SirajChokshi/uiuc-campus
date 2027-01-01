import type * as THREE from 'three/webgpu';
import { Soup, bar, block, byRevision, edge, inscribe, join, lay, linear, meshesOf, near, quad, random, rect, scale, take, wall, type Face, type Mat, type Plane, type V3 } from './_quadn.ts';

const PIPES: V3[] = [
  [-13.7, -8.1, 13.5], [-9.3, -4.78, 13.5], [25.1, -14.6, 13.5], [20.5, 8.98, 13.5], [20.5, -4.84, 13.5], [-25.7, -17.35, 13.5], [20.5, 0.69, 13.5],
  [-2.08, 29.6, 12.3], [16.08, 29.6, 12.3], [20.1, 25.17, 12.3], [-18.2, 25.17, 12.3], [-11.15, 29.6, 12.3], [20.1, 22.03, 12.3], [7, 29.6, 12.3],
];
const RAILS: V3[][] = [
  [[2.65, 2.05, -28.45], [2.65, 2.05, -28.98], [2.65, 1.05, -31.19]],
  ...[11.42, 14.02].map((z): V3[] => [[20.85, 2.02, z], [21.38, 2.02, z], [23.71, 0.97, z]]),
  ...[15.2, 17.4].map((z): V3[] => [[-11.95, 1.64, z], [-12.48, 1.64, z], [-13.45, 1.16, z]]),
];

const grey = (k: number): V3 => [k, k, k];

function arch(stone: Soup, trim: Soup, at: Plane, r0: number, r1: number, count: number, rnd: () => number) {
  const p = (r: number, a: number, o: number) => at(Math.cos(a) * r, Math.sin(a) * r, o);
  const gap = 0.012 / r1;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI, b = ((i + 1) / count) * Math.PI;
    quad(trim, [p(r0, a, 0.02), p(r1, a, 0.02), p(r1, b, 0.02), p(r0, b, 0.02)], grey(0.45));
    const u = rnd(), v = rnd(), du = (r1 - r0) / 9, dv = 0.02;
    quad(stone, [p(r0, a + gap, 0.05), p(r1, a + gap, 0.05), p(r1, b - gap, 0.05), p(r0, b - gap, 0.05)], grey(0.62 + rnd() * 0.3), [[u, v], [u + du, v], [u + du, v + dv], [u, v + dv]]);
    quad(trim, [p(r1, a, 0.05), p(r1 + 0.07, a, 0.05), p(r1 + 0.07, b, 0.05), p(r1, b, 0.05)], grey(0.85));
  }
}

function orders(trim: Soup, at: Plane, steps = [[2.0, 1.8, 0.04], [1.8, 1.64, -0.2], [1.64, 1.5, -0.42]], lit = grey(0.72), dark = grey(0.55)) {
  const seg = 20;
  for (const [ro, ri, o] of steps) {
    const p = (r: number, a: number, d: number) => at(Math.cos(a) * r, Math.sin(a) * r, d), back = o - 0.3;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI, b = ((i + 1) / seg) * Math.PI;
      quad(trim, [p(ri, a, o), p(ro, a, o), p(ro, b, o), p(ri, b, o)], lit);
      quad(trim, [p(ri, a, back), p(ri, a, o), p(ri, b, o), p(ri, b, back)], dark);
    }
    for (const s of [1, -1]) {
      const [l, r] = s > 0 ? [ri, ro] : [-ro, -ri], foot = -2.8;
      quad(trim, [at(l, foot, o), at(r, foot, o), at(r, 0, o), at(l, 0, o)], lit);
      const [d0, d1] = s > 0 ? [back, o] : [o, back];
      quad(trim, [at(s * ri, foot, d0), at(s * ri, foot, d1), at(s * ri, 0, d1), at(s * ri, 0, d0)], dark);
    }
  }
}

function first(scene: THREE.Object3D) {
    const sandstone = meshesOf(scene, /^altgeld_sandstone$/), trims = meshesOf(scene, /^shr_trim/), casts = meshesOf(scene, /^shr_cast/), paints = meshesOf(scene, /^altgeld_paint$/);
    if (!sandstone.length || !trims.length || !casts.length || !paints.length) return;
    const stone = new Soup(), trim = new Soup(), cast = new Soup(), paint = new Soup(), rnd = random(7);

    take(casts, (f) => f.lo < 11 && f.hi < 11.8 && f.c[2] < -23 && lay(trim, 1.2, () => grey(0.75)));
    for (const m of new Set(casts.map((q) => q.material as Mat))) m.color.setRGB(0.66, 0.62, 0.52);
    take(trims, (f) => f.hi < 1.3 && f.col[2] > f.col[0] * 1.2 && lay(cast, 1.5, (_c, q) => (q.n[1] > 0.5 ? [0.95, 0.98, 1.08] : [0.75, 0.78, 0.86])));

    const portal = wall(0.3, 3.95, -27.7, 0, -1);
    arch(stone, trim, portal, 2.04, 2.8, 31, rnd);
    orders(trim, portal);
    for (const x of [-4.12, 4.72]) arch(stone, trim, wall(x, 3.95, -27.7, 0, -1), 0.53, 1.28, 19, rnd);
    for (const x of [-3.2, 0.3, 3.8]) arch(stone, trim, wall(x, 11.5, -27.74, 0, -1), 1.2, 1.75, 19, rnd);
    arch(stone, trim, wall(10.9, 11.75, -28.14, 0, -1), 1.12, 1.7, 19, rnd);
    arch(stone, trim, wall(7.36, 11.75, -24.6, -1, 0), 1.12, 1.7, 19, rnd);
    arch(stone, trim, wall(14.44, 11.75, -24.6, 1, 0), 1.12, 1.7, 19, rnd);
    inscribe(trim, wall(0.3, 7.75, -27.75, 0, -1), 'LAW BUILDING', 3.2, 0.22, grey(0.5));

    const iron = linear(0x3a3a38);
    for (const [x, z, top] of PIPES) bar(paint, [x, 0.1, z], [x, top, z], 0.13, iron);
    rails(paint, RAILS, iron);
    join(scene, stone, sandstone[0]); join(scene, trim, trims[0]); join(scene, cast, casts[0]); join(scene, paint, paints[0]);
}

function rails(paint: Soup, list: V3[][], iron: V3) {
  for (const [a, b, c] of list) {
    const low = (p: V3, d: number): V3 => [p[0], p[1] - d, p[2]], mid = b.map((v, i) => (v + c[i]) / 2) as V3;
    bar(paint, a, b, 0.05, iron); bar(paint, b, c, 0.05, iron);
    bar(paint, low(a, 0.45), low(b, 0.45), 0.045, iron); bar(paint, low(b, 0.45), low(c, 0.45), 0.045, iron);
    for (const p of [a, b, mid, c]) bar(paint, low(p, 1.1), p, 0.045, iron);
  }
}


const NEWER_PIPES: V3[] = [
  [20.5, 11.74, 12.5], [20.5, -4.84, 12.5], [-13.7, -8.1, 12.5], [-9.3, 4.35, 12.5], [-11.6, -23.9, 12.5], [-25.7, -16, 12.5], [25.1, -14.6, 12.5],
  [-8.3, 29.6, 11.25], [20.1, 28.3, 11.25], [20.1, 18.9, 11.25], [-18.2, 19.2, 11.25], [-18.2, 28.3, 11.25], [2.27, 29.6, 11.25], [12.84, 29.6, 11.25],
];
const BROWN: V3 = [0.53, 0.44, 0.4];

function voussoirs(s: Soup, at: Plane, r0: number, r1: number, rnd: () => number) {
  const p = (r: number, a: number, o: number) => at(Math.cos(a) * r, Math.sin(a) * r, o);
  const count = Math.max(9, Math.round((Math.PI * (r0 + r1)) / 2 / 0.2) | 1), step = Math.PI / count, gap = 0.014 / r1;
  for (let i = 0; i < count; i++) {
    const a = i * step, b = a + step, k = 0.72 + rnd() * 0.4, warm = (rnd() - 0.5) * 0.2;
    quad(s, [p(r0, a, 0.012), p(r1, a, 0.012), p(r1, b, 0.012), p(r0, b, 0.012)], scale(BROWN, 0.5));
    quad(s, [p(r0 + 0.01, a + gap, 0.03), p(r1 - 0.01, a + gap, 0.03), p(r1 - 0.01, b - gap, 0.03), p(r0 + 0.01, b - gap, 0.03)], [BROWN[0] * k * (1 + warm), BROWN[1] * k, BROWN[2] * k * (1 - warm)]);
  }
}

function ringOf(faces: Face[]) {
  const f0 = faces.filter((f) => Math.abs(f.n[1]) < 0.05).sort((a, b) => b.area - a.area)[0];
  if (!f0) return null;
  const [nx, , nz] = f0.n, d = (p: V3) => p[0] * nx + p[2] * nz, u = (p: V3) => p[0] * nz - p[2] * nx;
  const pts = faces.filter((f) => f.n[0] * nx + f.n[2] * nz > 0.99 && near(d(f.c), d(f0.c), 0.01)).flatMap((f) => f.p);
  if (pts.length < 30) return null;
  const us = pts.map(u), lo = Math.min(...us), hi = Math.max(...us), y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
  const r1 = (hi - lo) / 2, mid = (lo + hi) / 2;
  if (r1 < 0.5 || r1 > 2 || !near(y1 - y0, r1, r1 * 0.15)) return null;
  const r0 = Math.min(...pts.map((p) => Math.hypot(u(p) - mid, p[1] - y0)));
  if (r0 < r1 * 0.35) return null;
  const o = d(f0.c);
  return { at: wall(mid * nz + o * nx, y0, -mid * nx + o * nz, nx, nz), r0, r1 };
}

function corbels(trim: Soup, trims: THREE.Mesh[]) {
  take(trims, (f) => {
    if (Math.abs(f.n[1]) > 0.2 || !near(f.hi - f.lo, 0.23, 0.008) || !(near(f.lo, 13.05) || near(f.lo, 11.8) || near(f.lo, 14.55))) return false;
    const e = edge(f);
    if (!e || e.len < 1) return false;
    rect(trim, e.at, 0, e.len, -0.2, 0, 0.015, scale(f.col, 0.6));
    const n = Math.round(e.len / 0.42);
    for (let i = 0; i < n; i++) { const m = ((i + 0.5) / n) * e.len; block(trim, e.at, m - 0.13, m + 0.13, -0.16, 0.08, 0.22, f.col, scale(f.col, 0.75)); }
    return false;
  });
}

function fanlight(paint: Soup) {
  const door = wall(0.3, 3.95, -26.45, 0, -1), name = 'MATHEMATICS';
  const fan = (r: number, a: number, o: number) => door(Math.cos(a) * r, Math.sin(a) * r, o);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI, b = ((i + 1) / 16) * Math.PI;
    quad(paint, [fan(0.02, a, 0.02), fan(1.42, a, 0.02), fan(1.42, b, 0.02), fan(0.02, b, 0.02)], [0.16, 0.13, 0.1]);
    quad(paint, [fan(0.4, a, 0.03), fan(0.45, a, 0.03), fan(0.45, b, 0.03), fan(0.4, b, 0.03)], grey(0.03));
    if (i && i % 2 === 0) quad(paint, [fan(0.42, a - 0.05, 0.03), fan(1.44, a - 0.015, 0.03), fan(1.44, a + 0.015, 0.03), fan(0.42, a + 0.05, 0.03)], grey(0.03));
  }
  rect(paint, door, -1.5, 1.5, -0.08, 0.04, 0.04, grey(0.04));
  [...name].forEach((ch, i) => {
    const a = Math.PI * (0.93 - (0.86 * i) / (name.length - 1)), c = Math.cos(a), s = Math.sin(a);
    inscribe(paint, (u, v, o) => door(c * (0.95 + v) + s * u, s * (0.95 + v) - c * u, o + 0.035), ch, 0.24, 0.22, [0.75, 0.72, 0.55]);
  });
}

function rebuilt(scene: THREE.Object3D) {
  const sandstone = meshesOf(scene, /^altgeld_sandstone$/), trims = meshesOf(scene, /^shr_trim/), paints = meshesOf(scene, /^shr_membrane/);
  if (!sandstone.length || !trims.length || !paints.length) return;
  const trim = new Soup(), paint = new Soup(), rnd = random(7);
  const pieces = new Map<THREE.Mesh, Face[]>();
  take(sandstone.filter((m) => m.name !== 'body' && m.parent?.name !== 'body'), (f) => { (pieces.get(f.mesh) ?? pieces.set(f.mesh, []).get(f.mesh)!).push(f); return false; });
  for (const faces of pieces.values()) { const r = ringOf(faces); if (r) voussoirs(trim, r.at, r.r0, r.r1, rnd); }

  take(trims.filter((m) => m.name !== 'body' && m.parent?.name !== 'body'), (f) => f.col[0] > 0.99 && f.col[2] > 0.99 && f.area < 0.03 && f.lo > 6 && lay(trim, 1.2, () => BROWN));

  corbels(trim, trims);

  const portal = wall(0.3, 3.95, -27.74, 0, -1);
  voussoirs(trim, portal, 2.08, 3.19, rnd);
  orders(trim, portal, [[2.08, 1.9, -0.1], [1.9, 1.7, -0.32], [1.7, 1.5, -0.52]], [0.5, 0.41, 0.37], [0.3, 0.24, 0.22]);
  for (const x of [-4.15, 4.75]) voussoirs(trim, wall(x, 3.95, -27.74, 0, -1), 0.62, 1.7, rnd);
  voussoirs(trim, wall(20.22, 3.49, 16.45, 1, 0), 0.85, 1.37, rnd);

  fanlight(paint);

  for (const [x, z, top] of NEWER_PIPES) bar(paint, [x, 0.3, z], [x, top, z], 0.1, [0.13, 0.1, 0.08]);
  rails(paint, [15.55, 17.35].map((z): V3[] => [[21, 2.02, z], [21.3, 2.0, z], [23.76, 1.0, z]]), [0.15, 0.14, 0.13]);
  join(scene, trim, trims[0]); join(scene, paint, paints[0]);
}

function latest(scene: THREE.Object3D) {
  const paints = meshesOf(scene, /^shr_membrane/);
  if (!paints.length) return;
  const paint = new Soup();
  corbels(paint, paints);
  orders(paint, wall(0.3, 3.95, -27.74, 0, -1), [[2.0, 1.84, -0.2], [1.84, 1.68, -0.42], [1.68, 1.52, -0.64]], [0.42, 0.3, 0.2], [0.22, 0.15, 0.1]);
  fanlight(paint);
  for (const [x, z, top] of NEWER_PIPES) bar(paint, [x, 0.3, z], [x, top, z], 0.1, [0.13, 0.1, 0.08]);
  rails(paint, [15.55, 17.35].map((z): V3[] => [[21, 2.02, z], [21.3, 2.0, z], [23.76, 1.0, z]]), [0.15, 0.14, 0.13]);
  join(scene, paint, paints[0]);
}

export default byRevision({ '2026-12-29T02:37:53Z': first, '2026-12-29T07:46:49Z': rebuilt, '2026-12-29T10:29:21Z': latest });

import type * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { Soup, block, byRevision, edge, join, lay, linear, meshesOf, near, paintCourses, painted, put, quad, random, rect, scale, take, type Face, type Plane, type V3 } from './_quadn.ts';

function brackets(s: Soup, f: Face) {
  const top = f.p.filter((p) => near(p[1], f.hi));
  if (top.length !== 2) return;
  const tx = f.n[2], tz = -f.n[0], [a, b] = (top[1][0] - top[0][0]) * tx + (top[1][2] - top[0][2]) * tz > 0 ? top : [top[1], top[0]];
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.floor(len / 0.5);
  if (len < 2) return;
  const at = (u: number, v: number, o: number): V3 => [a[0] + ((b[0] - a[0]) * u) / len + f.n[0] * o, f.hi + v, a[2] + ((b[2] - a[2]) * u) / len + f.n[2] * o];
  quad(s, [at(0, -0.07, 0.012), at(len, -0.07, 0.012), at(len, 0, 0.012), at(0, 0, 0.012)], scale(f.col, 0.55));
  const lit = scale(f.col, 1.2), side = scale(f.col, 0.85);
  for (let i = 0; i < n; i++) {
    const m = ((i + 0.5) / n) * len, l = m - 0.08, r = m + 0.08, d = 0.34;
    quad(s, [at(l, 0.02, d), at(r, 0.02, d), at(r, 0.13, d), at(l, 0.13, d)], lit);
    quad(s, [at(l, -0.06, 0), at(r, -0.06, 0), at(r, 0.02, d), at(l, 0.02, d)], side);
    quad(s, [at(l, -0.06, 0), at(l, 0.02, d), at(l, 0.13, d), at(l, 0.02, 0)], side);
    quad(s, [at(r, 0.02, d), at(r, -0.06, 0), at(r, 0.02, 0), at(r, 0.13, d)], side);
  }
}

function flowers(s: Soup, rnd: () => number) {
  for (const [x0, x1] of [[11.9, 13.1], [15.0, 15.6]]) for (const z0 of [56.0, 58.7]) for (let x = x0; x <= x1; x += 0.4) for (const r of [0.3, 1.9]) {
    const z = z0 + (rnd() - 0.5) * 0.2, dx = Math.cos(r) * 0.3, dz = Math.sin(r) * 0.3;
    const from = s.nor.length;
    quad(s, [[x - dx, 0.85, z - dz], [x + dx, 0.85, z + dz], [x + dx, 1.38, z + dz], [x - dx, 1.38, z - dz]], [0.7, 0.7, 0.7], [[0.381, 0.998], [0.494, 0.998], [0.494, 0.901], [0.381, 0.901]]);
    for (let j = from; j < s.nor.length; j += 3) { s.nor[j] = 0; s.nor[j + 1] = 1; s.nor[j + 2] = 0; }
  }
}

async function first(scene: THREE.Object3D) {
    const body = (re: RegExp) => meshesOf(scene, re).filter((m) => m.name === 'illini_union' || m.parent?.name === 'illini_union');
    const paints = body(/^paint_vc$/), trims = body(/^shr_hdtrim/), leaves = meshesOf(scene, /^shr_foliage$/);
    const rnd = random(31);

    const wood = new Soup();
    take(paints, (f) => { if (Math.abs(f.n[1]) < 0.05 && ((near(f.lo, 13.65) && near(f.hi, 13.85)) || (near(f.lo, 13.45) && near(f.hi, 13.65)))) brackets(wood, f); return false; });
    join(scene, wood, paints[0]);

    if (leaves.length) {
      const green = new Soup();
      flowers(green, rnd);
      join(scene, green, leaves[0]);
    }

    const stone = new Soup(), to = lay(stone, 2.4, (c) => c, 1.05);
    take(trims, (f) => Math.abs(f.n[1]) < 0.1 && f.area > 0.3 && (
      (near(f.lo, -5.5) && (near(f.hi, 1.15) || near(f.hi, 1.35))) ||
      (f.c[2] > 45 && near(f.lo, -0.6) && f.hi < 2.05)) && to);
    if (!stone.empty) put(scene, stone, await painted('union_ashlar', paintCourses({ rows: 5, per: 2, rough: 0.1, joint: 1.5, seed: 31 }), linear(0xc9c1b0), 0.7));
}

function sunk(s: Soup, at: Plane, l: number, r: number, y0: number, y1: number, c: V3, k = 0.86) {
  rect(s, at, l, r, y0, y1, 0.008, scale(c, k));
  rect(s, at, l, r, y1 - 0.035, y1, 0.014, scale(c, 0.55));
  rect(s, at, l, l + 0.03, y0, y1, 0.014, scale(c, 0.65));
  rect(s, at, l, r, y0 - 0.02, y0, 0.014, scale(c, 1.12));
}

function course(s: Soup, at: Plane, len: number, y0: number, y1: number, size: number, shift: number, c: V3) {
  const t = 0.012;
  rect(s, at, 0, len, y1 - t, y1 + t, 0.01, c);
  const n = Math.max(1, Math.round(len / size)), w = len / n;
  for (let i = shift ? 0 : 1; i < n; i++) { const u = (i + shift) * w; rect(s, at, u - t, u + t, y0, y1, 0.01, c); }
}

function rebuilt(scene: THREE.Object3D) {
  const paints = meshesOf(scene, /^far_roof_paint$/), s = new Soup();
  take(paints, (f) => {
    if (Math.abs(f.n[1]) > 0.05) return false;
    const white = f.col[0] > 0.68, terrace = f.c[2] > 45 && f.col[0] > 0.3 && f.col[0] < 0.5, stone = near(f.col[0], 0.455, 0.012) && near(f.col[2], 0.315, 0.012);
    if (white && near(f.hi - f.lo, 0.2) && f.lo > 13.4 && f.lo < 13.7) brackets(s, f);
    else if (terrace && near(f.lo, -0.6) && f.hi > 1.8 && f.hi < 2.05) {
      const e = edge(f);
      if (!e || e.len < 0.8) return false;
      const { at, len } = e, y = (v: number) => v - f.hi, joint = scale(f.col, 0.6);
      course(s, at, len, y(0.2), y(0.67), 0.85, 0, joint);
      course(s, at, len, y(0.67), y(1.15), 0.85, 0.5, joint);
      block(s, at, 0, len, y(1.15), y(1.25), 0.035, scale(f.col, 1.1));
      const n = Math.max(1, Math.round(len / 0.9)), w = len / n;
      for (let i = 0; i < n; i++) sunk(s, at, i * w + 0.14, (i + 1) * w - 0.14, y(1.39), -0.14, f.col);
    } else if (stone && near(f.lo, -5.5) && (near(f.hi, 1.15) || near(f.hi, 1.35))) {
      const e = edge(f);
      if (!e || e.len < 1) return false;
      const joint = scale(f.col, 0.72);
      for (let i = 0; i < 3; i++) course(s, e.at, e.len, -0.5 * (i + 1), -0.5 * i - (i ? 0 : 0.02), 1.2, i % 2 ? 0.5 : 0, joint);
    } else if (stone && near(f.lo, 1.25) && near(f.hi, 1.98)) {
      const e = edge(f);
      if (e && e.len > 1) sunk(s, e.at, 0.1, e.len - 0.1, -0.63, -0.1, f.col, 0.93);
    }
    return false;
  });
  for (let i = 0; i < s.uv.length; i += 2) { s.uv[i] = 0.94; s.uv[i + 1] = 0.5; }
  join(scene, s, paints[0]);
}

const fix: HeroFix = byRevision({ '2026-12-29T07:55:50Z': first, '2026-12-29T08:41:00Z': rebuilt, '2026-12-29T10:20:34Z': rebuilt });
export default fix;

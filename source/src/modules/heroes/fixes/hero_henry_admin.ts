import type * as THREE from 'three/webgpu';
import { Soup, bar, byRevision, edge, join, linear, materialsOf, meshesOf, near, quad, rect, scale, take, type Face, type Plane, type V3 } from './_quadn.ts';

const PIPES = [[3.63, 10.2, -1.5, 17.4], [-4.33, 10.35, -1.5, 17.4], [-12.26, -15.23, -1.1, 15.1], [10.52, -17.95, 0, 15.1], [10.92, 2.56, 5.6, 15.1], [-11.96, 0.72, 5.6, 15.1]];
const SHADE: [RegExp, number][] = [[/^shr_brick/, 0.91], [/^shr_trim/, 0.92], [/^shr_ashlar/, 0.93]];

const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function strip(s: Soup, f: Face, top: V3[], y0: number, y1: number, o0: number, o1: number, c: V3, lean = 0) {
  const h = Math.hypot(f.n[0], f.n[2]), nx = f.n[0] / h, nz = f.n[2] / h;
  const [a, b] = (top[1][0] - top[0][0]) * nz - (top[1][2] - top[0][2]) * nx > 0 ? top : [top[1], top[0]];
  const at = (p: V3, y: number, o: number): V3 => { const d = o + (p[1] - y) * lean; return [p[0] + nx * d, y, p[2] + nz * d]; };
  quad(s, [at(a, y0, o0), at(b, y0, o0), at(b, y1, o1), at(a, y1, o1)], c);
}

function rails(iron: Soup, dark: V3) {
  for (const dz of [0, 2.52]) {
    const dx = dz * 0.02, a: V3 = [30.51 + dx, 0.98, -7.61 + dz], b: V3 = [32.36 + dx, 0.15, -7.65 + dz];
    for (let k = 1; k < 6; k++) { const p = mix(a, b, k / 6); bar(iron, p, [p[0], p[1] + 0.72, p[2]], 0.03, dark); }
    const e: V3 = [32.68 + dx, 0.07, -7.65 + dz];
    for (const y of [0.07, 0.43, 0.79]) bar(iron, [b[0], y, b[2]], [e[0], y, e[2]], 0.03, dark);
    bar(iron, [b[0], 0.07, b[2]], [e[0], 0.79, e[2]], 0.025, dark);
    bar(iron, [b[0], 0.79, b[2]], [e[0], 0.07, e[2]], 0.025, dark);
  }
}

function first(scene: THREE.Object3D) {
    const paints = meshesOf(scene, /^paint$/), trims = meshesOf(scene, /^shr_trim/);
    if (!paints.length || !trims.length) return;
    for (const [re, k] of SHADE) for (const m of materialsOf(scene, re)) m.color.multiplyScalar(k);

    const stone = new Soup();
    take(trims, (f) => {
      if (Math.abs(f.n[1]) > 0.5) return false;
      const top = f.p.filter((p) => near(p[1], f.hi));
      if (near(f.lo, -4) && near(f.hi, 1.4) && top.length === 2) {
        strip(stone, f, top, 0.98, 1.06, 0.03, 0.012, f.col);
        strip(stone, f, top, 0.94, 0.98, 0.012, 0.03, scale(f.col, 0.72));
      }
      if (!near(f.lo, 1.4) || !near(f.hi, 1.78) || f.n[1] < 0.2) return false;
      return () => {
        if (top.length !== 2) return;
        const lean = 0.115 / 0.38;
        strip(stone, f, top, 1.4, 1.45, 0, -0.035, f.col, lean);
        strip(stone, f, top, 1.45, 1.72, -0.035, 0.05, f.col, lean);
        strip(stone, f, top, 1.72, 1.78, 0.05, 0, f.col, lean);
      };
    });
    join(scene, stone, trims[0]);

    const iron = new Soup(), dark = linear(0x3b3d40), pipe = linear(0x6a544c);
    for (const [x, z, y0, y1] of PIPES) bar(iron, [x, y0, z], [x, y1, z], 0.11, pipe);
    rails(iron, dark);
    join(scene, iron, paints[0]);
}


function joints(s: Soup, at: Plane, len: number, h: number, rows: number, per: number, c: V3) {
  const rh = h / rows, w = len / per, t = 0.013, o = 0.01;
  for (let r = 0; r < rows; r++) {
    const y = -r * rh;
    if (r) rect(s, at, 0, len, y - t, y + t, o, c);
    for (let x = r % 2 ? w / 2 : w; x < len - 0.1; x += w) rect(s, at, x - t, x + t, y - rh, y, o, c);
  }
}

function rebuilt(scene: THREE.Object3D) {
  const trims = meshesOf(scene, /^shr_trim/);
  if (!trims.length) return;
  for (const m of materialsOf(scene, /^shr_trim/)) m.color.multiplyScalar(0.9);
  const stone = new Soup();
  take(trims, (f) => {
    if (Math.abs(f.n[1]) > 0.5) return false;
    const top = f.p.filter((p) => near(p[1], f.hi)), h = f.hi - f.lo;
    if (near(f.lo, 1.4) && near(f.hi, 1.78) && f.n[1] > 0.2) return () => {
      if (top.length !== 2) return;
      const lean = 0.115 / 0.38;
      strip(stone, f, top, 1.4, 1.45, 0, -0.035, f.col, lean);
      strip(stone, f, top, 1.45, 1.72, -0.035, 0.05, f.col, lean);
      strip(stone, f, top, 1.72, 1.78, 0.05, 0, f.col, lean);
    };
    if (f.col[0] < 0.99 || Math.abs(f.n[1]) > 0.05) return false;
    const e = edge(f);
    if (!e) return false;
    const c = scale(f.col, 0.72);
    if (near(h, 2.75) && near(f.lo, 1.875, 0.04) && e.len > 0.6) joints(stone, e.at, e.len, h, 7, Math.max(1, Math.round(e.len / 1.2)), c);
    else if (near(f.hi, 5.5) && near(f.lo, 4.625, 0.04) && e.len > 1) joints(stone, e.at, e.len, h, 2, Math.round(e.len / 1.26), c);
    return false;
  });
  rails(stone, [0.09, 0.1, 0.13]);
  join(scene, stone, trims[0]);
}

export default byRevision({ '2026-12-29T02:52:17Z': first, '2026-12-29T10:18:54Z': rebuilt });

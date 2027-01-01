import type * as THREE from 'three/webgpu';
import { Soup, bar, block, byRevision, edge, inscribe, join, lay, linear, materialsOf, meshesOf, near, paintCourses, painted, put, quad, take, wall, type Plane, type V3 } from './_quadn.ts';

const PIPES = [[11.25, 7.88], [11.25, -7.18], [5.29, 18.12], [5.44, -17.42], [-5.04, -17.42], [-4.89, 18.12], [-10.85, 7.88], [-10.85, -7.18]];
const PLAQUES = [[-2.1, 1.22, 32.45, 0.56, 0.66, 1], [2.5, 1.14, 32.45, 0.56, 0.66, 1], [2.9, 1.35, -20.4, 0.4, 0.5, -1], [-2.46, 1.35, -20.4, 0.4, 0.5, -1]];
const IRON: V3 = [5 / 255, 5 / 255, 4 / 255];

const panel = (s: Soup, at: Plane, w: number, h: number, o: number, c: V3, y = 0) => quad(s, [at(-w / 2, y - h / 2, o), at(w / 2, y - h / 2, o), at(w / 2, y + h / 2, o), at(-w / 2, y + h / 2, o)], c);

function fence(s: Soup, bars: V3[][], c: V3 = IRON) {
  bars.forEach(([a, top], i) => {
    for (let j = i + 1; j < bars.length; j++) {
      const [b, tip] = bars[j], d = Math.hypot(a[0] - b[0], a[2] - b[2]);
      if (d < 0.5 || d > 0.9 || Math.abs(a[1] - b[1]) > 0.2) continue;
      const n = Math.round(d / 0.14);
      for (let k = 1; k < n; k++) {
        const t = k / n, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
        bar(s, [x, a[1] + (b[1] - a[1]) * t, z], [x, top[1] + (tip[1] - top[1]) * t, z], 0.034, c);
      }
    }
  });
}

async function first(scene: THREE.Object3D) {
    const paints = meshesOf(scene, /^paint$/), trims = meshesOf(scene, /^shr_trim/);
    if (!paints.length || !trims.length) return;
    const paint = new Soup(), trim = new Soup(), bars: V3[][] = [];
    take(paints.filter((m) => m.name === 'harker_shell' || m.parent?.name === 'harker_shell'), (f) => {
      const [x, , z] = f.c;
      if (z > 17 && f.hi < 2.2 && f.hi - f.lo > 0.9 && f.hi - f.lo < 1.2 && f.col[0] < 0.03 && f.p.every((p) => Math.hypot(p[0] - x, p[2] - z) < 0.06)
        && !bars.some(([a]) => Math.hypot(a[0] - x, a[2] - z) < 0.1)) bars.push([[x, f.lo, z], [x, f.hi, z]]);
      return false;
    });
    fence(paint, bars);
    for (let z = 21.6; z < 28; z += 0.26) { const y = 3.14 - (z - 21.465) * 0.483; bar(paint, [0.2, y + 0.2, z], [0.2, y + 0.97, z], 0.03, IRON); }
    for (const [x, z] of PIPES) bar(paint, [x, 0, z], [x, 13.9, z], 0.11, linear(0x55595c));
    for (const [x, y, z, w, h, d] of PLAQUES) {
      const at = wall(x, y, z, 0, d);
      panel(paint, at, w, h, 0.02, linear(0xa88a4a));
      for (let k = 0; k < 5; k++) panel(paint, at, w * (k ? 0.6 : 0.7), h * 0.04, 0.03, linear(0x6e5a30), h * (0.25 - k * 0.12));
    }
    inscribe(trim, wall(0.2, 7.8, -20.52, 0, -1), 'LAW', 1.25, 0.32, [0.45, 0.45, 0.45]);
    join(scene, paint, paints[0]); join(scene, trim, trims[0]);

    const ashlar = new Soup(), to = lay(ashlar, 2.4, () => [1, 1, 1]);
    take(trims, (f) => f.c[2] < -19.5 && f.c[2] > -20.42 && f.hi > 7 && f.hi < 8.4 && f.col[2] > f.col[0] * 1.08 && to);
    if (!ashlar.empty) put(scene, ashlar, await painted('harker_ashlar', paintCourses({ rows: 6, per: 3, rough: 0.1, joint: 1.6, seed: 21 }), linear(0xb4aa9a), 0.8));
}


const tint = (c: V3, r: number, g: number, b: number) => near(c[0], r, 0.008) && near(c[1], g, 0.008) && near(c[2], b, 0.008);

async function rebuilt(scene: THREE.Object3D, latest = false) {
  const trims = meshesOf(scene, /^shr_trim/), bricks = meshesOf(scene, /^shr_brick/);
  if (!trims.length) return;
  if (!latest) for (const m of materialsOf(scene, /^shr_brick/)) m.color.multiplyScalar(0.8);

  const iron: V3 = latest ? [0.04, 0.05, 0.08] : [0.04, 0.05, 0.07], base: V3 = latest ? [0.71, 0.67, 0.63] : [0.69, 0.72, 0.71], front: V3 = latest ? [0.8, 0.85, 1] : [0.75, 0.83, 0.87];
  const add = new Soup(), rock = new Soup(), ashlar = new Soup(), bars: V3[][] = [];
  const toRock = lay(rock, 3.6, () => [1, 1, 1], 3), toAshlar = lay(ashlar, 2.4, () => [1, 1, 1]);
  take(trims, (f) => {
    const [x, , z] = f.c, h = f.hi - f.lo;
    if (tint(f.col, ...iron) && z > 17 && f.hi < 2.2 && h > 0.9 && h < 1.2 && f.p.every((p) => Math.hypot(p[0] - x, p[2] - z) < 0.06)
      && !bars.some(([a]) => Math.hypot(a[0] - x, a[2] - z) < 0.1)) bars.push([[x, f.lo, z], [x, f.hi, z]]);
    if (Math.abs(f.n[1]) > 0.2) return false;
    if (tint(f.col, ...base)) return toRock;
    return tint(f.col, ...front) && h > 0.3 && toAshlar;
  });
  fence(add, bars, iron);
  for (let z = 21.6; z < 28; z += 0.26) { const y = 3.14 - (z - 21.465) * 0.483; bar(add, [0.2, y + 0.2, z], [0.2, y + 0.97, z], 0.03, iron); }
  for (const [x, z] of PIPES) bar(add, [x, 0, z], [x, 13.9, z], 0.11, [0.16, 0.18, 0.22]);
  for (const [x, y, z, w, h, d] of [[-2.1, 1.22, 32.45, 0.56, 0.66, 1], [2.5, 1.14, 32.45, 0.56, 0.66, 1], [2.54, 1.37, -20.4, 0.44, 0.55, -1], [-2.14, 1.37, -20.4, 0.44, 0.55, -1]]) {
    if (latest && d < 0) continue;
    const at = wall(x, y, z, 0, d);
    panel(add, at, w, h, 0.02, [0.45, 0.37, 0.15]);
    for (let k = 0; k < 5; k++) panel(add, at, w * (k ? 0.6 : 0.7), h * 0.04, 0.03, [0.3, 0.25, 0.1], h * (0.25 - k * 0.12));
  }
  if (!latest) inscribe(add, wall(0.2, 7.72, -20.52, 0, -1), 'LAW', 1.25, 0.3, [0.72, 0.69, 0.57]);
  join(scene, add, trims[0]);

  const teeth = new Soup();
  take(bricks, (f) => {
    if (f.col[0] > 0.8 || f.lo < 12 || !near(f.hi - f.lo, 0.37, 0.02)) return false;
    const e = edge(f);
    if (!e) return false;
    const n = Math.round(e.len / 0.23), w = e.len / n;
    for (let i = 0; i < n; i++) {
      const y = i % 2 ? -0.32 : -0.16;
      block(teeth, e.at, i * w, (i + 1) * w, y, y + 0.16, 0.12, latest ? [1, 0.47, 0.32] : [1, 1, 0.95], latest ? [0.7, 0.33, 0.22] : [0.7, 0.7, 0.66]);
    }
    return false;
  });
  join(scene, teeth, bricks[0]);

  if (!rock.empty) put(scene, rock, await painted('harker_rockface', paintCourses({ rows: 12, per: 5, rough: 0.85, joint: 1.3, seed: 22 }), [0.42, 0.35, 0.255], 0.9));
  if (!ashlar.empty) put(scene, ashlar, await painted('harker_ashlar', paintCourses({ rows: 6, per: 3, rough: 0.1, joint: 1.6, seed: 21 }), [0.4, 0.35, 0.28], 0.8));
}

export default byRevision({ '2026-12-29T02:31:27Z': first, '2026-12-29T08:48:31Z': (s) => rebuilt(s), '2026-12-29T10:55:26Z': (s) => rebuilt(s, true) });

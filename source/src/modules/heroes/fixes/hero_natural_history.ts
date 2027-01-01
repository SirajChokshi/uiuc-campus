import type { HeroFix } from '../fix.ts';
import type * as THREE from 'three/webgpu';
import { Soup, bar, edge, join, lay, linear, meshesOf, onLevel, paintCourses, painted, put, quad, rect, scale, take, wall, type Face, type V3 } from './_quadn.ts';

const concrete = ([r, , b]: V3, k: number) => b > r * k;

const NEWER = '2026-12-29T08:04:22Z', LATEST = '2026-12-29T11:04:39Z';
const PIPES: V3[] = [
  [23.6, -4.08, 14.6], [23.76, 5.31, 14.6], [-21.73, -3.31, 14.6], [-21.57, 6.08, 14.6], [21.55, -13.3, 12.6], [10.41, 41.72, 13.1],
  [21.12, -38.65, 12.6], [-6.99, 42.01, 13.1], [10.93, -40.74, 12.6], [22.02, 14.54, 12.4], [22.31, 31.69, 12.4], [22.18, 24.19, 12.4],
  [-10.31, -40.38, 12.6], [-20.42, -37.94, 12.6], [-19.99, -12.6, 12.6], [-19.22, 32.4, 12.4], [-19.35, 24.9, 12.4], [-19.51, 15.25, 12.4],
];

function entrances(scene: THREE.Object3D, shell: THREE.Mesh[]) {
  const joinery = meshesOf(scene, /^ornament$/), wood = new Soup();
  take(joinery, (f) => {
    const [r, g, b] = f.col, h = f.hi - f.lo;
    if (Math.abs(f.n[1]) > 0.05 || g < r * 0.85 || g < b * 1.25 || r < 0.4 || r > 0.85) return false;
    const e = edge(f);
    if (!e) return false;
    const { at, len } = e;
    if (h > 0.8 && h < 0.95 && len > 0.8 && len < 1.15) {
      const l = 0.2, rr = len - 0.2, y0 = -h + 0.3, y1 = -0.2;
      rect(wood, at, l, rr, y0, y1, 0.008, scale(f.col, 0.45));
      rect(wood, at, l + 0.03, rr - 0.03, y0 + 0.03, y1 - 0.03, 0.014, scale(f.col, 0.85));
    } else if (h > 0.24 && h < 0.34 && len > 3 && len < 3.8) rect(wood, at, 0, len, 0.36, 0.41, 0, f.col);
    return false;
  });
  for (let i = 0; i < wood.uv.length; i += 2) { wood.uv[i] = 0.635; wood.uv[i + 1] = 0.645; }
  join(scene, wood, joinery[0]);

  const arch: Face[] = [];
  take(shell, (f) => { if (f.n[0] < -0.95 && f.c[0] < -21.8 && f.c[0] > -22 && f.lo > 3.7 && f.hi < 6.2 && f.hi > 4 && Math.abs(f.c[2] - 1.39) < 2.5 && f.col[0] > 0.99) arch.push(f); return false; });
  if (arch.length < 8) return;
  const pts = arch.flatMap((f) => f.p), zs = pts.map((p) => p[2]), z0 = Math.min(...zs), z1 = Math.max(...zs), y = Math.min(...pts.map((p) => p[1]));
  const n = arch[0].n, o = arch[0].p[0], zc = (z0 + z1) / 2, x = o[0] - ((zc - o[2]) * n[2]) / n[0];
  const at = wall(x, y, zc, n[0], n[2]), r1 = (z1 - z0) / 2, r0 = Math.min(...pts.map((p) => Math.hypot(p[2] - zc, p[1] - y)));
  const joints = new Soup(), c: V3 = [0.55, 0.55, 0.55];
  for (let i = 0; i <= 13; i++) {
    const a = (i / 13) * Math.PI, ca = Math.cos(a), sa = Math.sin(a), t = 0.014;
    const q = (r: number, k: number) => at(ca * r - sa * k, sa * r + ca * k, 0.012);
    quad(joints, [q(r0, -t), q(r1 - 0.02, -t), q(r1 - 0.02, t), q(r0, t)], c);
  }
  join(scene, joints, shell[0]);
}

const fix: HeroFix = {
  revisions: ['2026-12-29T07:00:48Z', NEWER, LATEST],
  model: onLevel(1, async (scene, at) => {
    const latest = at.revision === LATEST, newer = latest || at.revision === NEWER;
    const shell = meshesOf(scene, /^shr_sc_stone_trim/).filter((m) => newer || m.name === 'shell' || m.parent?.name === 'shell');
    if (newer) {
      const iron = new Soup();
      for (const [x, z, top] of PIPES) bar(iron, [x, 0, z], [x, top, z], 0.11, [0.1, 0.09, 0.1]);
      join(scene, iron, shell[0]);
      entrances(scene, shell);
    }
    const rock = new Soup(), ashlar = new Soup();
    const tone = (c: V3): V3 => (latest ? [c[0] * 0.96, c[1] * 0.9, c[2] * 0.81] : c);
    const toRock = lay(rock, 3.6, tone, 2), toAshlar = lay(ashlar, 2.6, tone, 3.3);
    take(shell, (f) => {
      const [x, , z] = f.c;
      if (Math.abs(f.n[1]) > 0.2 || concrete(f.col, latest ? 1.2 : 1.06) || x < -22.1 || x > 24.1 || z < -41.7 || z > 42.9) return false;
      if (x < -21 && z > -1.1 && z < 3.9 && f.hi < 0.9) return false;
      if (f.hi < 2.05 && f.hi - f.lo > 0.15) return toRock;
      if (f.lo > 1.95 && f.hi < 3.35 && f.hi - f.lo > 0.5) return toAshlar;
      const portal = (z < -40.2 && Math.abs(x - 0.3) < 6.6 && f.hi < 7.15) || (x > 23.7 && z > -2.3 && z < 3.5 && f.hi < 8.3);
      return portal && f.lo > 1.95 && f.hi - f.lo > 0.5 && toAshlar;
    });
    if (!rock.empty) put(scene, rock, await painted('nhb_rockface', paintCourses({ rows: 12, per: 5, rough: 0.85, joint: 1.3, seed: 11 }), linear(0xbdb29c), 0.9));
    if (!ashlar.empty) put(scene, ashlar, await painted('nhb_ashlar', paintCourses({ rows: 4, per: 2, rough: 0.15, joint: 1.8, seed: 12 }), linear(0xc4b9a2), 0.8));
  }),
};
export default fix;

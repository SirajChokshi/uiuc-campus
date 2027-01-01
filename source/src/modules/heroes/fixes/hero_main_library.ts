
import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { Faces, Merged, boxOf, floats, isPiece, joinable, meshesOf, reshape, withAttributes, type Baked, type Part, type V2, type V3 } from './_south.ts';

const near = (a: number, b: number) => Math.abs(a - b) < 0.03;
const tris = (g: THREE.BufferGeometry) => (g.index ?? g.attributes.position).count / 3;
const named = (scene: THREE.Object3D, mat: RegExp, piece: RegExp) => meshesOf(scene, mat).filter((m) => isPiece(m, piece) && joinable(m.geometry));
const STONE = /^shr_sc_stone_trim/, PAINT = /^shr_sc_paint__/;
const mirror = (pts: V2[], s: number): V2[] => pts.map(([x, y]) => [x * s, y]);

const VOUSSOIRS: V2[][][] = [
  [[[1.5, 3.13], [2.81, 3.13], [2.81, 3.72], [2.13, 3.72], [1.44, 3.53]]],
  [[[1.42, 3.58], [2.12, 3.78], [1.85, 4.31], [1.26, 3.94]], [[2.12, 3.78], [2.55, 3.78], [2.55, 4.31], [1.85, 4.31]]],
  [[[1.22, 3.99], [1.83, 4.37], [1.41, 4.79], [0.96, 4.27]], [[1.83, 4.37], [2.81, 4.37], [2.81, 4.79], [1.41, 4.79]]],
  [[[0.92, 4.31], [1.38, 4.86], [1.12, 5.65], [0.62, 4.48]], [[1.38, 4.86], [2.55, 4.86], [2.55, 5.65], [1.12, 5.65]]],
  [[[0.58, 4.5], [1.06, 5.65], [0.37, 5.65], [0.23, 4.59]]],
];
const TONES = [0.86, 0.95, 0.9, 1, 0.92];

function arch(g: THREE.BufferGeometry) {
  const b = boxOf(g);
  if ((tris(g) !== 77 && tris(g) !== ARCH.tris) || !near(b.max.x, 2.55) || !near(b.max.y, 5.65)) return null;
  const f = new Faces(), z0 = 0.12, z1 = 0.17;
  for (const s of [1, -1]) {
    for (let k = 0; k < 8; k++) {
      const y = k * 0.3875, out = (k % 2 ? 2.55 : 2.81) * s;
      f.box(Math.min(1.5 * s, out), y + 0.03, Math.max(1.5 * s, out), y + 0.357, z0, z1, TONES[(k + (s > 0 ? 0 : 2)) % 5], 0.7);
    }
    VOUSSOIRS.forEach((parts, k) => parts.forEach((q) => f.slab(mirror(q, s), z0, z1, TONES[(k + (s > 0 ? 1 : 3)) % 5], 0.7)));
  }
  f.slab([[-0.18, 4.6], [0.18, 4.6], [0.31, 5.65], [-0.31, 5.65]], z0, 0.24, 0.9, 0.7);
  const out = f.build(g, (a, c, d) => !(near(a[2], c[2]) && near(a[2], d[2]) && a[2] > 0.125));
  const P = out.attributes.position, C = out.attributes.color;
  for (let k = 0; k < g.attributes.position.count; k++) if (near(P.getZ(k), 0.12) && C.getX(k) > 0.95) C.setXYZ(k, 0.55, 0.55, 0.55);
  return out;
}

function arched(g: THREE.BufferGeometry) {
  const b = boxOf(g);
  if (tris(g) !== 26 || !near(b.max.x, 1.25) || !near(b.max.y, 5.1)) return null;
  const f = new Faces(), c: V3 = [0.87, 0.84, 0.75], z = -0.31, w = 0.045, top = 3.85;
  f.rect(-1.25, 0, -1.16, top, -0.28, c); f.rect(1.16, 0, 1.25, top, -0.28, c); f.rect(-1.16, 0, 1.16, 0.09, -0.28, c);
  f.arc(0, top, 1.16, 1.3, 0, Math.PI, 10, -0.28, c);
  for (const x of [-0.833, 0, 0.833]) f.bar([x, 0], [x, top], w, z, c);
  for (let k = 1; k < 9; k++) if (k % 3) f.bar([-1.25, (top * k) / 9], [1.25, (top * k) / 9], w, z + 0.003, c);
  f.arc(0, top, 0.83, 0.875, 0, Math.PI, 8, z, c);
  for (const a of [0.52, 1.05, 2.09, 2.62]) f.bar([0.52 * Math.cos(a), top + 0.52 * Math.sin(a)], [1.22 * Math.cos(a), top + 1.22 * Math.sin(a)], w, z, c);
  return f.build(g);
}

function ground(g: THREE.BufferGeometry) {
  const b = boxOf(g);
  if (tris(g) !== 10 || !near(b.max.x, 1.12) || !near(b.min.y, -1.3)) return null;
  const f = new Faces(), c: V3 = [0.91, 0.91, 0.85], dark: V3 = [0.09, 0.09, 0.1], z = -0.25, w = 0.045, top = 3.25;
  f.rect(-1.12, 0, -1.04, top, -0.23, c); f.rect(1.04, 0, 1.12, top, -0.23, c);
  f.rect(-1.04, 0, 1.04, 0.08, -0.23, c); f.rect(-1.04, top - 0.08, 1.04, top, -0.23, c);
  for (const x of [-0.747, 0, 0.747]) f.bar([x, 0], [x, top], w, z, c);
  for (let k = 1; k < 6; k++) if (k % 3) f.bar([-1.12, (top * k) / 6], [1.12, (top * k) / 6], w, z + 0.003, c);
  for (const x of [-1.06, 0.1]) {
    f.rect(x, -1.3, x + 0.96, -0.7, 0.1, dark);
    f.rect(x, -1.3, x + 0.96, -1.25, 0.11, c); f.rect(x, -0.75, x + 0.96, -0.7, 0.11, c);
    for (let k = 0; k <= 4; k++) { const u = x + 0.025 + (0.91 * k) / 4; f.bar([u, -1.25], [u, -0.75], k % 4 ? 0.035 : 0.05, 0.11, c); }
    f.bar([x + 0.05, -1], [x + 0.91, -1], 0.035, 0.113, c);
  }
  return f.build(g, (a) => a[1] > -0.5);
}

function bracket() {
  const f = new Faces(), h = 0.13;
  f.rect(-h, -0.1, h, 0, 0.56, 1);
  f.poly([[-h, -0.1, 0.56], [-h, -0.36, 0.14], [h, -0.36, 0.14], [h, -0.1, 0.56]], 0.75);
  f.poly([[h, -0.1, 0.56], [h, -0.36, 0.14], [h, 0, 0.14], [h, 0, 0.56]], 0.85);
  f.poly([[-h, -0.1, 0.56], [-h, 0, 0.56], [-h, 0, 0.14], [-h, -0.36, 0.14]], 0.85);
  return f.build();
}

function lift(g: THREE.BufferGeometry) {
  if (!near(boxOf(g).min.z, -3) || tris(g) !== 29) return null;
  const p = floats(g.attributes.position);
  for (let k = 2; k < p.length; k += 3) if (p[k] < -2.99) p[k] = -2.985;
  const out = withAttributes(g, { position: new THREE.BufferAttribute(p, 3) });
  out.boundingBox = out.boundingSphere = null;
  return out;
}


const ARCH: Baked = { mark: [5.1, 1.164, [0, 4.486, 0.12]], lo: [-2.55, 0, 0.12], hi: [2.55, 5.65, 0.16], tris: 57 };
const ARCHED: Baked = { mark: [2.5, 0.1, [0, 3.8, -0.29]], lo: [-1.25, 0, -0.305], hi: [1.25, 5.1, -0.29], tris: 26 };
const GROUND: Baked = { mark: [2.1, 0.6, [0, -1.3, 0.1]], lo: [-1.12, -1.3, -0.24], hi: [1.12, 3.25, 0.1], tris: 10 };
const BRACKET: Baked = { mark: [0.24, 0.2, [0, -0.2, 0.2]], lo: [-0.12, -0.2, 0.2], hi: [0.12, 0, 0.2], tris: 2 };
const DOORS: Baked = { mark: [2.8, 3.9, [-6.62, 0, -3]], lo: [-8.02, 0, -3], hi: [8.02, 4.6, -2.98], tris: 29 };

function baked(scene: THREE.Object3D) {
  const open = (mat: RegExp) => meshesOf(scene, mat).filter((m) => joinable(m.geometry) && !isPiece(m, /fence/)).map((m) => ({ m, g: new Merged(m.geometry) }));
  const stones = open(STONE), paints = open(PAINT), glass = open(/^window_library$/);
  for (const { g } of stones) g.replace(ARCH, arch);
  for (const { g } of paints) {
    g.replace(ARCHED, arched);
    g.replace(GROUND, ground);
    if (stones[0]) g.replace(BRACKET, bracket, stones[0].g);
  }
  for (const { g } of glass) g.replace(DOORS, lift);
  for (const { m, g } of [...stones, ...paints, ...glass]) if (g.changed) m.geometry = g.build();
}

const fix: HeroFix = {
  revisions: ['2026-12-29T07:03:21Z', '2026-12-29T11:01:11Z'],
  model(scene, at) {
    if (at.level !== 1) return;
    if (!named(scene, PAINT, /^(aw\d|gw\d|mod9)/).length) return baked(scene);
    reshape(named(scene, STONE, /^east_arch/), arch);
    reshape(named(scene, PAINT, /^aw\d/), arched);
    reshape(named(scene, PAINT, /^gw\d/), ground);
    reshape(named(scene, /^window_library$/, /^loggia/), lift);
    const stone = meshesOf(scene, STONE)[0]?.material;
    const mods: Part[] = named(scene, PAINT, /^mod9/).filter((m) => tris(m.geometry) === 2);
    if (stone && mods.length) { const g = bracket(); for (const m of mods) { m.geometry = g; m.material = stone; } }
  },
};
export default fix;

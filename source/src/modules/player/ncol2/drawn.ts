
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { HeroInfo } from '../../heroes/api.ts';
import { crossesStrip } from '../moves/rails.ts';
import type { Traversal } from '../moves/parkour.ts';

const RUN = 64;
const SOFT = /foliage|juniper|leaf|leaves|ivy|grass|hedge|shrub|decal|weather|grime|shadow|occluder/i;

interface Runs { pos: Float32Array; idx: ArrayLike<number>; box: Float32Array }
const cache = new WeakMap<THREE.BufferGeometry, Runs | null>();

function runsOf(g: THREE.BufferGeometry): Runs | null {
  let c = cache.get(g);
  if (c !== undefined) return c;
  c = null;
  const p = g.attributes.position as THREE.BufferAttribute | undefined;
  if (p?.array?.length && p.count) {
    const plain = p.array instanceof Float32Array && p.itemSize === 3 && !(p as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
    let pos = p.array as Float32Array;
    if (!plain) { pos = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); } }
    const idx: ArrayLike<number> = g.index?.array ?? Uint32Array.from({ length: p.count }, (_, i) => i);
    const n = Math.ceil(idx.length / (RUN * 3)), box = new Float32Array(n * 6);
    for (let r = 0; r < n; r++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = r * RUN * 3, e = Math.min(idx.length, i + RUN * 3); i < e; i++) {
        const k = idx[i] * 3, x = pos[k], y = pos[k + 1], z = pos[k + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      box.set([x0, y0, z0, x1, y1, z1], r * 6);
    }
    c = { pos, idx, box };
  }
  cache.set(g, c);
  return c;
}

interface Strip { x: number; z: number; dx: number; dz: number; from: number; to: number; lo: number; hi: number }

const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), one = new THREE.Matrix4(), both = new THREE.Matrix4();
let pick = new Uint32Array(3072);

function crossesIn(g: THREE.BufferGeometry, world: THREE.Matrix4, s: Strip) {
  const e = world.elements, k = Math.hypot(e[0], e[1], e[2]), ky = Math.hypot(e[4], e[5], e[6]);
  if (!(k > 1e-6) || Math.abs(e[5] - ky) > 1e-3 * ky || Math.abs(k - ky) > 1e-2 * k || Math.abs(Math.hypot(e[8], e[9], e[10]) - k) > 1e-2 * k) return false;
  inv.copy(world).invert();
  o.set(s.x, s.lo, s.z).applyMatrix4(inv); d.set(s.dx, 0, s.dz).transformDirection(inv);
  const from = s.from / k, to = s.to / k, lo = o.y, hi = o.y + (s.hi - s.lo) / k;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const b = g.boundingSphere!, mid = (from + to) / 2, mx = o.x + d.x * mid, mz = o.z + d.z * mid, r = (to - from) / 2 + 0.3 / k;
  if (Math.hypot(mx - b.center.x, (lo + hi) / 2 - b.center.y, mz - b.center.z) > b.radius + r + (hi - lo)) return false;
  const c = runsOf(g);
  if (!c) return false;
  const B = c.box, P = c.pos;
  let n = 0;
  for (let q = 0; q < B.length; q += 6) {
    if (B[q] > mx + r || B[q + 3] < mx - r || B[q + 1] > hi || B[q + 4] < lo || B[q + 2] > mz + r || B[q + 5] < mz - r) continue;
    for (let f = (q / 6) * RUN * 3, end = Math.min(c.idx.length - 2, f + RUN * 3); f < end; f += 3) {
      const a = c.idx[f], bb = c.idx[f + 1], cc = c.idx[f + 2], ya = P[a * 3 + 1], yb = P[bb * 3 + 1], yc = P[cc * 3 + 1];
      if ((ya < lo && yb < lo && yc < lo) || (ya > hi && yb > hi && yc > hi)) continue;
      if (n + 3 > pick.length) { const more = new Uint32Array(pick.length * 2); more.set(pick); pick = more; }
      pick[n++] = a; pick[n++] = bb; pick[n++] = cc;
    }
  }
  return n > 0 && crossesStrip(c.pos, pick.subarray(0, n), 3, o.x, o.z, d.x, d.z, from, to, lo, hi);
}

const local = (n: THREE.Object3D) => { if (n.matrixAutoUpdate) n.updateMatrix(); return n.matrix; };
const base = new THREE.Matrix4();

function walk(n: THREE.Object3D, world: THREE.Matrix4, s: Strip): boolean {
  if (!n.visible) return false;
  const m = n as THREE.InstancedMesh, mat = m.material as THREE.Material | undefined;
  if (m.isMesh && m.geometry && mat && !Array.isArray(mat) && mat.visible !== false && !mat.transparent && !(mat.alphaTest > 0) && !SOFT.test(m.name) && !SOFT.test(mat.name) && mat.userData?.foliage !== true) {
    if (!m.isInstancedMesh) { if (crossesIn(m.geometry, world, s)) return true; }
    else for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, one); if (crossesIn(m.geometry, both.multiplyMatrices(world, one), s)) return true; }
  }
  for (const c of n.children) if (walk(c, new THREE.Matrix4().multiplyMatrices(world, local(c)), s)) return true;
  return false;
}

export function heroAcross(root: THREE.Object3D, s: Strip) {
  base.identity();
  for (let a: THREE.Object3D | null = root; a; a = a.parent) { if (!a.visible) return false; base.premultiply(local(a)); }
  return walk(root, base, s);
}

function heroOf(ctx: Ctx, kind: string, id: string): HeroInfo | undefined {
  const H = ctx.services.heroes;
  if (!H) return undefined;
  if (kind === 'building') return H.get?.(id);
  return kind === 'landmark' ? H.list.find((h) => h.landmark === id || h.id === id) : undefined;
}

export function heroBars(ctx: Ctx, tag: { kind: string; id?: string } | undefined, m: Traversal) {
  const h = tag?.id ? heroOf(ctx, tag.kind, tag.id) : undefined;
  if (!h?.object || h.lod > 1) return false;
  return heroAcross(h.object, { x: m.from.x, z: m.from.z, dx: m.dx, dz: m.dz, from: m.near - 0.25, to: m.kind === 'mantle' ? m.near + 0.8 : m.far + 0.3, lo: m.top + 0.35, hi: m.top + 1.4 });
}

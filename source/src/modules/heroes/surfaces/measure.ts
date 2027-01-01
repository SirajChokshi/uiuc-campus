import * as THREE from 'three/webgpu';
import { untrimmed } from '../slim/texpath-mips.ts';
import { sharedEntry } from '../../../core/shared-images.ts';
import type { HeroSpec } from '../api.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function fileOf(t: THREE.Texture | null | undefined) {
  const key = t?.source ? sharedEntry(t.source)?.key : undefined;
  return typeof key === 'string' && key.includes('/') && !key.includes('#') ? key.slice(key.indexOf('|') + 1) : '';
}

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'aoMap'] as const;

export function isCampus(spec: HeroSpec, mats: Iterable<THREE.Material>) {
  if (spec.inset) return false;
  let campus = false;
  for (const m of mats) for (const k of SLOTS) {
    const f = fileOf((m as THREE.MeshStandardMaterial)[k]);
    if (!f) continue;
    if (/storefront/i.test(f)) return false;
    if (/(?:^|\/)heroes\//.test(f)) campus = true;
  }
  return campus;
}

export interface Cover {
  area: number;
  repeats: number;
  tiles: boolean;
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E = new THREE.Matrix4(), I = new THREE.Matrix4();
const MOST = 1500;

export function coverOf(meshes: readonly THREE.Mesh[], t?: THREE.Texture | null): Cover {
  const name = t?.channel ? `uv${t.channel}` : 'uv', sx = Math.abs(t?.repeat.x ?? 1), sy = Math.abs(t?.repeat.y ?? 1);
  const seen: [number, number][] = [];
  let area = 0, lo = Infinity, hi = -Infinity;
  for (const o of meshes) {
    const g = o.geometry, p = g.attributes.position as Attr | undefined, uv = g.attributes[name] as Attr | undefined, idx = g.index;
    if (!p) continue;
    const inst = o as THREE.InstancedMesh, copies = inst.isInstancedMesh ? inst.count : 1;
    E.copy(o.matrix);
    if (inst.isInstancedMesh && copies) { inst.getMatrixAt(0, I); E.multiply(I); }
    const tris = Math.floor((idx ?? p).count / 3), step = Math.max(1, Math.floor(tris / MOST)), k = step * copies;
    const at = (i: number) => (idx ? idx.getX(i) : i);
    for (let n = 0; n < tris; n += step) {
      const i = at(n * 3), j = at(n * 3 + 1), l = at(n * 3 + 2);
      A.fromBufferAttribute(p, i).applyMatrix4(E); B.fromBufferAttribute(p, j).applyMatrix4(E).sub(A); C.fromBufferAttribute(p, l).applyMatrix4(E).sub(A);
      B.cross(C);
      const twice = B.length();
      if (!(twice > 0)) continue;
      const a = (twice / 2) * k;
      area += a;
      if (!uv) continue;
      const u = uv.getX(i) * sx, v = uv.getY(i) * sy;
      const r = Math.abs((uv.getX(j) * sx - u) * (uv.getY(l) * sy - v) - (uv.getX(l) * sx - u) * (uv.getY(j) * sy - v));
      seen.push([Math.sqrt(r / twice), a]);
      if (u < lo) lo = u; if (u > hi) hi = u; if (v < lo) lo = v; if (v > hi) hi = v;
    }
  }
  seen.sort((x, y) => x[0] - y[0]);
  const all = seen.reduce((s, x) => s + x[1], 0);
  let sum = 0, repeats = 0;
  for (const [r, a] of seen) { sum += a; if (sum >= all / 2) { repeats = r; break; } }
  return { area, repeats, tiles: hi > 1.25 || lo < -0.25 };
}

export function edgeOf(t: THREE.Texture) {
  const was = untrimmed(t);
  if (was) return was;
  const im = t.image as { width?: number; height?: number } | null;
  return Math.sqrt((im?.width ?? 0) * (im?.height ?? 0));
}

export function byMaterial(root: THREE.Object3D, mats: ReadonlySet<THREE.Material>) {
  const out = new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>();
  for (const c of root.children as THREE.Mesh[]) {
    const m = c.material as THREE.MeshStandardMaterial;
    if (!c.isMesh || !mats.has(m)) continue;
    const l = out.get(m);
    if (l) l.push(c); else out.set(m, [c]);
  }
  return out;
}

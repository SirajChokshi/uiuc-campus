
import * as THREE from 'three/webgpu';
import table from './backdrops.json' with { type: 'json' };
import { islands } from '../glass.ts';

export type Swap = number[];
export interface WallRules {
  revisions: (number | string)[];
  materials: Record<string, string>;
  within?: number[][];
  tone?: number[];
}
export const WALLS = table as unknown as { walls: Record<string, Swap[]>; heroes: Record<string, WallRules[]> };

const floats = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n: number) => {
  const out = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k);
  return out;
};

export function plainBackdrops(meshes: THREE.Mesh[], id = '', level?: number, revision?: unknown) {
  let moved = 0;
  for (const set of WALLS.heroes[id] ?? []) if (set.revisions.some((v) => v === revision)) moved += swap(meshes, set, level);
  return moved;
}

const at = new THREE.Vector3();
function swap(meshes: THREE.Mesh[], set: WallRules, level?: number) {
  let moved = 0;
  for (const mesh of meshes.slice()) {
    const m = mesh.material as THREE.MeshStandardMaterial, swaps = WALLS.walls[set.materials[`${level}/${m.name}`]], t = m.map ?? m.emissiveMap;
    if (!swaps || !t || t.rotation) continue;
    const g = mesh.geometry, key = t.channel ? `uv${t.channel}` : 'uv', U = g.attributes[key];
    if (!U) continue;
    const uv = floats(U, 2), idx = g.index ? Array.from(g.index.array) : Array.from({ length: U.count }, (_, i) => i);
    const sx = t.repeat.x, sy = t.repeat.y, ox = t.offset.x, oy = t.offset.y;
    let here = 0;
    const taken: number[] = [];
    for (const s of islands(floats(g.attributes.position, 3), uv, idx)) {
      const u0 = s.uv[0] * sx + ox, v0 = s.uv[1] * sy + oy, u1 = s.uv[2] * sx + ox, v1 = s.uv[3] * sy + oy;
      const q = swaps.find((w) => u0 >= w[0] && v0 >= w[1] && u1 <= w[2] && v1 <= w[3]);
      if (!q) continue;
      if (set.within) {
        at.set((s.lo[0] + s.hi[0]) / 2, (s.lo[1] + s.hi[1]) / 2, (s.lo[2] + s.hi[2]) / 2).applyMatrix4(mesh.matrixWorld);
        if (!set.within.some((b) => at.x >= b[0] && at.y >= b[1] && at.z >= b[2] && at.x <= b[3] && at.y <= b[4] && at.z <= b[5])) continue;
      }
      here++;
      if (set.tone) for (const i of s.tris) taken.push(i);
      const du = Math.max(u1 - u0, 1e-6), dv = Math.max(v1 - v0, 1e-6);
      for (const i of s.verts) {
        const u = q[4] + ((uv[i * 2] * sx + ox - u0) / du) * (q[6] - q[4]), v = q[5] + ((uv[i * 2 + 1] * sy + oy - v0) / dv) * (q[7] - q[5]);
        uv[i * 2] = (u - ox) / sx; uv[i * 2 + 1] = (v - oy) / sy;
      }
    }
    if (!here) continue;
    const own = new THREE.BufferGeometry();
    for (const k in g.attributes) own.setAttribute(k, g.attributes[k]);
    own.setAttribute(key, new THREE.BufferAttribute(uv, 2));
    own.setIndex(g.index); own.groups = g.groups; own.userData = g.userData; own.name = g.name;
    own.setDrawRange(g.drawRange.start, g.drawRange.count);
    mesh.geometry = own;
    if (set.tone) tone(meshes, mesh, m, own, idx, taken, set.tone);
    moved += here;
  }
  return moved;
}

function tone(meshes: THREE.Mesh[], mesh: THREE.Mesh, m: THREE.MeshStandardMaterial, g: THREE.BufferGeometry, idx: number[], taken: number[], [c, e]: number[]) {
  const dim = m.clone();
  dim.color.multiplyScalar(c); dim.emissive.multiplyScalar(e);
  if (taken.length === idx.length) { mesh.material = dim; return; }
  const out = new Set(taken), rest = [];
  for (let i = 0; i < idx.length; i += 3) if (!out.has(idx[i])) rest.push(idx[i], idx[i + 1], idx[i + 2]);
  const part = new THREE.BufferGeometry();
  for (const k in g.attributes) part.setAttribute(k, g.attributes[k]);
  part.setIndex(taken); g.setIndex(rest); g.groups = [];
  const piece = new THREE.Mesh(part, dim);
  piece.name = mesh.name; piece.userData = mesh.userData; piece.castShadow = mesh.castShadow; piece.receiveShadow = mesh.receiveShadow;
  piece.position.copy(mesh.position); piece.quaternion.copy(mesh.quaternion); piece.scale.copy(mesh.scale);
  piece.matrix.copy(mesh.matrix); piece.matrixAutoUpdate = mesh.matrixAutoUpdate; piece.matrixWorld.copy(mesh.matrixWorld);
  mesh.parent?.add(piece);
  meshes.push(piece);
}

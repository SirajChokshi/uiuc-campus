
import * as THREE from 'three/webgpu';
import { hasValues } from '../../../core/slim/geometry.ts';
import type { Steps } from '../hero-pace.ts';
import type { Plan } from './walkin-exit-shell-plan.ts';
import type { Axes } from './walkin-portal-scan.ts';

type Any = any;

export interface Caster { mesh: THREE.Mesh; M: THREE.Matrix4; idx?: ArrayLike<number>; push?: number; both?: boolean }

export interface Shade { pos: Float32Array; idx: Uint32Array; push: number; both: boolean }

const BATCH = 3000;
const MOST = 150e3;

const mats: THREE.MeshBasicNodeMaterial[] = [];

export function plain(m: THREE.Mesh) {
  const s = m.material as Any, g = m.geometry as Any;
  return !!s && !Array.isArray(s) && !s.transparent && (!(s.alphaTest > 0) || !!g.attributes.srf) && !s.alphaHash && !s.alphaToCoverage && !s.leaf && !s.maskNode && !s.maskShadowNode && !g.morphAttributes?.position && hasValues(g.attributes.position);
}

export function* shadeOf(casters: readonly Caster[], f: Axes, from: number, plan: Plan): Steps<Shade | null> {
  let pos = new Float32Array(3 * 4096), idx = new Uint32Array(3 * 4096), nv = 0, ni = 0, work = 0, push = 0;
  const all = casters.length > 0 && casters.every((c) => c.both || (c.mesh.material as THREE.Material).side === THREE.DoubleSide);
  const t = new Float64Array(9), I = new THREE.Matrix4(), W = new THREE.Matrix4(), B = new THREE.Box3();
  const reach = (b: THREE.Box3) => Math.max(...[[b.min.x, b.min.z], [b.max.x, b.min.z], [b.min.x, b.max.z], [b.max.x, b.max.z]].map(([x, z]) => (x - f.x) * f.nx + (z - f.z) * f.nz));
  for (const c of casters) {
    const g = c.mesh.geometry, P = g.attributes.position as THREE.BufferAttribute & { data?: THREE.InterleavedBuffer; offset?: number };
    if (!P || !hasValues(P as Any) || (!c.idx && g.index && !hasValues(g.index as Any))) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    const im = c.mesh as THREE.InstancedMesh, src = c.idx ?? g.index?.array ?? null, n = src ? src.length : P.count;
    const arr = P.array, fast = arr instanceof Float32Array && !P.normalized, st = P.data ? P.data.stride : P.itemSize, off = P.data ? P.offset! : 0;
    const side = (c.mesh.material as THREE.Material).side, both = !all && (c.both || side === THREE.DoubleSide);
    push = Math.max(push, c.push ?? 0);
    const copies = im.isInstancedMesh ? im.count : 1;
    for (let k = 0; k < copies; k++) {
      if (im.isInstancedMesh) { im.getMatrixAt(k, I); W.multiplyMatrices(c.M, I); } else W.copy(c.M);
      if (reach(B.copy(g.boundingBox!).applyMatrix4(W)) < from) continue;
      const e = W.elements.slice(), flip = (W.determinant() < 0) !== (side === THREE.BackSide);
      const map = new Int32Array(P.count).fill(-1);
      for (let i = 0; i + 2 < n; i += 3) {
        if (++work > BATCH) { work = 0; yield; }
        const v0 = src ? src[i] : i, v1 = src ? src[i + 1] : i + 1, v2 = src ? src[i + 2] : i + 2;
        if (v0 === v1 || v1 === v2) continue;
        for (let q = 0; q < 3; q++) {
          const v = q === 0 ? v0 : q === 1 ? v1 : v2, o = v * st + off;
          const x = fast ? arr[o] : P.getX(v), y = fast ? arr[o + 1] : P.getY(v), z = fast ? arr[o + 2] : P.getZ(v);
          t[q * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; t[q * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t[q * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        const cx = (t[0] + t[3] + t[6]) / 3, cy = (t[1] + t[4] + t[7]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
        if ((cx - f.x) * f.nx + (cz - f.z) * f.nz < from || plan.holds(cx, cy, cz)) continue;
        let inside = false;
        for (let q = 0; q < 9 && !inside; q += 3) inside = plan.deep(t[q], t[q + 1], t[q + 2], 0.4);
        if (inside || ni >= MOST * 3) continue;
        if (ni + 6 > idx.length) { const m = new Uint32Array(idx.length * 2); m.set(idx); idx = m; }
        if ((nv + 3) * 3 > pos.length) { const m = new Float32Array(pos.length * 2); m.set(pos); pos = m; }
        const o = ni;
        for (let q = 0; q < 3; q++) {
          const v = q === 0 ? v0 : q === 1 ? v1 : v2;
          let j = map[v];
          if (j < 0) { map[v] = j = nv++; pos[j * 3] = t[q * 3]; pos[j * 3 + 1] = t[q * 3 + 1]; pos[j * 3 + 2] = t[q * 3 + 2]; }
          idx[o + (flip && q ? 3 - q : q)] = j;
        }
        ni += 3;
        if (both) { idx[ni++] = idx[o]; idx[ni++] = idx[o + 2]; idx[ni++] = idx[o + 1]; }
      }
    }
  }
  return ni ? { pos: pos.slice(0, nv * 3), idx: idx.slice(0, ni), push, both: all } : null;
}

export function shadeMesh(s: Shade): THREE.Mesh {
  const mat = (mats[+s.both] ??= new THREE.MeshBasicNodeMaterial({ side: s.both ? THREE.DoubleSide : THREE.FrontSide }));
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
  g.setIndex(new THREE.BufferAttribute(s.idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.instanceCount = 0;
  const m = new THREE.Mesh(g, mat);
  m.name = 'env.exitShade'; m.castShadow = true; m.receiveShadow = false; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;
  m.raycast = () => {};
  m.onBeforeShadow = () => { g.instanceCount = 1; };
  if (s.push) m.onBeforeRender = (_r, _s, light) => { const e = light.matrixWorld.elements; m.matrixWorld.makeTranslation(-e[8] * s.push, -e[9] * s.push, -e[10] * s.push); };
  m.onAfterShadow = () => { g.instanceCount = 0; };
  return m;
}

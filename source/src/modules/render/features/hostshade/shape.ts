import * as THREE from 'three/webgpu';
import type { Building } from '../../../../core/data.ts';
import { boundsOf } from '../../../../core/geo.ts';
import { isCoded } from '../../../../core/slim/geometry.ts';
import type { Ctx } from '../../../../core/types.ts';
import type {} from '../../../buildings/api.ts';
import type {} from '../../../heroes/api.ts';
import type {} from '../../../landmarks/api.ts';
import type { Columns } from './volume.ts';

export interface Shape { pos: Float32Array; idx: Uint32Array }
export interface Hidden { buildings: Building[]; groups: THREE.Object3D[]; plain: string[] }

const AROUND = 150;

export function hiddenAround(ctx: Ctx, b: Building): Hidden {
  const S = ctx.services, B = boundsOf(b.polygon[0]);
  const out: Hidden = { buildings: [], groups: [], plain: [] }, groups = new Set<THREE.Object3D>();
  const near = new Set([b, ...ctx.geo.buildingsNear((B.minX + B.maxX) / 2, (B.minZ + B.maxZ) / 2, AROUND + Math.hypot(B.maxX - B.minX, B.maxZ - B.minZ) / 2)]);
  const marks = ctx.scene.children.find((o) => o.name === 'landmarks');
  for (const q of near) {
    const l = S.landmarks?.get(q.id);
    if (!S.buildings?.isHidden?.(q.id) && !l?.hidden) continue;
    out.buildings.push(q);
    const g = S.heroes?.get(q.id)?.object?.parent ?? (l?.hidden ? marks?.children.find((o) => o.name === `landmark:${l.key}`) : undefined);
    if (g) groups.add(g); else if (!l) out.plain.push(q.id);
  }
  const ids = new Set(out.buildings.map((q) => q.id));
  for (const h of S.heroes?.list ?? []) if (h.spec.inset && ids.has(h.spec.inset.building) && h.object?.parent) groups.add(h.object.parent);
  out.groups = [...groups].filter((g) => !g.visible);
  return out;
}

export function castersOf(groups: THREE.Object3D[]) {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    const m = o as THREE.Mesh, s = m.material as THREE.MeshStandardMaterial & { leaf?: unknown };
    if (m.isMesh && m.castShadow && s && !Array.isArray(s) && !s.transparent && !(s.alphaTest > 0) && !s.alphaToCoverage && !s.leaf && (isCoded(m.geometry.attributes.position) || m.geometry.attributes.position?.array)) out.push(m);
    for (const c of o.children) if (c.visible) walk(c);
  };
  groups.forEach(walk);
  return out;
}

const M = new THREE.Matrix4(), I = new THREE.Matrix4(), L = new THREE.Matrix4();

function placed(o: THREE.Object3D | null, out: THREE.Matrix4): THREE.Matrix4 {
  if (!o) return out.identity();
  placed(o.parent, out);
  return out.multiply(o.matrixAutoUpdate ? L.compose(o.position, o.quaternion, o.scale) : o.matrix);
}
const AT = new THREE.Matrix4();

export function gather(meshes: THREE.Mesh[], shapes: Shape[]): Shape {
  const parts: { P: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; idx: ArrayLike<number> | null; from: number; to: number; e: number[] }[] = [];
  let nv = 0, ni = 0;
  const add = (P: (typeof parts)[0]['P'], idx: ArrayLike<number> | null, from: number, to: number, e: number[]) => {
    to = from + Math.floor((to - from) / 3) * 3;
    if (to <= from) return;
    parts.push({ P, idx, from, to, e }); nv += P.count; ni += to - from;
  };
  for (const m of meshes) {
    const g = m.geometry, idx = g.index?.array ?? null, all = idx ? idx.length : g.attributes.position.count;
    placed(m, AT);
    const from = g.drawRange.start, to = Math.min(all, from + g.drawRange.count);
    const im = m as THREE.InstancedMesh;
    if (im.isInstancedMesh) for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, I); add(g.attributes.position, idx, from, to, M.multiplyMatrices(AT, I).toArray()); }
    else add(g.attributes.position, idx, from, to, AT.toArray());
  }
  for (const s of shapes) add(new THREE.BufferAttribute(s.pos, 3), s.idx, 0, s.idx.length, M.identity().toArray());
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let v = 0, t = 0;
  for (const { P, idx: src, from, to, e } of parts) {
    for (let i = 0, o = v * 3; i < P.count; i++, o += 3) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    for (let i = from; i < to; i++) idx[t++] = v + (src ? src[i] : i);
    v += P.count;
  }
  return { pos, idx };
}

export function litOf(root: THREE.Object3D) {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.receiveShadow && m.geometry.attributes.position?.array) out.push(m); });
  return out;
}

const ONE = new THREE.Matrix4();

export function markLit(m: THREE.Mesh, C: Columns) {
  const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute, I = g.index?.array, n = (I ? I.length : P.count) - 2;
  if (g.index && !I) return;
  placed(m, AT);
  const k = 1 / C.cell, im = m as THREE.InstancedMesh;
  if (im.isInstancedMesh) {
    if (!g.boundingBox) g.computeBoundingBox();
    const B = new THREE.Box3();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, ONE);
      B.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(AT, ONE));
      C.block((B.min.x - C.x0) * k, (B.min.z - C.z0) * k, (B.max.x - C.x0) * k, (B.max.z - C.z0) * k, B.min.y - 0.3, B.max.y + 0.3);
    }
    return;
  }
  const e = AT.elements, raw = P.array instanceof Float32Array && P.itemSize === 3 && P.isBufferAttribute ? P.array : null;
  const W = new Float32Array(P.count * 3), K = new Int32Array(P.count), { nx, nz, lo: L, hi: H } = C;
  const ex = (e[12] - C.x0) * k, ez = (e[14] - C.z0) * k;
  for (let i = 0, o = 0; i < P.count; i++, o += 3) {
    const x = raw ? raw[o] : P.getX(i), y = raw ? raw[o + 1] : P.getY(i), z = raw ? raw[o + 2] : P.getZ(i);
    const u = (W[o] = (e[0] * x + e[4] * y + e[8] * z) * k + ex), v = (W[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]), w = (W[o + 2] = (e[2] * x + e[6] * y + e[10] * z) * k + ez);
    K[i] = u >= 1 && w >= 1 && u < nx - 1 && w < nz - 1 ? (w | 0) * nx + (u | 0) : -1;
    if (K[i] >= 0 && v === v) C.mark(K[i], v - 0.3, v + 0.3);
  }
  for (let t = 0; t < n; t += 3) {
    const a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2, ka = K[a], kb = K[b], kc = K[c];
    if (ka === kb && ka === kc && ka >= 0) continue;
    const A = a * 3, B = b * 3, D = c * 3;
    if (ka >= 0 && kb >= 0 && kc >= 0) {
      const dx = (ka % nx) - (kb % nx), dy = (ka % nx) - (kc % nx);
      if (dx <= 1 && dx >= -1 && dy <= 1 && dy >= -1 && Math.abs(ka - kb) <= nx + 1 && Math.abs(ka - kc) <= nx + 1) {
        const ya = W[A + 1], yb = W[B + 1], yc = W[D + 1];
        const lo = (ya < yb ? (ya < yc ? ya : yc) : yb < yc ? yb : yc) - 0.3, hi = (ya > yb ? (ya > yc ? ya : yc) : yb > yc ? yb : yc) + 0.3;
        if (lo < L[ka] || hi > H[ka]) C.mark(ka, lo, hi);
        if (lo < L[kb] || hi > H[kb]) C.mark(kb, lo, hi);
        if (lo < L[kc] || hi > H[kc]) C.mark(kc, lo, hi);
        continue;
      }
    }
    C.cover(W, A, B, D);
  }
}

import * as THREE from 'three/webgpu';
import { GLOW, SOLID, type Soup } from './bake.ts';

export interface Piece { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; role: string; indoor: boolean; shell: boolean; leaf: boolean }
export interface Ball { x: number; y: number; z: number; r: number }

const EMITS = new Set(['lamp', 'window', 'glow', 'screen', 'view']);
const PLANTS = /leaf|leaves|foliage|ivy|hedge|shrub|bush|grass|yew|fern|flower|plant/i;

export function kindOf(p: Piece): number {
  const m = p.mat;
  if (p.leaf || (p.indoor && !p.shell) || p.role === 'glass' || m.transparent) return -1;
  if (EMITS.has(p.role)) return GLOW;
  if (m.alphaTest > 0 || m.alphaMap || PLANTS.test(m.name ?? '')) return -1;
  return /decal/i.test(m.name ?? '') ? -1 : SOLID;
}

export function* gather(pieces: { g: THREE.BufferGeometry; M: THREE.Matrix4; kind: number }[], balls: Ball[], o: THREE.Vector3): Generator<void, Soup> {
  let cap = 1 << 14, tri = new Float32Array(cap * 9), kind = new Uint8Array(cap), count = 0;
  const box = new THREE.Box3(), v = new THREE.Vector3(), sph = new THREE.Sphere();
  let P = new Float32Array(0), work = 0;
  for (const { g, M, kind: k } of pieces) {
    const A = g.attributes.position, I = g.index?.array;
    if (!A?.array?.length) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox!).applyMatrix4(M);
    const near = balls.filter((b) => box.intersectsSphere(sph.set(v.set(b.x, b.y, b.z), b.r)));
    if (!near.length) continue;
    const B = near.map((b) => [b.x - o.x, b.y - o.y, b.z - o.z, b.r]);
    if (P.length < A.count * 3) P = new Float32Array(A.count * 3);
    const e = M.elements, ox = e[12] - o.x, oy = e[13] - o.y, oz = e[14] - o.z;
    for (let i = 0; i < A.count; i++) {
      const x = A.getX(i), y = A.getY(i), z = A.getZ(i);
      P[i * 3] = e[0] * x + e[4] * y + e[8] * z + ox; P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + oy; P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + oz;
      if (++work > 6000) { work = 0; yield; }
    }
    const n = I ? I.length : A.count;
    for (let t = 0; t + 2 < n; t += 3) {
      if (++work > 6000) { work = 0; yield; }
      const a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
      const x0 = Math.min(P[a], P[b], P[c]), x1 = Math.max(P[a], P[b], P[c]), y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]), y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]), z0 = Math.min(P[a + 2], P[b + 2], P[c + 2]), z1 = Math.max(P[a + 2], P[b + 2], P[c + 2]);
      let hit = false;
      for (let q = 0; q < B.length && !hit; q++) { const s = B[q], r = s[3]; hit = x1 > s[0] - r && x0 < s[0] + r && y1 > s[1] - r && y0 < s[1] + r && z1 > s[2] - r && z0 < s[2] + r; }
      if (!hit) continue;
      if (count === cap) { cap *= 2; const t2 = new Float32Array(cap * 9), k2 = new Uint8Array(cap); t2.set(tri); k2.set(kind); tri = t2; kind = k2; }
      const w = count * 9;
      for (let j = 0; j < 3; j++) { tri[w + j] = P[a + j]; tri[w + 3 + j] = P[b + j]; tri[w + 6 + j] = P[c + j]; }
      kind[count++] = k;
    }
  }
  return { tri: tri.slice(0, count * 9), kind: kind.slice(0, count), count };
}

export function piecesOf(parts: Piece[], toWorld: THREE.Matrix4) {
  const out: { g: THREE.BufferGeometry; M: THREE.Matrix4; kind: number }[] = [];
  for (const p of parts) {
    const kind = kindOf(p);
    if (kind < 0 || !p.mesh.geometry) continue;
    const M = new THREE.Matrix4().multiplyMatrices(toWorld, p.mesh.matrixWorld), im = p.mesh as THREE.InstancedMesh;
    if (!im.isInstancedMesh) { out.push({ g: p.mesh.geometry, M, kind }); continue; }
    for (let i = 0; i < im.count; i++) { const I = new THREE.Matrix4(); im.getMatrixAt(i, I); out.push({ g: p.mesh.geometry, M: I.premultiply(M), kind }); }
  }
  return out;
}


import * as THREE from 'three/webgpu';
import { isCut } from '../../../core/inset-mesh.ts';
import { writeFloats } from '../bake.ts';
import { isFoliage, leafy } from '../foliage.ts';
import { litKind } from '../windows.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export const NAME = 'foliage_standin';
const LEAST = 20;
const UPRIGHT = 0.4;
const TOP = 6;

export const isGrowth = (r: number, g: number, b: number) => g > 0.005 && g < 0.2 && g > r * 1.15 && g > b * 2 && r >= b;

const floats = (a: Attr, size: number) => { const out = new Float32Array(a.count * size); writeFloats(a, size, out, 0); return out; };

function host(m: THREE.MeshStandardMaterial) {
  if (!m?.isMeshStandardMaterial || (m as unknown as THREE.NodeMaterial).isNodeMaterial || (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return false;
  if (!m.vertexColors || m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.alphaHash || m.alphaMap || m.emissiveMap) return false;
  if (m.emissive.r + m.emissive.g + m.emissive.b > 0 || litKind(m.name ?? '') || m.userData?.foliage === false) return false;
  return m.metalness < 0.5 || !!m.metalnessMap;
}

export function hedgesIn(g: THREE.BufferGeometry, at: THREE.Matrix4) {
  const P = g.attributes.position as Attr, C = g.attributes.color as Attr | undefined;
  if (!P || !C || !g.attributes.normal || g.drawRange.start !== 0 || g.drawRange.count < (g.index ?? P).count || Object.keys(g.morphAttributes).length || isCut(g)) return null;
  const col = floats(C, 3), green = new Uint8Array(C.count);
  let any = false;
  for (let i = 0; i < C.count; i++) if (isGrowth(col[i * 3], col[i * 3 + 1], col[i * 3 + 2])) { green[i] = 1; any = true; }
  if (!any) return null;
  const pos = floats(P, 3), idx = g.index?.array, n = Math.floor((idx ? idx.length : P.count) / 3) * 3;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
  const hedge: number[] = [], rest: number[] = [];
  let area = 0, upright = 0;
  for (let t = 0; t < n; t += 3) {
    const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
    if (!(green[a] && green[b] && green[c])) { rest.push(a, b, c); continue; }
    A.fromArray(pos, a * 3).applyMatrix4(at); B.fromArray(pos, b * 3).applyMatrix4(at); D.fromArray(pos, c * 3).applyMatrix4(at);
    if (Math.max(A.y, B.y, D.y) > TOP) { rest.push(a, b, c); continue; }
    B.sub(A).cross(D.sub(A));
    const twice = B.length();
    area += twice / 2;
    if (Math.abs(B.y) < 0.7 * twice) upright += twice / 2;
    hedge.push(a, b, c);
  }
  return area >= LEAST && upright >= UPRIGHT * area ? { hedge, rest, pos, col } : null;
}

function piece(g: THREE.BufferGeometry, list: number[], pos: Float32Array, col: Float32Array, uv: string | null) {
  const map = new Int32Array(pos.length / 3).fill(-1), used: number[] = [];
  const idx = Uint32Array.from(list, (i) => { if (map[i] < 0) { map[i] = used.length; used.push(i); } return map[i]; });
  const out = new THREE.BufferGeometry();
  const take = (name: string, from: Float32Array, size: number) => {
    const to = new Float32Array(used.length * size);
    used.forEach((i, k) => { for (let c = 0; c < size; c++) to[k * size + c] = from[i * size + c]; });
    out.setAttribute(name, new THREE.BufferAttribute(to, size));
  };
  take('position', pos, 3); take('normal', floats(g.attributes.normal as Attr, 3), 3); take('color', col, 3);
  if (uv) take(uv, floats(g.attributes[uv] as Attr, 2), 2);
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

export function plantHedges(root: THREE.Object3D, level: number | undefined, mats: Set<THREE.Material>, own: THREE.Material[], made: Set<THREE.BufferGeometry>, casters: THREE.Mesh[], outdoors: THREE.Mesh[] = []) {
  if (level !== 1) return 0;
  const parts = [...root.children] as THREE.Mesh[];
  if (parts.some((o) => { const m = o.material as THREE.Material; return m && isFoliage(m.name ?? '', m.userData); })) return 0;
  let added = 0;
  for (const o of parts) {
    const src = o.material as THREE.MeshStandardMaterial;
    if (!o.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || !mats.has(src) || !host(src)) continue;
    const uv = src.map ? (src.map.channel ? `uv${src.map.channel}` : 'uv') : null;
    if (uv && !o.geometry.attributes[uv]) continue;
    const cut = hedgesIn(o.geometry, o.matrix);
    if (!cut) continue;
    const g = piece(o.geometry, cut.hedge, cut.pos, cut.col, uv);
    const plain = new THREE.MeshStandardMaterial({ name: NAME, color: src.color, map: src.map, vertexColors: true, roughness: 0.9, metalness: 0 });
    plain.userData = { foliage: true, keep_backface_normal: true };
    const m = leafy(plain, g);
    m.side = src.side; m.shadowSide = src.shadowSide;
    made.add(g); own.push(m); mats.add(m);
    if (!cut.rest.length) { o.geometry = g; o.material = m; o.name = NAME; continue; }
    o.geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(cut.rest), 1));
    const mesh = new THREE.Mesh(g, m);
    mesh.name = NAME;
    mesh.position.copy(o.position); mesh.quaternion.copy(o.quaternion); mesh.scale.copy(o.scale);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.receiveShadow = o.receiveShadow; mesh.castShadow = false;
    if (casters.includes(o)) casters.push(mesh);
    if (outdoors.includes(o)) outdoors.push(mesh);
    root.add(mesh); added++;
  }
  return added;
}

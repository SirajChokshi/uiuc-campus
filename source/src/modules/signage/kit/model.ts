import * as THREE from 'three/webgpu';
import { attribute, float, materialColor, materialEmissive, max, min, positionGeometry, positionLocal, select, vec3 } from 'three/tsl';
import type { Box, Face } from '../fixtures.ts';
import type { Margins, Slide } from './spec.ts';

type N = any;

const KEEP: Record<string, number> = { position: 3, normal: 3, uv: 2, uv1: 2, color: 4 };

export function marker(o: THREE.Object3D): 'face' | 'collider' | undefined {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) {
    const s = n.name.toLowerCase();
    if (s.startsWith('sign_face')) return 'face';
    if (/^collider(?![a-z])|^ucx_/.test(s)) return 'collider';
  }
}

export function roleNode(o: THREE.Object3D): string | undefined {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) { const s = n.name.toLowerCase(); if (/^(tint|emissive)([_.0-9]|$)/.test(s)) return s; }
}

export const isGlazed = (name: string) => /^(emissive_(daylit_)?)?glazed([_.]|$)/i.test(name);

export function roleMaterial(src: THREE.MeshStandardMaterial, name: string): THREE.Material {
  if (isGlazed(src.name ?? '') && !isGlazed(name)) name = name.replace(/^emissive(_daylit)?(?=[_.]|$)/, '$&_glazed');
  if (!name.startsWith('emissive')) { const c = src.clone(); c.name = name; return c; }
  const c = nodeCopy(src) as THREE.MeshStandardNodeMaterial;
  c.name = name; c.emissive = new THREE.Color(0xffffff); c.emissiveIntensity = 1.2; c.emissiveMap = null;
  const own: N = (materialColor as N).rgb;
  c.emissiveNode = (src.vertexColors ? own.mul(attribute('color', 'vec3')) : own).mul(materialEmissive);
  return c;
}

export function copies(m: THREE.Mesh, at: THREE.Matrix4): THREE.Matrix4[] {
  const im = m as THREE.InstancedMesh;
  if (!im.isInstancedMesh) return [at];
  return Array.from({ length: Math.min(im.count, 256) }, (_, i) => { const k = new THREE.Matrix4(); im.getMatrixAt(i, k); return k.premultiply(at); });
}

export function boxAround(m: THREE.Mesh, at: THREE.Matrix4): Box {
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox!.clone().applyMatrix4(at);
  return { c: b.getCenter(new THREE.Vector3()).toArray() as Box['c'], s: b.getSize(new THREE.Vector3()).toArray() as Box['s'] };
}

export function faceOf(m: THREE.Mesh, at: THREE.Matrix4, body?: THREE.Box3): Face | undefined {
  const g = m.geometry, P = g.attributes.position, idx = g.index;
  if ((idx?.count ?? P.count) < 3) return;
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(P, idx ? idx.getX(i) : i).applyMatrix4(at);
  const n = new THREE.Vector3(), tris = (idx?.count ?? P.count) / 3;
  for (let t = 0; t < Math.min(tris, 256); t++) { const a = v(t * 3), q = v(t * 3 + 1).sub(a).cross(v(t * 3 + 2).sub(a)); if (q.lengthSq() > n.lengthSq() * 1.01) n.copy(q); }
  if (n.lengthSq() < 1e-10) return;
  n.normalize();
  if (tris > 4 && body && !body.isEmpty()) {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const away = m.geometry.boundingBox!.clone().applyMatrix4(at).getCenter(new THREE.Vector3()).sub(body.getCenter(new THREE.Vector3())).dot(n);
    if (Math.abs(away) > 0.005 ? away < 0 : n.z > 0.5) n.negate();
  }
  const flat = Math.hypot(n.x, n.z);
  if (flat < 0.2) return;
  const yaw = Math.atan2(-n.x, -n.z), tilt = Math.atan2(n.y, flat);
  const R = new THREE.Vector3(0, 1, 0).cross(n).normalize(), U = n.clone().cross(R);
  const box = new THREE.Box3(), q = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i).applyMatrix4(at); box.expandByPoint(new THREE.Vector3(q.dot(R), q.dot(U), q.dot(n))); }
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  if (s.x < 0.05 || s.y < 0.05) return;
  const center = R.multiplyScalar(c.x).addScaledVector(U, c.y).addScaledVector(n, box.max.z).toArray() as Face['center'];
  return { center, size: [s.x, s.y], yaw, tilt: THREE.MathUtils.clamp(tilt, -1.2, 1.2), round: /round/.test(m.name), ...(/(bare|letters)/.test(m.name) && { bare: true }) };
}

export function bake(m: THREE.Mesh, at: THREE.Matrix4): THREE.BufferGeometry {
  const src = m.geometry, g = new THREE.BufferGeometry();
  for (const [k, most] of Object.entries(KEEP)) {
    const a = src.attributes[k];
    if (!a) continue;
    const n = Math.min(k === 'color' ? 3 : most, a.itemSize);
    let out: Float32Array;
    if (a.array instanceof Float32Array && !a.normalized && (a as THREE.BufferAttribute).isBufferAttribute && a.itemSize === n) out = a.array.slice(0, a.count * n);
    else { out = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let j = 0; j < n; j++) out[i * n + j] = a.getComponent(i, j); }
    g.setAttribute(k, new THREE.BufferAttribute(out, n));
  }
  const count = src.attributes.position.count;
  const ix = src.index ? Array.from(src.index.array as ArrayLike<number>, Number) : Array.from({ length: count }, (_, i) => i);
  if (at.determinant() < 0) for (let i = 0; i + 2 < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  g.setIndex(ix);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g.applyMatrix4(at);
}

export function interleave(g: THREE.BufferGeometry) {
  const list = Object.entries(g.attributes) as [string, THREE.BufferAttribute][], stride = list.reduce((t, [, a]) => t + a.itemSize, 0), count = g.attributes.position.count;
  const data = new Float32Array(stride * count), buf = new THREE.InterleavedBuffer(data, stride);
  let off = 0;
  for (const [k, a] of list) {
    for (let i = 0; i < count; i++) for (let j = 0; j < a.itemSize; j++) data[i * stride + off + j] = a.array[i * a.itemSize + j];
    g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, a.itemSize, off));
    off += a.itemSize;
  }
  return g;
}

export function settle(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const p = m as THREE.MeshPhysicalMaterial;
  if (!(p.transmission > 0)) return m;
  const out = new THREE.MeshStandardMaterial({ name: m.name, color: m.color, map: m.map, roughness: Math.min(m.roughness, 0.15), metalness: 0, transparent: true, opacity: 1 - p.transmission * 0.75, depthWrite: false, side: m.side });
  return out;
}

export const SLICE = 12;
export function sliceData(a: Float32Array, i: number, k: Margins, s: number[], yaw: number, slide?: Slide) {
  a.set([s[0], s[1], Math.cos(yaw), Math.sin(yaw), k.w, k.h, k.border![0], k.border![1], k.border![2], ...(slide ?? [(k.h * s[1]) / 2, (k.h * s[1]) / 2, 0])], i * SLICE);
}
export function sliceGeometry(g: THREE.BufferGeometry, count: number) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  out.setIndex(g.index); out.boundingBox = g.boundingBox; out.boundingSphere = g.boundingSphere;
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(count * SLICE), SLICE);
  ['kitA', 'kitB', 'kitC'].forEach((k, i) => out.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
  return { out, buf };
}

let sliceNode: N;
function sliced(): N {
  if (sliceNode) return sliceNode;
  const A: N = attribute('kitA', 'vec4'), B: N = attribute('kitB', 'vec4'), C: N = attribute('kitC', 'vec4'), p: N = positionGeometry;
  const one = (q: N, len: N, k: N, a: N, b: N): N => {
    const s = len.mul(k), ab = a.add(b), m = min(float(1), s.mul(0.9).div(max(ab, 1e-4)));
    const mid = s.sub(ab.mul(m)).div(max(len.sub(ab), 1e-4));
    return select(q.lessThan(a), q.mul(m), select(q.greaterThan(len.sub(b)), s.sub(len.sub(q).mul(m)), a.mul(m).add(q.sub(a).mul(mid)))) as N;
  };
  const dx = one(p.x.add(B.x.mul(0.5)), B.x, A.x, B.z, B.z).sub(p.x.add(B.x.mul(0.5)).mul(A.x));
  const y = one(p.y, B.y, A.y, B.w, C.x), s = B.y.mul(A.y), ab = B.w.add(C.x), m = min(float(1), s.mul(0.9).div(max(ab, 1e-4))), lo = B.w.mul(m), hi = s.sub(C.x.mul(m));
  const a0 = C.y.sub(C.w), b0 = C.y.add(C.w), a1 = C.z.sub(C.w), b1 = C.z.add(C.w);
  const under = lo.add(y.sub(lo).mul(a1.sub(lo)).div(max(a0.sub(lo), 1e-3))), over = hi.sub(hi.sub(y).mul(hi.sub(b1)).div(max(hi.sub(b0), 1e-3)));
  const moved = select(lo.greaterThanEqual(y), y, select(y.greaterThanEqual(hi), y, select(y.lessThan(a0), under, select(y.greaterThan(b0), over, y.add(C.z.sub(C.y))))));
  const dy = (moved as N).sub(p.y.mul(A.y));
  return (sliceNode = (positionLocal as N).add(vec3(dx.mul(A.z), dy, dx.mul(A.w).negate())));
}

export function slicedMaterial(m: THREE.Material): THREE.Material {
  const out = nodeCopy(m);
  out.positionNode = sliced();
  return out;
}

function nodeCopy(m: THREE.Material): THREE.NodeMaterial {
  if ((m as THREE.NodeMaterial).isNodeMaterial) return (m as THREE.NodeMaterial).clone();
  const Ctor = (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial ? THREE.MeshPhysicalNodeMaterial : (m as THREE.MeshBasicMaterial).isMeshBasicMaterial ? THREE.MeshBasicNodeMaterial : THREE.MeshStandardNodeMaterial;
  const out = new Ctor();
  for (const k in m) if (k !== 'uuid' && k !== 'id') (out as N)[k] = (m as N)[k];
  return out;
}

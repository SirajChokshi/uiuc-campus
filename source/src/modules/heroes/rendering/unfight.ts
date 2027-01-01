
import * as THREE from 'three/webgpu';
import { isCut } from '../../../core/inset-mesh.ts';
import { grow, type Clipped } from '../../../core/insets.ts';
import { place } from '../bake.ts';
import { awakeTimeout } from '../../../core/awake.ts';
import { Health } from '../blur/patience.ts';
import { isFoliage } from '../foliage.ts';
import { order, Role, roleOf, separate, type Layer, type Shift } from './layers.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Done = (s: Shift[] | null) => void;

const health = new Health();
let worker: Worker | null = null, serial = 0, idle: ReturnType<typeof setTimeout> | undefined;
const jobs = new Map<number, Done>();
const settled = new WeakSet<THREE.BufferGeometry>();

function stop() {
  worker?.terminate(); worker = null;
  for (const done of jobs.values()) done(null);
  jobs.clear();
}

function search(layers: Layer[]): Promise<Shift[] | null> {
  if (typeof Worker === 'undefined') return Promise.resolve(separate(layers));
  if (health.down) return Promise.resolve(null);
  if (!worker) {
    try {
      worker = new Worker(new URL('./layers-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<{ id: number; shifts: Shift[] | null }>) => {
        health.good();
        const done = jobs.get(data.id); jobs.delete(data.id); done?.(data.shifts);
        clearTimeout(idle);
        idle = setTimeout(() => { if (!jobs.size) stop(); }, 15000);
      };
      worker.onerror = (e) => { e.preventDefault(); health.bad(); stop(); };
    } catch { health.bad(); return Promise.resolve(null); }
  }
  const id = serial++, w = worker;
  return new Promise((done) => {
    const late = awakeTimeout(() => { if (jobs.has(id)) { health.bad(); stop(); } }, 20000);
    jobs.set(id, (s) => { late(); done(s); });
    try { w.postMessage({ id, layers }, layers.flatMap((l) => [l.pos.buffer, l.idx.buffer] as ArrayBuffer[])); } catch { jobs.get(id)?.(null); jobs.delete(id); }
  });
}

function opaque(m: THREE.Mesh) {
  const a = m.material as THREE.MeshPhysicalNodeMaterial, g = m.geometry as THREE.InstancedBufferGeometry, P = g?.attributes.position;
  if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || !a || Array.isArray(a) || !P?.count) return false;
  if (g.isInstancedBufferGeometry || g.morphAttributes.position || g.groups.length > 1 || g.drawRange.start !== 0 || g.drawRange.count < (g.index ?? P).count) return false;
  return !a.transparent && a.opacity >= 1 && !a.alphaTest && !a.alphaHash && !a.alphaToCoverage && a.depthWrite && a.colorWrite && a.visible && a.side !== THREE.BackSide
    && !a.maskNode && !a.opacityNode && !a.alphaTestNode && !a.positionNode && !a.vertexNode && !a.depthNode && !a.transmission && !a.alphaMap && !a.displacementMap;
}

const plain = (a: Attr) => !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && a.array instanceof Float32Array && a.itemSize === 3;

function floats(a: Attr) {
  if (plain(a)) return (a.array as Float32Array).slice(0, a.count * 3);
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
}

function flip(idx: Uint32Array) { for (let i = 0; i + 2 < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }

function recut(g: THREE.BufferGeometry, s: Shift) {
  const base = g.attributes.position.count, c = { base, adds: s.adds } as unknown as Clipped, out = new THREE.BufferGeometry();
  const shared = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>();
  for (const [k, a] of Object.entries(g.attributes) as [string, Attr][]) {
    const i = a as THREE.InterleavedBufferAttribute, b = a as THREE.BufferAttribute;
    if (a.count !== base) { out.setAttribute(k, a); continue; }
    const whole = !a.normalized && !(a.array instanceof Float32Array || a.array instanceof Float64Array);
    if (i.isInterleavedBufferAttribute) {
      let d = shared.get(i.data);
      if (!d) shared.set(i.data, (d = new THREE.InterleavedBuffer(grow(i.data.array as Float32Array, i.data.stride, c, whole ? -1 : 0), i.data.stride)));
      out.setAttribute(k, new THREE.InterleavedBufferAttribute(d, i.itemSize, i.offset, i.normalized));
    } else {
      const n = new THREE.BufferAttribute(grow(b.array as Float32Array, b.itemSize, c, k === 'pane' ? 4 : whole ? -1 : 0, k === 'normal' ? 0 : -1), b.itemSize, b.normalized);
      n.gpuType = b.gpuType;
      out.setAttribute(k, n);
    }
  }
  out.setIndex(new THREE.BufferAttribute(s.idx!, 1));
  out.userData = { ...g.userData, shared: false };
  out.name = g.name;
  out.boundingBox = g.boundingBox?.clone() ?? null;
  out.boundingSphere = g.boundingSphere?.clone() ?? null;
  return out;
}

export async function unfight(object: THREE.Object3D, made: Set<THREE.BufferGeometry>): Promise<number> {
  const users = new Map<THREE.BufferGeometry, number>(), found: [THREE.Mesh, Role][] = [];
  for (const o of object.children as THREE.Mesh[]) if (o.geometry) users.set(o.geometry, (users.get(o.geometry) ?? 0) + 1);
  for (const m of object.children as THREE.Mesh[]) {
    if (!opaque(m) || users.get(m.geometry)! > 1 || settled.has(m.geometry)) continue;
    const mat = m.material as THREE.Material, name = m.name || mat.name, role = roleOf(name);
    if (role !== Role.Unknown && !isFoliage(name, mat.userData)) found.push([m, role]);
  }
  if (!found.some(([, a]) => found.some(([, b]) => order(a, b) > 0))) return 0;

  const v = new THREE.Vector3();
  const layers: Layer[] = found.map(([m, role]) => {
    const g = m.geometry, pos = floats(g.attributes.position), n = Math.floor((g.index?.count ?? pos.length / 3) / 3) * 3, idx = new Uint32Array(n);
    place(pos, 0, pos.length / 3, m.matrix);
    if (g.index) idx.set((g.index.array as Uint32Array).subarray(0, n)); else for (let i = 0; i < n; i++) idx[i] = i;
    if (m.matrix.determinant() < 0) flip(idx);
    return { pos, idx, role, cut: (m.material as THREE.Material).side === THREE.FrontSide && !isCut(g) };
  });
  const shifts = await search(layers);
  let delta = 0;
  shifts?.forEach((s, k) => {
    if (!s.at.length && !s.idx) return;
    const m = found[k][0];
    let g = m.geometry;
    if (settled.has(g)) return;
    if (s.at.length) {
      if (!plain(g.attributes.position)) g.setAttribute('position', new THREE.BufferAttribute(floats(g.attributes.position), 3));
      const P = g.attributes.position as THREE.BufferAttribute, a = P.array as Float32Array, back = new THREE.Matrix3().setFromMatrix4(m.matrix).invert();
      for (let i = 0; i < s.at.length; i++) {
        v.fromArray(s.by, i * 3).applyMatrix3(back);
        const o = s.at[i] * 3; a[o] += v.x; a[o + 1] += v.y; a[o + 2] += v.z;
      }
      P.needsUpdate = true;
      if (!made.has(g)) settled.add(g);
    }
    if (s.idx) {
      delta += (s.idx.length - (g.index ?? g.attributes.position).count) / 3;
      if (m.matrix.determinant() < 0) flip(s.idx);
      const next = recut(g, s);
      if (made.delete(g)) g.dispose();
      made.add(next); m.geometry = g = next;
    }
  });
  return delta;
}

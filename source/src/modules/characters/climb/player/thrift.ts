
import * as THREE from 'three/webgpu';
import type { Model, Piece } from '../../authored.ts';
import type { Animator } from '../../motion.ts';
import { flat, triangles, type Attr } from '../../surface-read.ts';

const MANY = 4, HEAVY = 60000;
export const EDGE_REACH = 2.6;
const INSET = 0.008;

const heavy = new WeakMap<Piece[], boolean>();

export function sparing(m: Model): boolean {
  if (m.role !== 'player' || m.levels.length < 3) return false;
  const p = m.lods.get(m.levels[0]);
  if (!p) return false;
  let on = heavy.get(p);
  if (on === undefined) {
    let n = 0;
    for (const q of p) n += (q.geometry.index?.count ?? 0) / 3;
    heavy.set(p, (on = !!p[0]?.geometry.userData.player && p.length >= MANY && n >= HEAVY));
  }
  return on;
}

const WARM = 3;
const warmed = new WeakMap<THREE.Object3D, number>();

export function edgeFor(group: THREE.Object3D, d: number) {
  const n = warmed.get(group) ?? 0;
  if (n < WARM) { warmed.set(group, n + 1); return; }
  for (const o of group.children) {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry.userData.surf === 'hair' && (m.material as THREE.Material).transparent && !m.geometry.userData.fringe) m.visible = d < EDGE_REACH * (m.visible ? 1.1 : 1);
  }
}

export function casterGeometry(pieces: readonly Piece[]): THREE.BufferGeometry | null {
  const solid = pieces.filter(({ geometry: g, material: m }) => !m.transparent && !(m.alphaTest > 0) && g.attributes.position && g.attributes.normal && g.attributes.aBones && g.attributes.aWeights);
  if (!solid.length) return null;
  let n = 0, k = 0;
  for (const { geometry: g } of solid) { n += g.attributes.position.count; k += triangles(g).length; }
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), bones = new Float32Array(n * 4), wts = new Float32Array(n * 4);
  const index = n > 65535 ? new Uint32Array(k) : new Uint16Array(k);
  let v = 0, t = 0;
  for (const { geometry: g } of solid) {
    const A = g.attributes, P = flat(A.position as Attr, 3), N = flat(A.normal as Attr, 3), I = triangles(g);
    for (let i = 0; i < P.length; i++) pos[v * 3 + i] = P[i] - N[i] * INSET;
    nrm.set(N, v * 3); bones.set(flat(A.aBones as Attr, 4), v * 4); wts.set(flat(A.aWeights as Attr, 4), v * 4);
    for (let i = 0; i < I.length; i++) index[t + i] = I[i] + v;
    v += A.position.count; t += I.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('aBones', new THREE.BufferAttribute(bones, 4)); g.setAttribute('aWeights', new THREE.BufferAttribute(wts, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = solid[0].geometry.boundingSphere?.clone() ?? new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9);
  g.boundingBox = solid[0].geometry.boundingBox?.clone() ?? null;
  g.userData.shared = true;
  return g;
}

export function casterMesh(g: THREE.BufferGeometry, material: THREE.Material, slot: number) {
  const own = new THREE.InstancedBufferGeometry();
  for (const k in g.attributes) own.setAttribute(k, g.attributes[k]);
  own.setIndex(g.index); own.boundingSphere = g.boundingSphere; own.boundingBox = g.boundingBox; own.userData = g.userData;
  own.instanceCount = 0;
  const m = new THREE.Mesh(own, material);
  m.userData.slot = slot; m.receiveShadow = false; m.castShadow = false; m.visible = false;
  m.raycast = () => {};
  m.onBeforeShadow = () => { own.instanceCount = 1; };
  m.onAfterShadow = () => { own.instanceCount = 0; };
  return m;
}

interface Drawn { geometry: THREE.BufferGeometry; material: THREE.Material }
interface Worn { model: Model; fine: boolean; caster: () => Drawn | null }
const worn = new WeakMap<object, Worn>();
const looks = new WeakSet<object>();

export function enroll(m: Model, level: number, list: readonly Drawn[], caster: () => Drawn | null) {
  if (m.role !== 'player' || m.levels.length < 3 || level === m.far || !list[0]?.geometry.userData.player) return;
  const w = { model: m, fine: level === m.levels[0], caster };
  for (const d of list) worn.set(d.geometry.attributes, w);
  if (w.fine && sparing(m)) looks.add(m);
}

const wornBy = (group: THREE.Object3D) => {
  const g = (group.children[0] as THREE.Mesh | undefined)?.geometry;
  const w = g && worn.get(g.attributes);
  return w && looks.has(w.model) ? w : null;
};

export const fineLook = (group: THREE.Object3D) => !!wornBy(group)?.fine;

const roofed = new WeakMap<THREE.Object3D, Animator>();
const driving = (a: Animator) => a.cur.clip.name === 'drive' && !a.leaving;

export function seat(body: THREE.Object3D, m: Model | null, a: Animator, under: boolean) {
  if (under && !!m && looks.has(m) && driving(a)) roofed.set(body, a); else roofed.delete(body);
}

const casters = new WeakMap<THREE.Object3D, THREE.Mesh>();

export function castFor(group: THREE.Object3D): THREE.Mesh | null | undefined {
  const w = wornBy(group), holder = group.parent;
  if (!w || !holder?.parent) return undefined;
  let c = casters.get(holder);
  const a = roofed.get(holder.parent);
  if (a && driving(a)) { if (c) c.visible = false; return null; }
  if (!c || c.parent !== holder) {
    const d = w.caster();
    if (!d) return undefined;
    casters.set(holder, (c = casterMesh(d.geometry, d.material, group.children[0].userData.slot as number)));
    holder.add(c); c.updateMatrixWorld(true);
  }
  c.visible = true;
  return c;
}

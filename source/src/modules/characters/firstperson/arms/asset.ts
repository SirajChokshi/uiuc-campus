import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

export const DIGITS = ['index', 'middle', 'ring', 'pinky', 'thumb'] as const;
export const JOINTS = ['upperarm', 'lowerarm', 'lowerarm_twist', 'hand', ...DIGITS.flatMap((d) => [1, 2, 3].map((i) => `${d}_0${i}`))];
export const UPPER = 0, LOWER = 1, TWIST = 2, HAND = 3, FINGER = 4;
export const PARENT = JOINTS.map((_, i) => (i === 0 ? -1 : i === 1 ? 0 : i <= HAND ? LOWER : (i - FINGER) % 3 === 0 ? HAND : i - 1));

export interface HoldMeta { at: number[]; axis?: number[]; normal?: number[]; radius?: number }
export interface Meta {
  skin?: number[]; tips?: Record<string, number[]>; wrist_radius?: number[]; forearm_radius?: number[];
  holds?: Record<string, HoldMeta>;
}
const BARS = new Set(['grip', 'grip_wide', 'cup', 'ball']);
export interface Morph { pos: Float32Array; nrm: Float32Array | null }

export interface ArmAsset {
  meta: Meta;
  rest: THREE.Vector3[];
  tips: THREE.Vector3[];
  pos: Float32Array; nrm: Float32Array; uv: Float32Array;
  bones: Uint8Array; weights: Float32Array;
  mask: Float32Array | null;
  index: Uint32Array;
  fist: Morph | null; grip: Morph | null;
  poses: Map<string, Float32Array>;
  material: THREE.MeshStandardMaterial;
  green: number;
  metresPerUv: number;
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
function flat(a: Attr, k: number, fill = 0) {
  const out = new Float32Array(a.count * k);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) out[i * k + c] = c < a.itemSize ? a.getComponent(i, c) : fill;
  return out;
}
const vec = (a: unknown): a is number[] => Array.isArray(a) && a.length >= 3 && a.slice(0, 3).every((v) => Number.isFinite(v));

export function metaOf(g: GLTF): Meta {
  const found = (o: THREE.Object3D | undefined) => (o?.userData?.fp && typeof o.userData.fp === 'object' ? (o.userData.fp as Meta) : null);
  let m = found(g.scene);
  if (!m) g.scene.traverse((o) => { m ??= found(o); });
  if (!m) {
    const j = g.parser?.json as { scenes?: { extras?: { fp?: Meta } }[]; nodes?: { extras?: { fp?: Meta } }[]; meshes?: { extras?: { fp?: Meta } }[]; asset?: { extras?: { fp?: Meta } } } | undefined;
    m = [...(j?.scenes ?? []), ...(j?.nodes ?? []), ...(j?.meshes ?? []), j?.asset].find((x) => x?.extras?.fp)?.extras?.fp ?? null;
  }
  return m ?? {};
}

export function readArm(g: GLTF): ArmAsset {
  g.scene.updateMatrixWorld(true);
  let mesh: THREE.SkinnedMesh | null = null;
  g.scene.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh; });
  if (!mesh) throw new Error('first-person arm has no skinned mesh');
  const M = mesh as THREE.SkinnedMesh, geo = M.geometry, sk = M.skeleton;
  const slot = JOINTS.map((n) => sk.bones.findIndex((b) => b.name === n));
  if (slot.some((s) => s < 0)) throw new Error(`first-person arm lacks ${JOINTS.filter((_, i) => slot[i] < 0).join(', ')}`);
  const bindOf = (s: number) => new THREE.Matrix4().copy(sk.boneInverses[s]).invert();
  const rest = slot.map((s) => new THREE.Vector3().setFromMatrixPosition(bindOf(s)));
  const origin = rest[HAND].clone();
  for (const r of rest) r.sub(origin);
  const to = new THREE.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z).multiply(M.bindMatrix), tn = new THREE.Matrix3().getNormalMatrix(to);

  const A = geo.attributes, n = A.position.count, v = new THREE.Vector3();
  const pos = flat(A.position, 3), nrm = A.normal ? flat(A.normal, 3) : new Float32Array(n * 3).fill(0);
  for (let i = 0; i < n; i++) { v.fromArray(pos, i * 3).applyMatrix4(to).toArray(pos, i * 3); v.fromArray(nrm, i * 3).applyMatrix3(tn).normalize().toArray(nrm, i * 3); }
  const uv = A.uv ? flat(A.uv, 2) : new Float32Array(n * 2);
  const own = sk.bones.map((b) => {
    for (let o: THREE.Object3D | null = b; o; o = o.parent) { const j = JOINTS.indexOf(o.name); if (j >= 0) return j; }
    return UPPER;
  });
  const bones = new Uint8Array(n * 4), weights = flat(A.skinWeight, 4);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let c = 0; c < 4; c++) { bones[i * 4 + c] = own[A.skinIndex.getComponent(i, c)] ?? HAND; sum += weights[i * 4 + c]; }
    if (sum > 0) for (let c = 0; c < 4; c++) weights[i * 4 + c] /= sum; else { bones[i * 4] = HAND; weights[i * 4] = 1; }
  }
  const mk = A._mask ?? A._MASK;
  const mask = mk ? flat(mk, 4, 0) : null;
  const index = geo.index ? Uint32Array.from(geo.index.array as ArrayLike<number>) : Uint32Array.from({ length: n }, (_, i) => i);

  const morph = (name: string): Morph | null => {
    const k = M.morphTargetDictionary?.[name], P = k === undefined ? undefined : geo.morphAttributes.position?.[k];
    if (!P) return null;
    const N = geo.morphAttributes.normal?.[k!];
    const rel = geo.morphTargetsRelative, dp = flat(P, 3), dn = N ? flat(N, 3) : null;
    let any = false;
    for (let i = 0; i < n; i++) {
      v.fromArray(dp, i * 3);
      if (!rel) v.sub(new THREE.Vector3().fromBufferAttribute(A.position, i));
      v.applyMatrix3(tn);
      if (v.lengthSq() > 1e-12) any = true;
      v.toArray(dp, i * 3);
      if (dn) { v.fromArray(dn, i * 3); if (!rel) v.sub(new THREE.Vector3().fromBufferAttribute(A.normal, i)); v.applyMatrix3(tn).toArray(dn, i * 3); }
    }
    return any ? { pos: dp, nrm: dn } : null;
  };

  const meta = { ...metaOf(g) };
  if (meta.holds) {
    const holds: Record<string, HoldMeta> = {};
    for (const [k, h] of Object.entries(meta.holds)) {
      if (!h || typeof h !== 'object') continue;
      holds[k] = BARS.has(k) && vec(h.axis) && h.axis[0] > 0 ? { ...h, axis: h.axis.map((x) => -x) } : h;
    }
    meta.holds = holds;
  }
  const tips = DIGITS.map((d, i) => {
    const t = meta.tips?.[d], a = rest[FINGER + i * 3 + 1], b = rest[FINGER + i * 3 + 2];
    return vec(t) ? new THREE.Vector3(t[0], t[1], t[2]) : b.clone().sub(a).multiplyScalar(0.8).add(b);
  });

  const poses = new Map<string, Float32Array>();
  for (const clip of g.animations) {
    const q = new Float32Array(60);
    for (let i = 0; i < 15; i++) q[i * 4 + 3] = 1;
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf('.');
      if (t.name.slice(dot + 1) !== 'quaternion') continue;
      const j = JOINTS.indexOf(t.name.slice(0, dot).split('/').pop()!) - FINGER;
      if (j >= 0) new THREE.Quaternion().fromArray(t.values).normalize().toArray(q, j * 4);
    }
    poses.set(clip.name, q);
  }

  let a3 = 0, a2 = 0;
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t + 2 < index.length; t += 3) {
    const i = index[t], j = index[t + 1], k = index[t + 2];
    v.fromArray(pos, i * 3); e1.fromArray(pos, j * 3).sub(v); e2.fromArray(pos, k * 3).sub(v);
    a3 += e1.cross(e2).length();
    a2 += Math.abs((uv[j * 2] - uv[i * 2]) * (uv[k * 2 + 1] - uv[i * 2 + 1]) - (uv[k * 2] - uv[i * 2]) * (uv[j * 2 + 1] - uv[i * 2 + 1]));
  }
  const material = (Array.isArray(M.material) ? M.material[0] : M.material) as THREE.MeshStandardMaterial;
  return {
    meta, rest, tips, pos, nrm, uv, bones, weights, mask, index, fist: morph('fist'), grip: morph('grip'), poses, material,
    green: -1, metresPerUv: a2 > 1e-9 ? THREE.MathUtils.clamp(Math.sqrt(a3 / a2), 0.05, 4) : 0.4,
  };
}

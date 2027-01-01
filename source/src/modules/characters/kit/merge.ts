import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { SLOTS, kitLimit, partKey, partOfNode, wornParts, type CrowdKit, type Slot } from './format.ts';
import { layersOf, setLayout, type Layout, type Range } from './layout.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
interface Found { mesh: THREE.SkinnedMesh; slot: Slot; name: string }

const KEPT = ['position', 'normal', 'skinIndex', 'skinWeight', 'uv', 'color', '_surf', 'tangent'] as const;

function owner(o: THREE.Object3D, known: Map<string, string>): { slot: Slot; name: string } | null {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    const part = partOfNode(p.name), name = part && known.get(partKey(part.slot, part.name));
    if (part && name) return { slot: part.slot, name };
  }
  return null;
}

const cut = (m: THREE.Material) => m.alphaTest > 0 || m.transparent;
const twins = (a: THREE.MeshStandardMaterial, b: THREE.MeshStandardMaterial) => !!a.name && a.name === b.name && a.type === b.type && a.vertexColors !== b.vertexColors &&
  a.map === b.map && a.normalMap === b.normalMap && a.roughnessMap === b.roughnessMap && a.alphaTest === b.alphaTest && a.transparent === b.transparent && a.side === b.side &&
  a.roughness === b.roughness && a.metalness === b.metalness && !!a.color && !!b.color && a.color.equals(b.color);

export interface Merged { gltf: GLTF; layouts: Layout[] }

export function mergeKit(g: GLTF, kit: CrowdKit, level: number): Merged {
  const scene = clone(g.scene) as THREE.Group;
  scene.updateMatrixWorld(true);
  const known = new Map(kit.parts.map((p) => [partKey(p.slot, THREE.PropertyBinding.sanitizeNodeName(p.name)), p.name])), found: Found[] = [], all: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    all.push(mesh);
    const A = mesh.geometry.attributes, part = owner(mesh, known);
    if (!part) { console.warn(`characters: crowd kit skips mesh ${mesh.name}`); return; }
    if (!A.position || !A.normal || !A.skinIndex || !A.skinWeight || Array.isArray(mesh.material)) return;
    found.push({ mesh, ...part });
  });
  if (!found.length) throw new Error('crowd kit has no kp_ parts');
  found.sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));

  const byFile = new Map<THREE.Material | number, Found[]>();
  for (const f of found) {
    const m = f.mesh.material as THREE.MeshStandardMaterial;
    let key: THREE.Material | number = g.parser?.associations.get(m)?.materials ?? m;
    if (typeof key !== 'number' && !byFile.has(key)) for (const q of byFile.keys()) if (typeof q !== 'number' && twins(q as THREE.MeshStandardMaterial, m)) { key = q; break; }
    const list = byFile.get(key);
    if (list) list.push(f); else byFile.set(key, [f]);
  }
  const groups = new Map<THREE.Material, Found[]>();
  for (const list of byFile.values()) groups.set(shared(list), list);
  const most = kitLimit(level).draws;
  if (groups.size > most) throw new Error(`crowd kit level ${level} has ${groups.size} materials; at most ${most} draw`);
  const order = [...groups].sort(([a], [b]) => +cut(a) - +cut(b));

  const def = wornParts(kit), layouts: Layout[] = [], made: THREE.SkinnedMesh[] = [];
  for (const [mat, list] of order) {
    const { mesh, layout } = join(list, mat);
    layout.layers = layersOf(layout.ranges, (r) => def[r.slot] === r.name);
    setLayout(mesh.geometry, layout);
    layouts.push(layout); made.push(mesh);
  }
  for (const m of all) {
    for (const c of m.children.slice()) m.parent!.attach(c);
    m.removeFromParent();
  }
  for (const m of made) scene.add(m);
  scene.updateMatrixWorld(true);
  return { gltf: { ...g, scene }, layouts };
}

function shared(list: Found[]): THREE.Material {
  const mats = [...new Set(list.map((f) => f.mesh.material as THREE.Material))];
  if (mats.length === 1) return mats[0];
  const bare = list.find((f) => !f.mesh.geometry.attributes.tangent) ?? list[0];
  const m = (bare.mesh.material as THREE.Material).clone();
  m.vertexColors = mats.some((q) => q.vertexColors);
  return m;
}

function join(list: Found[], mat: THREE.Material) {
  const lead = list[0].mesh, bones = lead.skeleton.bones.slice(), inv = lead.skeleton.boneInverses.slice();
  const at = new Map(bones.map((b, i) => [b, i]));
  let verts = 0, count = 0;
  const ranges: Range[] = list.map(({ mesh, slot, name }) => {
    const geo = mesh.geometry, vn = geo.attributes.position.count, n = geo.index?.count ?? vn;
    const r = { slot, name, v: verts, vn, i: count, n };
    verts += vn; count += n;
    return r;
  });
  const geo = new THREE.BufferGeometry();
  for (const key of KEPT) {
    const some = list.map((f) => f.mesh.geometry.attributes[key] as Attr | undefined).find(Boolean);
    if (!some || (key === 'tangent' && list.some((f) => !f.mesh.geometry.attributes.tangent))) continue;
    const size = key === 'color' ? Math.max(...list.map((f) => f.mesh.geometry.attributes.color?.itemSize ?? 0)) : some.itemSize;
    const out = key === 'skinIndex' ? new Uint16Array(verts * size) : new Float32Array(verts * size);
    list.forEach(({ mesh }, k) => {
      const a = mesh.geometry.attributes[key] as Attr | undefined, { v, vn } = ranges[k];
      if (!a) { if (key === 'color') out.fill(1, v * size, (v + vn) * size); return; }
      if (key === 'skinIndex') {
        const map = mesh.skeleton.bones.map((b, j) => {
          let i = at.get(b);
          if (i === undefined) { at.set(b, (i = bones.push(b) - 1)); inv.push(mesh.skeleton.boneInverses[j]); }
          return i;
        });
        for (let i = 0; i < vn; i++) for (let c = 0; c < size; c++) out[(v + i) * size + c] = map[a.getComponent(i, c)] ?? 0;
        return;
      }
      for (let i = 0; i < vn; i++) for (let c = 0; c < size; c++) out[(v + i) * size + c] = c < a.itemSize ? a.getComponent(i, c) : 1;
    });
    geo.setAttribute(key, new THREE.BufferAttribute(out, size));
  }
  const index = verts > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  list.forEach(({ mesh }, k) => {
    const I = mesh.geometry.index, { v, i, n } = ranges[k];
    for (let t = 0; t < n; t++) index[i + t] = v + (I ? I.getX(t) : t);
  });
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  align(list, ranges, geo, lead);

  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = mat.name;
  lead.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
  mesh.bind(new THREE.Skeleton(bones, inv), lead.bindMatrix);
  return { mesh, layout: { ranges, layers: [] } as Layout };
}

function align(list: Found[], ranges: Range[], geo: THREE.BufferGeometry, lead: THREE.SkinnedMesh) {
  const P = geo.attributes.position as THREE.BufferAttribute, N = geo.attributes.normal as THREE.BufferAttribute;
  const v = new THREE.Vector3(), back = lead.bindMatrix.clone().invert();
  list.forEach(({ mesh }, k) => {
    if (mesh.bindMatrix.equals(lead.bindMatrix)) return;
    const M = new THREE.Matrix4().multiplyMatrices(back, mesh.bindMatrix), R = new THREE.Matrix3().getNormalMatrix(M), { v: from, vn } = ranges[k];
    for (let i = from; i < from + vn; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M); P.setXYZ(i, v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(R).normalize(); N.setXYZ(i, v.x, v.y, v.z);
    }
  });
}

import type * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';
import { isCard } from '../foliage.ts';
import { Textures } from '../textures.ts';
import { edgeOf, fileOf } from './measure.ts';

type Leaf = THREE.MeshStandardMaterial;
const SHARED = /^shr_foliage(?:__|\.|$)/;

export function sharedLeaves(root: THREE.Object3D, mats: Iterable<THREE.Material>) {
  const shown = new Set((root.children as THREE.Mesh[]).map((c) => c.material));
  return [...mats].filter((m): m is Leaf => shown.has(m) && isCard(m as Leaf) && SHARED.test(m.name) && /\/shared\//.test(fileOf((m as Leaf).map)));
}

export function lighten(leaves: readonly Leaf[]) {
  for (const m of leaves) {
    m.normalMap = null;
    if (m.roughnessMap) { m.roughness = 0.85 * m.roughness; if (m.aoMap === m.roughnessMap) m.aoMap = null; m.roughnessMap = null; }
  }
}

const fitters = new WeakMap<Textures, Textures | null>();
function middle(main: Textures) {
  let f = fitters.get(main);
  if (f === undefined) {
    fitters.set(main, (f = main.scale(1, true) < 0.2 ? new Textures('ultra', { bc1: true, bc5: true }) : null));
  }
  return f;
}

export async function keepLeaves(leaves: readonly Leaf[], main: Textures | undefined, quality: Quality, far: boolean, sharp?: RegExp) {
  if (!main || !far || quality !== 'high') return undefined;
  const due = leaves.filter((m) => edgeOf(m.map!) > 1024 && !sharp?.test(m.name));
  const f = due.length ? middle(main) : null;
  if (!f) return undefined;
  const held = due.map((m) => ({ name: m.name, map: m.map, alphaTest: m.alphaTest, leaf: true }));
  const back = await f.dress(held as unknown as THREE.Material[], true);
  due.forEach((m, i) => { m.map = held[i].map; });
  return (own: readonly THREE.Material[]) => {
    const leaf = own.find((m) => (m as { leaf?: unknown }).leaf && due.some((l) => l.map === (m as Leaf).map));
    if (leaf) leaf.addEventListener('dispose', back); else back();
  };
}


import type * as THREE from 'three/webgpu';

type Any = any;

export function park(r: Any, blank?: THREE.Texture) {
  if (!r.reference) return;
  if (!r.node) { r.reference = null; return; }
  const path: string[] = r.properties;
  let v = r.reference;
  for (const k of path) v = v?.[k];
  if (v === undefined) v = r.node.value;
  if (blank && v?.isTexture) v = blank;
  for (let i = path.length - 1; i >= 0; i--) v = { [path[i]]: v };
  r.reference = v;
  r.updateValue();
}

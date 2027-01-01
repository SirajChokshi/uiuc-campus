import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { PAINTS, type Piece } from './bake.ts';
import { F, type Part } from './realism/civic-kit.ts';
import { L } from './surfaces.ts';

export const litModel = (e: AssetEntry) => !!(e.extra?.light || e.extra?.lights || [...(e.nodes ?? []), ...Object.keys(e.hifi?.anchors ?? {})].some((n) => n.startsWith('anchor_light')));

export const glows = (p: Piece) => p.aux[3] % 4 > 0;
export const quenched = (p: Piece): Piece => (glows(p) ? { ...p, aux: [p.aux[0], p.aux[1], p.aux[2], 0] } : p);

const litFinish = (f: number) => f === F.glow || f === F.beacon || f === F.led;
export function quenchedPart(p: Part): Part {
  let aux: Uint8Array | undefined;
  for (let i = 0; i < p.aux.length; i += 4) if (litFinish(p.aux[i])) (aux ??= p.aux.slice())[i] = F.plastic;
  return aux ? { ...p, aux } : p;
}

export function quenchedColours(col: Uint8Array) {
  const out = col.slice();
  for (let i = 3; i < out.length; i += 4) if (out[i] >> 3 === L.glow || out[i] >> 3 === L.glow_always) out[i] = L.solid * 8;
  return out;
}

type Mat = THREE.MeshStandardNodeMaterial;
const made = new WeakMap<THREE.Material, Map<number, Mat>>();

export function looseLook(of: THREE.InstancedMesh, paint: number): THREE.Material {
  const m = of.material as Mat;
  if (!m.color) return m;
  const lit = !!m.emissive && m.name.startsWith('emissive_'), k = lit || !of.instanceColor ? 0 : paint;
  if (!lit && !k) return m;
  let all = made.get(m);
  if (!all) made.set(m, (all = new Map()));
  let d = all.get(k);
  if (!d) {
    const c = (d = m.clone());
    if (lit) { c.emissiveIntensity = 0; if (c.emissiveNode) c.emissiveNode = null; } else c.color.multiply(new THREE.Color(...PAINTS[k]));
    m.addEventListener('dispose', () => c.dispose());
    all.set(k, c);
  }
  return d;
}

export class Outages<I extends object> {
  private out = new Set<I>();
  private off: (it: I) => void; private on: (it: I) => void;
  constructor(off: (it: I) => void, on: (it: I) => void) { this.off = off; this.on = on; }
  has(it: I) { return this.out.has(it); }
  set = (it: I, out: boolean) => {
    if (out === this.out.has(it)) return;
    if (out) { this.out.add(it); this.off(it); } else { this.out.delete(it); this.on(it); }
  };
}

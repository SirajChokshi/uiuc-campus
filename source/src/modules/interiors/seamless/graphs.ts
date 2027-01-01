
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

export type Lit = THREE.MeshStandardNodeMaterial & { litMap?: THREE.Texture | null; litAo?: THREE.Texture | null; litGain?: number; litTint?: THREE.Color };
export interface Graph { color: N; ao: N; emissive: N; opacity?: N }

const kindOf = (t: THREE.Texture | null | undefined, channel = t?.channel) => (t ? `${t.type}.${t.format}.${t.colorSpace}.${t.minFilter}.${t.magFilter}.${channel}.${(t as THREE.CompressedTexture).isCompressedTexture ? 1 : 0}` : '-');

export const litMap = (): N => T.materialReference('litMap', 'texture');
export const litAo = (second = false): N => (second ? T.replaceDefaultUV(T.uv(1), T.materialReference('litAo', 'texture')) : T.materialReference('litAo', 'texture'));
export const litGain = (): N => T.materialReference('litGain', 'float');
export const litColor = (): N => T.vec3(T.materialReference('litTint', 'color'));

export function wear<M extends Lit>(m: M, g: Graph): M {
  m.colorNode = g.color; m.aoNode = g.ao; m.emissiveNode = g.emissive;
  if (g.opacity) m.opacityNode = g.opacity;
  return m;
}

export class Graphs {
  private by = new Map<string, Graph>();
  private under = new WeakMap<object, Map<string, Graph>>();
  private ids = new WeakMap<object, number>();
  private next = 0;

  of(shape: string, map: THREE.Texture | null | undefined, ao: THREE.Texture | null | undefined, make: () => Graph, second = false): Graph {
    const k = `${shape}|${kindOf(map)}|${second ? `${kindOf(ao, 1)}s` : kindOf(ao)}`;
    let g = this.by.get(k);
    if (!g) this.by.set(k, (g = make()));
    return g;
  }

  around(base: N, ao: N, make: () => Graph): Graph {
    let by = this.under.get(base);
    if (!by) this.under.set(base, (by = new Map()));
    let id = 0;
    if (ao) { id = this.ids.get(ao) ?? ++this.next; this.ids.set(ao, id); }
    const k = String(id);
    let g = by.get(k);
    if (!g) by.set(k, (g = make()));
    return g;
  }
}

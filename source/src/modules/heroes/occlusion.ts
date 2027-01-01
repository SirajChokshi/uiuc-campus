import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { MaterialLookup, MaterialOpts } from '../materials/api.ts';
import type { Textures } from './textures.ts';

type N = any;
const T: N = TSL;

export const ROOM = 5;

type Baked = THREE.MeshStandardNodeMaterial & { bakedAo?: THREE.Texture | null; bakedStrength?: number };
interface Spot { look: MaterialLookup; key: string }
interface Held { m: Baked; from: THREE.Texture; strength: number; mine: boolean }

const bare = {}, graphs = new WeakMap<object, Map<number, N>>();
function occluded(ao: N, channel: number): N {
  const by = graphs.get(ao ?? bare) ?? new Map<number, N>();
  graphs.set(ao ?? bare, by);
  let g = by.get(channel);
  if (!g) {
    const baked = T.mix(T.float(1), T.materialReference('bakedAo', 'texture').sample(T.uv(channel)).r, T.materialReference('bakedStrength', 'float'));
    by.set(channel, (g = ao ? T.float(ao).mul(baked) : baked));
  }
  return g;
}

export function ownTextures(m: THREE.Material): number {
  const seen = new Set<object>(), walked = new Set<N>();
  for (const k of ['colorNode', 'normalNode', 'roughnessNode', 'metalnessNode', 'aoNode', 'emissiveNode', 'opacityNode', 'positionNode']) {
    (m as N)[k]?.traverse?.((c: N) => { if (c.isTextureNode) seen.add(c.referenceNode ?? c); }, walked);
  }
  return seen.size;
}

const wear = (m: Baked, t: THREE.Texture, s: number) => { m.bakedAo = t; m.bakedStrength = s; };

export class Occlusion {
  private held = new Map<THREE.Material, Held>();
  private give: (() => void) | undefined;

  lend(spot: Spot | undefined, src: THREE.MeshStandardMaterial): Spot | undefined {
    const t = src.aoMap;
    if (!spot || !t?.isTexture || !(t.channel >= 1 && t.channel <= 3) || t.source === src.roughnessMap?.source) return spot;
    const { look, key } = spot;
    const base = look.get(key);
    if (!(base as N).isNodeMaterial || ownTextures(base) > ROOM) return spot;
    const take = (o: MaterialOpts | undefined, mine: boolean) => {
      const m = look.clone(key, o) as Baked, strength = src.aoMapIntensity ?? 1;
      wear(m, t, strength);
      m.aoNode = occluded(m.aoNode ?? (m.aoMap ? T.materialAO : null), t.channel);
      this.held.set(m, { m, from: t, strength, mine });
      return m;
    };
    return { key, look: { get: (_k, o) => take(o, true), clone: (_k, o) => take(o, false), resolve: (k) => look.resolve(k), info: (k) => look.info(k) } };
  }

  holds(m: THREE.Material) { return this.held.has(m); }

  layout(m: THREE.Material): [string, number][] {
    const h = this.held.get(m);
    return h ? [[`uv${h.from.channel}`, 2]] : [];
  }

  async dress(root: THREE.Object3D, textures: Textures | undefined, far: boolean, count: (t: THREE.Texture) => void) {
    if (!this.held.size) return;
    const into = new Set<THREE.Material>();
    const holders = new Map<Held, { aoMap: THREE.Texture }>();
    for (const h of this.held.values()) { const o = { aoMap: h.from }; holders.set(h, o); into.add(o as unknown as THREE.Material); }
    this.give = await textures?.dress(into, far);
   const first = new Map<N, Held>();
    for (const [h, o] of holders) { h.m.bakedAo = o.aoMap; count(o.aoMap); first.set(h.m.aoNode, first.get(h.m.aoNode) ?? h); }
    root.traverse((c) => {
      const m = (c as THREE.Mesh).material as Baked | undefined, h = m && !m.bakedAo ? first.get(m.aoNode) : undefined;
      if (h) wear(m!, h.m.bakedAo!, h.strength);
    });
  }

  dispose() {
    this.give?.();
    for (const h of this.held.values()) { h.m.bakedAo = null; if (h.mine) h.m.dispose(); }
    this.held.clear();
  }
}

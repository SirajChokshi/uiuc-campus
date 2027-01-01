import type * as THREE from 'three/webgpu';
import type { Textures } from './textures.ts';

export const breathe = () => new Promise<void>((r) => setTimeout(r, 16));

export function slicer(ms = 6) {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < ms) return;
    await breathe();
    since = performance.now();
  };
}

function families(mats: Iterable<THREE.Material>) {
  const of = new Map<object, Set<THREE.Material>>(), all = new Set<Set<THREE.Material>>();
  for (const m of mats) {
    const keys = Object.values(m).filter((t): t is THREE.Texture => !!(t as THREE.Texture | null)?.isTexture).map((t) => t.source as object);
    const mine = new Set([m]);
    all.add(mine);
    for (const k of keys) {
      const o = of.get(k);
      if (o && o !== mine) {
        all.delete(o);
        for (const x of o) mine.add(x);
        for (const [q, f] of of) if (f === o) of.set(q, mine);
      }
      of.set(k, mine);
    }
  }
  return [...all];
}

export function paced(T: Textures): Textures {
  const dress = async (mats: Iterable<THREE.Material>, far: boolean) => {
    const ends: (() => void)[] = [], end = () => { for (const f of ends.splice(0)) f(); };
    try {
      for (const f of families(mats)) { await breathe(); ends.push(await T.dress(f, far)); }
    } catch (err) { end(); throw err; }
    return end;
  };
  return { dress } as unknown as Textures;
}

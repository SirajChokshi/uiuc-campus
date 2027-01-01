import * as THREE from 'three/webgpu';
import type { Bake } from './hero-live.ts';
import { dropSources, perCopyLight } from './hero-variants.ts';

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const gain = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const below = (o: THREE.Object3D | null, re: RegExp) => { for (; o; o = o.parent) if (re.test(o.name)) return true; return false; };

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
function perCopy(a: Attr) {
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) {
    const r = a.getX(i), wide = a.itemSize > 2;
    out[i * 3] = r; out[i * 3 + 1] = wide ? a.getY(i) : r; out[i * 3 + 2] = wide ? a.getZ(i) : r;
  }
  return new THREE.InstancedBufferAttribute(out, 3);
}

export function extras(raw: unknown, hasProxy: boolean, made: { dispose(): void }[] = []) {
  const s = obj(raw), each = obj(s.instanceLight), k = gain(each.scale, 1), kd = gain(each.daylightScale, k);
  const proxyOnly = hasProxy && s.shadows === 'proxy';
  const make = (day: boolean): Bake => ({ each: true, t: null, sky: null, attr: day ? '_daylight' : null,
    lm: { vertex: true, nodes: [], scale: k, content: 'lamps', ...(day && { daylight: { attribute: '_DAYLIGHT', scale: kd } }) } });
  const both = make(true), lamps = make(false);

  return {
    bake(m: THREE.Mesh): Bake | undefined {
      const im = m as THREE.InstancedMesh, A = m.geometry.attributes, L = A._LAMPS;
      const had = im.isInstancedMesh && !L ? perCopyLight(m.geometry) : null;
      if (had) return had === 'both' ? both : lamps;
      if (!im.isInstancedMesh || !L || L.count < im.count) return undefined;
      const D = A._DAYLIGHT && A._DAYLIGHT.count >= im.count ? A._DAYLIGHT : null;
      if ((A.bakelight as THREE.InstancedBufferAttribute | undefined)?.isInstancedBufferAttribute !== true) {
        const src = m.geometry, g = new THREE.BufferGeometry();
        g.name = src.name; g.setIndex(src.index); g.groups = src.groups.slice(); g.userData = { ...src.userData };
        g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
        for (const [n, a] of Object.entries(A)) g.setAttribute(n, a);
        g.setAttribute('bakelight', perCopy(L));
        if (D) g.setAttribute('skylight', perCopy(D));
        dropSources(g, !!D);
        m.geometry = g; made.push(g);
      }
      return D ? both : lamps;
    },
    spare(all: THREE.Object3D[]) {
      for (const m of all) if (proxyOnly || below(m, /^noshadow_/i)) m.castShadow = false;
    },
  };
}

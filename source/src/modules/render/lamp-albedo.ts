import * as THREE from 'three/webgpu';
import { plainOf } from '../../core/seamless/uber.ts';
import * as features from './features.ts';
import { T, Fn, vec4, type N } from './tsl.ts';

const blended = (m: N) => (m.blending !== THREE.NoBlending && (m.blending !== THREE.NormalBlending || m.transparent !== false)) || m.transmission > 0;

export interface ClassicRecord { take?: (m: N) => boolean; write?: (b: N, rec: Record<string, N>, base: Record<string, N>) => void }
const offered = (): ClassicRecord | undefined => (features as N).classicRecord;
const fed = new WeakSet<object>();

export function recordPlainAlbedo(pass: N, own: ClassicRecord | undefined = offered()) {
  const outs = pass.getMRT?.()?.outputNodes, was = outs?.albedo;
  if (!was) return;
  const plain = (m: N): N => (m.lightMap || m.userData?.ownLight === true ? vec4(0) : vec4(T.diffuseColor.rgb, T.metalness));
  const takes = (m: N) => m.isMeshStandardMaterial && !m.isNodeMaterial && !blended(m) && !m.fragmentNode;
  const write = own?.write, take = own?.take;
  if (own && write && take && !fed.has(own)) {
    fed.add(own);
    own.write = (b, rec, base) => write(b, rec, takes(b.material) ? { ...base, albedo: plain(b.material) } : base);
  }
  outs.albedo = Fn((b: N) => {
    const m = b.material, shared = plainOf(b);
    if (shared) return T.select(shared.greaterThan(0.5), vec4(T.diffuseColor.rgb, T.metalness), was);
    if (!takes(m) || (write && take?.(m))) return was;
    return plain(m);
  })();
}


import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CAVITY } from './sctrees-pixels.ts';

type N = any;
const { texture, uv, dFdx, dFdy, abs, max, sign, normalize, sqrt, positionWorld, float, mix } = TSL as N;

export interface ReliefMap { map: THREE.Texture; rough: boolean; gain?: number }

const unit = (v: N): N => v.div(max(sqrt(v.dot(v)), 1e-6));

export function relieve(first: THREE.Texture, n: N, strength: N, side?: N) {
  const st = uv(), node = texture(first, st);
  node.mergeable = false;
  const s: N = node.onObjectUpdate((f: N) => f.object.userData.dress.relief);
  const px = dFdx(positionWorld), py = dFdy(positionWorld), ux = dFdx(st), uy = dFdy(st);
  const ku = float(1).div(max(max(abs(ux.x), abs(ux.y)), max(max(abs(uy.x), abs(uy.y)), 1e-8)));
  const kp = float(1).div(max(sqrt(max(px.dot(px), py.dot(py))), 1e-8));
  const a = ux.mul(ku), b = uy.mul(ku), P = px.mul(kp), Q = py.mul(kp);
  const hand = sign(a.x.mul(b.y).sub(a.y.mul(b.x)));
  const facing = side ? hand.mul(side) : hand;
  const t = unit(P.mul(b.y).sub(Q.mul(a.y)).mul(facing)), u = unit(P.mul(b.x).sub(Q.mul(a.x)).mul(facing));
  const flat = (v: N): N => v.sub(n.mul(n.dot(v)));
  const ft = flat(t), fu = flat(u);
  const inv = float(1).div(max(sqrt(max(ft.dot(ft), fu.dot(fu))), 0.35));
  const d = s.xy.sub(0.5).mul(2).mul(strength);
  const bent = normalize(n.add(ft.mul(d.x).add(fu.mul(d.y)).mul(inv)));
  return {
    normal: bent as N,
    open: s.z as N,
    cavity: mix(float(1), s.z, CAVITY) as N,
    centred: (gain: N): N => mix(float(1), s.z, CAVITY).mul(gain),
    rough: (base: N, share = 0.7): N => mix(base, max(s.w, 0.35), share),
  };
}


import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { park } from '../../core/seamless/park.ts';
import { uberOf } from '../../core/seamless/uber.ts';

type Any = any;
const T: Any = TSL;

const SLOT = '_homeNormal';
const rebuilt = T.materialReference(`${SLOT}.rebuilt`, 'float');
const MARK = 7919;

class Choice {
  private m: Any; private two: (t: THREE.Texture) => boolean;
  constructor(m: Any, two: (t: THREE.Texture) => boolean) { this.m = m; this.two = two; }
  get rebuilt() { const t = this.m.normalMap; return t && this.two(t) ? 1 : 0; }
}

const fits = (m: Any) => !!m?.normalMap && m.normalMapType === THREE.TangentSpaceNormalMap;

export function shareNormals(root: THREE.Object3D, two: (t: THREE.Texture) => boolean) {
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (mat) for (const m of [mat].flat() as Any[]) if (fits(m) && !m[SLOT]) m[SLOT] = new Choice(m, two);
  });
}

export const releaseNormals = () => park(rebuilt);

export function hookNormals(node: Any, ro: Any) {
  if (!T.TBNViewMatrix || !T.negateOnBackSide || !T.select) return false;
  const setup = node.setup, key = ro.getMaterialCacheKey;
  node.setup = function (this: Any, b: Any) {
    const out = setup.call(this, b), m = b.context?.material;
    if (this.scope !== 'normal' || !m?.[SLOT] || !fits(m) || !out?.isNode || out.scaleNode === undefined) return out;
    const src = out.node, scale = out.scaleNode;
    out.setup = (bb: Any) => {
      const n = src.mul(2.0).sub(1.0).xyz.toVar();
      const z = T.select(rebuilt.greaterThan(0.5), T.sqrt(T.saturate(T.float(1.0).sub(T.dot(n.xy, n.xy)))), n.z);
      const k = bb.isFlatShading() === true ? T.negateOnBackSide(scale) : scale;
      return T.TBNViewMatrix.mul(T.vec3(n.xy.mul(k), z)).normalize();
    };
    return out;
  };
  ro.getMaterialCacheKey = function (this: Any) {
    const m = this.material;
    if (!m?.[SLOT] || !fits(m) || uberOf(m)) return key.call(this);
    const t = m.normalMap, was = t.format;
    t.format = THREE.RGBAFormat;
    try { return key.call(this) + MARK; } finally { t.format = was; }
  };
  return true;
}

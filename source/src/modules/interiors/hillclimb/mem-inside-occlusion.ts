
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';


type Any = any;
const T: Any = TSL;

const MARK = 'aoSecond';
const APART = 104729;

let on = false, node: Any = null;
const protos = new WeakSet<object>();

export const readsSecond = (m: THREE.Material) => on && m.userData?.[MARK] === true;

const laying = (t: THREE.Texture) => [t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.center.x, t.center.y, t.rotation, t.colorSpace,
  t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.mapping, t.format, t.type, +t.generateMipmaps, +t.flipY, +t.premultiplyAlpha].join();

export function occludeBySecond(m: THREE.MeshStandardMaterial, t: THREE.Texture): THREE.Texture | null {
  if (!on) return null;
  m.userData[MARK] = true;
  for (const o of [m.roughnessMap, m.metalnessMap]) if (o && o !== t && o.source === t.source && laying(o) === laying(t)) return o;
  return t;
}

function hookKey(proto: Any) {
  if (protos.has(proto)) return;
  protos.add(proto);
  const key = proto.getMaterialCacheKey;
  proto.getMaterialCacheKey = function (this: Any) {
    const m = this.material, t = m.aoMap;
    if (!t || !readsSecond(m)) return key.call(this);
    const was = t.channel;
    t.channel = 1;
    try { return key.call(this) + APART; } finally { t.channel = was; }
  };
}

export function shareOcclusion(renderer: unknown) {
  if (on) return true;
  const r = renderer as Any, O = r?._objects, NM: Any = (THREE as Any).NodeMaterial?.prototype;
  if (typeof O?.createRenderObject !== 'function' || typeof NM?.setupAmbientOcclusion !== 'function' || !T.replaceDefaultUV || !T.materialAO) return false;
  const first = O._renderObjects?.values?.().next?.().value;
  if (first) {
    const proto = Object.getPrototypeOf(first);
    if (typeof proto.getMaterialCacheKey !== 'function') return false;
    hookKey(proto);
  } else {
    const create = O.createRenderObject;
    O.createRenderObject = function (...a: Any[]) {
      if (this.createRenderObject !== create) O.createRenderObject = create;
      const ro = create.apply(this, a);
      hookKey(Object.getPrototypeOf(ro));
      ro.initialCacheKey = ro.getCacheKey();
      return ro;
    };
  }
  node = T.replaceDefaultUV(T.uv(1), T.materialAO);
  const setup = NM.setupAmbientOcclusion;
  NM.setupAmbientOcclusion = function (this: Any, b: Any) {
    const m = b.material;
    if (this.aoNode || !m?.aoMap || !readsSecond(m)) return setup.call(this, b);
    this.aoNode = node;
    try { return setup.call(this, b); } finally { this.aoNode = null; }
  };
  return (on = true);
}

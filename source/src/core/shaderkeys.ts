import * as THREE from 'three/webgpu';
import { reference } from 'three/tsl';
import { leanBuild } from './hillclimb/sweep-pipes-build.ts';

type Any = any;

const UNIFORMS = ['roughness', 'metalness', 'emissiveIntensity', 'envMapIntensity', 'aoMapIntensity', 'lightMapIntensity', 'bumpScale', 'displacementBias', 'displacementScale'];

const MAPS = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'specularColorMap', 'specularIntensityMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap'];

const sampled = (t: Any) => t?.isTexture === true && t.type === THREE.UnsignedByteType && !t.isDepthTexture && !t.isData3DTexture && !t.is3DTexture && !t.isRenderTargetTexture && !(t.minFilter === THREE.NearestFilter && t.magFilter === THREE.NearestFilter);

const mix = (h: number, v: number) => Math.imul(h ^ v, 16777619) >>> 0;
const format = (id: number, t: Any) => (t ? mix(mix(mix(id, t.type), t.minFilter), t.magFilter) : id);

function referenced(n: Any, m: Any) {
  let v: Any = n.isMaterialReferenceNode ? m : n.properties?.[0] === 'material' || n.properties?.[0] === '_sourceMaterial' ? { material: m, _sourceMaterial: m } : null;
  for (const p of n.properties ?? []) v = v?.[p];
  return v?.isTexture ? v : null;
}

export function steadyShaderKeys(r: Any) {
  leanBuild();
  const nodes = r._nodes, objects = r._objects;
  if (typeof nodes.getCustomProgramCacheKey !== 'function' || typeof objects?.createRenderObject !== 'function') return;

  const node: Any = THREE.Node.prototype, tex: Any = THREE.TextureNode.prototype;
  const getKey = node.getCacheKey, texKey = tex.customCacheKey, sample: Any = (reference as Any)('a', 'float'), Ref = sample.constructor;
  let current: Any = null;
  if (getKey && texKey && 'uniformType' in sample) {
    const steadyKey = function (this: Any, force?: boolean, ignores?: Set<Any> | null) {
      if (this instanceof Ref) return this.object === null && this.uniformType === 'texture' ? format(this.id, referenced(this, current)) : this.id;
      return getKey.call(this, force, ignores);
    };
    const steadyTex = function (this: Any) {
      const base = this.referenceNode ?? this;
      return base.updateType === 'object' ? this.id : texKey.call(this);
    };
    const custom = nodes.getCustomProgramCacheKey;
    nodes.getCustomProgramCacheKey = function (m: Any, scene: Any) {
      if (current || m === scene.overrideMaterial || !m.isNodeMaterial || nodes.get(m).cacheKeyVersion === m.version) return custom.call(this, m, scene);
      current = m;
      node.getCacheKey = steadyKey; tex.customCacheKey = steadyTex;
      try { return custom.call(this, m, scene); } finally { node.getCacheKey = getKey; tex.customCacheKey = texKey; current = null; }
    };
  }

  const create = objects.createRenderObject, zero: string[] = [], wrapped: Any[] = [], webgpu = r.backend?.isWebGPUBackend === true;
  objects.createRenderObject = function (...a: Any[]) {
    objects.createRenderObject = create;
    const ro = create.apply(this, a), proto = Object.getPrototypeOf(ro), was = proto.getMaterialCacheKey;
    if (typeof was !== 'function') return ro;
    proto.getMaterialCacheKey = function () {
      const m = this.material;
      for (const k of UNIFORMS) if (m[k] === 0) { m[k] = 1; zero.push(k); }
      if (webgpu) for (let i = 0; i < MAPS.length; i++) {
        const t = m[MAPS[i]];
        if (!t || (t.wrapS === THREE.RepeatWrapping && t.wrapT === THREE.RepeatWrapping && t.wrapR === THREE.RepeatWrapping) || !sampled(t)) continue;
        wrapped.push(t, t.wrapS, t.wrapT, t.wrapR);
        t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
      }
      try { return was.call(this); } finally {
        for (const k of zero) m[k] = 0;
        zero.length = 0;
        for (let i = 0; i < wrapped.length; i += 4) { const t = wrapped[i]; t.wrapS = wrapped[i + 1]; t.wrapT = wrapped[i + 2]; t.wrapR = wrapped[i + 3]; }
        wrapped.length = 0;
      }
    };
    ro.initialCacheKey = ro.getCacheKey();
    return ro;
  };
}

import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type Any = any;
const T: Any = TSL;

interface ShadowNodes { version: number; colorNode: Any; depthNode: Any; positionNode: Any }

function graph(color: Any, mask: Any): Any {
  const alpha = T.float(1).mul(T.reference('material.map', 'texture', null).a).mul(color.a);
  const node = T.Fn(([c]: Any[]) => { mask.not().discard(); return c; })(T.vec4(T.vec3(0), alpha));
  const key = node.id;
  node.getCacheKey = () => key;
  return node;
}

export function shareShadows(renderer: THREE.WebGPURenderer) {
  const r: Any = renderer, get = r?._getShadowNodes;
  if (typeof get !== 'function' || !(r._cacheShadowNodes instanceof WeakMap)) return;
  const shared = new Map<string, Any>();
  r._getShadowNodes = function (m: Any): ShadowNodes {
    const had: ShadowNodes | undefined = this._cacheShadowNodes.get(m);
    if (had && had.version === m.version) return had;
    const own: ShadowNodes = get.call(this, m), t = m.map, color = m.colorNode, mask = m.maskShadowNode;
    if (!m.surfTint || !own?.colorNode || !t?.isTexture || !color?.isNode || !mask?.isNode || m.castShadowNode?.isNode || m.transparent || !(m.alphaTest > 0)) return own;
    const k = `${color.id}|${mask.id}|${t.type}|${t.format}|${t.minFilter}|${t.magFilter}|${t.colorSpace}`;
    let node = shared.get(k);
    if (!node) shared.set(k, (node = graph(color, mask)));
    own.colorNode = node;
    return own;
  };
}

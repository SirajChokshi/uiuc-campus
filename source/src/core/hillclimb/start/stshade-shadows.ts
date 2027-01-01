import * as THREE from 'three/webgpu';

type Any = any;
interface ShadowNodes { version: number; colorNode: Any; depthNode: Any; positionNode: Any }
interface Shelf { next: WeakMap<object, Shelf>; graphs: Map<string, Any> }

const NONE = {}, shelf = (): Shelf => ({ next: new WeakMap(), graphs: new Map() });
const node = (n: Any) => (n && n.isNode ? n : NONE);

function kind(t: Any) {
  const plain = t.type === THREE.UnsignedByteType && !(t.minFilter === THREE.NearestFilter && t.magFilter === THREE.NearestFilter);
  return `${t.constructor.name}${t.isCubeTexture ? 'c' : ''}${t.isDepthTexture ? 'd' : ''}${t.colorSpace === THREE.SRGBColorSpace ? 's' : ''}${plain ? '' : `${t.type}/${t.format}/${t.minFilter}/${t.magFilter}`}`;
}

function kinds(m: Any) {
  let s = '';
  for (const k in m) { const t = m[k]; if (t !== null && typeof t === 'object' && t.isTexture === true) s += `${k}=${kind(t)};`; }
  return s;
}

export function shareShadowGraphs(r: Any) {
  const get = r?._getShadowNodes;
  if (typeof get !== 'function' || !(r._cacheShadowNodes instanceof WeakMap)) return;
  const root = shelf();
  r._getShadowNodes = function (m: Any): ShadowNodes {
    const had: ShadowNodes | undefined = this._cacheShadowNodes.get(m);
    if (had && had.version === m.version) return had;
    const own: ShadowNodes = get.call(this, m);
    if (!own?.colorNode) return own;
    const alpha = m.transparent === true || m.alphaTest > 0 || m.alphaHash === true;
    if (alpha && m.map?.isTexture) return own;
    const cast = node(m.castShadowNode);
    if (cast !== NONE) return own;
    let at = root;
    for (const n of [alpha ? node(m.colorNode) : NONE, node(m.maskShadowNode || m.maskNode)]) {
      let to = at.next.get(n);
      if (!to) at.next.set(n, (to = shelf()));
      at = to;
    }
    const k = kinds(m), graph = at.graphs.get(k);
    if (graph) own.colorNode = graph;
    else {
      const id = own.colorNode.id;
      own.colorNode.getCacheKey = () => id;
      at.graphs.set(k, own.colorNode);
    }
    return own;
  };
}

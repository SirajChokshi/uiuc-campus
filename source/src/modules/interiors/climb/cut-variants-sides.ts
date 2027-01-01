

import * as THREE from 'three/webgpu';


type Any = any;

const MARK = '_anySide';

const renderers = new WeakSet<object>(), protos = new WeakSet<object>();
let on = false;

export const anySide = (m: unknown): boolean => on && (m as Any)?.[MARK] === true;

export function shareAllSides<T extends THREE.Material>(m: T): T {
  if (!(m as Any).flatShading && !(m as Any).wireframe) (m as Any)[MARK] = true;
  return m;
}

function both<R>(m: Any, f: () => R): R {
  const was = m.side;
  if (was === THREE.DoubleSide) return f();
  m.side = THREE.DoubleSide;
  try { return f(); } finally { m.side = was; }
}

function hookKey(proto: Any) {
  if (protos.has(proto) || typeof proto.getMaterialCacheKey !== 'function') return;
  protos.add(proto);
  const key = proto.getMaterialCacheKey;
  proto.getMaterialCacheKey = function (this: Any) {
    const m = this.material;
    return anySide(m) ? both(m, () => key.call(this)) : key.call(this);
  };
}

export function shareSidesOn(renderer: unknown): boolean {
  const r = renderer as Any, be = r?.backend, pu = be?.pipelineUtils, O = r?._objects, N = r?._nodes;
  if (be?.isWebGPUBackend !== true) return false;
  if (renderers.has(r)) return true;
  if ([O?.createRenderObject, N?._createNodeBuilder, pu?._getPrimitiveState].some((f) => typeof f !== 'function')) return false;
  renderers.add(r);

  const first = O._renderObjects?.values?.().next?.().value;
  if (first) hookKey(Object.getPrototypeOf(first));
  else {
    const create = O.createRenderObject;
    let done = false;
    O.createRenderObject = function (...a: Any[]) {
      const ro = create.apply(this, a);
      if (!done) { done = true; hookKey(Object.getPrototypeOf(ro)); ro.initialCacheKey = ro.getCacheKey(); }
      return ro;
    };
  }

  const make = N._createNodeBuilder;
  N._createNodeBuilder = function (this: Any, ro: Any, m: Any) {
    const b = make.call(this, ro, m);
    if (anySide(m)) { const run = b.build; b.build = function () { return both(m, () => run.call(this)); }; }
    return b;
  };


  const prim = pu._getPrimitiveState;
  pu._getPrimitiveState = function (this: Any, o: Any, g: Any, m: Any) {
    if (m?.side !== THREE.BackSide || !anySide(m)) return prim.call(this, o, g, m);
    const d = both(m, () => prim.call(this, o, g, m));
    d.cullMode = 'front';
    return d;
  };
  return (on = true);
}

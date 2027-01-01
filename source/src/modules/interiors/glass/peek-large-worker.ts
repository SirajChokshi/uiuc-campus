import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { reduce, type ThinJob } from './peek-thin.ts';

const scope = self as unknown as Worker;
scope.onmessage = async (e: MessageEvent<ThinJob>) => {
  if (MeshoptSimplifier.supported) await MeshoptSimplifier.ready.catch(() => {});
  const steps = reduce(e.data);
  for (;;) {
    const s = steps.next();
    if (s.done) { scope.postMessage(s.value, (s.value ?? []).flatMap((a) => (!a ? [] : a instanceof Uint32Array ? [a.buffer as ArrayBuffer] : a.pos ? [a.idx.buffer as ArrayBuffer, a.pos.buffer as ArrayBuffer] : [a.idx.buffer as ArrayBuffer]))); return; }
  }
};

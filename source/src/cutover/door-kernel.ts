import type { Any } from './api.ts';


const pending = new WeakMap<object, Promise<void>>();

function allocate(r: Any, store: Any) {
  const compute = r.compute;
  r.compute = () => {};
  try { store.fill(); } finally { r.compute = compute; }
}

function dispatch(r: Any, store: Any) {
  const pass = store.pass;
  if (typeof pass?.updateBefore !== 'function') return;
  const draw = pass.updateBefore, own = Object.hasOwn(pass, 'updateBefore');
  pass.updateBefore = () => false;
  try { r.compute(store.kernel, [1, 1, 1]); } finally { if (own) pass.updateBefore = draw; else delete pass.updateBefore; }
}

export function warmStore(r: Any, store: Any): Promise<void> | null {
  if (typeof store?.fill !== 'function') return null;
  const k = store.kernel, P = r._pipelines, B = r._bindings, N = r._nodes, be = r.backend;
  if (!k?.isComputeNode || !be?.isWebGPUBackend || typeof P?.getForCompute !== 'function' || typeof B?.getForCompute !== 'function' || typeof be.compute !== 'function' || typeof N?.updateForCompute !== 'function') return null;
  allocate(r, store);
  const had = pending.get(k);
  if (had) return had;
  if (P.has(k)) return null;
  const flight: Promise<unknown>[] = [];
  let pipe: Any;
  try {
    N.updateForCompute(k); B.updateForCompute(k);
    pipe = P.getForCompute(k, B.getForCompute(k), flight);
  } catch (e) { console.warn('[door] depth store not warmed', e); return null; }
  if (!flight.length) return null;
  const run = be.compute, own = Object.hasOwn(be, 'compute');
  let live = true;
  const guard = function (this: Any, group: Any, node: Any, bindings: Any, p: Any, size: Any) {
    if (live && p === pipe) {
      const d = be.get(p);
      if (!d.pipeline && !d.error) be.createComputePipeline(p, bindings, null);
    }
    return run.call(this, group, node, bindings, p, size);
  };
  be.compute = guard;
  const job = Promise.allSettled(flight).then(() => {
    live = false;
    pending.delete(k);
    if (be.compute === guard) { if (own) be.compute = run; else delete be.compute; }
    if (r._isDeviceLost || !store.room) return;
    try { dispatch(r, store); } catch (e) { console.warn('[door] depth store not warmed', e); }
  });
  pending.set(k, job);
  return job;
}

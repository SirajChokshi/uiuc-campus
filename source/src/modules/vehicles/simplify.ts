import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';

let ready = false;
export const simplifierReady: Promise<void> = S.supported ? S.ready.then(() => { ready = true; }, () => {}) : Promise.resolve();
export const canSimplify = () => ready;

export interface Keep { data: Float32Array; stride: number; weights: number[] }

export function reduce(idx: Uint32Array, pos: Float32Array, target: number, error = 1, keep?: Keep): Uint32Array {
  const goal = Math.max(1, Math.floor(target)) * 3;
  if (idx.length <= goal) return idx;
  const fits = (r: Uint32Array) => r.length > 0 && r.length <= goal * 1.1 + 6;
  const collapse = (prune: boolean) => {
    const flags: ('Permissive' | 'Prune')[] = prune ? ['Permissive', 'Prune'] : ['Permissive'];
    return (keep ? S.simplifyWithAttributes(idx, pos, 3, keep.data, keep.stride, keep.weights, null, goal, error, flags) : S.simplify(idx, pos, 3, goal, error, flags))[0];
  };
  let best = collapse(false);
  if (fits(best) || error < 1) return best.length ? best : idx;
  for (const run of [() => collapse(true), () => S.simplifySloppy(idx, pos, 3, null, goal, 1)[0]]) {
    const r = run();
    if (r.length && (r.length < best.length || !best.length)) best = r;
    if (fits(best)) break;
  }
  return best.length ? best : idx;
}

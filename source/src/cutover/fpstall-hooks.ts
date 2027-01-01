import type * as THREE from 'three/webgpu';
import { aheadOf as offered, type Preparer, type Request } from '../core/prepare-ahead.ts';



export * from '../core/prepare-ahead.ts';

export const fpHooks: {
  root?: THREE.Object3D;
  fetch?: () => void;
  parts: Set<THREE.Object3D>;
  told?: () => void;
  coming?: boolean;
} = { parts: new Set() };

export function offerFirstPerson(root: THREE.Object3D, fetch: () => void) { fpHooks.root = root; fpHooks.fetch = fetch; }

let redress: (() => void) | null = null;
const dress = () => { try { redress?.(); } catch {   } };
const taker = { prepare(q: Request) { const had = fpHooks.parts.size; for (const o of q.roots) if (o) fpHooks.parts.add(o); if (fpHooks.parts.size > had) dress(); fpHooks.told?.(); return null; } } as unknown as Preparer;

export const aheadOf = (r: THREE.WebGPURenderer | undefined): Preparer | null => offered(r) ?? (fpHooks.told ? taker : null);

const sleeved = new WeakMap<object, boolean>();
export const tellSleeves = (g: object, on: boolean) => { sleeved.set(g, on); };
export const seldom = (g: object) => sleeved.get(g) === false;

export function tellCloth(m: THREE.Mesh, sleeves: boolean) {
  const g = m.geometry;
  if (!g.attributes.position || sleeved.get(g) === sleeves) return;
  sleeved.set(g, sleeves);
  fpHooks.parts.add(m);
  fpHooks.told?.();
}
export function awaitCloth(ready: Promise<unknown> | null, again: () => void) {
  if (!fpHooks.told) return;
  redress = again;
  if (!ready || fpHooks.coming) return;
  fpHooks.coming = true;
  void ready.then(() => { fpHooks.coming = false; dress(); fpHooks.told?.(); }, () => { fpHooks.coming = false; });
}

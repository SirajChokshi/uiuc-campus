import type { PRoom } from '../plan.ts';

export const homely = new WeakSet<PRoom>();
export const noExitSign = (r: PRoom | undefined) => !!r && homely.has(r);

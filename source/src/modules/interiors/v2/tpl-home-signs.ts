import type { Door } from '../plan.ts';

const unsigned = new WeakSet<Door>();
export const unsign = (d: Door) => { unsigned.add(d); };
export const isUnsigned = (d: Door) => unsigned.has(d);

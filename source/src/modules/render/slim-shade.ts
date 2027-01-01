import type { N } from './tsl.ts';

const factors = new WeakSet<object>();
export const shadeFactor = (n: N): N => { factors.add(n); return n; };
export const isShadeFactor = (n: N) => factors.has(n);

const spared = new WeakSet<object>();
export const spare = (v: object) => { spared.add(v); };
export const unspare = (v: object) => { spared.delete(v); };
export const isSpared = (v: object) => spared.has(v);

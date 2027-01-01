interface KeptSolid { desc: { enabled: boolean }; now: unknown }
const kept = new WeakMap<object, KeptSolid>();

export const noteKeptSolid = (c: object, s: KeptSolid | null) => { if (s) kept.set(c, s); else kept.delete(c); };
export const keptSolid = (c: object) => kept.get(c);

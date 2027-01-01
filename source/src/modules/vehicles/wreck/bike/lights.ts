import type { Harm } from './harm.ts';

const HEAD = 1, TAIL = 2 | 4;
const hurt = new WeakMap<object, Harm>();

export const noteLamps = (v: object, h: Harm | null) => { if (h) hurt.set(v, h); else hurt.delete(v); };

export function litMask(v: object, mask: number) {
  const h = hurt.get(v);
  return h ? mask & ~((h.dead(0) ? HEAD : 0) | (h.dead(1) ? TAIL : 0)) : mask;
}

import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';

export interface Companion {
  name: string;
  role: string;
  at(): V3 | null;
  with(): boolean;
}

const all = new Map<object, Companion>();

export const tagOf = (c: Pick<Companion, 'name' | 'role'>) => (c.role ? `${c.name}, ${c.role}` : c.name);

export function addCompanion(owner: object, c: Companion) {
  all.set(owner, c);
  return () => { if (all.get(owner) === c) all.delete(owner); };
}

export const companions = (): Iterable<Companion> => all.values();

export interface Company {
  text: string;
  lead?: XZ;
}

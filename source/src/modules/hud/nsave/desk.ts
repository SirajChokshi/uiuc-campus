import type { XZ } from '../../../core/data.ts';
import type { Spot } from '../places.ts';

const desks = new Map<string, XZ>();

export function setDesk(id: string, at: XZ) { desks.set(`m:${id}`, at); }
export function toDesk(s: Spot): Spot { const at = desks.get(s.id); return at ? { ...s, at } : s; }

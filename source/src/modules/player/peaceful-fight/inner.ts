import { noOffer } from './block.ts';
import type { Result } from '../brawl/api.ts';
import type { Lendable, Offered } from '../brawl/lend.ts';
import type { MeleeBody } from '../melee/api.ts';

export const noBlow = (): Result => ({ outcome: 'blocked', damage: 0 });

export function sendBack(body: MeleeBody | null | undefined): null {
  try { body?.back?.('released'); } catch (e) { console.warn('[melee] refused', e); }
  return null;
}

export class Wards {
  readonly all = new Set<Offered>();
  private by = new WeakMap<object, Offered>();

  add(who: Lendable): () => void {
    if (!who || typeof who !== 'object') return noOffer();
    const o: Offered = { who, opts: {} }, was = this.by.get(who);
    if (was) this.all.delete(was);
    this.by.set(who, o);
    this.all.add(o);
    return () => { this.all.delete(o); if (this.by.get(who) === o) this.by.delete(who); };
  }
}

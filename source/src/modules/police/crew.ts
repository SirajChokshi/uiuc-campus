import type { Appearance, Character, CharactersService } from '../characters/api.ts';
import type { Vehicle } from '../vehicles/api.ts';

export class Crews {
  private aboard = new WeakMap<Vehicle, Appearance[]>();
  out(C: CharactersService, v: Vehicle, left: number, any: Appearance): Appearance {
    let list = this.aboard.get(v);
    if (!list) this.aboard.set(v, (list = []));
    while (list.length < left) {
      const who = list.length ? C.resolve?.(any) ?? any : C.driver?.(v, { ...any, seed: v.id * 7919 }) ?? any;
      list.push(who);
      any = { ...any, seed: (any.seed ?? 0) + 1 };
    }
    list.length = left;
    return list[left - 1];
  }
  in(C: CharactersService, v: Vehicle, aboard: number, who: Appearance | undefined) {
    if (!who) return;
    const list = this.aboard.get(v) ?? [];
    list.length = Math.min(list.length, aboard);
    if (!list.length) C.setDriver?.(v, who);
    list.push(who);
    this.aboard.set(v, list);
  }
}

export interface Pursuer { position: { x: number; z: number }; state?: string; ch?: Character }

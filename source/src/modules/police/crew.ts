import type { Appearance, Character, CharactersService } from '../characters/api.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { driverOf, givenGender, newOfficer, settle, uniformed } from './people-cops/persona.ts';

export const adopted = new WeakSet<Vehicle>();

export class Crews {
  private aboard = new WeakMap<Vehicle, Appearance[]>();
  private fresh = new Set<Vehicle>();
  private spare: Appearance[][] = [];
  private walkers: { who: Appearance; v?: Vehicle }[] = [];
  private indoor: Appearance[] = [];
  private parted = new WeakSet<Vehicle>();
  private at = NaN;
  out(C: CharactersService, v: Vehicle, left: number, any: Appearance): Appearance {
    let list = this.aboard.get(v);
    if (!list) this.aboard.set(v, (list = []));
    while (list.length < left) {
      const given = givenGender(any), who = list.length ? settle(C, any) : this.parted.delete(v) ? this.another(C, v, any) : driverOf(C, v, given);
      list.push(who);
      if (list.length > 1) any = newOfficer(C, (any.seed ?? 0) + 1, { gender: given });
    }
    list.length = left;
    return list[left - 1];
  }
  in(C: CharactersService, v: Vehicle, aboard: number, who: Appearance | undefined) {
    if (!who) return;
    const list = this.aboard.get(v) ?? [];
    list.length = Math.min(list.length, aboard);
    const k = uniformed(C, who);
    if (!list.length) { C.setDriver?.(v, k); this.parted.delete(v); }
    list.push(k);
    this.aboard.set(v, list);
  }
  private another(C: CharactersService, v: Vehicle, any: Appearance) {
    const who = settle(C, any);
    C.setDriver?.(v, who);
    return who;
  }
  driver(C: CharactersService, v: Vehicle): Appearance {
    const list = this.aboard.get(v);
    if (list?.length) return list[0];
    return this.out(C, v, 1, newOfficer(C, v.id * 7919));
  }
  of(v: Vehicle): readonly Appearance[] { return this.aboard.get(v) ?? []; }
  seat(C: CharactersService, v: Vehicle, crew: number, now: number) {
    this.tick(now);
    if (adopted.has(v)) { this.aboard.delete(v); this.out(C, v, Math.max(1, crew), newOfficer(C, (v.id * 7919 + 307) % 1e6)); return; }
    const spare = this.spare.pop();
    if (spare) { this.move(C, spare, v, crew); return; }
    this.aboard.set(v, [driverOf(C, v, newOfficer(C, v.id * 7919).gender)]);
    this.out(C, v, Math.max(1, crew), newOfficer(C, (v.id * 7919 + 307) % 1e6));
    this.fresh.add(v);
  }
  gone(C: CharactersService, v: Vehicle, crew: number, now: number, crewOf: (v: Vehicle) => number): Vehicle | null {
    this.tick(now);
    if (this.fresh.delete(v)) return null;
    const list = (this.aboard.get(v) ?? []).slice(0, crew);
    if (!list.length) return null;
    const to = this.fresh.values().next().value;
    if (!to) { this.spare.push(list); return null; }
    this.fresh.delete(to);
    this.move(C, list, to, crewOf(to));
    return to;
  }
  left(who: Appearance, now: number, v?: Vehicle) { this.tick(now); this.walkers.push({ who, v }); }
  came(list: Appearance[]) { this.indoor = list.slice(); }
  again(now: number, C?: CharactersService) {
    this.tick(now);
    const k = this.walkers.pop();
    if (!k) return this.indoor.shift() ?? null;
    const list = k.v && this.aboard.get(k.v);
    if (list) {
      const i = list.findIndex((a) => a === k.who || (!!a.identity && a.identity === k.who.identity));
      if (i >= 0) list.splice(i, 1);
      if (i === 0) { if (list.length) C?.setDriver?.(k.v!, list[0]); else this.parted.add(k.v!); }
    }
    return k.who;
  }
  forget() { this.indoor = []; this.walkers = []; this.spare = []; this.fresh.clear(); }
  private move(C: CharactersService, list: Appearance[], v: Vehicle, crew: number) {
    this.aboard.set(v, list.slice());
    C.setDriver?.(v, list[0]);
    this.out(C, v, Math.max(1, crew), newOfficer(C, (v.id * 7919 + 307) % 1e6));
  }
  private tick(now: number) {
    if (now === this.at) return;
    this.at = now; this.fresh.clear(); this.spare = []; this.walkers = [];
  }
}

export interface Pursuer { position: { x: number; z: number }; state?: string; ch?: Character; look?: Appearance }

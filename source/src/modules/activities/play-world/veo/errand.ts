import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { questWorld, type After, type QuestSet } from '../index.ts';
import { awayFrom, take, xz } from './keep.ts';

export interface Extra {
  ch: Character; at: XZ; yaw: number; goal?: XZ;
  play(a: Anim): void; go(to: XZ, pace: number): void; step(dt: number, face?: XZ): boolean; remove(): void;
  hand(out: THREE.Vector3, hang: number, reach?: number): THREE.Vector3;
}
interface Kept<E extends Extra> { e: E; set: QuestSet; id: string; t: number; off: boolean; item?: THREE.Object3D; hang: number; after: After }

export const CROSS_KEY = 'veo:cross:course', START_KEY = 'veo:cross:start';
export const startSet = (at: XZ) => ({ key: START_KEY, area: { at, r: 15 }, layout: '1', indoor: false });
const setOf = (h: PackHost, key: string, at: XZ) => { const w = questWorld(h.ctx), s = w.find(key); return s?.held ? s : take(w, key, at, 15); };
const kept = new WeakMap<Extra, Kept<Extra>>();

function claim<E extends Extra>(h: PackHost, set: QuestSet, id: string, at: XZ, make: () => E | undefined, after: After): E | undefined {
  const w = questWorld(h.ctx);
  let key = id;
  const old = set.get<Kept<E>>(id);
  if (old && dist(old.e.at, at) > 40 && (w.seen(old.e.at, 1) || w.seen(at, 1))) key = `${id}2`;
  const k = set.keep<Kept<E> | null>(key, {
    at: (q) => q!.e.at, size: 1, after, blocks: false,
    build: () => { const e = make(); if (!e) return null; const q: Kept<E> = { e, set, id: key, t: 0, off: false, hang: 0, after }; kept.set(e, q as Kept<Extra>); return q; },
    reuse: (q) => {
      const e = q!.e, d = dist(e.at, at);
      q!.item?.removeFromParent(); q!.item = undefined; q!.after = after;
      e.goal = undefined; e.play('idle');
      if (d > 40) e.at = [at[0], at[1]]; else if (d > 0.8) e.go(at, d > 6 ? 4.4 : 2);
    },
    rest: (q) => { q!.t = 0; q!.off = false; if (q!.after !== 'stay') { q!.e.goal = undefined; q!.e.play('idle'); } },
    idle: (q, dt) => {
      const e = q!.e, me = h.here;
      q!.t += dt;
      if (q!.after !== 'stay' && !e.goal && q!.t > (q!.off ? 15 : 2.5)) { q!.off = true; q!.t = 2.5; e.go(awayFrom(h.sites, e.at, me), 1.5); }
      if (e.goal || dist(e.at, me) < 80) e.step(dt, q!.after === 'stay' && !e.goal && dist(e.at, me) < 15 ? me : undefined);
      if (q!.item) { e.hand(q!.item.position, q!.hang); q!.item.rotation.set(0, e.yaw + Math.PI / 2, 0); }
    },
    drop: (q) => { q!.item?.removeFromParent(); q!.e.remove(); },
  });
  return k?.e;
}

export function friendAt<E extends Extra>(h: PackHost, at: XZ, make: () => E | undefined, after: After = 'leave') {
  return claim(h, setOf(h, START_KEY, at), 'friend', at, make, after);
}
export const friendIn = <E extends Extra>(h: PackHost, set: QuestSet, at: XZ, make: () => E | undefined) => claim(h, set, 'friend', at, make, 'stay');
export const robinAt = <E extends Extra>(h: PackHost, at: XZ, make: () => E | undefined) => claim(h, setOf(h, CROSS_KEY, at), `robin@${Math.round(at[0] / 20)},${Math.round(at[1] / 20)}`, at, make, 'leave');

export function part(e: Extra, item?: THREE.Object3D, hang = 0) {
  const q = kept.get(e);
  if (!q) { e.remove(); return; }
  if (item) { q.item = item; q.hang = hang; }
  q.after = 'leave';
  q.set.release(q.id, 'leave');
}

const racks = new Map<Vehicle, { r: THREE.Object3D; h: PackHost }>();
export function rackFor(h: PackHost, v: Vehicle, make: () => THREE.Object3D): THREE.Object3D {
  let k = racks.get(v);
  if (!k) { racks.set(v, (k = { r: make(), h })); v.object.add(k.r); }
  return k.r;
}
let clock = 0;
export function tendRacks(dt: number) {
  if (!racks.size || (clock -= dt) > 0) return;
  clock = 1;
  for (const [v, k] of racks) if (!k.h.ctx.services.vehicles.all.includes(v) || dist(xz(v), k.h.here) > 420) { k.r.removeFromParent(); racks.delete(v); }
}

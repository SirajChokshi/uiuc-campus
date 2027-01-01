
import type * as THREE from 'three/webgpu';
import type { Pixels } from '../pixels.ts';
import { coverOf, type Cover } from '../realism/sctrees-pixels.ts';

export class Users {
  private of = new Map<string, Set<string>>();
  add(half: string, key: string) { (this.of.get(key) ?? this.of.set(key, new Set()).get(key)!).add(half); }
  sole(key: string) { return this.of.get(key)?.size === 1; }
}

interface Spare { store: WeakMap<THREE.Texture, Pixels>; cut: boolean; cover?: Cover }
const spare = new WeakMap<THREE.Texture, Spare>();

export function spareLater(t: THREE.Texture, store: WeakMap<THREE.Texture, Pixels>, cut: boolean, cover?: Cover) {
  spare.set(t, { store, cut, cover });
}

export function letGo(t: THREE.Texture) {
  const s = spare.get(t), px = s?.store.get(t);
  if (!s || !px) return;
  if (s.cut) s.cover ??= coverOf(px);
  s.store.delete(t);
}

export const coverLeft = (t: THREE.Texture) => spare.get(t)?.cover;

import type * as THREE from 'three/webgpu';
import type { KitFamily } from './look.ts';

export interface KitWear { of: KitFamily; hair?: boolean; hairLum?: number; faceLum?: number }
export interface Worn { kit: KitWear; mask?: THREE.Texture }

const worn = new WeakMap<object, Worn>();
export const noteWorn = (g: THREE.BufferGeometry, w: Worn) => { worn.set(g.userData, w); };
export const wornBy = (g: THREE.BufferGeometry | undefined) => (g ? worn.get(g.userData) : undefined);

interface Graphs { skins: Map<string, unknown> }
let on = false;
const own = new WeakMap<object, Graphs>(), marked = new WeakSet<object>();
export const kitNext = (yes: boolean) => { on = yes; };
export const shaping = (g: object) => marked.has(g);
export function kitGraphs<G extends Graphs>(g: G): G {
  if (!on) return g;
  let d = own.get(g);
  if (!d) { d = { ...g, skins: new Map() }; own.set(g, d); marked.add(d); }
  return d as G;
}

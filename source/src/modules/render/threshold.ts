import type * as THREE from 'three/webgpu';
import type { Polygon } from '../../core/data.ts';
import { smooth } from './weather.ts';

const ADAPT = 1.2;

type Look = Record<string, { value: any }>;
type Value = number | THREE.Vector3;
const copy = (v: Value): Value => (typeof v === 'number' ? v : v.clone());

export const isOpen = (floor: { group?: THREE.Object3D } | null | undefined) => floor?.group?.userData?.open === true;

export const isWalked = (floor: { group?: THREE.Object3D } | null | undefined) => floor?.group?.userData?.walked === true;

export function enclosure(rooms: { polygon?: Polygon }[] | undefined): Polygon[] {
  return (rooms ?? []).map((r) => r?.polygon).filter((q): q is Polygon => !!q && q[0]?.length > 2);
}

export class Adaptation {
  private t = 0;
  private k = 1;
  private inside = false;
  private from: Record<string, Value> = {};
  private shown: Record<string, Value> = {};
  get value() { return smooth(0, 1, this.t); }
  step(inside: boolean, dt: number, snap: boolean) {
    const was = this.t, want = inside ? 1 : 0, moving = this.k < 1;
    if (inside !== this.inside) { this.inside = inside; this.from = this.shown; this.shown = {}; this.k = 0; }
    if (snap) { this.t = want; this.k = 1; return this.t !== was || moving; }
    this.t = inside ? Math.min(1, was + dt / ADAPT) : Math.max(0, was - dt / ADAPT);
    this.k = Math.min(1, this.k + dt / ADAPT);
    return this.t !== was;
  }
  blend(look: Look) {
    const k = smooth(0, 1, this.k);
    for (const n in look) {
      const u = look[n], a = this.from[n];
      if (k < 1 && a !== undefined) {
        if (typeof a === 'number') u.value = a + (u.value - a) * k; else u.value.lerpVectors(a, u.value, k);
      }
      const s = this.shown[n];
      if (s === undefined || typeof s === 'number') this.shown[n] = copy(u.value); else s.copy(u.value);
    }
  }
}

export const held = (adapted: number) => Math.max(adapted, 1e-3);

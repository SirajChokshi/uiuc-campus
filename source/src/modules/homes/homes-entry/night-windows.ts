

import type * as THREE from 'three/webgpu';
import { obj } from '../meta.ts';

export interface NightLook {
  color?: number;
  metalness?: number;
  roughness?: number;
  glow?: number;
}

interface Home { id: string; extra?: unknown }
interface Tuned { home: string; part: string; since: number; material: string; metalness: number; roughness: number; look: NightLook }

const WESTON = { home: 'home_weston', part: 'peak-weston-ext', since: 22 };
export const TUNED: Tuned[] = [
  { ...WESTON, material: 'window_reflect', metalness: 0.45, roughness: 0.25, look: { color: 0.55, metalness: 0, roughness: 0.12, glow: 1.35 } },
  { ...WESTON, material: 'lit_window_far', metalness: 0, roughness: 0.75, look: { color: 0.55, roughness: 0.12, glow: 1.6 } },
  { home: 'home_healey', part: 'healey-true-ext', since: 20, material: 'kit_window', metalness: 0.3, roughness: 0.08, look: { metalness: 0, roughness: 0.85 } },
  { home: 'home_john', part: 'j3-ext', since: 67, material: 'window_reflect_blinds', metalness: 1, roughness: 1, look: { color: 0.7, metalness: 0, roughness: 10.6, glow: 0.88 } },
];

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const value = (v: unknown, most: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, most) : undefined);

interface Day { color: THREE.Color; metalness: number; roughness: number }
const authored = new WeakMap<THREE.Material, Day>();
const dayOf = (m: THREE.MeshStandardMaterial): Day => {
  let d = authored.get(m);
  if (!d) authored.set(m, (d = { color: m.color.clone(), metalness: m.metalness, roughness: m.roughness }));
  return d;
};

export function nightLook(home: Home | undefined, m: THREE.MeshStandardMaterial): NightLook | null {
  if (m.transparent || !m.map) return null;
  if (m.userData?.nightLook !== undefined) {
    const x = obj(m.userData.nightLook);
    return { color: value(x.color, 4), metalness: value(x.metalness, 1), roughness: value(x.roughness, 16), glow: value(x.glow, 4) };
  }
  const t = TUNED.find((q) => q.home === home?.id && q.material === m.name);
  if (!t || !(Number(obj(obj(obj(obj(home!.extra).build).parts)[t.part]).version) >= t.since)) return null;
  const d = dayOf(m);
  return near(t.metalness, d.metalness) && near(t.roughness, d.roughness) ? t.look : null;
}

export function dusk(night: number) {
  const t = Math.min(1, Math.max(0, (night - 0.12) / 0.48));
  return t * t * (3 - 2 * t);
}

const mix = (a: number, b: number | undefined, t: number) => (b === undefined || t <= 0 ? a : t >= 1 ? b : a + (b - a) * t);

export class NightWindows {
  private list: { m: THREE.MeshStandardMaterial; day: Day; look: NightLook }[] = [];
  private at = -1;
  private home: Home | undefined;
  constructor(home?: Home) { this.home = home; }

  add(m: THREE.MeshStandardMaterial) {
    const look = nightLook(this.home, m);
    if (look) this.list.push({ m, day: dayOf(m), look });
  }

  glow(m: THREE.Material) {
    for (const q of this.list) if (q.m === m) return mix(1, q.look.glow, this.at);
    return 1;
  }

  follow(night: number) {
    const t = dusk(night);
    if (t === this.at) return;
    this.at = t;
    for (const { m, day, look } of this.list) {
      m.color.copy(day.color).multiplyScalar(mix(1, look.color, t));
      m.metalness = mix(day.metalness, look.metalness, t);
      m.roughness = mix(day.roughness, look.roughness, t);
    }
  }

  free() { this.at = -1; this.follow(0); }
}

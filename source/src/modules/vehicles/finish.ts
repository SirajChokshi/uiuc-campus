import type * as THREE from 'three';
import type { AssetEntry } from '../../core/assets.ts';
import { isHifi } from '../../core/hifi.ts';
import { L } from './mesh.ts';

export const FINISH = { none: 0, paint: 1, trim: 2, wheel: 3, cabin: 4, lamp: 5 } as const;
export const FINISH_STEP = 16;

const CARS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi']);
export const isDetailedCar = (e: AssetEntry, role: string) => isHifi(e) && CARS.has(role);

export function finishFor(src: THREE.MeshStandardMaterial, node: string, ch: number, wheel: boolean): number {
  if (src.alphaTest > 0 || ch === L.emA || ch === L.emB || ch === L.always) return FINISH.none;
  if (ch) return FINISH.lamp;
  if (src.name.startsWith('paint')) return FINISH.paint;
  if (wheel) return FINISH.wheel;
  return node === 'steer' || /interior|cabin|seat|dash|upholst/i.test(src.name) ? FINISH.cabin : FINISH.trim;
}

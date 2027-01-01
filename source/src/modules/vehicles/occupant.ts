import type { Appearance } from '../characters/api.ts';
import type { Car } from './vehicle.ts';

export function occupantOf(v: Pick<Car, 'id' | 'kind' | 'spec'>): Appearance {
  return { seed: v.id * 7919, outfit: v.kind === 'police' ? 'police' : v.spec.two ? 'student' : v.spec.mass > 2500 ? 'staff' : 'casual', backpack: !!v.spec.two };
}

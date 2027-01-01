import type { Any } from './api.ts';

export interface Street {
  cars: ((x: number, y: number, z: number, car: Any) => boolean) | null;
  keep: (() => boolean) | null;
  readonly allowed: boolean;
  readonly drawn: boolean;
}

export const street: { -readonly [K in keyof Street]: Street[K] } = { cars: null, keep: null, allowed: false, drawn: false };

import type { XZ } from '../../../core/data.ts';
import type { Gender } from '../../characters/api.ts';
import type { Ped } from '../api.ts';

export type Temper = 'meek' | 'usual' | 'lively' | 'rowdy';

export interface Lodger {
  temper: Temper;
  gender?: Gender;
  role?: string;
  floor?: number;
  taken?(): void;
  back?(): void;
}

export interface Lodging {
  lodger(ped: Ped): Lodger | null;
  open?(x: number, z: number, y?: number): boolean;
  way?(from: XZ, to: XZ): XZ[] | null;
}

export interface Lodgers {
  house(l: Lodging): () => void;
  roused(ped: Ped): boolean;
  settle(ped: Ped): void;
}

declare module '../api.ts' {
  interface PedestriansService {
    lodgers?: Lodgers;
  }
}

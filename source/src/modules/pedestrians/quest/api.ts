import type { XZ } from '../../../core/data.ts';
import type { Actor } from '../actors/api.ts';
import type { Ped } from '../api.ts';

export type PedArea = { x: number; z: number; r: number } | { path: readonly XZ[]; r: number };

export interface Adopted {
  readonly ped: Ped;
  release(): Actor | null;
}

declare module '../api.ts' {
  interface PedestriansService {
    keepOutArea?(area: PedArea): () => void;
    densityIn?(area: PedArea, share: number): () => void;
    adopt?(actor: Actor): Adopted | null;
  }
}

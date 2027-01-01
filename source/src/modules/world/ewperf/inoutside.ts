import type { Occlusion } from '../../../core/occlusion.ts';

export type Walls = Pick<Occlusion, 'hidesBox' | 'revision'>;

export function innerWalls(walls: Occlusion | null): Walls | null {
  return walls && walls.enclosed?.occupied && !walls.allowed() ? walls : null;
}

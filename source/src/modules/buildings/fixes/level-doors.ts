import type { Entrance } from '../../../core/data.ts';

const LEVEL = new Set([
  'osm:way/1357930473',
]);

export const atGrade = (id: string, main: boolean, e: Entrance) => main && e.steps === 0 && LEVEL.has(id);

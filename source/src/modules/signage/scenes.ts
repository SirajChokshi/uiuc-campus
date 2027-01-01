import { VARIANTS, type Scene } from './style.ts';
const SCENES = Object.keys(VARIANTS) as Scene[];
export const ROOM = { rx: 1.33, rz: 2.6, rm: 0.75, rf: 7, back: 2.0 };
export const GRID = 8, ROWS = Math.ceil(SCENES.reduce((t, s) => t + VARIANTS[s], 0) / GRID), CELLS = GRID * ROWS;
const FIRST = {} as Record<Scene, number>;
SCENES.reduce((t, s) => (FIRST[s] = t) + VARIANTS[s], 0);

export const sceneCell = (s: Scene, v = 0) => {
  const i = FIRST[s] + (v % VARIANTS[s]);
  return [(i % GRID) / GRID, 1 - (Math.floor(i / GRID) + 1) / ROWS, 1 / GRID, 1 / ROWS];
};

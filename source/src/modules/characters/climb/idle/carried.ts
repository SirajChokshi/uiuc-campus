import { WORLD } from '../../motionfx/controls.ts';

let until = -Infinity;

export function carrying() { until = WORLD.time + 0.3; }
export const carries = () => WORLD.time < until && until - WORLD.time <= 0.31;

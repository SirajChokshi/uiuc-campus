


import { fl } from '../shade-gpu.js';

export const UPRIGHT = 0.5;

let on = true;
export const xgasOn = (Q) => Q?.get?.('xgas') !== '0';
export const setXgas = (Q) => { on = xgasOn(Q); };

export const barriers = (w, n) => (on ? `select(${w}, vec3f(${w}.x, 0.0, ${w}.z), abs(${n}.y) < ${fl(UPRIGHT)})` : w);

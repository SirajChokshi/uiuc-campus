import * as TSL from 'three/tsl';
import type { N } from './lane.ts';

const T: N = TSL;
const { vec2, vec4 } = T;

const AT: N = T.varyingProperty('vec4', 'vHead'), GAZE: N = T.varyingProperty('vec4', 'vGaze');

let spare: N = null, lid: N = null, face: N = null;

export function openCarry(): N { lid = vec2(0).toVar(); return (spare = vec2(0).toVar()); }
export function closeCarry() { spare = lid = face = null; }
export function openFace() { face = vec4(0, 0, 0.03, 0).toVar(); }
export const faceCarry = (): N => face;

export const lidCarry = (): N => lid;

export const carryAt = (p: N) => AT.assign(vec4(p, spare ? spare.x : 0));
export const carryGaze = (d: N) => GAZE.assign(vec4(d, spare ? spare.y : 0));

export const carriedAt: N = AT.xyz, carriedGaze: N = GAZE.xyz;
export const carried = (): [N, N] => [AT.w, GAZE.w];

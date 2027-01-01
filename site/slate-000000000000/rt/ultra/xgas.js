// Clean edges on canopies. ?xgas=0 turns this and xgas-apron.js off.
//
// The baked light keeps a barrier in each 3 m cell that a roof or deck crosses, so that lookups stay on one side
// of it. Along the rim of a canopy only some cells hold one. The lookup of the fascia, taken 0.9 m outside it,
// snaps above the deck in those cells and blends in the others, which cut the fascia into blocks.
// Upright faces now pass over barriers that lie level across them. Decks and ceilings keep theirs.
import { fl } from '../shade-gpu.js';

/** Faces whose normal rises less than this are upright. */
export const UPRIGHT = 0.5;

let on = true;
export const xgasOn = (Q) => Q?.get?.('xgas') !== '0';
/** gi's shader builder takes no query, so the plugin calls this first. */
export const setXgas = (Q) => { on = xgasOn(Q); };

/** Barriers `w` (x, y, z) that hold for a face with normal `n`. */
export const barriers = (w, n) => (on ? `select(${w}, vec3f(${w}.x, 0.0, ${w}.z), abs(${n}.y) < ${fl(UPRIGHT)})` : w);

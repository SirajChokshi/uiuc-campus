// Parts drawn after temporal anti-aliasing: make(ctx, W, C) -> { resize, begin, active, draw, stats }.
import { makeBolt } from './r-wet-bolt.js';
import { makeFall } from './r-wet-fall.js';
import { makeHalo } from './r-wet-night-halo.js';
import { makeFogGlow } from './r-wet-night-fog.js';

export const PARTS = [makeBolt, makeFall, makeHalo, makeFogGlow];

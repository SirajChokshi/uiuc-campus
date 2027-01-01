import type { Lane } from './wide.ts';

type Lanes = Record<string, { lane: Lane }>;
let lanes: Lanes | undefined, take: ((l: Lanes) => void) | undefined;

export function enrol(l: Lanes) { lanes = l; take?.(l); }
export function enlist(fn: (l: Lanes) => void) { take = fn; if (lanes) fn(lanes); }

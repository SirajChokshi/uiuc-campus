

import { isFinish } from './timber-tag.ts';

export const CLAD_BASE = 3 << 18, CLAD_SPAN = 1 << 18;
export const isClad = (id: number) => (id <= -CLAD_BASE && id > -CLAD_BASE - CLAD_SPAN) || isFinish(id);
export const cladTag = (code: number) => -(CLAD_BASE + code);
export const cladCodeOf = (tag: number) => -tag - CLAD_BASE;

export const CLAD = { panels: 1, matte: 2, skin: 3, skinMatte: 4, even: 5, evenMatte: 6 } as const;
export const MOST = 127;
export const cladCode = (kind: number, across: number, up: number) => kind | (Math.min(MOST, across) << 3) | (Math.min(MOST, up) << 10);

export const PANEL = [1.3, 1.7] as const;

export const STRIDE = 256, SEEDS = 6;

export const LIFT = 1 << 17;
export const unlift = (id: number) => (id >= LIFT ? id - LIFT : id);

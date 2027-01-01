 
export const BASE = 3 << 17, SPAN = 1 << 17;
export const isChosen = (id: number) => id <= -BASE && id > -BASE - SPAN;

export const SIZES = [0.4, 1, 2.2, 5] as const;
export const LAID = { none: 0, grid: 1, upright: 2, level: 3 } as const;
export const OPEN = 2048;

export const BITS = { sheen: 0, joint: 3, vary: 6, laid: 9, stagger: 11, width: 12, height: 14 } as const;


export const FINISH = {
    masonry: -5301,
    boards: -5302,
    walk: -5303,
    lit: -5304,
} as const;
export const FINISH_LAST = FINISH.lit, FINISH_FIRST = FINISH.masonry;

export const BOARD = 0.14, SLAB = 1.8;

export const BAY_LIGHT = { at: [-1029.61, 4.43, -253.02] as const, out: [0.99947, 0.03245] as const, half: 0.75, mouth: 0.45, drop: 2.82 };

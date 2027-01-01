

export const TAG_BASE = 1 << 19, TAG_SPAN = 1 << 18;

export const isFinish = (id: number) => id <= -TAG_BASE && id > -TAG_BASE - TAG_SPAN;
export const tagOf = (code: number) => -(TAG_BASE + code);
export const codeOf = (tag: number) => -tag - TAG_BASE;

export const FIELD = { kind: [0, 4], turn: [4, 5], size: [9, 5], age: [14, 2] } as const;
export type Field = keyof typeof FIELD;
export const put = (k: Field, v: number) => (v & ((1 << FIELD[k][1]) - 1)) << FIELD[k][0];
export const get = (code: number, k: Field) => (code >> FIELD[k][0]) & ((1 << FIELD[k][1]) - 1);

export const KIND = { member: 1, boards: 2, grooved: 3, joinery: 4 } as const;

export const TURNS = 32;
export const SIZE0 = 0.04, SIZE_STEP = 0.012;
export const sizeStep = (m: number) => Math.max(0, Math.min(31, Math.round((m - SIZE0) / SIZE_STEP)));
export const sizeOf = (i: number) => SIZE0 + i * SIZE_STEP;

export const SEED_STEP = 256, SEEDS = 8;
export const MEMBER_STEP = 4, TONES = 32;
export const JOINERY_STEP = 16;

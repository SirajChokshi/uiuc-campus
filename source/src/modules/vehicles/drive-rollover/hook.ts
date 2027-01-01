import type { Dents } from '../dents.ts';

export const toppled = (e: ArrayLike<number>, ground: number) => e[5] < 0.7 && ground < e[13] && e[13] - ground < 4;

export const grounding: { takes: ((v: object, d: Dents, amount: number, cost: number) => boolean) | null } = { takes: null };

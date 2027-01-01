import type { Ctx } from '../../../core/types.ts';

const shown = new WeakMap<object, number>();

export const noteShown = (ctx: object, yaw: number | null) => { if (yaw === null) shown.delete(ctx); else shown.set(ctx, yaw); };

export const shownYaw = (ctx: Ctx, yaw: number) => shown.get(ctx) ?? yaw;

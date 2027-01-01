import type { Ctx } from '../../../core/types.ts';

export interface Incoming {
  readonly u: { readonly v: { readonly id: number } };
  readonly kind: 'ram' | 'pit';
  readonly side: number;
  readonly phase: 'close' | 'hold' | 'strike' | 'back';
}

const sources = new WeakMap<Ctx, { readonly now: Incoming | null }>();

export function watchBumps(ctx: Ctx, bumper: { readonly now: Incoming | null }) { sources.set(ctx, bumper); }

export const incoming = (ctx: Ctx): Incoming | null => sources.get(ctx)?.now ?? null;

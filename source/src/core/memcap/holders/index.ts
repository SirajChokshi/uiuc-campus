import type { Ctx } from '../../types.ts';
import type { Stream } from '../../stream.ts';
import { memcap, type Budget } from '../index.ts';
import { gpuLedger } from './measure.ts';
import { StreamHolder } from './stream.ts';

export function holdCore(ctx: Ctx, s: Stream, budget: Budget = memcap): StreamHolder {
  const stream = new StreamHolder(s, { gpu: gpuLedger(ctx.renderer) });
  budget.hold(stream);
  return stream;
}

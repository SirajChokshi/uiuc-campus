import type { Install } from '../contract.ts';
import { Knocks } from './knocks.ts';
import { Shared } from './shared.ts';

export const install: Install = (ctx, real) => {
  if (!ctx.physics?.world) return {};
  const knocks = new Knocks(ctx, real), shared = new Shared(ctx, real);
  return {
    update(dt) { knocks.update(dt); shared.update(dt); },
    lateUpdate() { knocks.lateUpdate(); shared.lateUpdate(); },
  };
};

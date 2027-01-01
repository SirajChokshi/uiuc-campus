import type { Ctx } from '../core/types.ts';
import type { Lane } from './api.ts';
import { startDoorprep } from './doorprep.ts';

let prep: { follow(): void } | null = null;

export const lane: Lane = {
  start(ctx: Ctx) {
    try { prep = startDoorprep(ctx); } catch (e) { console.warn('[doorprep] off', e); }
  },
  lateUpdate() { prep?.follow(); },
};

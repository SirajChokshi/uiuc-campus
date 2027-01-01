import './caps.css';
import { now } from '../../../core/keys/prompt.ts';
import type { Ctx } from '../../../core/types.ts';
import { controlsStamp, refresh, watch } from './words.ts';

export function followControls(ctx: Ctx, redraw: () => void): () => void {
  if (!now.live) return () => {};
  watch(ctx.ui);
  let seen = controlsStamp();
  return () => {
    const s = controlsStamp();
    if (s === seen) return;
    seen = s;
    refresh();
    redraw();
  };
}

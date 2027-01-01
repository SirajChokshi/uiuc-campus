import type { AgilePose } from '../../characters/api.ts';
import type { Host, Part } from './host.ts';
import { frameOf } from './view-frame.ts';
import { SlideHint } from './view-hint.ts';

export function follow(h: Host, _pose: AgilePose | null): Part | null {
  const frame = frameOf(h.ctx), hint = new SlideHint(h);
  h.ctx.events.on('player:slide', (e) => {
    frame.slide(e);
    if (e.phase === 'start') hint.learned();
  });
  return { frame: (dt) => { frame.travel(h.velocity); hint.frame(dt); }, reset: () => frame.stop() };
}

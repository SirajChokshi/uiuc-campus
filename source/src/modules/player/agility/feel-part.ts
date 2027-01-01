import type { AgilePose } from '../../characters/api.ts';
import { LandFeel } from '../move-feel/landing.ts';
import { listen } from './feel-fall.ts';
import { SlideFeel } from './feel-slide.ts';
import type { Host, Part } from './host.ts';

export function feel(h: Host, pose: AgilePose | null = null): Part | null {
  if (!h.ctx?.events) return null;
  listen(h.ctx);
  const slide = new SlideFeel(h.ctx, () => h.position), land = new LandFeel(h, pose, slide);
  return {
    frame(dt) {
      if (slide.on && (h.vehicle || h.dead || h.moving || h.wading?.swimming)) slide.cut();
      land.frame();
      slide.frame(dt);
    },
    touched: (speed, drop) => land.land(speed, drop),
    reset() { slide.reset(); land.reset(); },
  };
}

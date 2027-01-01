
import { Turns } from '../../characters/hillclimb/walkin-stall-people.ts';
import type { Part, PartMaker } from './walkin-api.ts';

const AFTER = 3, MORE = 1;

const make: PartMaker = (w) => {
  const { ctx } = w;
  if (!ctx.renderer || ctx.config?.capture) return null;
  let turns: Turns | null = null, left = -MORE;
  const part: Part & { turns(): Turns | null } = {
    turns: () => turns,
    opened(c) { if (!c.inside) { turns ??= Turns.of(ctx); turns?.start(); } },
    crossed() { turns ??= Turns.of(ctx); turns?.start(); left = AFTER; },
    rest() { turns?.stop(); left = -MORE; },
    tick(dt) {
      if (!turns?.on) return;
      left -= dt;
      if (left > 0 || (w.now && !w.now.inside) || (turns.busy && left > -MORE)) turns.tick(dt);
      else turns.stop();
    },
  };
  return part;
};
export default make;

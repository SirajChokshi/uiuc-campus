import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { Surroundings, type Feel } from '../../nplay/sidestep.ts';
import type { Offer } from '../../packs/encounters/common.ts';
import type { Sites } from '../../sites.ts';

export const CALLED_OFF = ['Oh. Another time, then?', 'Wait, we were racing! Weren’t we?', 'I’ll count that as a warm-up.'];
export const KEPT = ['Hey! That one’s mine, remember?', 'Um. I think you forgot the giving-back part.'];

export function partWith(o: Offer | undefined, who: string, lines: readonly string[], rng: () => number) {
  if (o) o.bye = [who, lines[Math.floor(rng() * lines.length)]];
}

export class Left {
  private t = 0;
  private most: number;
  constructor(most: number) { this.most = most; }
  over(riding: boolean, dt: number) { this.t = riding ? 0 : this.t + dt; return this.t > this.most; }
}

export function clearOf(feel: Feel, p: XZ, ok: (q: XZ) => boolean): XZ {
  if (!feel.touches(p)) return p;
  for (const r of [0.8, 1.3, 1.9, 2.6]) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, q: XZ = [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r];
    if (ok(q) && !feel.touches(q)) return q;
  }
  return p;
}

export function unburied(ctx: Ctx, sites: Sites, p: XZ, y: number): XZ {
  const feel = Surroundings.of(ctx);
  if (!feel) return p;
  feel.begin(y);
  return clearOf(feel, p, (q) => !sites.blocked(q, 0.3) && !sites.onRoadway(q) && !sites.fenced(p, q));
}

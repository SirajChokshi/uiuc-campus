import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';

export interface Offers {
  idle: number; gap: number; endedAt?: XZ; calledAt?: XZ;
  d: { here(): XZ; list(): readonly { id: string; at: XZ }[] };
}
interface Lead { a?: { at: XZ } }

const near = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 4;
const loopOf = (ctx: Ctx) => (ctx.services?.activities as { flow?: Offers } | undefined)?.flow;

export function storyMarked(ctx: Ctx, list: () => readonly { id: string; at: XZ }[]) {
  const w = ctx.state.waypoint, k = ctx.state.flags['activities.story.wp'];
  if (!w || typeof k !== 'number' || !k) return false;
  return list().some((a) => a.id === `story-${k}` && near(a.at, w));
}

export class StoryMark {
  private lent = false;

  open(ctx: Ctx) {
    if (!ctx.state.waypoint) return;
    const f = loopOf(ctx);
    if (!f || f.endedAt || f.idle < f.gap - 1 || !storyMarked(ctx, () => f.d.list())) return;
    f.endedAt = f.d.here();
    this.lent = true;
  }

  close(ctx: Ctx, lapsed?: Lead) {
    if (!this.lent && !lapsed) return;
    const f = loopOf(ctx);
    if (!f) return;
    if (this.lent) { this.lent = false; f.endedAt = undefined; }
    if (f.calledAt && lapsed?.a && near(lapsed.a.at, f.calledAt)) f.calledAt = undefined;
  }
}

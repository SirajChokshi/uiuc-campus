import type { Ctx } from '../../core/types.ts';
import { economize, type Thrift } from '../characters/crowds/thrift.ts';
import type { NpcOptions } from '../pedestrians/api.ts';
import type { Part } from './casting.ts';

export const DETAIL: Thrift = { tris: 210000, draws: 28, finest: 0.6, mass: [30, 60] };

export class Audience {
  private ctx: Ctx; private y: number; private max: number;
  size = 0;

  private done: () => void;
  private more: NpcOptions;
  constructor(ctx: Ctx, y: number, max: number, more: NpcOptions = {}) { this.more = more; this.ctx = ctx; this.y = y; this.max = max; this.done = economize(DETAIL); }
  end() { this.done(); }

  add(q: Part): (() => void) | null {
    const peds = this.ctx.services.pedestrians;
    if (!peds || this.size >= this.max) return null;
    const off = peds.spawnNpc({ x: q.at[0], y: this.y + q.lift, z: q.at[1] }, q.yaw, { ...this.more, indoor: true, anim: q.anim, appearance: { ...q.look }, greet: false });
    this.size++;
    let live = true;
    return () => { if (live) { live = false; this.size--; off(); } };
  }
}

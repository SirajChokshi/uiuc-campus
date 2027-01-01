import type { Ctx } from '../../../../../core/types.ts';
import type { Actor } from '../../../../pedestrians/api.ts';
import type { Person, RealService } from '../../api.ts';
import type { Grudge, Knock } from '../rules.ts';

export const OVERRUN = 3;

interface Quarry { readonly guest?: Actor; readonly jog?: { readonly on: boolean } }

export class Chase {
  private ctx: Ctx;
  private real: RealService;
  private who: unknown = null;
  private last = -99;

  constructor(ctx: Ctx, real: RealService) { this.ctx = ctx; this.real = real; }

  update(now: number) {
    const q = (this.ctx.services.activities as { flow?: { people?: Quarry } } | undefined)?.flow?.people;
    if (!q?.jog?.on || !q.guest) return;
    const p = this.real.find(q.guest);
    if (p) { this.who = p; this.last = now; }
  }

  soften(p: Person, g: Grudge, k: Knock | null, now: number): Knock | null {
    if (!k || p !== this.who || now - this.last > OVERRUN) return k;
    g.bumps = 0; g.hard = -100;
    if (k.level === 'brush') return k;
    return { level: 'bump', meant: false, down: false, answer: 'sorry', push: 1.6, force: Math.min(k.force, 0.2) };
  }
}

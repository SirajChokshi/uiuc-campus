
import type { Ctx } from '../../../core/types.ts';

interface Director { enterInterior?(id: string): void; insideOff?: () => void; active?: unknown }

export class Counters {
  private ctx: Ctx;
  private owed: (() => void) | null = null;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  during(change: () => void) {
    const S = this.ctx.services, D = S.activities as unknown as Director | undefined, enter = D?.enterInterior;
    if (!D || typeof enter !== 'function' || D.active) { change(); return; }
    const own = Object.hasOwn(D, 'enterInterior');
    D.enterInterior = (id) => {
      const st = S.interiors.inside;
      D.insideOff?.(); D.insideOff = undefined;
      this.owed = () => { if (st && S.interiors.inside === st) enter.call(D, id); };
    };
    try { change(); } finally { if (own) D.enterInterior = enter; else delete D.enterInterior; }
  }

  flush() {
    const f = this.owed;
    if (!f) return;
    this.owed = null;
    try { f(); } catch (e) { console.warn('[walkin]', e); }
  }
}

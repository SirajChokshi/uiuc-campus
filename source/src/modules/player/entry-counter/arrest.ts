import type { Ctx } from '../../../core/types.ts';
import '../../police/api.ts';
import type { MeleeEnd } from '../melee/api.ts';

interface Brawler { readonly scripted: boolean; readonly up: boolean; readonly state: string; readonly body: { officer?: boolean } }

export class Arrest<F extends Brawler> {
  private foes: () => readonly F[];
  private end: (f: F, why: MeleeEnd) => void;
  private leaving: F[] = [];

  constructor(ctx: Ctx, foes: () => readonly F[], end: (f: F, why: MeleeEnd) => void) {
    this.foes = foes; this.end = end;
    ctx.events.on('police:busted', () => {
      this.leaving = this.foes().filter((f) => !f.scripted && !f.body.officer);
      this.check();
    });
  }

  check() {
    if (!this.leaving.length) return;
    const now = this.foes();
    this.leaving = this.leaving.filter((f) => {
      if (!now.includes(f)) return false;
      if (!f.up || f.state === 'stagger') return true;
      this.end(f, 'gave_up');
      return false;
    });
  }
}

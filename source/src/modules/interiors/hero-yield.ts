
import type { Ctx } from '../../core/types.ts';

const LOOK = 100;

export const arriving = (ctx: Pick<Ctx, 'chunks'> | undefined) => !!ctx?.chunks?.settling;

export class Yield {
  private held: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private busy: () => boolean;
  private urgent: () => boolean;
  private over = false;

  constructor(busy: () => boolean, urgent: () => boolean) { this.busy = busy; this.urgent = urgent; }

  get waits() { return !this.urgent() && this.busy(); }

  when(f: () => void) {
    if (this.over) return;
    if (!this.waits) { f(); return; }
    this.held.push(f);
    this.look();
  }

  check() {
    if (this.over || !this.held.length || this.waits) return;
    clearTimeout(this.timer); this.timer = undefined;
    for (const f of this.held.splice(0)) f();
  }

  end() { this.over = true; this.held = []; clearTimeout(this.timer); this.timer = undefined; }

  private look() {
    if (this.timer !== undefined) return;
    this.timer = setTimeout(() => { this.timer = undefined; this.check(); if (this.held.length) this.look(); }, LOOK);
    (this.timer as { unref?: () => void } | undefined)?.unref?.();
  }
}

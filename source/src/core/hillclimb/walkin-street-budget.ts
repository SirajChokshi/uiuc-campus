
import type { Quality } from '../types.ts';

export interface Allowance {
  objects: number;
  mb: number;
  seconds: number;
}

export const ALLOWANCE: Record<Quality, Allowance> = {
  low: { objects: 0, mb: 0, seconds: 0 },
  medium: { objects: 300, mb: 12, seconds: 120 },
  high: { objects: 600, mb: 32, seconds: 240 },
  ultra: { objects: 1200, mb: 64, seconds: 300 },
};

export class Keeping {
  readonly most: Allowance;
  objects = 0; mb = 0;
  private age = 0;
  private undo: (() => void)[] = [];
  over = false;

  constructor(q: Quality) { this.most = ALLOWANCE[q] ?? ALLOWANCE.high; }

  object() { if (this.over || this.objects >= this.most.objects) return false; this.objects++; return true; }
  take(mb: number) { if (this.over || this.mb + mb > this.most.mb || this.most.mb <= 0) return false; this.mb += mb; return true; }
  hold(f: () => void) { if (this.over) f(); else this.undo.push(f); }

  tick(dt: number) { if (!this.over && (this.age += dt) > this.most.seconds) this.free(); }

  free() {
    this.over = true;
    for (const f of this.undo.splice(0)) f();
    this.objects = this.mb = 0;
  }
}

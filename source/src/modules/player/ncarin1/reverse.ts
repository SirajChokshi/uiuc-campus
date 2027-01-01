import type { WayOut } from '../../characters/animcarin/across.ts';

interface Climbing { readonly entering: boolean; readonly phase: string; readonly seated: number; readonly side: number }

export class Reversal {
  private cut: { car: number; entering: boolean; seated: number; side: number; at: number; across?: WayOut } | null = null;
  across: WayOut | undefined;

  left(car: number, s: Climbing, now: number, across?: WayOut) {
    this.cut = s.phase === 'clip' ? { car, entering: s.entering, seated: s.seated, side: s.side, at: now, across } : null;
  }

  take(car: number, entering: boolean, side: number, now: number): number | undefined {
    const c = this.cut;
    this.cut = null; this.across = undefined;
    if (!c || c.car !== car || c.entering === entering || c.side !== side || c.at !== now) return undefined;
    this.across = c.across;
    return c.seated;
  }
}

import type { Tuning } from '../../../core/ninput/tuning.ts';
import type { SlideKey } from '../agility/keys.ts';
import { breathOf, RESTED } from '../bugwalk/breath.ts';

export const RALLIED = 1;
export const SHAKEN = 1;

type Action = 'sprint' | 'walk';
interface Keys { down(a: string): boolean; fresh(a: string): boolean }
interface Controls {
  readonly blocked: boolean;
  readonly tuning?: Tuning;
  readonly latches?: { held(t: Tuning, k: Keys, a: string): boolean | undefined; forget(): void };
  held(a: Action): boolean;
  pressed(a: Action): boolean;
}
export interface Runner {
  ctx: { time: number; input: Controls; services: { police?: { readonly arrest?: number } } };
  sprintLatch: boolean; knocked: number; rising: number; active: boolean; dead?: boolean;
  wipes?: { readonly active: boolean };
}

const ON: Keys = { down: () => true, fresh: (a) => a === 'sprint' };

export class SprintIntent {
  private h: Runner;
  private until = -Infinity;
  quiet = false;

  constructor(h: Runner) { this.h = h; }

  reset() { this.until = -Infinity; this.quiet = false; }

  read(key: SlideKey) {
    const h = this.h, { time, input, services } = h.ctx;
    if (h.knocked > 0 || h.rising > 0 || h.wipes?.active) this.until = Math.max(this.until, time + RALLIED);
    if ((services.police?.arrest ?? 0) > 0) this.until = Math.max(this.until, time + SHAKEN);
    this.quiet = time < this.until;
    if (input.tuning?.toggleSprint && !input.blocked && input.pressed('sprint')) this.resume(input, input.tuning);
    return key.read(h.sprintLatch, this.quiet);
  }

  private resume(input: Controls, tuning: Tuning) {
    const L = input.latches;
    if (!L || !this.h.active || breathOf(this.h)?.goal !== RESTED || input.pressed('walk')) return;
    if (input.held('sprint')) return;
    L.forget();
    L.held(tuning, ON, 'sprint');
  }
}

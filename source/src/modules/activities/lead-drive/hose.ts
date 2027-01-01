

import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { HOSE_RANGE, toward } from '../packs/jobs/rules.ts';

type V3 = { x: number; y: number; z: number };

export const REACH = HOSE_RANGE + 16;

export const triggerHeld = (input: Ctx['input']) => input.held('interact') || input.held('attack');

export function atWheel(ctx: Ctx, car: Vehicle | null, ride: Vehicle) {
  const S = ctx.services;
  return car === ride && ride.driver === 'player' && ride.health > 0 && !S.player.dead && !ctx.state?.paused && !S.interiors?.inside && !S.homes?.current;
}

export const inReach = (from: V3, to: V3) => Math.hypot(to.x - from.x, to.z - from.z) <= REACH;

export class Hose {
  open = false;
  wet = false;
  head = 0; tail = 0;
  private asked = false; private askedWet = false;

  get shown() { return this.head > this.tail + 0.01; }

  ask(wet: boolean) { this.asked = true; this.askedWet = wet; }

  step(dt: number, may: boolean) {
    this.open = this.asked && may;
    this.wet = this.open && this.askedWet;
    this.asked = this.askedWet = false;
    if (this.open) {
      if (this.tail > 0) { this.tail = 0; this.head = 0.1; }
      this.head = toward(this.head, 1, dt * 4);
    } else if (this.head > 0) {
      this.tail = toward(this.tail, this.head, dt * 3.5);
      if (this.tail >= this.head) this.head = this.tail = 0;
    }
  }

  shut() { this.open = this.wet = this.asked = this.askedWet = false; }
  cut() { this.shut(); this.head = this.tail = 0; }
}

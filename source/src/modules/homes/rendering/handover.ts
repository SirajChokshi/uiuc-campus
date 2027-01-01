import type { Vector3 } from 'three/webgpu';

interface Place { at: Vector3; min: Vector3; max: Vector3; key: string }

const START = 0.2, RISE = 3;
export const FLOOR = 0.05;
const FALL = 5;
const LEAVE = 2;

const lamps = (p: Place) => p.key.split('/')[0];
const same = (a: Place, b: Place) => lamps(a) === lamps(b) && a.at.distanceToSquared(b.at) < 1e-4 && a.min.distanceToSquared(b.min) < 1e-4 && a.max.distanceToSquared(b.max) < 1e-4;

export class Handover {
  private on: { value: number };
  private shown: Place | null = null;
  private next: (() => void) | null = null;
  private dimming = false;
  private leaving = false;

  constructor(on: { value: number }) { this.on = on; }

  expect(place: Place | null) { this.dimming = !!place && !!this.shown && this.on.value > 0 && lamps(this.shown) !== lamps(place); }

  get holds() { return this.dimming && this.on.value > FLOOR; }

  arrive(place: Place, put: () => void, live: boolean) {
    this.next = null; this.dimming = false; this.leaving = false;
    const install = () => { this.shown = place; put(); };
    if (!live || !this.shown || this.on.value <= 0) { install(); this.on.value = live ? START : 1; }
    else if (same(this.shown, place)) install();
    else if (this.on.value <= FLOOR) install();
    else this.next = install;
  }

  leave() {
    this.next = null; this.dimming = false;
    return (this.leaving = !!this.shown && this.on.value > 0);
  }
  stay() { this.leaving = false; }

  step(dt: number) {
    const v = this.on.value;
    if (this.leaving) this.on.value = Math.max(0, v - dt * LEAVE);
    else if (this.next || this.dimming) {
      this.on.value = Math.max(FLOOR, v - dt * FALL);
      if (this.next && this.on.value <= FLOOR) { this.next(); this.next = null; }
    } else if (v > 0 && v < 1) this.on.value = Math.min(1, v + dt * RISE);
  }

  stop() { this.shown = this.next = null; this.dimming = false; this.leaving = false; }
}

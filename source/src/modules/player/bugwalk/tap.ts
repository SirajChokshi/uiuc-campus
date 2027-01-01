import { RUN_FROM } from '../feel/drive.ts';

export const TAP = 0.12;
const REST = 0.35;
const BRISK = 2.3;
const EASY = 4.5;

interface Steered { steer?(speed: number | null, turn?: number): void }

export class Tap {
  private held = 0;
  private idle = 9;
  private easing = false;
  private body: Steered | null = null;

  step(want: number, speed: number, keys: boolean, dt: number, body?: Steered) {
    if (body && body !== this.body) {
      this.body = body;
      const steer = body.steer?.bind(body);
      if (steer) body.steer = (sp, turn) => steer(sp === null ? null : this.legs(sp), turn);
    }
    if (want <= 0) { this.idle += dt; this.held = 0; this.easing = false; return; }
    if (this.idle > 0) { this.easing = keys && this.idle >= REST && speed < 1 && want >= RUN_FROM && want <= EASY; this.idle = this.held = 0; }
    if (!keys || want > EASY || this.held + dt / 2 > TAP) this.easing = false;
    this.held += dt;
  }

  legs(want: number) { return this.easing ? Math.min(want, BRISK) : want; }
}

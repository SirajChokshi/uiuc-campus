import { clamp } from './moods.ts';

export const FEEL = {
  brake: 8,
  shed: 7,
  fast: 22,
  bend: 11,
  bendFree: 0.5,
  bendFast: 20,
  allowance: 1,
  drain: 0.06,
};

export class Feel {
  private brake = 0;
  private side = 0;
  private shed = 0;
  private entry = 0;
  private rest = 0;
  private bent = 0;
  private straightFor = 0;
  private strain = 0;
  total = 0;
  rough = false;
  private strict: number;
  private allowance: number;

  constructor(strict = 1) {
    this.strict = strict;
    this.allowance = FEEL.allowance / strict;
  }

  settle() { this.brake = this.side = this.shed = this.bent = 0; this.rough = false; }

  step(dt: number, speed: number, accel: number, lateral: number) {
    const k = 1 - Math.exp(-dt * 10);
    this.brake += (clamp(-accel, 0, 20) - this.brake) * k;
    this.side += (clamp(Math.abs(lateral), 0, 30) - this.side) * k;
    let add = 0;

    if (this.brake > FEEL.brake && speed > 2) {
      if (this.shed === 0) this.entry = speed;
      this.rest = 0;
      const d = this.brake * dt;
      this.shed += d;
      const free = FEEL.shed / this.strict;
      if (this.shed > free) add += (d / 10) * clamp(0.35 + (this.entry - 12) / (FEEL.fast - 12), 0.35, 1.8);
    } else if ((this.rest += dt) > 0.35) this.shed = 0;

    if (this.side > FEEL.bend && speed > 5) {
      this.straightFor = 0;
      this.bent += dt;
      const free = FEEL.bendFree / this.strict;
      if (this.bent > free) {
        const pace = clamp(0.3 + (speed - 10) / (FEEL.bendFast - 10), 0.3, 1.6);
        add += dt * clamp((this.side - FEEL.bend) / 5, 0.2, 1.2) * pace;
      }
    } else if ((this.straightFor += dt) > 0.4) this.bent = 0;

    this.rough = add > 0;
    this.total += add;
    this.strain = Math.max(0, this.strain + add - FEEL.drain * dt);
    if (this.strain <= this.allowance) return 0;
    const over = this.strain - this.allowance;
    this.strain = this.allowance;
    return over;
  }
}

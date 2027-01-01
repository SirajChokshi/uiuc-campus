import { clamp, maxTurn, ramp, type DriveTune } from '../drive/tune.ts';

interface Up { accel?: number; grip?: number; brake?: number }

export class Kit {
  tyres = 0;

  read(u: Up | null | undefined) {
    this.tyres = clamp((u?.grip ?? 1) - 1, 0, 0.3);
  }

  turn(t: DriveTune, v: number, bought: number, a: number) {
    const now = maxTurn(t, v, a);
    if (this.tyres <= 0) return now;
    const stock = maxTurn(t, v, a / bought);
    return Math.max(now, stock * (1 + this.tyres * ramp(v, 5, 10)));
  }

  get sharp() { return 1 + 0.6 * this.tyres; }

  pace(p: number) { return this.tyres > 0 ? p * (1 + 0.5 * this.tyres) : p; }

  get slide() { return 1 + 0.8 * this.tyres; }
}

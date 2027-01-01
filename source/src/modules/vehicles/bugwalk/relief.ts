import { coastScrub, driveLeft, gasScrub } from '../drive/balance.ts';
import { clamp, mix, ramp } from '../drive/tune.ts';

const gentle = (loss: number) => (loss <= 1.2 ? loss : 1.2 + 1.2 * (1 - Math.exp(-(loss - 1.2) / 1.2)));

export class Relief {
  private from = 0; private time = 0; private last = 0;
  push = 0; drag = 0;

  private step(dt: number, scrubbing: number, entry: number, v: number, use: number, engine: number, decel: number, mode: number) {
    const going = scrubbing > 0 && Math.abs(v - this.last) < 3;
    this.from = going ? Math.max(this.from - dt, v) : v;
    this.time = going ? this.time + dt : 0;
    this.last = v;
    const k = ramp(this.from, 18.5, 21.5) * ramp(this.time, 0.25, 0.55);
    if (scrubbing <= 0 || k <= 0 || mode < 0) return 0;
    const loss = gasScrub(scrubbing, entry, v) - driveLeft(scrubbing, entry) * engine;
    if (loss <= 0) return 0;
    const now = mix(loss, gentle(loss) * mix(0.5, 1, ramp(use, 0.5, 0.95)), k);
    return mode ? loss - now : coastScrub(scrubbing, entry, engine, decel, v) - clamp(now - decel + 0.3, 0, 9) * Math.min(1, scrubbing * 4);
  }

  apply(dt: number, scrubbing: number, entry: number, v: number, use: number, engine: number, decel: number, mode: number, push: number, drag: number) {
    const back = this.step(dt, scrubbing, entry, v, use, engine, decel, mode);
    this.push = back <= drag ? push : push + back - drag;
    this.drag = back <= drag ? drag - back : 0;
    return this;
  }
}

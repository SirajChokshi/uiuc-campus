export interface Dial { time: number | undefined }

export class Clock {
  on = false;

  tick(dial: Dial, limit: number | undefined, dt: number, resting: boolean) {
    if (!this.on) {
      if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) return;
      this.on = true;
      dial.time = limit;
      return;
    }
    if (resting && dial.time !== undefined) dial.time += dt;
  }

  stop(dial: Dial) { if (this.on) dial.time = undefined; }
}

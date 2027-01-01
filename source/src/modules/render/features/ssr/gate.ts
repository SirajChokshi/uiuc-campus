
export const CELLS_X = 32, CELLS_Y = 18, FULL = 0.1;
export const QUIET = { mean: 0.06 / 255, peak: 3 / 255 }, WAKE = { mean: 0.09 / 255, peak: 4 / 255 };
export const PATIENCE = 1.5, EVERY = 0.5, EVERY_RESTING = 0.25, FADE_IN = 0.25, FADE_OUT = 0.5;

export interface Reading { mean: number; peak: number }

export function summarize(px: ArrayLike<number>): Reading {
  const at = (x: number, y: number) => px[(y * CELLS_X + x) * 4] ?? 0;
  let sum = 0, peak = 0;
  for (let y = 0; y < CELLS_Y; y++) for (let x = 0; x < CELLS_X; x++) {
    sum += at(x, y);
    if (x < CELLS_X - 1 && y < CELLS_Y - 1) peak = Math.max(peak, at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1));
  }
  return { mean: (sum / (CELLS_X * CELLS_Y) / 255) * FULL, peak: (peak / 4 / 255) * FULL };
}

export class Gate {
  gain = 1;
  resting = false;
  wanted = false;
  epoch = 0;
  private quiet = 0;
  private since = 0;
  private span = 0;
  private pending = false;

  get live() { return this.gain > 0 || !this.resting; }

  wake() {
    this.resting = false; this.gain = 1; this.quiet = 0; this.since = 0; this.span = 0;
    this.wanted = this.pending = false; this.epoch++;
  }

  step(dt: number, hold: boolean) {
    if (hold) { if (this.resting || this.quiet || this.pending) this.wake(); this.wanted = false; return; }
    const d = Math.min(Math.max(dt, 0), 0.1);
    this.gain = this.resting ? Math.max(0, this.gain - d / FADE_OUT) : Math.min(1, this.gain + d / FADE_IN);
    this.since += d; this.span += d;
    this.wanted = !this.pending && this.since >= (this.resting ? EVERY_RESTING : EVERY);
  }

  taken() { this.wanted = false; this.pending = true; this.since = 0; }

  read(r: Reading, epoch: number) {
    if (epoch !== this.epoch) return;
    this.pending = false;
    const passed = Math.min(this.span, EVERY * 2);
    this.span = 0;
    if (this.resting) {
      if (r.mean > WAKE.mean || r.peak > WAKE.peak) { this.resting = false; this.quiet = 0; }
    } else if (r.mean < QUIET.mean && r.peak < QUIET.peak) {
      this.quiet += passed;
      if (this.quiet >= PATIENCE) this.resting = true;
    } else this.quiet = 0;
  }
}

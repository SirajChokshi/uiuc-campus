export class Feather {
  gain = 0;
  private last = 0; private down = false; private idle = 9;

  reset() { this.gain = this.last = 0; this.down = false; this.idle = 9; }

  step(dt: number, steer: number) {
    const side = Math.abs(steer) > 0.7 ? Math.sign(steer) : 0;
    if (side && !this.down) {
      this.gain = side === this.last && this.idle < 0.45 ? Math.min(1, this.gain + 0.5) : 0;
      this.last = side;
    }
    this.down = side !== 0;
    this.idle = this.down ? 0 : this.idle + dt;
    if (this.idle > 0.45) this.gain = 0;
    return this.gain;
  }
}

export class StepOff {
  private left = 0;
  see(clip: string, dt: number) {
    if (clip.startsWith('ride')) this.left = 1;
    else if (this.left > 0) this.left -= Math.max(dt, 0);
  }
  take() { const was = this.left > 0; this.left = 0; return was; }
}

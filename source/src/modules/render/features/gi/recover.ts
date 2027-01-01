export const RECOVER = 0.6;

export class Recovery {
  private level = 1;

  step(want: number, dt: number, snap: boolean) {
    this.level = snap ? want : Math.min(want, this.level + Math.max(0, dt) / RECOVER);
    return this.level;
  }
}

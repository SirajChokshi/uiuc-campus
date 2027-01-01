const DIRS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

export class CarriedStick {
  private held = new Set<string>();

  open(pad: { axes: readonly number[] } | null | undefined) {
    this.held.clear();
    const x = pad?.axes[0] ?? 0, y = pad?.axes[1] ?? 0;
    [x < -0.45, x > 0.45, y < -0.45, y > 0.45].forEach((on, i) => { if (on) this.held.add(DIRS[i]); });
  }
  hides(c: string, down: boolean) {
    if (!down) this.held.delete(c);
    return this.held.has(c);
  }
}

interface Keys { keyDown(c: string): boolean; keyPressed(c: string): boolean; pad?: { axes: readonly number[] } | null }

export class CarriedStick {
  private held = '';

  open(i: Keys) {
    const y = i.pad?.axes[1] ?? 0;
    this.held = y < -0.45 ? 'ArrowUp' : y > 0.45 ? 'ArrowDown' : '';
  }
  pressed(i: Keys, code: string) {
    if (this.held && !i.keyDown(this.held)) this.held = '';
    return code !== this.held && i.keyPressed(code);
  }
}

interface Pad { usingPad: boolean; blocked: boolean; pad?: { axes: readonly number[] } | null }

export class KeptSprint {
  private on = false;
  private kept = false;

  before(latched: boolean) { this.on = latched; }

  after(latched: boolean, input: Pad, able: boolean) {
    if (!input.blocked) { this.kept = false; return latched; }
    if (!this.kept && !(this.on && able && input.usingPad)) return latched;
    const a = input.pad?.axes;
    this.kept = able && input.usingPad && !!a && Math.hypot(a[0] ?? 0, a[1] ?? 0) > 0.2;
    return this.kept || latched;
  }
}

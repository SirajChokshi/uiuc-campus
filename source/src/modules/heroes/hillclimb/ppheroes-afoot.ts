

export const aboard = (_p: { vehicle: unknown } | null | undefined) => false;

export class Boarding {
  on = false;
  changed(p: { vehicle: unknown } | null | undefined) {
    const now = aboard(p);
    if (now === this.on) return false;
    this.on = now;
    return true;
  }
}

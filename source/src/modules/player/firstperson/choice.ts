
export const FOOT_EYES = 3;

export class Choice {
  outdoors = false;
  private visit: boolean | null = null;
  private brought = false;

  next(zoom: number) {
    this.visit = null;
    if (this.outdoors) { this.outdoors = false; return 0; }
    if (zoom + 1 >= FOOT_EYES) { this.outdoors = true; return zoom; }
    return zoom + 1;
  }
  arrive(usual: () => boolean) {
    if (this.visit === null) this.brought = this.outdoors;
    return this.visit ?? (this.outdoors || usual());
  }
  swapped(first: boolean) { this.visit = first; this.outdoors = this.brought && first; }
  leave() { this.visit = null; }
}

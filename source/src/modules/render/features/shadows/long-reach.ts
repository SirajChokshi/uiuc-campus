

const MARGIN = 10;
const STEP = 50;
const MOST = 800;
const DARK = -0.01;

interface Tall { height: number; parts?: readonly { height: number }[] }

export function tallest(buildings: readonly Tall[] | undefined) {
  let top = 0;
  for (const b of buildings ?? []) {
    if (b.height > top) top = b.height;
    for (const p of b.parts ?? []) if (p.height > top) top = p.height;
  }
  return top;
}

export function shadowLength(height: number, rise: number) {
  if (!(height > 0)) return 0;
  return Math.min(MOST, Math.ceil((height + MARGIN) / Math.max(rise, 0.1) / STEP) * STEP);
}

export class LongReach {
  readonly reach: number[];
  private base: readonly number[];
  private height: number;

  constructor(base: readonly number[], height: number) {
    this.base = base; this.reach = [...base]; this.height = height;
  }

  follow(sun: number, rise: number, on = true) {
    const want = on && sun > DARK ? shadowLength(this.height, rise) : 0;
    let changed = false;
    for (let i = 0; i < this.base.length; i++) {
      const r = Math.max(this.base[i], want);
      if (r !== this.reach[i]) { this.reach[i] = r; changed = true; }
    }
    return changed;
  }
}

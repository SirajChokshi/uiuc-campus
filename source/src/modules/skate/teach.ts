const AFTER = 6, GAPS = [50, 100, 180, 300];
const LASTS = [8, 6];
const PATIENCE = 4;
const SEEN = 2.5;

export class Teaching {
  shown: number;
  private waited = 0;
  private age = -1;
  constructor(shown = 0) { this.shown = Number.isFinite(shown) ? Math.max(0, shown) : 0; }

  get showing() { return this.age >= 0; }
  get first() { return this.shown === 0; }
  due(dt: number) { return this.showing || this.waited + dt >= this.need; }
  private get need() { return this.shown ? GAPS[Math.min(this.shown, GAPS.length) - 1] : AFTER; }

  update(dt: number, free: boolean, ideal = true) {
    if (this.showing) {
      this.age += dt;
      if (free && this.age < LASTS[this.shown ? 1 : 0]) return false;
      if (this.age >= SEEN || free) { this.shown++; this.waited = 0; } else this.waited = Math.max(0, this.need - 4);
      this.age = -1;
      return true;
    }
    if (!free) return false;
    this.waited += dt;
    if (this.waited < this.need || (this.shown && !ideal && this.waited < this.need + PATIENCE)) return false;
    this.age = 0;
    return true;
  }
}

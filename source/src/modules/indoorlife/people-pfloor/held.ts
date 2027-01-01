export class PerFloor<T> {
  private floors = new WeakMap<object, Map<string, { n: number; v: T }>>();
  private last = new Map<string, number>();
  private n = 0;
  get(floor: object, slot: string): T | undefined {
    const h = this.floors.get(floor)?.get(slot);
    return h && h.n === this.last.get(slot) ? h.v : undefined;
  }
  set(floor: object, slot: string, v: T) {
    let m = this.floors.get(floor);
    if (!m) this.floors.set(floor, (m = new Map()));
    m.set(slot, { n: ++this.n, v });
    this.last.set(slot, this.n);
  }
}


interface Bed { x: number; z: number; hidden?: boolean }

export class Cover<B extends Bed> {
  private x = 1e9;
  private z = 0;
  private beds: B[] = [];
  readonly margin: number;
  constructor(margin: number) { this.margin = margin; }

  holds(x: number, z: number) {
    const dx = x - this.x, dz = z - this.z;
    if (dx * dx + dz * dz > this.margin * this.margin) return false;
    for (const b of this.beds) if (b.hidden) return false;
    return true;
  }

  lay(list: readonly B[], x: number, z: number, range: number, is: (b: B) => boolean) {
    const R = range + this.margin, out: B[] = [];
    for (const b of list) {
      if (!is(b)) continue;
      const dx = b.x - x, dz = b.z - z;
      if (dx * dx + dz * dz < R * R) out.push(b);
    }
    this.x = x; this.z = z; this.beds = out;
    return out;
  }

  clear() { this.x = 1e9; this.beds = []; }
}



interface Foot { x: number; z: number; yaw: number; sx: number; sz: number }

export type Made = number[] | null;

export function madeOf(trees: number, feet: readonly Foot[]): Made {
  const out = [trees];
  for (const f of feet) out.push(f.x, f.z, f.yaw, f.sx, f.sz);
  return out;
}

const same = (a: Made, b: Made) => (a && b ? a.length === b.length && a.every((v, i) => v === b[i]) : a === b);

export class Outdated<C extends { made: Made }> {
  private old = new Map<number, C>();
  private cap: number;
  constructor(cap: number) { this.cap = cap; }

  retire(cells: Map<number, C>) {
    for (const [k, c] of cells) this.old.set(k, c);
    cells.clear();
    if (this.old.size > this.cap) for (const k of this.old.keys()) { if (this.old.size <= this.cap) break; this.old.delete(k); }
  }

  pick(cells: Map<number, C>, k: number, now: () => Made, mayBuild: () => boolean, build: () => C): { c: C | undefined; due: boolean } {
    const c = cells.get(k);
    if (c) return { c, due: false };
    const was = this.old.get(k);
    if (was && (was.made === null || same(was.made, now()))) {
      this.old.delete(k); cells.set(k, was);
      return { c: was, due: false };
    }
    if (!mayBuild()) return { c: was, due: true };
    this.old.delete(k);
    return { c: build(), due: false };
  }
}

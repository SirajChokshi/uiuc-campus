import type { XZ } from '../../../core/data.ts';

const AROUND = 18;
const FEW = 16;
const LEAST = 8;

export interface Order { all: string[]; first: string[] }

export function furnitureOrder(items: readonly { model?: string; x: number; z: number }[], c: XZ, kit: readonly string[] = []): Order {
  const gap = new Map<string, number>();
  for (const it of items) if (it.model) gap.set(it.model, Math.min(gap.get(it.model) ?? Infinity, Math.hypot(it.x - c[0], it.z - c[1])));
  const order = [...gap.keys()].sort((m, n) => gap.get(m)! - gap.get(n)!);
  return { all: [...kit, ...order], first: [...kit, ...(order.length > FEW ? order.filter((k, i) => gap.get(k)! < AROUND || i < LEAST) : order)] };
}

interface Shelf { use(keys: Iterable<string>, first?: Iterable<string>, gently?: boolean): Promise<void> }

export class Foreload {
  private shelf: Shelf;
  private held: Order | null = null;
  constructor(shelf: Shelf) { this.shelf = shelf; }

  start(o: Order, far: boolean) {
    this.held = far && o.first.length < o.all.length ? o : null;
    if (this.held) void this.shelf.use(o.first);
    else void this.shelf.use(o.all, o.first, true);
  }
  near() {
    const o = this.held;
    this.held = null;
    if (o) void this.shelf.use(o.all, o.first, true);
  }
  stop() { this.held = null; }
}

export class Beside<B extends { dispose(): void }> {
  private job: Promise<B | null>;
  private off = false;
  constructor(ready: Promise<unknown>, make: () => B | Promise<B>) {
    this.job = ready.then(() => (this.off ? null : make()));
    this.job.catch(() => {});
  }
  take(): Promise<B | null> { return this.job; }
  async drop() {
    this.off = true;
    (await this.job.catch(() => null))?.dispose();
  }
}

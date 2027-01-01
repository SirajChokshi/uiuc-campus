import { PATIENCE, Watch } from '../../core/texture-retry.ts';

interface Held<T> { refs: number; entry: Promise<T | undefined> }
export interface Lease<T> { entry: Promise<T | undefined>; release(): void }

export class Holds<T> {
  private all = new Map<string, Held<T>>();
  private watch = new Watch();
  private free: (id: string, v: T) => void;
  constructor(free: (id: string, v: T) => void) { this.free = free; }

  take(id: string, load: () => Promise<T | undefined>): Lease<T> {
    let h = this.all.get(id);
    if (!h) {
      const made: Held<T> = (h = { refs: 0, entry: Promise.resolve(undefined) });
      this.all.set(id, made);
      made.entry = this.watch.guard(Promise.resolve().then(load), `material asset ${id}`, PATIENCE.wait, (v) => { if (v !== undefined) this.free(id, v); })
        .catch((err) => { console.warn(`material asset ${id}`, err); return undefined; })
        .then((v) => { if (v === undefined && this.all.get(id) === made) this.all.delete(id); return v; });
    }
    const mine = h;
    mine.refs++;
    let open = true;
    return {
      entry: mine.entry,
      release: () => {
        if (!open) return;
        open = false;
        if (--mine.refs > 0) return;
        if (this.all.get(id) === mine) this.all.delete(id);
        void mine.entry.then((v) => { if (v !== undefined) this.free(id, v); });
      },
    };
  }
}

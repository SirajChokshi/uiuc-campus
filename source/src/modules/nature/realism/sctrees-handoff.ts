
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';

export const PATIENCE = 300;

interface Slot { readonly mesh: object; count: number; commit(): void }
interface Level { readonly lods: readonly (readonly Slot[])[]; readonly step: readonly Slot[] }
interface Open { old: readonly Slot[]; tree: boolean; born: number }

interface Soften<M> { hold(m: M, old: readonly Slot[]): void; filled(): void; begin(m: M, done: () => void): boolean; drop(m: M): void }

const empty = (l: readonly Slot[]) => { for (const b of l) { b.count = 0; b.commit(); } };

export class Handoff<M extends Level> {
  private open = new Map<M, Open>();
  private pace: Pacing | undefined;
  private find: () => Pacing | undefined;
  private soft: Soften<M> | undefined;

  constructor(renderer: object, find = () => pacingOf(renderer), soft?: Soften<M>) { this.find = find; this.soft = soft; }

  replace(m: M, old: readonly Slot[], tree: boolean) {
    this.forget(m);
    if (!old.some((b) => b.count)) return;
    if (!this.pace && (this.pace = this.find())) this.pace.follow(() => this.check());
    if (this.pace?.pacing) this.open.set(m, { old, tree, born: -1 });
    else empty(old);
  }

  forget(m: M) { this.open.delete(m); this.soft?.drop(m); }

  filled(trees: boolean) {
    if (trees) this.soft?.filled();
    if (!this.open.size) return;
    for (const [m, h] of this.open) {
      if (h.tree !== trees || h.born >= 0) continue;
      const any = (b: Slot) => b.count > 0;
      if (m.lods.some((l) => l.some(any)) || m.step.some(any)) { h.born = this.pace!.frames; if (trees) this.soft?.hold(m, h.old); }
      else this.end(m, h);
    }
  }

  private check() {
    if (!this.open.size) return;
    const pace = this.pace!, held = (b: Slot) => b.count > 0 && pace.waited(b.mesh);
    for (const [m, h] of this.open) {
      if (h.born < 0) continue;
      if (pace.frames - h.born > PATIENCE) this.end(m, h);
      else if (!(m.lods.some((l) => l.some(held)) || m.step.some(held))) {
        if (h.tree && this.soft?.begin(m, () => empty(h.old))) this.open.delete(m);
        else this.end(m, h);
      }
    }
  }

  private end(m: M, h: Open) {
    this.forget(m);
    empty(h.old);
  }
}

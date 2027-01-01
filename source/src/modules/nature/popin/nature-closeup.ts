
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';
import { handOver } from '../realism/sctrees-lean/handoff.ts';

export const PATIENCE = 300;

interface Filled { count: number; data?: Float32Array; stride?: number; mesh: { renderOrder?: number }; commit(): void; load?(src: Float32Array, n: number): void }
interface Open<B> { under: B[]; over: B[]; born: number }

const empty = (l: readonly Filled[]) => { for (const b of l) { b.count = 0; b.commit(); } };

export class CloseCover<B extends Filled> {
  private open = new Map<object, Open<B>>();
  private pace: Pacing | undefined;
  private find: () => Pacing | undefined;

  constructor(renderer: object, find = () => (renderer ? pacingOf(renderer) : undefined)) { this.find = find; }

  raise(key: object, under: B[], over: B[]) {
    this.open.delete(key);
    if (!this.pace && (this.pace = this.find())) this.pace.follow(() => this.check());
    const pace = this.pace;
    if (pace?.pacing && over.some((b) => b.count > 0 && !pace.drew(b.mesh))) this.open.set(key, { under, over, born: pace.frames });
    else empty(under);
  }

  lower(key: object) { this.open.delete(key); }

  filled() {
    if (this.open.size) for (const o of this.open.values()) handOver(o.over, o.under);
  }

  private check() {
    if (!this.open.size) return;
    const pace = this.pace!;
    for (const [key, o] of this.open) {
      if (pace.frames - o.born > PATIENCE || !o.over.some((b) => b.count > 0 && pace.waited(b.mesh))) { this.open.delete(key); empty(o.under); }
    }
  }
}

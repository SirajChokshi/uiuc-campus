
import type { Agent } from '../agent.ts';
import type { FarCrowd } from '../hillclimb/walkA.ts';

interface Sky { weather?: string; rain?: number }
interface Handle { crowd: number | null; full: null }

export const wet = (env: Sky | undefined, open: boolean) => open || env?.weather === 'rain' || env?.weather === 'storm' || (env?.rain ?? 0) > 0.05;

export class FarCover {
  private list: Agent[] = [];
  private handles: Handle[] = [];
  private lent = 0;

  pass(near: Set<Agent>, F: FarCrowd, ids: Int32Array, pass: (list: Iterable<Agent>) => void) {
    if (!F.n) { pass(near); return; }
    const list = this.list;
    list.length = 0;
    for (const a of near) list.push(a);
    this.lent = list.length;
    for (let k = 0; k < F.n; k++) {
      const i = F.list[k], id = ids[i];
      if (id < 0) continue;
      const a = F.show(i), h = (this.handles[i] ??= { crowd: id, full: null });
      h.crowd = id; a.view = h;
      list.push(a);
    }
    try { pass(list); } finally {
      for (let k = this.lent; k < list.length; k++) list[k].view = null;
      list.length = 0;
    }
  }
}

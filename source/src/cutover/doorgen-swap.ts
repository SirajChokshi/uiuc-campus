import type { Any } from './api.ts';

export type Side = 'outside' | 'inside';

const EASED = 1.6;

export class Swap {
  readonly stats = { swaps: 0, late: 0 };
  side: Side = 'outside';
  private env: Any;
  private told = new Set<(s: Side) => void>();
  private waiting: { side: Side; ok: (v: boolean) => void }[] = [];
  private depth = 0;

  constructor(env: Any) {
    this.env = env;
    this.side = this.drawn();
    const render = env.render, self = this;
    env.render = function (this: Any, ...a: Any[]) {
      if (self.depth) return render.apply(this, a);
      self.depth++;
      try { return render.apply(this, a); } finally { self.depth--; self.after(); }
    };
  }

  private drawn(): Side { return (this.env.within ?? this.env.housed) ? 'inside' : 'outside'; }
  get asked(): Side { return (this.env.inside ?? this.env.indoors) ? 'inside' : 'outside'; }

  get next(): Side {
    const e = this.env, v = (globalThis as Any).__door?.view;
    if (v?.live) return 'inside';
    if (this.drawn() === 'inside' && !e.inside) return !e.eased || e.leaving + (e.frameDt ?? 0) > EASED || e.ctx?.config?.capture ? 'outside' : 'inside';
    return this.drawn();
  }
  get immediate() { return this.next === this.asked; }

  on(fn: (s: Side) => void) { this.told.add(fn); return () => { this.told.delete(fn); }; }

  when(side: Side = this.asked, most = 3): Promise<boolean> {
    return new Promise((ok) => {
      const w = { side, ok: (v: boolean) => { clearTimeout(t); ok(v); } };
      const t = setTimeout(() => { this.waiting = this.waiting.filter((x) => x !== w); ok(false); }, most * 1000);
      this.waiting.push(w);
    });
  }

  private after() {
    const s = this.drawn();
    if (s !== this.asked && !(globalThis as Any).__door?.view?.live) this.stats.late++;
    if (s !== this.side) {
      this.side = s; this.stats.swaps++;
      for (const f of [...this.told]) { try { f(s); } catch (e) { console.warn('[doorgen]', e); } }
    }
    if (this.waiting.length) {
      const hit = this.waiting.filter((w) => w.side === s);
      if (hit.length) { this.waiting = this.waiting.filter((w) => w.side !== s); for (const w of hit) w.ok(true); }
    }
  }
}

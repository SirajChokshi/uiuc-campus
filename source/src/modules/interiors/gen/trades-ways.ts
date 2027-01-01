
import type { XZ } from '../../../core/data.ts';
import { inset, type Rect } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';

export class Ways {
  private g: Plan['grid']; private i0: number; private j0: number; private w: number; private h: number;
  private shut: Uint8Array; private doors: number[]; private root = -1; private open = 0; private pad: number;
  private queue: Int32Array; private seen: Uint8Array;

  constructor(plan: Plan, r: PRoom, ways: XZ[], pad = 0.42) {
    const g = plan.grid, b = inset(r.box, -0.5);
    this.g = g; this.pad = pad;
    this.i0 = Math.max(0, g.ci(b.x0)); this.j0 = Math.max(0, g.cj(b.z0));
    this.w = Math.max(0, Math.min(g.w - 1, g.ci(b.x1)) - this.i0 + 1); this.h = Math.max(0, Math.min(g.h - 1, g.cj(b.z1)) - this.j0 + 1);
    const n = this.w * this.h;
    this.shut = new Uint8Array(n); this.seen = new Uint8Array(n); this.queue = new Int32Array(n);
    for (let k = 0; k < n; k++) {
      const c = (this.j0 + Math.floor(k / this.w)) * g.w + this.i0 + (k % this.w);
      if (plan.cellRoom[c] !== r.i || !plan.reach[c]) this.shut[k] = 1;
    }
    this.doors = ways.map(([x, z]) => this.at(x, z)).filter((k) => k >= 0 && !this.shut[k]);
    this.root = this.doors[0] ?? this.shut.indexOf(0);
    if (this.root < 0) return;
    this.open = this.flood();
    this.doors = this.doors.filter((k) => this.seen[k]);
  }
  private at(x: number, z: number) { const i = this.g.ci(x) - this.i0, j = this.g.cj(z) - this.j0; return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  private each(q: Rect, f: (k: number) => void) {
    const g = this.g, i0 = Math.max(0, g.ci(q.x0) - this.i0), i1 = Math.min(this.w - 1, g.ci(q.x1) - this.i0), j0 = Math.max(0, g.cj(q.z0) - this.j0), j1 = Math.min(this.h - 1, g.cj(q.z1) - this.j0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * this.w + i);
  }
  private flood() {
    const { w, shut, seen, queue } = this, n = shut.length;
    seen.fill(0);
    if (shut[this.root]) return 0;
    let tail = 0;
    queue[tail++] = this.root; seen[this.root] = 1;
    const go = (k: number) => { if (!shut[k] && !seen[k]) { seen[k] = 1; queue[tail++] = k; } };
    for (let h = 0; h < tail; h++) {
      const k = queue[h], i = k % w;
      if (i > 0) go(k - 1); if (i < w - 1) go(k + 1); if (k >= w) go(k - w); if (k < n - w) go(k + w);
    }
    return tail;
  }
  private mark(list: Rect[], v: number) { const done: number[] = []; for (const q of list) this.each(inset(q, -this.pad), (k) => { if (!this.shut[k]) { this.shut[k] = v; done.push(k); } }); return done; }
  stand(list: Rect[]) { if (this.root < 0) return; this.mark(list, 1); this.open = this.flood(); this.doors = this.doors.filter((k) => this.seen[k]); }
  allows(list: Rect[]) {
    if (this.root < 0) return true;
    const cut = this.mark(list, 2), left = this.flood();
    const ok = this.doors.every((k) => this.seen[k]) && this.open - cut.length - left < 3 / (this.g.cell * this.g.cell);
    for (const k of cut) this.shut[k] = 0;
    return ok;
  }
}

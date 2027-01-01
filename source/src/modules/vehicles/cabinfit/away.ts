import type { CabinSpace } from '../../characters/api.ts';
import type { Part } from '../model.ts';
import { codedOf } from '../packed.ts';
import type { Hints, SeatSpot } from './measure.ts';
import type { Question, Reply, Shape } from './surveyor.ts';

interface Order { parts: Part[]; spot: SeatSpot; index: number; hints: Hints; rank: number; had: () => CabinSpace | undefined; done: (c: CabinSpace | null, ms: number) => void }
type Attr = { array: ArrayLike<number>; count: number; data?: { stride: number } };

const SLICE = 6000, PRESSED = 12000;
const KEPT = 6;

function pack(b: Float32Array, st: number, P: Float32Array, from: number, to: number) {
  for (let k = from * 3, o = from * st, e = to * 3; k < e; k += 3, o += st) { P[k] = b[o]; P[k + 1] = b[o + 1]; P[k + 2] = b[o + 2]; }
}

export function copier(parts: Part[], out: Shape[]) {
  let i = 0, at = 0, ix = 0, cur: Shape | null = null, src: Float32Array | null = null;
  return (most = SLICE) => {
    while (i < parts.length && most > 0) {
      const q = parts[i], a = q.geo.attributes.position as Attr | undefined, I = q.geo.index?.array as Uint16Array | Uint32Array | undefined;
      if (!a || !I) { i++; continue; }
      if (!cur) {
        const coded = codedOf(a.data);
        src = coded ? null : a.array as Float32Array;
        cur = { pos: new Float32Array(coded ? 0 : a.count * 3), ...(coded && { coded }), index: I instanceof Uint32Array ? new Uint32Array(I.length) : new Uint16Array(I.length), glass: !!q.glass }; at = coded ? a.count : 0; ix = 0;
      }
      if (at < a.count) {
        const end = Math.min(a.count, at + most);
        pack(src!, a.data?.stride ?? 3, cur.pos, at, end);
        most -= end - at; at = end;
        continue;
      }
      const end = Math.min(I.length, ix + most * 16);
      cur.index.set(I.subarray(ix, end), ix);
      most -= Math.ceil((end - ix) / 16); ix = end;
      if (ix >= I.length) { out.push(cur); cur = null; src = null; i++; }
    }
    return i >= parts.length;
  };
}

export const spent = { ms: 0 };

export class Away {
  private port: Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;
  private orders: Order[] = [];
  private now: Order | null = null;
  private levels = new Map<number, WeakRef<Part[]>>();
  private next = 0;
  private timer: ReturnType<typeof setTimeout> | 0 = 0;
  private step: (() => boolean) | null = null;
  private last = 0;
  lost = false;

  constructor(port: Away['port']) {
    this.port = port;
    port.onmessage = (e: MessageEvent<Reply>) => {
      const t = performance.now(), o = this.now;
      this.now = null;
      o?.done(e.data.space, e.data.ms);
      this.pump();
      spent.ms += performance.now() - t;
    };
    port.onerror = (e) => { e.preventDefault(); this.lose(); };
  }
  static start() {
    if (typeof Worker === 'undefined') return null;
    try { return new Away(new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })); } catch { return null; }
  }
  get busy() { return !!this.now; }
  private lose() {
    this.lost = true; this.port.terminate();
    if (this.timer) clearTimeout(this.timer);
    this.step = null;
    const all = this.now ? [this.now, ...this.orders] : this.orders;
    this.now = null; this.orders = [];
    for (const o of all) o.done(null, 0);
  }
  private send(q: Question, moved: ArrayBuffer[] = []) { this.port.postMessage(q, moved); }

  order(parts: Part[], spot: SeatSpot, index: number, hints: Hints, rank: number, had: () => CabinSpace | undefined, done: Order['done']) {
    const o: Order = { parts, spot, index, hints, rank, had, done };
    this.orders.push(o);
    this.letPass(o);
    this.pump();
    return (r: number) => { if (r < o.rank) { o.rank = r; this.letPass(o); } };
  }
  private letPass(o: Order) {
    const c = this.now;
    if (!c || !this.step || c.parts === o.parts || o.rank >= c.rank) return;
    this.orders.unshift(c); this.now = null; this.step = null;
    this.pump();
  }

  private pump() {
    if (this.now || !this.orders.length || this.lost) return;
    let best = 0;
    for (let i = 1; i < this.orders.length; i++) if (this.orders[i].rank < this.orders[best].rank) best = i;
    const o = (this.now = this.orders.splice(best, 1)[0]);
    const go = (level: number) => this.send({ level, spot: o.spot, index: o.index, hints: o.hints, had: o.had() });
    for (const [n, r] of this.levels) if (r.deref() === o.parts) { this.levels.delete(n); this.levels.set(n, r); go(n); return; }
    const shapes: Shape[] = [], copy = copier(o.parts, shapes);
    this.step = () => {
      if (!copy(o.rank < 2 ? PRESSED : SLICE)) return false;
      const level = this.next++;
      this.send({ level, shapes }, shapes.flatMap((s) => [s.pos.buffer as ArrayBuffer, s.index.buffer as ArrayBuffer]));
      this.levels.set(level, new WeakRef(o.parts));
      if (this.levels.size > KEPT) { const n = this.levels.keys().next().value!; this.levels.delete(n); this.send({ drop: n }); }
      go(level);
      return true;
    };
    this.wait();
  }

  frame() {
    if (!this.step) return;
    const t = (this.last = performance.now());
    if (this.step()) this.step = null;
    spent.ms += performance.now() - t;
  }
  private wait() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = 0;
      if (this.lost || !this.step) return;
      if (performance.now() - this.last > 50) this.frame();
      this.wait();
    }, 50);
  }
}

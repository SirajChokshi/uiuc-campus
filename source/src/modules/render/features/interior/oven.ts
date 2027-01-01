import { Field, L, type Plan } from './bake.ts';

export interface Beam { dir: [number, number, number]; panes: number[] }
export interface Ask { id: number; plan?: Plan; n?: number; beam?: Beam; drop?: boolean }
export interface Answer { id: number; whole?: Field; out?: Uint16Array; pick?: Float32Array; misc?: Float32Array; lit?: boolean; err?: string }

const LIT = [L.misc, L.pick];
type Inner = { out: Uint16Array; layers: Float32Array[]; cells: Int32Array[] };

export class Oven {
  private field: Field | null = null;
  private id = -1;

  run(a: Ask): [Answer | null, Transferable[]] {
    if (a.drop) { this.field = null; return [null, []]; }
    const buffers: Transferable[] = [];
    const copy = <A extends Uint16Array | Float32Array>(v: A): A => { const c = v.slice() as A; buffers.push(c.buffer as ArrayBuffer); return c; };
    if (a.plan) { this.field = null; this.field = new Field(a.plan, a.n!); this.id = a.id; }
    const f = this.field;
    if (!f || a.id !== this.id) return [null, []];
    if (a.beam) {
      a.beam.panes.forEach((s, i) => { f.plan.panes[i].sun = s; });
      f.sunlit(...a.beam.dir, true);
    }
    const I = f as unknown as Inner, lit = !!a.beam;
    if (a.plan) {
      const whole = { ...f, out: copy(I.out), layers: I.layers.map(copy) } as unknown as Field;
      return [{ id: a.id, whole, lit }, buffers];
    }
    const size = f.N * f.N * 4;
    return [{ id: a.id, out: copy(I.out.subarray(LIT[0] * size, (LIT[1] + 1) * size)), misc: copy(I.layers[L.misc]), pick: copy(I.layers[L.pick]), lit }, buffers];
  }
}

export function receive(a: Answer, field: Field | null, plan: Plan, data: Uint16Array): Field {
  if (a.whole) {
    const f = Object.setPrototypeOf(a.whole, Field.prototype) as Field, I = f as unknown as Inner & { plan: Plan };
    data.set(I.out); I.out = data; I.plan = plan;
    return f;
  }
  const f = field!, I = f as unknown as Inner;
  data.set(a.out!, LIT[0] * f.N * f.N * 4);
  I.layers[L.misc] = a.misc!; I.layers[L.pick] = a.pick!;
  return f;
}

export interface Port { postMessage(m: Ask): void; terminate(): void; onmessage: ((e: { data: Answer }) => void) | null; onerror: ((e: { message?: string; preventDefault?(): void }) => void) | null; onmessageerror: (() => void) | null }

export class Baker {
  private port: Port | null;
  private id = 0;
  private plan: Plan | null = null;
  private field: Field | null = null;
  private busy = false;
  private data: Uint16Array;
  private waiting: (() => void)[] = [];

  constructor(spawn: () => Port, data: Uint16Array, done: (f: Field, lit: boolean) => void, failed: (why: unknown) => void) {
    this.data = data;
    let port: Port;
    try { port = this.port = spawn(); } catch { this.port = null; return; }
    const fail = (why: unknown) => {
      if (!this.port) return;
      this.port = null; port.terminate();
      this.release();
      failed(why);
    };
    port.onerror = (e) => { e.preventDefault?.(); fail(e.message); };
    port.onmessageerror = () => fail('unreadable message');
    port.onmessage = ({ data: a }) => {
      if (a.err) { fail(a.err); return; }
      if (a.id !== this.id || !this.plan) return;
      this.field = receive(a, this.field, this.plan, this.data);
      done(this.field, !!a.lit);
      this.release();
    };
  }

  get active() { return !!this.port; }
  get idle() { return !this.busy; }
  holds(f: Field | null) { return !!this.port && !!f && f === this.field; }
  ready(ms = 0) {
    if (!this.busy) return Promise.resolve();
    const done = new Promise<void>((r) => this.waiting.push(r));
    if (!ms) return done;
    let t: ReturnType<typeof setTimeout>;
    return Promise.race([done, new Promise<void>((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t));
  }
  private release() { this.busy = false; for (const r of this.waiting.splice(0)) r(); }

  bake(plan: Plan | null, n: number, beam?: Beam) {
    this.release();
    const had = this.plan;
    this.id++; this.plan = plan; this.field = null;
    if (plan) { this.busy = true; this.port?.postMessage({ id: this.id, plan, n, beam }); }
    else if (had) this.port?.postMessage({ id: this.id, drop: true });
  }

  relight(beam: Beam) {
    if (this.busy || !this.field || !this.port) return false;
    this.busy = true;
    this.port.postMessage({ id: this.id, beam });
    return true;
  }
}

export function offerSettling(env: { settleLighting?: (ms?: number) => Promise<void> }, wait: (ms: number) => Promise<void>) {
  if (typeof env.settleLighting !== 'function') env.settleLighting = (ms = 1500) => (ms > 0 ? wait(ms) : Promise.resolve());
}

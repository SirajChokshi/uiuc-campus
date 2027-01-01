import type { Any } from './api.ts';



export type Light = 'in' | 'room' | 'out';
export const LIGHTS: readonly Light[] = ['in', 'room'];

export const BUDGET = 2_500_000;
export const EASE = { calm: [3, 300], near: [1, 100], held: [0, 0] } as const;
export type Moment = 'covered' | keyof typeof EASE;
const PATIENCE = 6000;
const CHEAP = 0.00025, JUDGED = 200_000;

export interface Fit { colors: (string | null)[]; depth?: string; samples: number }
export interface Owed extends Fit { key: string; p: Any; chars: number; light: Light;   spare: boolean }
export interface Ledger { known(p: Any): boolean; mark(p: Any): void; take?(p: Any): void; busy: boolean }

export const keyOf = (p: Any): string => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;

export function orderFor(kind: string | undefined): Light[] {
  return kind === 'generated' ? ['room', 'in'] : ['in', 'room'];
}

export function next<T extends { light: Light; spare?: boolean }>(owed: readonly T[], order: readonly Light[], only = false, spares = false): T | null {
  for (const spare of spares ? [false, true] : [false]) for (const l of only ? order.slice(0, 1) : order) for (const o of owed) if (o.light === l && !!o.spare === spare) return o;
  return null;
}

const BODY = 2;
const GAP = 100;

export function share(pay: Payer, G: Any = globalThis, now: () => number = () => performance.now()) {
  const walkin = () => G.__walkinBinds?.B, warm = () => G.__dxwarm?.payer;
  pay.others = (m) => {
    const W = warm();
    if (W?.busy || walkin()?.busy) return true;
    return (m === 'calm' || m === 'near') && (W?.charsTo?.(BODY) ?? 0) > 0;
  };
  pay.sending = (done) => {
    const B = G.__inbind?.q?.B, held = !!B && !B.busy;
    if (held) B.busy = true;
    const hold = (ms: number) => {
      const until = now() + ms;
      for (const o of [G.__inbind?.q, walkin(), warm()]) if (o && typeof o.next === 'number') o.next = Math.max(o.next, until);
    };
    hold(1000);
    void done.then(() => { if (held) B.busy = false; hold(GAP); });
  };
}

export class Payer {
  readonly stats = { bound: 0, k: 0, ms: 0, worst: 0, left: 0 };
  private be: Any;
  private shared: Ledger | null;
  private now: () => number;
  private owed: Owed[] = [];
  private seen = new Set<string>();
  private busy: Promise<void> | null = null;
  private flying = '';
  private after = 0;
  private spent = 0;
  private took = 0;
  off = false;
  others: (m: Moment) => boolean = () => false;
  sending: (done: Promise<void>) => void = () => {};

  constructor(backend: Any, shared: Ledger | null, now: () => number = () => performance.now()) { this.be = backend; this.shared = shared; this.now = now; }

  get working() { return !!this.busy || this.owed.some((o) => !o.spare); }
  get flight() { return this.busy; }
  get cheap() { return this.spent >= JUDGED && this.took / this.spent < CHEAP; }

  want(p: Any, chars: number, fit: Fit, light: Light, spare = false) {
    if (this.off || !p?.vertexProgram) return;
    const key = keyOf(p);
    if (this.seen.has(key)) { if (!spare) for (const o of this.owed) if (o.key === key) { o.spare = false; o.light = light; } return; }
    if (this.shared?.known(p)) return;
    this.seen.add(key);
    this.shared?.take?.(p);
    this.owed.push({ ...fit, key, p, chars, light, spare });
    this.stats.left = this.owed.length;
  }

  owes(p: Any) {
    if (!p || this.off || (!this.busy && !this.owed.length)) return false;
    const key = keyOf(p);
    return key === this.flying || this.owed.some((o) => o.key === key);
  }
  owesFor(light: Light) { return this.owed.some((o) => o.light === light && !o.spare); }
  need(p: Any, light: Light) { const key = keyOf(p); for (const o of this.owed) if (o.key === key) { o.spare = false; o.light = light; } }

  tick(m: Moment, order: readonly Light[] = LIGHTS, only = false, spares = false): Promise<void> | null {
    if (this.busy) return this.busy;
    if (this.off || !this.owed.length) return null;
    const t0 = this.now();
    if ((m === 'calm' || m === 'near') && (t0 < this.after || this.shared?.busy)) return null;
    if (this.others(m)) return null;
    if (this.shared) this.owed = this.owed.filter((o) => !this.shared!.known(o.p));
    if (this.spent >= BUDGET) this.owed = [];
    const o = next(this.owed, order, only, spares);
    this.stats.left = this.owed.length;
    if (!o) return null;
    this.owed.splice(this.owed.indexOf(o), 1); this.stats.left = this.owed.length;
    const d = this.be.has(o.p) ? this.be.get(o.p) : null;
    if (!d?.pipeline || d.error) { this.seen.delete(o.key); return null; }
    const dev = this.be.device, tex: Any[] = [];
    const free = () => { for (const t of tex.splice(0)) t.destroy(); };
    let done: Promise<unknown>;
    try {
      const view = (format: string) => { const t = dev.createTexture({ size: [1, 1], format, sampleCount: o.samples, usage: 0x10 }); tex.push(t); return t.createView(); };
      const desc: Any = { colorAttachments: o.colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (o.depth) {
        desc.depthStencilAttachment = { view: view(o.depth), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 };
        if (o.depth.includes('stencil')) Object.assign(desc.depthStencilAttachment, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      const enc = dev.createCommandEncoder({ label: 'fpstall.bind' }), pass = enc.beginRenderPass(desc);
      pass.setPipeline(d.pipeline); pass.end();
      dev.queue.submit([enc.finish()]);
      done = Promise.resolve(dev.queue.onSubmittedWorkDone());
      dev.__stallPaying?.(done);
    } catch (e) { console.warn('[fpstall] first binds off', e); this.stop(); free(); return null; }
    this.shared?.mark(o.p);
    this.spent += o.chars; this.stats.bound++; this.stats.k = Math.round(this.spent / 1000);
    this.flying = o.key;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((ok) => { timer = setTimeout(() => { this.stop(); ok(); }, PATIENCE); });
    this.busy = Promise.race([done.catch(() => {}), limit]).then(() => {
      clearTimeout(timer); free();
      const ms = this.now() - t0, S = this.stats;
      this.busy = null; this.flying = '';
      S.ms += Math.round(ms); S.worst = Math.max(S.worst, Math.round(ms));
      this.took += Math.max(0, ms - (m === 'covered' ? 0 : 12));
      const [ease, least] = EASE[m === 'covered' ? 'held' : m];
      this.after = this.now() + (this.cheap ? 0 : Math.max(least, Math.min(ms, 1000) * ease));
    });
    this.sending(this.busy);
    return this.busy;
  }

  stop() { this.off = true; this.owed = []; this.stats.left = 0; }
}

import type { Any } from './api.ts';



export const COVERED = 150_000, OPEN = 60_000;
export const EASE = { rest: [2, 100], move: [4, 300], leave: [0.5, 30] } as const;
export const BUDGET = 4_000_000;
export const WORTH = 6000;
const PATIENCE = 5000;
const CHEAP = 0.00025, JUDGED = 200_000;
const FRAME = 12;

export interface Fit { colors: (string | null)[]; depth?: string; samples: number }
export interface Owed extends Fit { key: string; p: Any; chars: number; rank: number }
export type Moment = 'covered' | keyof typeof EASE;

export interface Ledger { known(p: Any): boolean; mark(p: Any): void; busy: boolean }

export const keyOf = (p: Any): string => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;

export function pick(owed: readonly Owed[], most: number): Owed[] {
  let first: Owed | null = null;
  for (const o of owed) if (!first || o.rank < first.rank) first = o;
  if (!first) return [];
  const batch = [first];
  let chars = first.chars;
  for (const o of owed) if (o !== first && o.rank === first.rank && chars + o.chars <= most) { batch.push(o); chars += o.chars; }
  return batch;
}

export function fill(owed: readonly Owed[], most: number): Owed[] {
  const batch: Owed[] = [];
  let chars = 0;
  for (const o of [...owed].sort((a, b) => a.rank - b.rank)) {
    if (batch.length && chars + o.chars > most) continue;
    batch.push(o); chars += o.chars;
  }
  return batch;
}

export class Payer {
  readonly stats = { bound: 0, k: 0, ms: 0, worst: 0, left: 0, spared: 0 };
  private be: Any;
  private shared: Ledger | null;
  private now: () => number;
  private owed: Owed[] = [];
  private seen = new Set<string>();
  private busy: Promise<void> | null = null;
  private next = 0;
  private last: Moment = 'rest';
  private spent = 0;
  private took = 0;
  private off = false;
  private passes = new Map<string, Any>();
  private textures: Any[] = [];

  constructor(backend: Any, shared: Ledger | null, now: () => number = () => performance.now()) { this.be = backend; this.shared = shared; this.now = now; }

  get working() { return !!this.busy || this.owed.length > 0; }
  get flying() { return this.busy; }
  get cheap() { return this.spent >= JUDGED && this.took / this.spent < CHEAP; }

  want(p: Any, chars: number, fit: Fit, rank: number) {
    if (this.off || !p?.vertexProgram || chars < WORTH) return;
    const key = keyOf(p);
    if (this.seen.has(key)) { for (const o of this.owed) if (o.key === key && rank < o.rank) o.rank = rank; return; }
    if (this.shared?.known(p)) return;
    this.seen.add(key);
    this.owed.push({ ...fit, key, p, chars, rank });
    this.stats.left = this.owed.length;
  }

  drop(which?: (rank: number) => boolean) {
    const gone: Any[] = [];
    for (const o of this.owed) if (!which || which(o.rank)) { this.seen.delete(o.key); gone.push(o.p); }
    this.owed = which ? this.owed.filter((o) => !which(o.rank)) : []; this.stats.left = this.owed.length;
    if (!this.busy && !this.owed.length) this.free();
    return gone;
  }

  private gpu(p: Any) { const d = this.be.has(p) ? this.be.get(p) : null; return d && !d.error ? d.pipeline ?? null : null; }

  tick(m: Moment, across = false): Promise<void> | null {
    if (this.busy) return this.busy;
    if (this.off || !this.owed.length) return null;
    const t0 = this.now();
    if (m !== 'covered' && (this.shared?.busy || (t0 < this.next && !(m === 'leave' && this.last !== 'leave')))) return null;
    if (this.shared) {
      const n = this.owed.length;
      this.owed = this.owed.filter((o) => !this.shared!.known(o.p));
      this.stats.spared += n - this.owed.length;
    }
    if (this.spent >= BUDGET) { this.owed = []; this.stats.left = 0; this.free(); return null; }
    const batch = (across ? fill : pick)(this.owed, m === 'covered' ? COVERED : OPEN);
    if (!batch.length) { this.stats.left = 0; this.free(); return null; }
    this.owed = this.owed.filter((o) => !batch.includes(o));
    this.stats.left = this.owed.length;
    const dev = this.be.device;
    let chars = 0;
    try {
      const enc = dev.createCommandEncoder({ label: 'exitwarm.bind' });
      for (const o of batch) {
        const pipe = this.gpu(o.p);
        if (!pipe) continue;
        const pass = enc.beginRenderPass(this.pass(o));
        pass.setPipeline(pipe); pass.end();
        this.shared?.mark(o.p);
        chars += o.chars; this.stats.bound++;
      }
      dev.queue.submit([enc.finish()]);
    } catch (e) { console.warn('[exitwarm] first binds off', e); this.off = true; this.owed = []; this.stats.left = 0; return null; }
    this.last = m; this.spent += chars; this.stats.k = Math.round(this.spent / 1000);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((ok) => { timer = setTimeout(() => { this.off = true; this.owed = []; this.stats.left = 0; ok(); }, PATIENCE); });
    return (this.busy = Promise.race([Promise.resolve(dev.queue.onSubmittedWorkDone()).catch(() => {}), limit]).then(() => {
      clearTimeout(timer);
      const ms = this.now() - t0, S = this.stats;
      this.busy = null; S.ms += Math.round(ms); S.worst = Math.max(S.worst, Math.round(ms));
      this.took += Math.max(0, ms - (m === 'covered' ? 0 : FRAME));
      const [ease, least] = EASE[m === 'covered' ? 'rest' : m];
      this.next = this.now() + (this.cheap ? 0 : Math.max(least, Math.min(ms, 500) * ease));
      if (!this.owed.length) this.free();
    }));
  }

  private pass({ colors, depth, samples }: Fit) {
    const key = `${colors}|${depth}|${samples}`;
    let d = this.passes.get(key);
    if (d) return d;
    const view = (format: string) => { const t = this.be.device.createTexture({ size: [1, 1], format, sampleCount: samples, usage: 0x10 }); this.textures.push(t); return t.createView(); };
    d = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
    if (depth) {
      d.depthStencilAttachment = { view: view(depth), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 };
      if (depth.includes('stencil')) Object.assign(d.depthStencilAttachment, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
    }
    this.passes.set(key, d);
    return d;
  }

  private free() { for (const t of this.textures.splice(0)) t.destroy(); this.passes.clear(); }
}

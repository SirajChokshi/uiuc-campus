


type Any = any;

export interface Made { p: Any; list: Promise<void>[] }

export type Moment = 'hidden' | 'menu' | 'still' | 'moving' | 'driving';
export interface Due { moment: Moment; seconds: number }
export type Wanted = () => Due | null;

export const SPACING: Record<Moment, { ease: number; least: number; most: number; settle: number; patience: number }> = {
  hidden: { ease: 0, least: 0, most: 0, settle: 0, patience: 0 },
  menu: { ease: 1, least: 100, most: 400, settle: 0, patience: 1000 },
  still: { ease: 4, least: 500, most: 1500, settle: 1000, patience: 3000 },
  moving: { ease: 20, least: 2000, most: 4000, settle: 3000, patience: 0 },
  driving: { ease: 25, least: 2500, most: 5000, settle: 3000, patience: 0 },
};
export const HIDDEN_BUDGET = 1000, MOVING_BUDGET = 1000;
export const DEAR = 60;
export const SPAN = 1000, HEALTHY = 36, JOLT = 70;
const WORTH = 8000;
const LOOK = 100, IDLE = 200, MOST = 256;

export function restAfter(ms: number, moment: Moment) {
  const S = SPACING[moment];
  return Math.min(S.most, Math.max(S.least, ms * S.ease));
}
export const inMotion = (m: Moment) => m === 'moving' || m === 'driving';

interface Fit { colors: (string | null)[]; depth?: string; samples: number }
interface Owed { pipe: Any; fit: Fit; at: number; wanted: Wanted[] }
export interface Around { follow(f: () => void): void; pending(): number }

const codeOf = (p: Any) => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export class Jolts {
  private last = -1; private usual = 0; private gap = 0;
  frame(now: number) {
    if (this.last >= 0) {
      this.gap = now - this.last;
      this.usual = this.usual ? this.usual + (Math.min(this.gap, 200) - this.usual) * 0.05 : Math.min(this.gap, 100);
    }
    this.last = now;
  }
  calm(now: number) {
    const limit = Math.max(60, this.usual * 2);
    return this.last >= 0 && this.gap < limit && now - this.last < limit;
  }
}

export class Health {
  private last = -1; private since = -1; private avg = 0;
  frame(now: number) {
    const gap = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (gap <= 0) return;
    this.avg = this.avg ? this.avg + (Math.min(gap, 200) - this.avg) * (1 - Math.exp(-gap / 300)) : gap;
    if (gap >= JOLT || this.avg >= HEALTHY) this.since = -1;
    else if (this.since < 0) this.since = now;
  }
  ok(now: number) { return this.since >= 0 && now - this.since >= SPAN && now - this.last < JOLT; }
}

const all = new WeakMap<object, FirstBinds | null>();

export class FirstBinds {
  readonly stats = { owed: 0, bound: 0, ms: 0, worst: 0, by: { hidden: 0, menu: 0, still: 0, moving: 0, driving: 0 } as Record<Moment, number>, dear: false };
  private be: Any; private around: Around;
  private owed = new Map<Any, Owed>();
  private running = false; private off = false;
  private jolts = new Jolts(); private health = new Health();
  private ended = -Infinity; private cost = 0; private hidden = 0; private moved = 0;
  private codes = new Set<string>(); private idle = -1;
  private paid = new Set<string>();

  private constructor(backend: Any, around: Around) {
    this.be = backend; this.around = around;
    around.follow(() => { const now = performance.now(); this.jolts.frame(now); this.health.frame(now); });
  }

  static for(backend: Any, around: Around | null): FirstBinds | null {
    if (!backend) return null;
    if (!all.has(backend)) all.set(backend, FirstBinds.of(backend, around));
    return all.get(backend)!;
  }

  static of(backend: Any, around: Around | null): FirstBinds | null {
    const d = backend?.device;
    return around && typeof d?.createRenderPipelineAsync === 'function' && typeof d.createCommandEncoder === 'function'
      && typeof d.pushErrorScope === 'function' && typeof d.queue?.onSubmittedWorkDone === 'function' ? new FirstBinds(backend, around) : null;
  }

  hooks(wanted: Wanted) { return { compile: (make: () => Made) => this.note(make), uses: (p: Any) => this.want(p, wanted) }; }

  note(make: () => Made): Made {
    if (this.off) return make();
    const dev = this.be.device, was = dev.createRenderPipelineAsync, own = Object.hasOwn(dev, 'createRenderPipelineAsync');
    let fit: Fit | null = null;
    const note = function (this: Any, d: Any) {
      if (!fit && d?.fragment) fit = { colors: Array.from(d.fragment.targets ?? [], (t: Any) => t?.format ?? null), depth: d.depthStencil?.format, samples: d.multisample?.count ?? 1 };
      return was.call(this, d);
    };
    dev.createRenderPipelineAsync = note;
    let made: Made;
    try { made = make(); } finally {
      if (dev.createRenderPipelineAsync === note) { if (own) dev.createRenderPipelineAsync = was; else delete dev.createRenderPipelineAsync; }
    }
    const { p, list } = made;
    const code = codeOf(p);
    if (fit && list.length && !this.codes.has(code) && (p.vertexProgram?.code?.length ?? 0) + (p.fragmentProgram?.code?.length ?? 0) >= WORTH) {
      this.codes.add(code);
      if (this.owed.size >= MOST) this.drop(this.owed.values().next().value!);
      const o: Owed = { pipe: p, fit, at: Infinity, wanted: [] }, done = () => { o.at = performance.now(); };
      list[list.length - 1].then(done, done);
      this.owed.set(p, o);
    }
    return made;
  }

  static paid(backend: Any, p: Any) { return !!all.get(backend)?.paid.has(codeOf(p)); }

  private drop(o: Owed) { this.owed.delete(o.pipe); if (o.wanted.length) this.stats.owed--; }

  want(p: Any, wanted: Wanted) {
    const o = this.owed.get(p);
    if (!o || o.wanted.includes(wanted)) return;
    if (!o.wanted.length) this.stats.owed++;
    o.wanted.push(wanted);
    if (this.running) return;
    this.running = true;
    void this.run().catch((e) => { console.warn('[homes] first binds off', e); this.off = true; this.owed.clear(); this.stats.owed = 0; }).finally(() => { this.running = false; });
  }

  private next(now: number): { o: Owed; moment: Moment } | null {
    const asked = new Map<Wanted, Due | null>();
    let best: { o: Owed; due: Due } | null = null, covered = false;
    for (const o of this.owed.values()) {
      if (o.at === Infinity) continue;
      for (const w of o.wanted) {
        let due = asked.get(w);
        if (due === undefined) asked.set(w, (due = w()));
        if (!due) continue;
        const m = due.moment;
        if (m === 'hidden') { covered = true; if (this.hidden >= HIDDEN_BUDGET) continue; }
        if (inMotion(m) && (this.stats.dear || this.moved >= MOVING_BUDGET || !this.healthy(now))) continue;
        if (now - o.at < SPACING[m].settle || now - this.ended < restAfter(this.cost, m)) continue;
        if (!best || due.seconds < best.due.seconds) best = { o, due };
      }
    }
    if (!covered && asked.size) this.hidden = 0;
    return best && { o: best.o, moment: best.due.moment };
  }

  healthy(now = performance.now()) { return this.health.ok(now) && this.around.pending() === 0; }

  private async run() {
    const queue = this.be.device.queue;
    while (this.stats.owed > 0) {
      let pick = this.next(performance.now());
      if (!pick) { await sleep(IDLE); continue; }
      const until = performance.now() + SPACING[pick.moment].patience;
      while (performance.now() < until && (!this.jolts.calm(performance.now()) || this.around.pending() > 0)) await sleep(LOOK);
      if (pick.moment !== 'hidden') await queue.onSubmittedWorkDone();
      pick = this.next(performance.now());
      if (!pick) continue;
      const { o, moment } = pick;
      this.drop(o);
      const d = this.be.get(o.pipe);
      if (!d.pipeline || d.error) continue;
      const t0 = performance.now();
      await this.bind(d.pipeline, o.fit);
      this.paid.add(codeOf(o.pipe));
      this.ended = performance.now();
      const took = this.ended - t0;
      if (moment !== 'hidden' && (this.idle < 0 || took < this.idle || this.stats.bound % 8 === 7)) {
        await this.bind(d.pipeline, o.fit);
        const again = performance.now() - this.ended;
        this.idle = this.idle < 0 ? again : Math.min(again, (this.idle + again) / 2);
        this.ended = performance.now();
      }
      this.cost = Math.max(0, took - Math.max(0, this.idle));
      if (moment === 'hidden') this.hidden += this.cost;
      if (inMotion(moment)) { this.moved += this.cost; if (this.cost > DEAR) this.stats.dear = true; }
      const S = this.stats;
      S.bound++; S.by[moment]++; S.ms += this.cost; S.worst = Math.max(S.worst, this.cost);
    }
  }

  private async bind(pipe: Any, { colors, depth, samples }: Fit) {
    const dev = this.be.device, made: Any[] = [];
    const view = (format: string) => { const t = dev.createTexture({ size: [1, 1], format, sampleCount: samples, usage: 0x10 }); made.push(t); return t.createView(); };
    try {
      const desc: Any = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (depth) {
        const a = (desc.depthStencilAttachment = { view: view(depth) });
        if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
        if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      dev.pushErrorScope('validation');
      let bad: Promise<Any>;
      try {
        const enc = dev.createCommandEncoder({ label: 'first-bind' }), pass = enc.beginRenderPass(desc);
        pass.setPipeline(pipe); pass.end();
        dev.queue.submit([enc.finish()]);
      } finally { bad = dev.popErrorScope(); }
      await dev.queue.onSubmittedWorkDone();
      const err = await bad;
      if (err) throw new Error(err.message);
    } finally { for (const t of made) t.destroy(); }
  }
}

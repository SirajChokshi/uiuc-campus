


import { canon } from '../core/hillclimb/load/ldflow-pipes.ts';
import type { Any } from './api.ts';
import { builtQuery, normalQuery } from './stall-options.ts';
import { fitOf, type Payer } from './bootd-pay.ts';

export interface EngineSet { v: 1; print: string;   query?: string; textures: number; lines: string[]; modules: number[][]; groups: Any[]; layouts: number[][]; pipes: { label: string; w: number; d: Any }[];   also?: Record<string, Omit<EngineSet, 'lines' | 'also'>> }

export const ENGINE_OPTIONS = ['off=gc-up2'];
export const ENGINE_TRIALS = ['ishade=on&off=gc-up2'];
export const engineKnown = (q: string | null) => !q || normalQuery(q) === builtQuery || ENGINE_OPTIONS.includes(normalQuery(q)) || ENGINE_TRIALS.includes(normalQuery(q));
export function engineSetFor(set: EngineSet | null | undefined, q: string | null): EngineSet | null {
  if (!set || !engineKnown(q)) return null;
  const want = normalQuery(q);
  if (want === normalQuery(set.query)) return set;
  const o = Object.entries(set.also ?? {}).find(([k]) => normalQuery(k) === want)?.[1];
  return o ? { ...o, lines: set.lines } : null;
}

const LANES = 4;
const SMALL = 20_000;
const HOOKS = ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout', 'createRenderPipelineAsync'];
const THREE = /^(vertex|fragment|compute)(_|$)/;

export function fold(modules: string[]) {
  const ids = new Map<string, number>(), lines: string[] = [];
  const out = modules.map((m) => { let at = 0; return m.split('\n').map((l) => { let i = ids.get(l); if (i === undefined) ids.set(l, (i = lines.push(l) - 1)); const k = i - at; at = i; return k; }); });
  return { lines, modules: out };
}
export function unfold(s: Pick<EngineSet, 'lines' | 'modules'>) {
  return s.modules.map((m) => { let at = 0; return m.map((k) => s.lines[(at += k)]).join('\n'); });
}

interface Entry { label: string; w?: number; d: Any; state: 'wait' | 'busy' | 'done' | 'gone'; taken?: boolean; paid?: boolean; pipe?: Any; desc?: Any; job?: Promise<Any> }

export class EnginePipes {
  readonly stats = { listed: 0, made: 0, hits: 0, misses: 0, bound: 0, bindMs: 0, failed: 0 };
  private dev: Any;
  private was: Record<string, Any> = {};
  private mine: Record<string, Any> = {};
  private had: Record<string, boolean> = {};
  private codeOf = new WeakMap<object, string>();
  private groupOf = new WeakMap<object, string>();
  private layoutOf = new WeakMap<object, string>();
  private set: EngineSet | null = null;
  private code: string[] = [];
  private modules = new Map<string, number>();
  private layouts = new Map<string, number>();
  private entries = new Map<string, Entry>();
  private queue: Entry[] = [];
  private unbound: Entry[] = [];
  private made = new Map<string, Any>();
  private textures: Any[] = [];
  private lanes = 0;
  private binding = false;
  private loading = true;
  private closed = false;
  private owed = false;
  payer: Payer | null = null;

  constructor(dev: Any) {
    this.dev = dev;
    const self = this;
    const hook = (k: string, f: (was: Any, d: Any) => Any) => {
      const was = (this.was[k] = dev[k]);
      this.had[k] = Object.prototype.hasOwnProperty.call(dev, k);
      dev[k] = this.mine[k] = function (this: Any, d: Any) { return self.closed ? was.call(this, d) : f(was, d); };
    };
    hook('createShaderModule', (was, d) => {
      const m = was.call(dev, d);
      if (m && typeof d?.code === 'string' && d.code.length >= SMALL && !THREE.test(d.label ?? '')) this.codeOf.set(m, d.code);
      return m;
    });
    hook('createBindGroupLayout', (was, d) => {
      const g = was.call(dev, d);
      try { this.groupOf.set(g, canon(d)); } catch {   }
      return g;
    });
    hook('createPipelineLayout', (was, d) => {
      const l = was.call(dev, d);
      try {
        const keys = Array.from(d.bindGroupLayouts as object[], (g) => this.groupOf.get(g));
        if (Object.keys(d).every((k) => k === 'label' || k === 'bindGroupLayouts' || d[k] === undefined) && keys.every((k) => k !== undefined)) this.layoutOf.set(l, keys.join('\n'));
      } catch {   }
      return l;
    });
    hook('createRenderPipelineAsync', (was, d) => {
      const e = this.find(d);
      if (!e) return was.call(dev, d);
      e.taken = true; this.stats.hits++;
      if (!e.paid && !this.payer) this.owed = true;
      const job = e.job ?? this.compile(e);
      return job.then((p) => p ?? was.call(dev, d));
    });
  }

  get busy() {
    if (this.payer) return this.payer.busy || (!this.closed && (this.loading || this.lanes > 0 || this.queue.some((e) => e.state === 'wait')));
    return !this.closed && (this.loading || this.owed || this.lanes > 0 || this.binding || this.unbound.some((e) => !e.taken) || this.queue.some((e) => e.state === 'wait'));
  }

  private find(d: Any): Entry | undefined {
    if (!this.set || !d?.fragment || !d.layout || d.layout === 'auto') return undefined;
    const fs = this.codeOf.get(d.fragment.module);
    if (fs === undefined) return undefined;
    const vs = this.codeOf.get(d.vertex?.module), layout = this.layoutOf.get(d.layout);
    const v = vs === undefined ? undefined : this.modules.get(vs), f = this.modules.get(fs), l = layout === undefined ? undefined : this.layouts.get(layout);
    let e: Entry | undefined;
    if (v !== undefined && f !== undefined && l !== undefined) {
      try { e = this.entries.get(canon(d, (o) => (o === d.layout ? l : o === d.vertex.module ? v : o === d.fragment.module ? f : undefined))); } catch {   }
    }
    if (!e && !d.label) return undefined;
    if (!e) { if (fs.length > 60_000 && d.fragment.targets?.some?.((t: Any) => t && t.writeMask !== 0)) this.stats.misses++; return undefined; }
    return e.taken || e.state === 'gone' ? undefined : e;
  }

  start(set: EngineSet | null | undefined) {
    this.loading = false;
    if (this.closed || this.set || set?.v !== 1 || !Array.isArray(set.pipes)) return;
    if ((this.dev.limits?.maxSampledTexturesPerShaderStage ?? 0) < set.textures) return;
    this.set = set; this.code = unfold(set);
    this.code.forEach((m, i) => this.modules.set(m, i));
    const gk = set.groups.map((g) => canon(g));
    set.layouts.forEach((l, i) => { const k = l.map((g) => gk[g]).join('\n'); if (!this.layouts.has(k)) this.layouts.set(k, i); });
    for (const { label, w, d } of set.pipes) { const e: Entry = { label, w, d, state: 'wait' }; this.entries.set(canon(d), e); this.queue.push(e); }
    this.stats.listed = this.queue.length;
    this.pump();
  }

  private once(k: string, make: () => Any) { let x = this.made.get(k); if (!x) this.made.set(k, (x = make())); return x; }

  private describe(e: Entry): Any {
    const s = this.set!, dev = this.dev, d = e.d;
    const mod = (i: number) => this.once(`m${i}`, () => this.was.createShaderModule.call(dev, { label: e.label, code: this.code[i] }));
    const group = (i: number) => this.once(`g${i}`, () => this.was.createBindGroupLayout.call(dev, s.groups[i]));
    const layout = this.once(`l${d.layout}`, () => this.was.createPipelineLayout.call(dev, { bindGroupLayouts: s.layouts[d.layout].map(group) }));
    return { ...d, label: e.label, layout, vertex: { ...d.vertex, module: mod(d.vertex.module) }, fragment: { ...d.fragment, module: mod(d.fragment.module) } };
  }

  private quiet<T>(f: () => T): [T, Promise<Any>] {
    this.dev.pushErrorScope('validation');
    let out: T, err: Promise<Any>;
    try { out = f(); } finally { err = this.dev.popErrorScope().catch(() => null); }
    return [out, err];
  }

  private compile(e: Entry) {
    e.state = 'busy'; this.lanes++;
    let job: Promise<Any>;
    try {
      const make = () => this.was.createRenderPipelineAsync.call(this.dev, (e.desc = this.describe(e))) as Promise<Any>;
      const [j, err] = this.quiet(() => (this.payer ? this.payer.ours(make) : make()));
      j.catch(() => {});
      job = Promise.all([j, err]).then(([p, bad]) => (bad ? null : p), () => null);
    } catch { job = Promise.resolve(null); }
    return (e.job = job.then((p) => {
      this.lanes--;
      if (!p) { e.state = 'gone'; if (++this.stats.failed >= 3) this.queue = []; }
      else {
        this.stats.made++; e.pipe = p; e.state = 'done';
        if (this.payer?.open) e.paid = this.payer.add(p, fitOf(e.d), e.w ?? 0, (ms) => { this.stats.bound++; this.stats.bindMs += ms; });
        else if (!e.taken) this.unbound.push(e);
      }
      this.pump();
      return p;
    }));
  }

  private pump() {
    if (this.closed) return;
    while (this.lanes < LANES && this.queue.length) { const e = this.queue.shift()!; if (e.state === 'wait') void this.compile(e); }
    while (!this.binding && this.unbound.length) {
      const e = this.unbound.shift()!;
      if (!e.taken) this.bind(e);
    }
  }

  private bind(e: Entry) {
    const dev = this.dev, d = e.d, n = d.multisample?.count ?? 1, t0 = performance.now();
    const view = (format: string, i: number | string) => this.once(`t${format}/${n}/${i}`, () => { const t = dev.createTexture({ size: [1, 1], format, sampleCount: n, usage: 0x10 }); this.textures.push(t); return t.createView(); });
    const depth: string | undefined = d.depthStencil?.format;
    let done: Promise<unknown>;
    try {
      this.quiet(() => {
        const pass: Any = { colorAttachments: (d.fragment.targets ?? []).map((t: Any, i: number) => (t ? { view: view(t.format, i), loadOp: 'clear', storeOp: 'discard' } : null)) };
        if (depth) {
          const a: Any = (pass.depthStencilAttachment = { view: view(depth, 'd') });
          if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
          if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
        }
        const enc = dev.createCommandEncoder(), p = enc.beginRenderPass(pass);
        p.setPipeline(e.pipe); p.end();
        dev.queue.submit([enc.finish()]);
      });
      done = dev.queue.onSubmittedWorkDone();
    } catch { return; }
    this.binding = true; e.paid = true;
    done.then(() => { this.stats.bound++; this.stats.bindMs += Math.round(performance.now() - t0); }, () => {}).then(() => {
      this.binding = false;
      if (this.closed) this.free(); else this.pump();
    });
  }

  private free() { for (const t of this.textures.splice(0)) t.destroy(); this.made.clear(); }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const k of HOOKS) if (this.dev[k] === this.mine[k]) { if (this.had[k]) this.dev[k] = this.was[k]; else delete this.dev[k]; }
    this.queue = []; this.unbound = []; this.set = null; this.code = [];
    this.modules.clear(); this.layouts.clear(); this.entries.clear();
    this.codeOf = new WeakMap();
    if (!this.binding) this.free();
  }
}

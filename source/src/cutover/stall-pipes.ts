






import { beforePlay } from './weston-hold.ts';
import { fromCache } from '../core/cache-guard.ts';
import { FORMAT, PipeLog, canon, checkSet, plain, printOf, readSet, writeSet, type PipeSet } from '../core/hillclimb/load/ldflow-pipes.ts';
import { thisRelease } from '../core/release.ts';
import { cut, type Any } from './api.ts';
import { EnginePipes, engineKnown, engineSetFor } from './stall-engine.ts';
import { tierQuery } from './uptier.ts';
import { building, fetchSet } from './stall-shared.ts';
import { BUILT } from './stall-options.ts';
import { LIGHT, Payer, bootdOn, fitOf } from './bootd-pay.ts';
import { fitSet } from './ldgame-pipes.ts';
import { Aside, DRAIN, Guard, guardOn } from './stall-guard.ts';
import { flightFor, flightOff, type Flight } from './stall-limit.ts';

export const LEAST = 150_000;
export const MEDIUM = 50_000;
export const BUDGET = 4_500_000;
export const FIRST = 3_400_000;
export const TWIN = 0.1;
export const MORE_SPARE = 600_000;
export const WINDOW = 350_000;
const LANES = 3;
export const PATIENCE = 2500;
export const ENOUGH = 0.5;
export const REPAIR = 0.8;
const JUDGE = 500_000;
const LEARN = 90_000;
const FAILS = 4;
const ENGINE = 60_000;

const HOOKS = ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout', 'createRenderPipeline', 'createRenderPipelineAsync'];
const STAGE = /^(vertex|fragment)(_|$)/;
const ours = (d: Any) => typeof d?.label === 'string' && d.label.startsWith('renderPipeline_') && d.layout && d.layout !== 'auto';
export const setPath = (quality: string) => `cutover/stall/pipes-${quality}.bin`;
export const charsOf = (s: PipeSet, d: Any) => s.modules[d.vertex.module].length + (d.fragment ? s.modules[d.fragment.module].length : 0);

export function printOfCode(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += i < 4096 ? 1 : 5) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${(h >>> 0).toString(36)}.${s.length}`;
}

interface Entry { d: Any; chars: number; spare?: boolean; state: 'wait' | 'busy' | 'done' | 'gone'; pipe?: Any; job?: Promise<Any>; twin?: Entry; more?: boolean; bound?: boolean; cost?: number; late?: boolean }

export function twinKey(key: Any): string {
  if (!key.primitive) return canon(key);
  const { cullMode: _c, frontFace: _f, ...primitive } = key.primitive;
  return canon({ ...key, primitive });
}

function joined(set: PipeSet): { set: PipeSet; more: Any[]; lead: number; at: number } | null {
  const m = (set as Any).more;
  if (!m) return null;
  try { checkSet({ ...m, v: FORMAT, quality: set.quality, features: [] }); } catch { return null; }
  const groups = set.groups.length, layouts = set.layouts.length, modules = set.modules.length;
  const more = m.pipes.map((d: Any) => ({
    ...d, layout: d.layout + layouts, vertex: { ...d.vertex, module: d.vertex.module + modules },
    ...(d.fragment && { fragment: { ...d.fragment, module: d.fragment.module + modules } }),
  }));
  return {
    set: { ...set, modules: [...set.modules, ...m.modules], groups: [...set.groups, ...m.groups], layouts: [...set.layouts, ...m.layouts.map((l: number[]) => l.map((g) => g + groups))] },
    more, lead: Number.isInteger(m.lead) ? Math.max(0, m.lead) : 0, at: Number.isInteger(m.at) ? Math.max(0, m.at) : Infinity,
  };
}

export class AheadPipes {
  readonly stats = { source: '', listed: 0, prepared: 0, hits: 0, misses: 0, failed: 0, prepK: 0, hitK: 0, missK: 0, bindMs: 0, waitMs: 0, left: 0, heldMs: 0, early: 0 };
  log: PipeLog | null = null;
  asked = 0;
  known = 0;
  private dev: Any;
  private was: Record<string, Any> = {};
  private mine: Record<string, Any> = {};
  private had: Record<string, boolean> = {};
  private groupOf = new WeakMap<object, string>();
  private layoutOf = new WeakMap<object, string>();
  private codeOf = new WeakMap<object, string>();
  private early: { key: () => string | undefined; print: string; n: number }[] = [];
  private seen = new Set<string>();
  private modules = new Map<string, number>();
  private layouts = new Map<string, number>();
  private entries = new Map<string, Entry>();
  private queue: Entry[] = [];
  private next = 0;
  private lanes = 0;
  private bound = 0;
  private unbound: Entry[] = [];
  private set: PipeSet | null = null;
  private groups = new Map<number, Any>();
  private made = new Map<number, Any>();
  private codes = new Map<string, Any>();
  private twins: Entry[] = [];
  private passes = new Map<string, Any>();
  private textures: Any[] = [];
  private idle: (() => void)[] = [];
  private stopped = false;
  private closed = false;
  private noting = true;
  private gated = false;
  private before = false;
  engine: { readonly busy: boolean; readonly stats: { listed: number } } | null = null;
  payer: Payer | null = null;
  private lent = new Set<Entry>();
  private ending = false;
  may: () => boolean = () => true;
  private heldAt = 0;
  private retry: Any = 0;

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
      if (this.before && !this.engine?.stats.listed && !this.engine?.busy && typeof d?.code === 'string' && d.code.length >= ENGINE && !STAGE.test(d.label ?? '')) { this.before = false; this.gated = true; }
      if (m && typeof d?.code === 'string' && STAGE.test(d.label ?? '') && !d.compilationHints?.length && (this.noting || this.modules.has(d.code))) this.codeOf.set(m, d.code);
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
    hook('createRenderPipeline', (was, d) => {
      const e = this.find(d);
      if (e?.state === 'done' && (!e.more || e.bound)) return this.hit(e);
      if (e) this.miss(e);
      return was.call(dev, d);
    });
    hook('createRenderPipelineAsync', (was, d) => {
      const e = this.find(d);
      if (e?.state === 'done' && (!e.more || e.bound)) return Promise.resolve(this.hit(e));
      if (e?.state === 'busy' && !e.more) {
        const copy = plain(d, (o) => (this.codeOf.has(o) || this.layoutOf.has(o) ? o : undefined));
        copy.label = d.label;
        this.stats.hits++; this.stats.hitK += Math.round(e.chars / 1000);
        return e.job!.then((p) => p ?? was.call(dev, copy));
      }
      if (e) this.miss(e);
      return was.call(dev, d);
    });
  }

  private hit(e: Entry) { this.stats.hits++; this.stats.hitK += Math.round(e.chars / 1000); return e.pipe; }
  private miss(e: Entry) {
    e.state = 'gone'; this.stats.misses++; this.stats.missK += Math.round(e.chars / 1000);
    if (e.more) {
      e.pipe = undefined; e.late = true;
      this.unbound = this.unbound.filter((x) => x !== e);
      if (this.lent.has(e)) this.payer?.drop(1, (pipe) => {
        for (const x of this.lent) if (x.pipe === pipe) { this.lent.delete(x); this.bound -= x.cost ?? x.chars; if (!x.spare) this.leading--; if (x !== e) this.unbound.push(x); }
      });
      this.pump();
    } else if (this.twins.length) this.pump();
  }

  private key(d: Any, layout: string, vs: string, fs: string | undefined): string | undefined {
    const l = this.layouts.get(layout);
    if (l === undefined || !this.modules.has(vs) || (fs !== undefined && !this.modules.has(fs))) return undefined;
    try {
      return canon(d, (o) => (o === d.layout ? l : o === d.vertex.module ? this.modules.get(vs) : d.fragment && o === d.fragment.module ? this.modules.get(fs!) : undefined));
    } catch { return undefined; }
  }

  private find(d: Any): Entry | undefined {
    if (!ours(d)) return undefined;
    const vs = this.codeOf.get(d.vertex?.module), fs = d.fragment ? this.codeOf.get(d.fragment.module) : '';
    const layout = this.layoutOf.get(d.layout);
    if (vs === undefined || fs === undefined || layout === undefined) return undefined;
    const n = vs.length + fs.length;
    if (n < MEDIUM) return undefined;
    const f = d.fragment ? fs : undefined;
    if (n < LEAST) {
      const k = this.set && this.modules.has(f ?? vs) ? this.key(d, layout, vs, f) : undefined, e = k === undefined ? undefined : this.entries.get(k);
      return e && e.state !== 'gone' ? e : undefined;
    }
    if (this.log) try { this.log.add(d, layout, vs, f); } catch {   }
    if (!this.set) {
      if (!this.stopped && this.early.length < 64) {
        try {
          const copy = plain(d, (o) => (o === d.layout || o === d.vertex.module || o === d.fragment?.module ? o : undefined));
          this.early.push({ key: () => this.key(copy, layout, vs, f), print: printOfCode(f ?? vs), n });
          this.asked += n;
        } catch {   }
      }
      return undefined;
    }
    this.asked += n;
    const k = this.key(d, layout, vs, f), e = k === undefined ? undefined : this.entries.get(k);
    if (!e) {
      if (this.seen.size && this.seen.has(printOfCode(f ?? vs))) this.known += n;
      else { this.stats.misses++; this.stats.missK += Math.round(n / 1000); }
      return undefined;
    }
    this.known += n;
    if (e.more && e.state === 'gone' && !e.late) { e.late = true; this.stats.misses++; this.stats.missK += Math.round(n / 1000); }
    return e.state === 'gone' ? undefined : e;
  }

  start(set: PipeSet, source: string) {
    if (this.closed || this.stopped || this.set || !set.features.every((f) => this.dev.features?.has(f))) return;
    const extra = joined(set);
    if (extra) set = extra.set;
    this.set = set;
    set.modules.forEach((m, i) => { if (!this.modules.has(m)) this.modules.set(m, i); });
    const mod = set.modules.map((m) => this.modules.get(m)!), gk = set.groups.map((g) => canon(g));
    const lay = set.layouts.map((l, i) => { const k = l.map((g) => gk[g]).join('\n'); if (!this.layouts.has(k)) this.layouts.set(k, i); return this.layouts.get(k)!; });
    let spent = 0, saved = 0;
    const lead: number = Number.isInteger((set as Any).lead) ? (set as Any).lead : Infinity;
    const originals = new Map<string, Entry>();
    const entry = (d: Any) => {
      const n: Any = { ...d, layout: lay[d.layout], vertex: { ...d.vertex, module: mod[d.vertex.module] } };
      if (d.fragment) n.fragment = { ...d.fragment, module: mod[d.fragment.module] };
      return { key: canon(n), chars: charsOf(set, d), twin: twinKey(n) };
    };
    const add = (d: Any, k: ReturnType<typeof entry>, spare: boolean, more = false): Entry => {
      const twin = originals.get(k.twin);
      const e: Entry = { d, chars: k.chars, state: 'wait', spare, ...(more && { more }), ...(twin && { twin, cost: Math.ceil(k.chars * TWIN) }) };
      if (!twin) originals.set(k.twin, e);
      this.entries.set(k.key, e);
      return e;
    };
    const places: number[] = [];
    for (const d of set.pipes) {
      places.push(this.queue.length);
      const k = entry(d);
      if (this.entries.has(k.key)) continue;
      if (spent + k.chars > BUDGET) break;
      spent += k.chars;
      const e = add(d, k, spent > FIRST || this.queue.length >= lead);
      saved += k.chars - (e.cost ?? k.chars);
      this.queue.push(e);
    }
    if (extra) {
      let room = BUDGET - spent + saved;
      const front: Entry[] = [], tail: Entry[] = [];
      extra.more.forEach((d, i) => {
        const k = entry(d);
        if (this.entries.has(k.key)) return;
        const cost = originals.has(k.twin) ? Math.ceil(k.chars * TWIN) : k.chars;
        if (i < extra.lead && cost <= room) { room -= cost; front.push(add(d, k, false, true)); }
        else if (i >= extra.lead && cost <= room + MORE_SPARE) { room -= cost; tail.push(add(d, k, true, true)); }
      });
      const owed = this.queue.findIndex((e) => e.spare), end = owed < 0 ? this.queue.length : owed;
      const at = Math.min(end, places[extra.at] ?? end);
      const behind = front.filter((e) => e.twin && this.queue.indexOf(e.twin) >= at);
      this.queue.splice(at, 0, ...front.filter((e) => !behind.includes(e)));
      for (const e of behind) {
        const o = e.twin!;
        if (o.spare) { e.spare = true; }
        this.queue.splice(this.queue.indexOf(o) + 1, 0, e);
      }
      this.queue.push(...tail);
      Object.assign(this.stats, { more: front.length + tail.length });
    }
    this.seen = new Set<string>((set as Any).seen ?? []);
    for (const r of this.early.splice(0)) {
      const k = r.key(), e = k === undefined ? undefined : this.entries.get(k);
      if (e) { this.known += e.chars; e.state = 'gone'; if (e.more) { e.late = true; this.stats.misses++; this.stats.missK += Math.round(e.chars / 1000); } } else if (this.seen.has(r.print)) this.known += r.n;
    }
    this.stats.source = source; this.stats.listed = this.queue.length;
    this.pump();
  }

  private describe(d: Any): Any {
    const set = this.set!, dev = this.dev, was = this.was;
    const mod = (i: number) => {
      const code = set.modules[i];
      let m = this.codes.get(code);
      if (!m) this.codes.set(code, (m = was.createShaderModule.call(dev, { code })));
      return m;
    };
    const group = (i: number) => { let g = this.groups.get(i); if (!g) this.groups.set(i, (g = was.createBindGroupLayout.call(dev, set.groups[i]))); return g; };
    let layout = this.made.get(d.layout);
    if (!layout) this.made.set(d.layout, (layout = was.createPipelineLayout.call(dev, { bindGroupLayouts: set.layouts[d.layout].map(group) })));
    const out: Any = { ...d, layout, vertex: { ...d.vertex, module: mod(d.vertex.module) } };
    if (d.fragment) out.fragment = { ...d.fragment, module: mod(d.fragment.module) };
    return out;
  }

  private quiet<T>(f: () => T): [T, Promise<Any>] {
    this.dev.pushErrorScope('validation');
    let out: T, err: Promise<Any>;
    try { out = f(); } finally { err = this.dev.popErrorScope().catch(() => null); }
    return [out, err];
  }

  private pass(d: Any): Any {
    const colors: (string | null)[] = (d.fragment?.targets ?? []).map((t: Any) => t?.format ?? null);
    const depth: string | undefined = d.depthStencil?.format, n = d.multisample?.count ?? 1, key = `${colors}|${depth}|${n}`;
    let p = this.passes.get(key);
    if (!p) {
      const view = (format: string) => { const t = this.dev.createTexture({ size: [1, 1], format, sampleCount: n, usage: 0x10 }); this.textures.push(t); return t.createView(); };
      p = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (depth) {
        const a: Any = (p.depthStencilAttachment = { view: view(depth) });
        if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
        if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      this.passes.set(key, p);
    }
    return p;
  }

  gate() { this.gated = true; }
  until() { this.before = true; }
  release() { this.before = false; if (this.gated) { this.gated = false; this.pump(); } }
  get busy() { return !this.stopped && (!!this.lanes || !!this.bound || !!this.unbound.length || !!this.twins.length || this.next < this.queue.length); }

  private waits(e: Entry) {
    const o = e.twin;
    return !!o && o.state !== 'gone' && !o.bound && (!o.spare || !!e.spare);
  }

  private get owed() { return this.busy && (this.leading > 0 || this.queue.some((e) => !e.spare && (e.state === 'wait' || e.state === 'busy' || this.unbound.includes(e)))); }
  private leading = 0;

  private pump() {
    if (this.gated && !this.stopped) return;
    if (this.twins.length) this.twins = this.twins.filter((e) => {
      if (e.state !== 'wait') return false;
      if (this.stopped || this.waits(e)) return true;
      this.compile(e);
      return false;
    });
    while (!this.stopped && this.lanes + this.unbound.length < LANES && this.next < this.queue.length) {
      const e = this.queue[this.next++];
      if (e.state !== 'wait') continue;
      if (this.waits(e)) this.twins.push(e);
      else this.compile(e);
    }
    if (this.stopped) { this.recall(); this.unbound = []; this.twins = []; }
    if (this.payer?.open && this.payer.joined && !this.stopped) this.lend(this.payer);
    if (this.unbound.length && !this.bound && ((this.before && this.engine?.busy) || !this.may())) {
      if (!this.heldAt) this.heldAt = performance.now();
      if (!this.retry) this.retry = setTimeout(() => { this.retry = 0; this.pump(); }, 50);
      return;
    }
    if (this.heldAt) { this.stats.heldMs += Math.round(performance.now() - this.heldAt); this.heldAt = 0; }
    const weight = (e: Entry) => e.cost ?? e.chars;
    while (this.unbound.length && (!this.bound || this.bound + weight(this.unbound[0]) <= WINDOW)) {
      const batch: Entry[] = [];
      let chars = 0;
      while (this.unbound.length && (!(this.bound + chars) || this.bound + chars + weight(this.unbound[0]) <= WINDOW)) {
        const e = this.unbound.shift()!;
        batch.push(e); chars += weight(e);
      }
      this.bind(batch, chars);
    }
    if (this.idle.length && !this.owed) for (const f of this.idle.splice(0)) f();
    if (!this.lanes && !this.bound && !this.unbound.length) {
      for (const t of this.textures.splice(0)) t.destroy();
      this.passes.clear(); this.groups.clear(); this.made.clear(); this.codes.clear();
      for (const f of this.idle.splice(0)) f();
    }
  }

  allows(spare: boolean) {
    if (this.stopped) return false;
    if (this.ending) return !spare;
    return this.may() && !(this.before && this.engine?.busy);
  }

  private lend(P: Payer) {
    for (const e of this.unbound.splice(0)) {
      const lead = e.spare ? 0 : 1;
      const w = e.cost ?? e.chars;
      const ok = P.add(e.pipe, fitOf(e.d), w * LIGHT, (ms, fine) => {
        this.lent.delete(e); this.bound -= w; this.leading -= lead;
        if (fine) {
          e.bound = true;
          this.stats.prepared++; this.stats.prepK += Math.round(e.chars / 1000); this.stats.bindMs += ms;
          if (this.before) this.stats.early++;
        } else this.stopped = true;
        this.pump();
      }, e.spare ? 2 : 1);
      if (!ok) { this.unbound.push(e); continue; }
      this.lent.add(e); this.bound += w; this.leading += lead;
    }
  }

  private recall() {
    if (!this.payer || !this.lent.size) return;
    this.payer.drop(1, (pipe) => {
      for (const e of this.lent) if (e.pipe === pipe) { this.lent.delete(e); this.bound -= e.cost ?? e.chars; if (!e.spare) this.leading--; this.unbound.push(e); }
    });
  }

  private compile(e: Entry) {
    e.state = 'busy'; this.lanes++;
    try {
      const make = () => this.was.createRenderPipelineAsync.call(this.dev, this.describe(e.d)) as Promise<Any>;
      const [job, err] = this.quiet(() => (this.payer ? this.payer.ours(make) : make()));
      job.catch(() => {});
      e.job = Promise.all([job, err]).then(([p, bad]) => (bad ? null : p), () => null);
    } catch { e.job = Promise.resolve(null); }
    void e.job.then((p) => {
      this.lanes--;
      if (!p) { this.stats.failed++; e.state = 'gone'; if (this.stats.failed >= FAILS) this.stopped = true; }
      else if (e.state === 'busy') { e.pipe = p; e.state = 'done'; this.unbound.push(e); }
      this.pump();
    });
  }

  private bind(batch: Entry[], chars: number) {
    const dev = this.dev, t0 = performance.now();
    this.bound += chars;
    if (this.before) this.stats.early += batch.length;
    const lead = batch.some((e) => !e.spare) ? 1 : 0;
    this.leading += lead;
    let done: Promise<unknown>;
    try {
      this.quiet(() => {
        const enc = dev.createCommandEncoder();
        for (const e of batch) { const pass = enc.beginRenderPass(this.pass(e.d)); pass.setPipeline(e.pipe); pass.end(); }
        dev.queue.submit([enc.finish()]);
      });
      done = dev.queue.onSubmittedWorkDone();
    } catch (err) { done = Promise.reject(err); }
    done.then(() => {
      for (const e of batch) e.bound = true;
      this.stats.prepared += batch.length; this.stats.prepK += Math.round(chars / 1000); this.stats.bindMs += Math.round(performance.now() - t0);
    }, () => { this.stopped = true; }).then(() => { this.bound -= chars; this.leading -= lead; this.pump(); });
  }

  get covered() { return this.asked >= JUDGE ? this.known / this.asked : -1; }

  async finish(patience = PATIENCE, idle?: () => boolean) {
    const was = this.may;
    this.ending = true;
    this.may = () => true;
    this.release(); this.pump(); this.payer?.kick();
    const c = this.covered, stale = c >= 0 && c < ENOUGH;
    if (this.set && !this.stopped && !stale && this.owed) {
      const t0 = performance.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([new Promise<void>((ok) => this.idle.push(ok)), new Promise<void>((ok) => { timer = setTimeout(ok, patience); })]);
      clearTimeout(timer);
      this.stats.waitMs = Math.round(performance.now() - t0);
    }
    this.early = [];
    this.may = was;
    this.recall(); this.payer = null;
    if (idle && !stale && this.busy && idle()) {
      this.may = () => { if (idle()) return was(); this.stop(); return false; };
      if (this.unbound.length) this.pump();
      const watch = setInterval(() => { if (!idle() || !this.busy) { clearInterval(watch); this.stop(); } }, 100) as Any;
      watch?.unref?.();
      return;
    }
    this.stop();
  }

  stop() {
    if (this.ended) return;
    this.recall();
    this.ended = this.stopped = true;
    const left = [...this.unbound, ...this.queue.filter((e) => e.state === 'wait' || e.state === 'busy')];
    this.stats.left = left.length;
    for (const e of left) { e.state = 'gone'; e.pipe = undefined; }
    this.twins = [];
    this.early = [];
    this.pump();
  }
  private ended = false;

  forget() {
    this.log = null; this.noting = false;
    if (![...this.entries.values()].some((e) => e.state === 'done')) this.close();
  }

  close() {
    if (this.closed) return;
    this.closed = this.stopped = true; this.log = null;
    for (const k of HOOKS) if (this.dev[k] === this.mine[k]) { if (this.had[k]) this.dev[k] = this.was[k]; else delete this.dev[k]; }
    this.modules.clear(); this.layouts.clear(); this.entries.clear(); this.queue = []; this.unbound = []; this.early = []; this.twins = []; this.codes.clear();
    this.codeOf = new WeakMap(); this.set = null;
  }
}

export interface Kept { load(quality: string): Promise<PipeSet | null>; save(set: PipeSet): Promise<void> }
const STORE = 'commons-cutover-pipes', slot = (q: string) => `https://cutover-pipes.invalid/${q}`;
export const keptSets: Kept = {
  async load(q) { const r = await (await caches.open(STORE)).match(slot(q)); return r ? readSet(await r.arrayBuffer()) : null; },
  async save(set) {
    const body = await new Response(new Blob([await writeSet(set)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    await (await caches.open(STORE)).put(slot(set.quality), new Response(body));
  },
};

export interface Ahead { finish(idle?: () => boolean): Promise<void>;   join?(pipes: unknown): void;   recipes(): Promise<Record<string, string[]> | undefined>; pipes: AheadPipes }

function encoderIdle(): () => boolean {
  if (typeof BroadcastChannel === 'undefined') return () => true;
  let busy = false, last = -Infinity;
  const ch: Any = new BroadcastChannel('first2-enc');
  ch.unref?.();
  ch.onmessage = ({ data }: Any) => { busy = !!data?.busy; last = performance.now(); };
  return () => performance.now() - last > (busy ? 2000 : 150);
}

export function prepareAhead(renderer: unknown, quality: string, url: (p: string) => string, o: { get?: (u: string) => Promise<Response>; kept?: Kept; build?: string; learn?: number; params?: URLSearchParams; after?: Promise<unknown> } = {}): Ahead | null {
  const b = (renderer as Any)?.backend, dev = b?.device, G = globalThis as Any;
  if (!b?.isWebGPUBackend || !dev || !HOOKS.every((k) => typeof dev[k] === 'function') || G.__THREE_DEVTOOLS__) { flightOff('no WebGPU device to hook'); return null; }
  if ((o.params ?? new URLSearchParams(G.location?.search ?? '')).get('pipes') === '0') { flightOff('pipes=0'); return null; }
  const params = o.params ?? new URLSearchParams(G.location?.search ?? '');
  const flight: Flight | null = o.after ? flightFor(dev, renderer) : null;
  if (!o.after) flightOff('not a loading start');
  let guard: Guard | null = null;
  if (o.after && guardOn(params)) try { guard = new Guard(dev); cut.notes.stallGuard = guard.stats; } catch { guard = null; }
  let payer: Payer | null = null;
  if (o.after && bootdOn(params)) try { payer = new Payer(dev); } catch { payer = null; }
  const aside = guard ? new Aside(guard.stats) : null;
  if (aside) {
    Object.defineProperty(dev, '__stallPaying', { value: aside.paying, configurable: true });
    Object.defineProperty(dev, '__stallBefore', { value: aside.before, configurable: true });
    try { aside.open(b); } catch (e) { console.warn('[stall]', e); }
    if (payer) { payer.careful = true; payer.heavy = aside.paying; payer.before = aside.before; }
  }
  let engine: EnginePipes | null = null;
  const eng = tierQuery(params.get('eng'), quality, params);
  if (o.after && engineKnown(eng)) try { engine = new EnginePipes(dev); } catch { engine = null; }
  let pipes: AheadPipes;
  try { pipes = new AheadPipes(dev); } catch (e) { engine?.close(); payer?.close(); flight?.close(); flightOff(`prepared set: ${String(e).slice(0, 120)}`, 1); return null; }
  cut.notes.stall = pipes.stats;
  if (BUILT) cut.notes.stallEng = BUILT;
  if (engine) { pipes.engine = engine; cut.notes.stallEngine = engine.stats; }
  let loading = !!o.after;
  if (guard && !payer) pipes.engine = { get busy() { return loading || !!engine?.busy; }, stats: engine?.stats ?? { listed: 0 } };
  if (o.after) { pipes.until(); const go = () => { loading = false; engine?.close(); pipes.release(); }; o.after.then(go, go); }
  pipes.may = encoderIdle();
  if (payer) {
    pipes.payer = payer;
    payer.wide = pipes.may;
    payer.may = (rank) => pipes.allows(rank === 2);
    if (engine) engine.payer = payer;
    cut.notes.bootd = payer.stats;
  }
  const log = (pipes.log = new PipeLog(quality));
  const get = o.get ?? ((u: string) => fetchSet(u)), kept = o.kept ?? keptSets;
  const build = o.build ?? (thisRelease()?.id || (import.meta.url.split('/').pop() ?? ''));
  const fits = (s: PipeSet | null) => (s && s.v === FORMAT && s.quality === quality && s.features.every((f) => dev.features?.has(f)) ? s : null);
  let tried: PipeSet | null = null, over: string | undefined, recipes: Record<string, string[]> | undefined;
  const loaded = (async () => {
    const shipped = get(url(setPath(quality))).then(async (r) => (r.ok ? fits(await readSet(await r.arrayBuffer())) : null)).catch(() => null);
    void shipped.then((s) => { try { engine?.start(engineSetFor((s as Any)?.engine, eng)); } catch { engine?.close(); } });
    const own = fits(await fromCache(() => kept.load(quality), null)), ship = await shipped;
    over = ship ? printOf(ship) : undefined;
    recipes = (ship as Any)?.recipes;
    const mine = own && (own.build === build || !ship || own.over === over) ? own : null;
    tried = await fitSet(mine ?? ship, (p) => get(url(p)), printOfCode);
    if (!mine && tried) recipes = (tried as Any).recipes ?? recipes;
    if (tried) pipes.start(tried, mine ? 'kept' : 'shipped');
  })().catch(() => {});

  return {
    pipes,
    join(p) { try { flight?.join(p); guard?.join(p); aside?.join(p); } catch (e) { console.warn('[stall]', e); } },
    async recipes() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([loaded, new Promise<void>((ok) => { timer = setTimeout(ok, 1000); })]);
      clearTimeout(timer);
      return recipes;
    },
    async finish(idle) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([loaded, new Promise<void>((ok) => { timer = setTimeout(ok, 1000); })]);
      clearTimeout(timer);
      await pipes.finish(PATIENCE, idle).catch(() => pipes.close());
      if (payer) {
        await Promise.race([payer.drain(), new Promise<void>((ok) => { timer = setTimeout(ok, guard ? DRAIN : PATIENCE); })]);
        clearTimeout(timer);
        payer.close();
      }
      await Promise.race([building.least, new Promise<void>((ok) => { timer = setTimeout(ok, 1000); })]);
      clearTimeout(timer);
      if (beforePlay.run) await beforePlay.run().catch(() => {});
      if (guard) await guard.drain(() => (cut.engine as Any)?.app?.guard?.settle?.());
      flight?.begin(() => !G.game?.ready || !!idle?.());
      const t = setTimeout(() => {
        const c = pipes.covered, before = tried;
        tried = null; pipes.forget();
        if (c < 0 || c >= REPAIR || !log.set.pipes.length) return;
        try {
          if (before && c >= ENOUGH) log.extend(before);
          (log.set as Any).seen = [...new Set([...log.set.pipes.map((d) => printOfCode(log.set.modules[(d.fragment ?? d.vertex).module])), ...((before as Any)?.seen ?? [])])];
          if (before && c >= ENOUGH && (before as Any).more) (log.set as Any).more = (before as Any).more;
          log.set.build = build;
          if (over) log.set.over = over;
          kept.save(log.set).catch(() => {});
        } catch {   }
      }, o.learn ?? LEARN) as Any;
      t?.unref?.();
    },
  };
}

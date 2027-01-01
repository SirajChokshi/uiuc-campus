






import { fromCache } from '../../cache-guard.ts';
import { unpack } from '../../prebuilt/unpack.ts';
import { thisRelease } from '../../release.ts';


type Any = any;

export const FORMAT = 1;
export const TIERS: readonly string[] = ['ultra', 'high'];
export const setFile = (quality: string) => `startup-pipes-${quality}.bin`;
export const SET_DIR = 'modules/hillclimb';

export interface PipeSet {
  v: number;
  quality: string;
  features: string[];
  modules: string[];
  groups: Any[];
  layouts: number[][];
  pipes: Any[];
  build?: string;
  over?: string;
}

export function printOf(s: PipeSet): string {
  let h = s.pipes.length;
  for (const m of s.modules) {
    h = Math.imul(h ^ m.length, 16777619);
    for (let i = 0; i < m.length; i += 251) h = Math.imul(h ^ m.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(36);
}

export const WINDOW = 700_000;
export const LANES = 8;
export const BUDGET = 8_000_000;
export const LEAST = 12000;
export const REPAIR = 0.9;
export const ENOUGH = 0.5;
const LINGER = 20000;
const FAILS = 4;

const HOOKS = ['createShaderModule', 'createBindGroupLayout', 'createPipelineLayout', 'createRenderPipeline', 'createRenderPipelineAsync'];

export function canon(v: Any, ref: (o: object) => Any = () => undefined): string {
  return JSON.stringify(plain(v, ref));
}

export function plain(v: Any, ref: (o: object) => Any = () => undefined): Any {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('number'); return v; }
  if (typeof v !== 'object') throw new Error(typeof v);
  const r = ref(v);
  if (r !== undefined) return r;
  if (Array.isArray(v)) return Array.from(v, (x) => plain(x, ref));
  if (Object.prototype.toString.call(v) !== '[object Object]') throw new Error('object');
  const o: Any = {};
  for (const k of Object.keys(v).sort()) if (k !== 'label' && v[k] !== undefined) o[k] = plain(v[k], ref);
  return o;
}

export const PACKED = 0x315a5047;
export const MOST = 64 << 20;

export async function readSet(bytes: ArrayBuffer): Promise<PipeSet> {
  const b = new Uint8Array(bytes);
  if (b.length > 8 && new DataView(bytes).getUint32(0, true) === PACKED) {
    const size = new DataView(bytes).getUint32(4, true);
    if (size > MOST) throw new Error('startup pipelines: size');
    return checkSet(JSON.parse(new TextDecoder().decode(await unpack({ codec: 's', size, bytes: bytes.slice(8) }))));
  }
  const text = b[0] === 0x1f && b[1] === 0x8b
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    : new TextDecoder().decode(b);
  return checkSet(JSON.parse(text));
}

export function checkSet(s: Any): PipeSet {
  const bad = (why: string): never => { throw new Error(`startup pipelines: ${why}`); };
  const idx = (i: Any, n: number) => Number.isInteger(i) && i >= 0 && i < n;
  if (!s || s.v !== FORMAT) bad('format');
  if (typeof s.quality !== 'string' || ![s.features, s.modules, s.groups, s.layouts, s.pipes].every(Array.isArray)) bad('tables');
  if (!s.modules.every((m: Any) => typeof m === 'string')) bad('modules');
  if (!s.layouts.every((l: Any) => Array.isArray(l) && l.every((g) => idx(g, s.groups.length)))) bad('layouts');
  for (const d of s.pipes) {
    if (!d || !idx(d.layout, s.layouts.length) || !idx(d.vertex?.module, s.modules.length) || (d.fragment && !idx(d.fragment.module, s.modules.length))) bad('pipeline');
  }
  return s;
}

interface Entry { d: Any; chars: number; state: 'wait' | 'busy' | 'done' | 'gone'; pipe?: Any; job?: Promise<Any> }

export class PipeLog {
  readonly set: PipeSet;
  private ids = [new Map<string, number>(), new Map<string, number>(), new Map<string, number>()];
  private seen = new Set<string>();
  chars = 0;
  constructor(quality: string) { this.set = { v: FORMAT, quality, features: [], modules: [], groups: [], layouts: [], pipes: [] }; }
  private id(t: number, arr: Any[], k: string, make: () => Any) { let i = this.ids[t].get(k); if (i === undefined) this.ids[t].set(k, (i = arr.push(make()) - 1)); return i; }
  add(d: Any, layout: string, vs: string, fs: string | undefined) {
    const n = vs.length + (fs?.length ?? 0), s = this.set;
    if (n < LEAST || this.chars + n > BUDGET) return;
    const o = plain(d, (x) => (x === d.layout ? this.id(2, s.layouts, layout, () => (layout ? layout.split('\n') : []).map((g) => this.id(1, s.groups, g, () => JSON.parse(g))))
      : x === d.vertex.module ? this.id(0, s.modules, vs, () => vs) : fs !== undefined && x === d.fragment.module ? this.id(0, s.modules, fs, () => fs) : undefined));
    const k = JSON.stringify(o);
    if (this.seen.has(k)) return;
    this.seen.add(k); s.pipes.push(o); this.chars += n;
  }
  extend(o: PipeSet) {
    const lay = o.layouts.map((l) => layoutKey(l.map((g) => canon(o.groups[g]))));
    for (const d of o.pipes) {
      const x = { ...d, layout: {}, vertex: { ...d.vertex, module: {} }, ...(d.fragment && { fragment: { ...d.fragment, module: {} } }) };
      this.add(x, lay[d.layout], o.modules[d.vertex.module], d.fragment ? o.modules[d.fragment.module] : undefined);
    }
  }
}

const layoutKey = (groups: string[]) => groups.join('\n');

export class EarlyPipes {
  readonly stats = { source: '', covered: -1, listed: 0, started: 0, prepared: 0, hits: 0, joined: 0, misses: 0, failed: 0, hitChars: 0, missChars: 0, prepChars: 0, knownChars: 0, askedChars: 0, peakLanes: 0, peakBound: 0, from: 0, until: 0 };
  log: PipeLog | null = null;
  private spent = 0;
  private device: Any;
  private was: Record<string, Any> = {};
  private mine: Record<string, Any> = {};
  private had: Record<string, boolean> = {};
  private groupOf = new WeakMap<object, string>();
  private layoutOf = new WeakMap<object, string>();
  private codeOf = new WeakMap<object, string>();
  private modules = new Map<string, number>();
  private layouts = new Map<string, number>();
  private entries = new Map<string, Entry>();
  private queue: Entry[] = [];
  private next = 0;
  private lanes = 0;
  private bound = 0;
  private unbound: Entry[] = [];
  private stopped = false;
  private closed = false;
  private set: PipeSet | null = null;
  private madeGroups = new Map<number, Any>();
  private madeLayouts = new Map<number, Any>();
  private targets = new Map<string, Any>();
  private textures: Any[] = [];

  constructor(device: Any) {
    this.device = device;
    const self = this;
    const hook = (k: string, f: (was: Any, d: Any) => Any) => {
      const was = (this.was[k] = device[k]);
      this.had[k] = Object.prototype.hasOwnProperty.call(device, k);
      device[k] = this.mine[k] = function (this: Any, d: Any) { return self.closed ? was.call(this, d) : f(was, d); };
    };
    hook('createShaderModule', (was, d) => {
      const m = was.call(device, d);
      if (typeof d?.code === 'string' && !d.compilationHints?.length) this.codeOf.set(m, d.code);
      return m;
    });
    hook('createBindGroupLayout', (was, d) => {
      const g = was.call(device, d);
      try { this.groupOf.set(g, canon(d)); } catch {   }
      return g;
    });
    hook('createPipelineLayout', (was, d) => {
      const l = was.call(device, d);
      try {
        const keys = Array.from(d.bindGroupLayouts as object[], (g) => this.groupOf.get(g));
        if (Object.keys(d).every((k) => k === 'label' || k === 'bindGroupLayouts' || d[k] === undefined) && keys.every((k) => k !== undefined)) this.layoutOf.set(l, layoutKey(keys as string[]));
      } catch {   }
      return l;
    });
    hook('createRenderPipeline', (was, d) => {
      const e = this.find(d);
      if (e?.state === 'done') { this.hit(e); return e.pipe; }
      else if (e) { this.stats.missChars += e.chars; e.state = 'gone'; }
      return was.call(device, d);
    });
    hook('createRenderPipelineAsync', (was, d) => {
      const e = this.find(d);
      if (e?.state === 'done') { this.hit(e); return Promise.resolve(e.pipe); }
      else if (e?.state === 'busy') {
        this.stats.joined++; this.stats.hitChars += e.chars;
        const copy = plain(d, (o) => (this.codeOf.has(o) || this.layoutOf.has(o) ? o : undefined));
        if (d.label) copy.label = d.label;
        return e.job!.then((p) => p ?? was.call(device, copy));
      } else if (e) { this.stats.missChars += e.chars; e.state = 'gone'; }
      return was.call(device, d);
    });
  }

  private hit(e: Entry) { this.stats.hits++; this.stats.hitChars += e.chars; }

  start(set: PipeSet) {
    if (this.closed || this.stopped || this.set) return;
    if (!set.features.every((f) => this.device.features?.has(f))) { this.close(); return; }
    this.set = set;
    set.modules.forEach((m, i) => { if (!this.modules.has(m)) this.modules.set(m, i); });
    const mod = set.modules.map((m) => this.modules.get(m)!);
    const gk = set.groups.map((g) => canon(g));
    const lay = set.layouts.map((l, i) => { const k = layoutKey(l.map((g) => gk[g])); if (!this.layouts.has(k)) this.layouts.set(k, i); return this.layouts.get(k)!; });
    for (const d of set.pipes) {
      const n: Any = { ...d, layout: lay[d.layout], vertex: { ...d.vertex, module: mod[d.vertex.module] } };
      if (d.fragment) n.fragment = { ...d.fragment, module: mod[d.fragment.module] };
      const key = canon(n);
      if (this.entries.has(key)) continue;
      const chars = set.modules[d.vertex.module].length + (d.fragment ? set.modules[d.fragment.module].length : 0);
      if (this.spent + chars > BUDGET) break;
      this.spent += chars;
      const e: Entry = { d, chars, state: 'wait' };
      this.entries.set(key, e); this.queue.push(e);
    }
    this.stats.listed = this.queue.length;
    this.stats.from = Math.round(performance.now());
    this.pump();
  }

  private find(d: Any): Entry | undefined {
    if ((!this.set && !this.log) || !d?.layout || d.layout === 'auto') return undefined;
    const vs = this.codeOf.get(d.vertex?.module), fs = d.fragment ? this.codeOf.get(d.fragment.module) : '';
    if (vs === undefined || fs === undefined) return undefined;
    let e: Entry | undefined;
    const lk = this.layoutOf.get(d.layout), l = lk === undefined ? undefined : this.layouts.get(lk);
    if (this.log && lk !== undefined) try { this.log.add(d, lk, vs, d.fragment ? fs : undefined); } catch {   }
    const n = vs.length + fs.length, counted = !!this.log && n >= LEAST;
    if (counted) this.stats.askedChars += n;
    if (!this.set) return undefined;
    if (l !== undefined && this.modules.has(vs) && (!d.fragment || this.modules.has(fs))) {
      try {
        e = this.entries.get(canon(d, (o) => {
          if (o === d.layout) return l;
          const c = this.codeOf.get(o);
          return c === undefined ? undefined : this.modules.get(c);
        }));
      } catch {   }
    }
    if (!e) { this.stats.misses++; this.stats.missChars += n; return undefined; }
    if (counted) this.stats.knownChars += n;
    return e.state === 'gone' ? undefined : e;
  }

  private describe(d: Any): Any {
    const set = this.set!, dev = this.device, was = this.was;
    const mod = (i: number) => was.createShaderModule.call(dev, { code: set.modules[i] });
    const group = (i: number) => { let g = this.madeGroups.get(i); if (!g) this.madeGroups.set(i, (g = was.createBindGroupLayout.call(dev, set.groups[i]))); return g; };
    let layout = this.madeLayouts.get(d.layout);
    if (!layout) this.madeLayouts.set(d.layout, (layout = was.createPipelineLayout.call(dev, { bindGroupLayouts: set.layouts[d.layout].map(group) })));
    const out: Any = { ...d, layout, vertex: { ...d.vertex, module: mod(d.vertex.module) } };
    if (d.fragment) out.fragment = { ...d.fragment, module: mod(d.fragment.module) };
    return out;
  }

  private quiet<T>(f: () => T): [T, Promise<Any>] {
    const dev = this.device;
    dev.pushErrorScope('validation');
    let out: T, err: Promise<Any>;
    try { out = f(); } finally { err = dev.popErrorScope().catch(() => null); }
    return [out, err];
  }

  private pass(d: Any): Any {
    const colors: (string | null)[] = (d.fragment?.targets ?? []).map((t: Any) => t?.format ?? null);
    const depth: string | undefined = d.depthStencil?.format, n = d.multisample?.count ?? 1;
    const key = `${colors}|${depth}|${n}`;
    let p = this.targets.get(key);
    if (!p) {
      const view = (format: string) => { const t = this.device.createTexture({ size: [1, 1], format, sampleCount: n, usage: 0x10 }); this.textures.push(t); return t.createView(); };
      p = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (depth) {
        const a: Any = (p.depthStencilAttachment = { view: view(depth) });
        if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
        if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      this.targets.set(key, p);
    }
    return p;
  }

  private pump() {
    while (!this.stopped && this.lanes < LANES && this.next < this.queue.length) {
      const e = this.queue[this.next++];
      if (e.state === 'wait') this.compile(e);
    }
    while (!this.stopped && this.unbound.length && (!this.bound || this.bound + this.unbound[0].chars <= WINDOW)) {
      const batch: Entry[] = [];
      let chars = 0;
      while (this.unbound.length && (!(this.bound + chars) || this.bound + chars + this.unbound[0].chars <= WINDOW)) {
        const e = this.unbound.shift()!;
        batch.push(e); chars += e.chars;
      }
      this.bind(batch, chars);
    }
    if (this.stopped) this.unbound = [];
    if (!this.lanes && !this.bound && !this.unbound.length) this.rest();
  }

  private compile(e: Entry) {
    e.state = 'busy'; this.stats.started++; this.lanes++;
    this.stats.peakLanes = Math.max(this.stats.peakLanes, this.lanes);
    try {
      const [job, err] = this.quiet(() => this.was.createRenderPipelineAsync.call(this.device, this.describe(e.d)) as Promise<Any>);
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
    const dev = this.device;
    this.bound += chars;
    this.stats.peakBound = Math.max(this.stats.peakBound, this.bound);
    let idle: Promise<unknown>;
    try {
      this.quiet(() => {
        const enc = dev.createCommandEncoder();
        for (const e of batch) { const pass = enc.beginRenderPass(this.pass(e.d)); pass.setPipeline(e.pipe); pass.end(); }
        dev.queue.submit([enc.finish()]);
      });
      idle = dev.queue.onSubmittedWorkDone();
    } catch (err) { idle = Promise.reject(err); }
    idle.then(() => { this.stats.prepared += batch.length; this.stats.prepChars += chars; }, () => { this.stopped = true; })
      .then(() => { this.bound -= chars; this.pump(); });
  }

  private rest() {
    if (this.set && !this.stats.until) this.stats.until = Math.round(performance.now());
    for (const t of this.textures) t.destroy();
    this.textures = []; this.targets.clear(); this.madeGroups.clear(); this.madeLayouts.clear();
  }

  stop() { this.stopped = true; }

  finish(linger = LINGER) {
    this.stop(); this.log = null;
    if (!this.set) { this.close(); return; }
    const t = setTimeout(() => this.close(), linger) as Any;
    t?.unref?.();
  }

  close() {
    if (this.closed) return;
    this.closed = this.stopped = true; this.log = null;
    for (const k of HOOKS) if (this.device[k] === this.mine[k]) { if (this.had[k]) this.device[k] = this.was[k]; else delete this.device[k]; }
    this.modules.clear(); this.layouts.clear(); this.entries.clear(); this.queue = []; this.unbound = [];
    this.codeOf = new WeakMap(); this.groupOf = new WeakMap(); this.layoutOf = new WeakMap();
    this.set = null;
    if (!this.lanes && !this.bound) this.rest();
  }
}

export interface Verdict { build: string; source: string; covered: number }

export interface Memory {
  build: string;
  warm(): boolean;
  setWarm(): void;
  verdict(quality: string): Verdict | null;
  judge(quality: string, v: Verdict): void;
  load(quality: string): Promise<PipeSet | null>;
  save(set: PipeSet): Promise<void>;
}

const STORE = 'commons-campus-pipes', WARM = 'commons-campus.pipes-warm', SEEN = 'commons-campus.pipes.';
const slot = (quality: string) => `https://startup-pipes.invalid/${quality}`;
export async function writeSet(set: PipeSet): Promise<string> {
  const mods: string[] = [];
  for (let i = 0, n = 0; i < set.modules.length; i++) {
    mods.push(JSON.stringify(set.modules[i]));
    if ((n += set.modules[i].length) > 500_000) { n = 0; await new Promise((ok) => setTimeout(ok, 0)); }
  }
  const rest = JSON.stringify({ ...set, modules: undefined });
  return `{"modules":[${mods.join(',')}],${rest.slice(1)}`;
}

const attempt = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };
export const browserMemory: Memory = {
  get build() { return thisRelease()?.id || (import.meta.url.split('/').pop() ?? ''); },
  warm: () => attempt(() => !!sessionStorage.getItem(WARM), false),
  setWarm: () => attempt(() => sessionStorage.setItem(WARM, '1'), undefined),
  verdict: (q) => attempt(() => JSON.parse(localStorage.getItem(SEEN + q) ?? 'null'), null),
  judge: (q, v) => attempt(() => localStorage.setItem(SEEN + q, JSON.stringify(v)), undefined),
  async load(quality) {
    const r = await (await caches.open(STORE)).match(slot(quality));
    return r ? readSet(await r.arrayBuffer()) : null;
  },
  async save(set) {
    const body = await new Response(new Blob([await writeSet(set)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    await (await caches.open(STORE)).put(slot(set.quality), new Response(body));
  },
};

export function preparePipes(renderer: unknown, quality: string, url: (path: string) => string, get: (u: string) => Promise<Response> = (u) => fetch(u), memory: Memory = browserMemory): EarlyPipes | null {
  const b = (renderer as Any)?.backend, dev = b?.device, G = globalThis as Any;
  if (!b?.isWebGPUBackend || !dev || !HOOKS.every((k) => typeof dev[k] === 'function')) return null;
  if (G.__THREE_DEVTOOLS__) return null;
  if (memory.warm()) return null;
  let early: EarlyPipes;
  try { early = new EarlyPipes(dev); } catch { return null; }
  const st = (G.startupPipes = early.stats);
  const log = (early.log = new PipeLog(quality));
  const last = memory.verdict(quality);
  const skip = !!last && last.build === memory.build && last.source === 'shipped' && last.covered < ENOUGH;
  let tried: PipeSet | null = null, over: string | undefined;
  const fits = (s: PipeSet | null) => (s && s.quality === quality && s.features.every((f) => dev.features?.has(f)) ? s : null);
  void (async () => {
    try {
      const shipped = async () => {
        if (skip || !TIERS.includes(quality)) return null;
        const r = await get(url(`${SET_DIR}/${setFile(quality)}`));
        return r.ok ? fits(await readSet(await r.arrayBuffer())) : null;
      };
      let set = fits(await fromCache(() => memory.load(quality), null)), source = 'kept';
      over = set?.over;
      if (!set) { set = await shipped(); source = 'shipped'; }
      else if (set.build !== memory.build && last?.build !== memory.build) {
        const fresh = await shipped().catch(() => null);
        if (fresh && printOf(fresh) !== set.over) { set = fresh; source = 'shipped'; }
      }
      if (!set) return;
      if (source === 'shipped') over = printOf(set);
      early.start(set);
      if (st.listed) { st.source = source; tried = set; }
    } catch {   }
  })();
  const finish = early.finish.bind(early);
  early.finish = (linger?: number) => {
    finish(linger);
    memory.setWarm();
    if (!st.askedChars) return;
    st.covered = Math.round((100 * st.knownChars) / st.askedChars) / 100;
    if (st.source) memory.judge(quality, { build: memory.build, source: st.source, covered: st.covered });
    const before = tried; tried = null;
    if (log.set.pipes.length && st.covered < REPAIR) {
      const t = setTimeout(() => {
        try {
          if (before && (st.covered >= ENOUGH || before.build === memory.build)) log.extend(before);
          log.set.build = memory.build;
          if (over) log.set.over = over;
          memory.save(log.set).catch(() => {});
        } catch {   }
      }, linger ?? 10000) as Any;
      t?.unref?.();
    }
  };
  return early;
}


import * as THREE from 'three/webgpu';
import { codeGeometry, startCoding } from '../../../core/slim/geometry.ts';
import type { Authored } from '../library.ts';
import { leaveToCoder, packWaiting, sentBytes } from './gpu-vegmem-vertices.ts';
import { decodeFloats, decoderReady } from './mem-nat-codec.ts';
import type { Done, Job } from './mem-nat-encode.ts';

type Any = any;
type Attr = THREE.BufferAttribute;

const NAMES = ['uv', 'tint', 'crown', 'card'];
const LEAST = 1024;
const SETTLE = 3000, LINGER = 3000;
const ROOM = 8 << 20;
const OFTEN = 8;
const IDLE = 10000;

interface Base { coded: Uint8Array; own: Held | null; ref: WeakRef<Float32Array> | null }
interface Held { a: Attr; coded: Uint8Array; bytes: number; base: Base | null; version: number; live: Float32Array | null; ref: WeakRef<Float32Array> | null; used: number; times: number; counted: boolean; leads?: Base }
interface Wait { g: THREE.BufferGeometry; list: Attr[]; due: number; src?: Float32Array[]; versions: number[]; dead: boolean }

export const treeStats = { bytes: 0, coded: 0, restored: 0, restoredBytes: 0, ms: 0, worst: 0, given: 0 };

const seen = new WeakSet<object>(), held = new WeakMap<object, Held>();
const queue: Wait[] = [], warm = new Set<Held>();
const blank = new Float32Array(0);
let warmBytes = 0, timer: ReturnType<typeof setTimeout> | null = null, rest: ReturnType<typeof setTimeout> | null = null;
let worker: Worker | null = null, busy: Wait | null = null;
let coder: ((j: Job) => Done | null) | null = null;
let state: 'off' | 'starting' | 'on' | 'failed' = 'off';
let renderer: Any = null, keyed = false;
let asking = false, uploading = false;

const later = (f: () => void, ms: number) => { const t = setTimeout(f, ms); (t as { unref?: () => void }).unref?.(); return t; };
const plain = (a: Attr, value: Float32Array) => Object.defineProperty(a, 'array', { configurable: true, enumerable: true, writable: true, value });

function around(o: Any, k: string, ask: boolean) {
  const f = o?.[k];
  if (typeof f !== 'function') return;
  o[k] = function (this: Any, ...a: Any[]) {
    const was = ask ? asking : uploading;
    if (ask) asking = true; else uploading = true;
    try { return f.apply(this, a); } finally { if (ask) asking = was; else uploading = was; }
  };
}

export function startTreeCoding(r: THREE.WebGPURenderer | undefined, code?: (j: Job) => Done | null): boolean {
  if (state !== 'off') return state !== 'failed';
  const R = r as Any, utils = R?.backend?.isWebGPUBackend ? R.backend.attributeUtils : null;
  if (!utils || (!code && typeof Worker === 'undefined')) return false;
  renderer = R; coder = code ?? null; state = 'starting';
  around(utils, 'getVertexBufferLayout', true);
  around(utils, 'createAttribute', false);
  const info = R.info, size = info?._getAttributeMemorySize;
  if (typeof size === 'function') info._getAttributeMemorySize = function (a: Any) { return sentBytes(a) ?? held.get(a)?.bytes ?? size.call(this, a); };
  void decoderReady().then((ok) => { if (ok) { state = 'on'; wake(0); } else stop(); });
  return true;
}

function stop() {
  state = 'failed'; worker?.terminate(); worker = null;
  for (const w of [...(busy ? [busy] : []), ...queue.splice(0)]) if (!w.dead) codeGeometry(w.g);
  busy = null;
}

function watchKeys() {
  if (keyed) return;
  const ro = renderer?._objects?._renderObjects?.values?.().next().value;
  if (!ro) return;
  keyed = true;
  around(Object.getPrototypeOf(ro), 'getGeometryCacheKey', true);
}

function wake(ms = 250) {
  if (timer || state !== 'on') return;
  timer = later(() => { timer = null; tendTrees(); }, ms);
}

const stale = (w: Wait) => w.dead || w.list.some((a, i) => a.version !== w.versions[i] || (w.src && a.array !== w.src[i]));

export function tendTrees(now = performance.now()) {
  if (state !== 'on') return;
  watchKeys();
  for (const h of warm) if (now - h.used > LINGER) cool(h);
  while (!busy && queue.length && queue[0].due <= now) {
    const w = queue.shift()!;
    if (stale(w)) continue;
    const src = (w.src = w.list.map((a) => a.array as Float32Array));
    const job: Job = { pos: src[0], rest: src.slice(1).map((F, i) => ({ F, S: w.list[i + 1].itemSize })) };
    if (coder) { done(w, coder(job)); continue; }
    if (!worker) {
      try { worker = new Worker(new URL('./mem-nat-worker.ts', import.meta.url), { type: 'module' }); } catch { queue.unshift(w); stop(); return; }
      worker.onmessage = (e: MessageEvent<Done | null>) => {
        const b = busy; busy = null;
        if (!e.data) { if (b) queue.unshift(b); stop(); return; }
        if (b) done(b, e.data);
        tendTrees();
      };
      worker.onerror = (e) => { e.preventDefault(); stop(); };
    }
    if (rest) { clearTimeout(rest); rest = null; }
    busy = w;
    worker.postMessage(job);
  }
  if (worker && !busy && !rest) rest = later(() => { rest = null; worker?.terminate(); worker = null; }, IDLE);
  if ((queue.length && !busy) || warm.size) wake();
}

function done(w: Wait, d: Done | null) {
  if (!d || stale(w)) return;
  const base: Base | null = d.pos ? { coded: d.pos.bytes, own: null, ref: null } : null;
  if (base) (base.own = install(w.list[0], d.pos!.bytes, null)).leads = base;
  d.rest.forEach((c, i) => { if (c) install(w.list[i + 1], c.bytes, c.leans ? base : null); });
  w.src = undefined;
}

function install(a: Attr, coded: Uint8Array, base: Base | null): Held {
  const k: Held = { a, coded, bytes: a.array.byteLength, base, version: a.version, live: null, ref: null, used: 0, times: 0, counted: true };
  held.set(a, k);
  treeStats.bytes += k.bytes; treeStats.coded += coded.byteLength;
  Object.defineProperty(a, 'array', {
    configurable: true, enumerable: true,
    get: () => (k.live !== null && a.version === k.version ? k.live : read(k)),
    set: (v: Float32Array) => { if (v !== (k.live ?? k.ref?.deref())) release(k, v); },
  });
  return k;
}

function baseOf(b: Base): Float32Array {
  const o = b.own, at = o && o.a.version === o.version ? o.live ?? o.ref?.deref() : b.ref?.deref();
  if (at) return at;
  const p = decodeFloats(b.coded, null);
  if (o && o.a.version === o.version) o.ref = new WeakRef(p); else b.ref = new WeakRef(p);
  return p;
}

function read(k: Held): Float32Array {
  const a = k.a, changed = a.version !== k.version || a.usage !== THREE.StaticDrawUsage;
  let v = k.live ?? k.ref?.deref() ?? null;
  if (!v) {
    if (asking && !changed) return blank;
    const t = performance.now();
    v = decodeFloats(k.coded, k.base ? baseOf(k.base) : null);
    const ms = performance.now() - t;
    treeStats.restored++; treeStats.restoredBytes += k.bytes; treeStats.ms += ms;
    if (ms > treeStats.worst) treeStats.worst = ms;
    if (!uploading && ++k.times > OFTEN) { treeStats.given++; release(k, v); return v; }
    k.ref = new WeakRef(v);
  }
  if (changed) { release(k, v); return v; }
  if (asking || uploading) return v;
  k.used = performance.now();
  if (!k.live) {
    k.live = v; warm.add(k); warmBytes += k.bytes;
    for (const o of warm) { if (warmBytes <= ROOM || o === k) break; cool(o); }
    wake(500);
  }
  return v;
}

function cool(k: Held) { if (warm.delete(k)) warmBytes -= k.bytes; k.live = null; }

function uncount(k: Held) {
  cool(k);
  if (!k.counted) return;
  k.counted = false; treeStats.bytes -= k.bytes; treeStats.coded -= k.coded.byteLength;
}

function release(k: Held, v: Float32Array) {
  uncount(k); held.delete(k.a);
  if (k.leads) k.leads.own = null;
  plain(k.a, v);
}

export const isTreeCoded = (a: object) => held.has(a);

const fits = (a: Any): a is Attr => !!a && a.isBufferAttribute && !a.normalized && !a.isInstancedBufferAttribute && !a.isStorageBufferAttribute
  && a.usage === THREE.StaticDrawUsage && a.itemSize <= 4 && 'value' in (Object.getOwnPropertyDescriptor(a, 'array') ?? {}) && a.array instanceof Float32Array;

leaveToCoder((g, name) => NAMES.includes(name) && state !== 'failed' && (coder !== null || typeof Worker !== 'undefined') && g.attributes.position?.count >= LEAST);

export function codeTreeMesh(g: THREE.BufferGeometry, delay = SETTLE) {
  const pos = g.attributes.position;
  packWaiting();
  if (state === 'off' || state === 'failed' || !fits(pos) || pos.itemSize !== 3 || pos.count < LEAST || seen.has(pos)) return;
  seen.add(pos);
  const list = [pos, ...NAMES.map((n) => g.attributes[n]).filter((a): a is Attr => fits(a) && a.count === pos.count)];
  const w: Wait = { g, list, due: performance.now() + delay, versions: list.map((a) => a.version), dead: false };
  queue.push(w);
  const end = () => {
    g.removeEventListener('dispose', end); w.dead = true;
    for (const a of list) { const k = held.get(a); if (k) uncount(k); }
  };
  g.addEventListener('dispose', end);
  wake();
}

const meshes = (a: Pick<Authored, 'lods' | 'between'>) => [...a.lods, a.between ?? []].flat();

export function codeGrown(ctx: { renderer: THREE.WebGPURenderer; events: { on(k: 'game:ready', f: () => void): unknown } }, models: Authored[]) {
  ctx.events.on('game:ready', () => {
    startCoding(ctx.renderer);
    const own = startTreeCoding(ctx.renderer);
    for (const a of models) for (const p of meshes(a)) if (own) codeTreeMesh(p.geo); else codeGeometry(p.geo);
  });
}

export function codeHalf(r: THREE.WebGPURenderer, half: Authored) {
  if (startTreeCoding(r)) for (const p of meshes(half)) codeTreeMesh(p.geo);
}

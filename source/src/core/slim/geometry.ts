
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { perPiece, type CodeJob } from './geometry-codec.ts';

type Any = any;
type Arr = THREE.TypedArray;
type Make = new (n: number) => Arr;

export interface Holder { array: Arr; version?: number; usage?: number }

const LEAST = 16 << 10;
const SETTLE = 3000, LINGER = 3000;
const ROOM = 12 << 20;
const OFTEN = 8;
const IDLE = 10000;

interface Job { h: Holder; stride: number; due: number; src?: Arr; version: number; dead: boolean }
interface Held { h: Holder; coded: Uint8Array; bytes: number; stride: number; make: Make; version: number; live: Arr | null; ref: WeakRef<Arr> | null; used: number; times: number; counted: boolean }

export const codedStats = { bytes: 0, coded: 0, restored: 0, restoredBytes: 0, ms: 0, given: 0 };

const seen = new WeakSet<object>(), held = new WeakMap<object, Held>(), queued = new WeakMap<object, Job>();
const queue: Job[] = [], warm = new Set<Held>(), blanks = new Map<Make, Arr>();
let warmBytes = 0, timer: ReturnType<typeof setTimeout> | null = null;
let worker: Worker | null = null, busy: Job | null = null, rest: ReturnType<typeof setTimeout> | null = null;
let coder: ((j: CodeJob) => Uint8Array | null) | null = null;
let state: 'off' | 'starting' | 'on' = 'off';
let renderer: Any = null, keyed = false;
let asking = false, uploading = false;

const later = (f: () => void, ms: number) => { const t = setTimeout(f, ms); (t as { unref?: () => void }).unref?.(); return t; };
const bytesOf = (a: Arr) => new Uint8Array(a.buffer as ArrayBuffer, a.byteOffset, a.byteLength);
const plain = (h: Holder, value: Arr) => Object.defineProperty(h, 'array', { configurable: true, enumerable: true, writable: true, value });

export function startCoding(r?: THREE.WebGPURenderer, code?: (j: CodeJob) => Uint8Array | null) {
  if (code) coder = code;
  if (r && !renderer) { renderer = r; watchRenderer(r); }
  if (state !== 'off' || !MeshoptDecoder.supported || (!coder && typeof Worker === 'undefined')) return;
  state = 'starting';
  void MeshoptDecoder.ready.then(() => { state = 'on'; wake(0); }, () => stop());
}
export const codingReady = () => MeshoptDecoder.ready;
export const coding = () => state !== 'off';

function stop() { state = 'off'; queue.length = 0; busy = null; worker?.terminate(); worker = null; }

function around(o: Any, k: string, mode: 'ask' | 'upload') {
  const f = o?.[k];
  if (typeof f !== 'function') return;
  o[k] = function (this: Any, ...a: Any[]) {
    if (mode === 'ask') asking = true; else uploading = true;
    try { return f.apply(this, a); } finally { if (mode === 'ask') asking = false; else uploading = false; }
  };
}

function watchRenderer(r: Any) {
  const utils = r.backend?.isWebGPUBackend ? r.backend.attributeUtils : null;
  around(utils, 'getVertexBufferLayout', 'ask');
  around(utils, 'createAttribute', 'upload');
  const info = r.info, size = info?._getAttributeMemorySize;
  if (typeof size === 'function') info._getAttributeMemorySize = function (a: Any) {
    const h = held.get(a?.isInterleavedBufferAttribute ? a.data : a);
    return h ? h.bytes : size.call(this, a);
  };
}

function watchKeys() {
  if (keyed || !renderer) return;
  const ro = renderer._objects?._renderObjects?.values?.().next().value;
  if (!ro) return;
  keyed = true;
  around(Object.getPrototypeOf(ro), 'getGeometryCacheKey', 'ask');
}

function wake(ms = 250) {
  if (timer || state !== 'on') return;
  timer = later(() => { timer = null; tend(); }, ms);
}

export function tend(now = performance.now()) {
  if (state !== 'on') return;
  watchKeys();
  for (const h of warm) if (now - h.used > LINGER) cool(h);
  while (!busy && queue.length && queue[0].due <= now) {
    const j = queue.shift()!;
    if (j.dead || (j.h.version ?? 0) !== j.version) { queued.delete(j.h); continue; }
    j.src = j.h.array;
    const msg: CodeJob = { src: bytesOf(j.src), stride: j.stride };
    if (coder) { done(j, coder(msg)); continue; }
    if (!worker) {
      try { worker = new Worker(new URL('./geometry-worker.ts', import.meta.url), { type: 'module' }); } catch { stop(); return; }
      worker.onmessage = (e: MessageEvent<Uint8Array | null>) => { const b = busy; busy = null; if (b) done(b, e.data); tend(); };
      worker.onerror = (e) => { e.preventDefault(); stop(); };
    }
    if (rest) { clearTimeout(rest); rest = null; }
    busy = j;
    worker.postMessage(msg);
  }
  if (worker && !busy && !rest) rest = later(() => { rest = null; worker?.terminate(); worker = null; }, IDLE);
  if ((queue.length && !busy) || warm.size) wake();
}

function done(j: Job, coded: Uint8Array | null) {
  queued.delete(j.h);
  const src = j.src!, h = j.h;
  j.src = undefined;
  if (!coded || j.dead || h.array !== src || (h.version ?? 0) !== j.version) return;
  const make = src.constructor as Make;
  if (!blanks.has(make)) blanks.set(make, new make(0));
  const k: Held = { h, coded, bytes: src.byteLength, stride: j.stride, make, version: j.version, live: null, ref: null, used: 0, times: 0, counted: true };
  held.set(h, k);
  codedStats.bytes += k.bytes; codedStats.coded += coded.byteLength;
  Object.defineProperty(h, 'array', {
    configurable: true, enumerable: true,
    get: () => (k.live !== null && (h.version ?? 0) === k.version ? k.live : read(k)),
    set: (a: Arr) => { if (a !== (k.live ?? k.ref?.deref())) release(k, a); },
  });
}

function read(k: Held): Arr {
  const h = k.h, changed = (h.version ?? 0) !== k.version || (h.usage !== undefined && h.usage !== THREE.StaticDrawUsage);
  let a = k.live ?? k.ref?.deref() ?? null;
  if (!a) {
    if (asking && !changed) return blanks.get(k.make)!;
    const t = performance.now();
    a = restore(k);
    codedStats.restored++; codedStats.restoredBytes += k.bytes; codedStats.ms += performance.now() - t;
    if (!uploading && ++k.times > OFTEN) { codedStats.given++; release(k, a); return a; }
    k.ref = new WeakRef(a);
  }
  if (changed) { release(k, a); return a; }
  if (asking || uploading) return a;
  k.used = performance.now();
  if (!k.live) {
    k.live = a; warm.add(k); warmBytes += k.bytes;
    for (const o of warm) { if (warmBytes <= ROOM || o === k) break; cool(o); }
    wake(500);
  }
  return a;
}

function restore(k: Held): Arr {
  const a = new k.make(k.bytes / (k.make as Any).BYTES_PER_ELEMENT), out = bytesOf(a);
  const step = perPiece(k.stride) * k.stride, n = Math.ceil(k.bytes / step), ends = new Uint32Array(k.coded.buffer, k.coded.byteOffset, n);
  let at = n * 4;
  for (let i = 0, o = 0; i < n; i++, o += step) {
    const len = Math.min(step, k.bytes - o);
    MeshoptDecoder.decodeVertexBuffer(out.subarray(o, o + len), len / k.stride, k.stride, k.coded.subarray(at, ends[i]));
    at = ends[i];
  }
  return a;
}

function cool(k: Held) { if (warm.delete(k)) warmBytes -= k.bytes; k.live = null; }

function uncount(k: Held) {
  cool(k);
  if (!k.counted) return;
  k.counted = false; codedStats.bytes -= k.bytes; codedStats.coded -= k.coded.byteLength;
}

function release(k: Held, a: Arr) {
  uncount(k); held.delete(k.h);
  plain(k.h, a);
}

export const isCoded = (h: object) => held.has(h);

export function hasValues(a: { array?: Arr | null; data?: object } | null | undefined) {
  return !!a && (held.has(a.data ?? a) || !!a.array?.length);
}

export function codeLater(h: Holder, stride: number, delay = SETTLE) {
  if (state === 'off' || seen.has(h)) return;
  seen.add(h);
  const a = h.array;
  if (!ArrayBuffer.isView(a) || a.byteLength < LEAST || stride % 4 || stride > 256 || a.byteLength % stride) return;
  if (h.usage !== undefined && h.usage !== THREE.StaticDrawUsage) return;
  const j: Job = { h, stride, due: performance.now() + delay, version: h.version ?? 0, dead: false };
  queued.set(h, j); queue.push(j);
  wake();
}

export function forget(h: object) {
  const j = queued.get(h);
  if (j) { j.dead = true; queued.delete(h); }
  const k = held.get(h);
  if (k) uncount(k);
}

export function keepPlain(h: Holder): Arr {
  const a = h.array;
  seen.add(h);
  const j = queued.get(h);
  if (j) { j.dead = true; queued.delete(h); }
  const k = held.get(h);
  if (k) release(k, a);
  return a;
}

export function codeGeometry(g: THREE.BufferGeometry, names: readonly string[] = Object.keys(g.attributes)) {
  if (state === 'off') return;
  const mine: Holder[] = [];
  for (const name of names) {
    const a = g.attributes[name] as (THREE.BufferAttribute & { data?: THREE.InterleavedBuffer }) | undefined;
    if (!a) continue;
    const b = (a.data ?? a) as Any;
    if (seen.has(b) || b.isInstancedBufferAttribute || b.isInstancedInterleavedBuffer || b.isStorageBufferAttribute) continue;
    if (!a.data && !a.normalized && !(b.array instanceof Float32Array)) continue;
    codeLater(b, (a.data ? b.stride : b.itemSize) * b.array.BYTES_PER_ELEMENT);
    if (queued.has(b)) mine.push(b);
  }
  if (mine.length) {
    const end = () => { g.removeEventListener('dispose', end); for (const b of mine) forget(b); };
    g.addEventListener('dispose', end);
  }
}

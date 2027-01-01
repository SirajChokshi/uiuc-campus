


import * as THREE from 'three/webgpu';
import { Perf } from '../../../core/perf.ts';


type Any = any;
type Packed = Int8Array | Uint16Array;

interface Form { format: string; stride: number; data: Packed; unpack(): Float32Array }
interface Sent { format: string; stride: number; bytes: number; make: (a: Float32Array) => Packed }
type Make = (a: Float32Array, force?: boolean) => Form | null;
interface Held { form: Form; live: Float32Array | null; ref: WeakRef<Float32Array> | null; used: number }

const LEAST = 256;
const LINGER = 3000, ROOM = 8 << 20;

export const vertexStats = { was: 0, now: 0, unpacked: 0, ms: 0, unpackMs: 0 };

const sent = new WeakMap<object, Sent>();
let coded: (g: THREE.BufferGeometry, name: string) => boolean = () => false;
export function leaveToCoder(f: typeof coded) { coded = f; }
const held = new WeakMap<object, Held>(), warm = new Set<Held>(), keyed = new WeakSet<object>();
const BLANK = new Float32Array(0);
let warmBytes = 0, timer: ReturnType<typeof setTimeout> | null = null, host: Any = null, shared = false;
let asking: '' | 'type' | 'size' = '';

const F = new Float32Array(1), U = new Uint32Array(F.buffer);
let table: Float32Array | null = null;
function halves() {
  if (table) return table;
  table = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const e = (h >> 10) & 31, m = h & 1023, v = e === 0 ? m / 16777216 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15);
    table[h] = h & 32768 ? -v : v;
  }
  return table;
}
export function toHalf(v: number) {
  F[0] = v;
  const b = U[0], s = (b >>> 16) & 32768, e = ((b >>> 23) & 255) - 112, m = b & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | Math.round(Math.abs(v) * 16777216);
  return s | ((e << 10) + ((m + 0x1000) >> 13));
}

function halfForm(src: Float32Array, force = false): Form | null {
  const data = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    let v = src[i];
    if (!(Math.abs(v) < 60000)) { if (!force) return null; v = v > 0 ? 60000 : v < 0 ? -60000 : 0; }
    const h = toHalf(v);
    data[i] = h === 32768 && v < 0 ? 32769 : h;
  }
  return { format: 'float16x4', stride: 8, data, unpack: () => { const t = halves(), o = new Float32Array(data.length); for (let i = 0; i < o.length; i++) o[i] = t[data[i]]; return o; } };
}

function normalForm(src: Float32Array): Form | null {
  const n = src.length / 3, data = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    const v = src[i * 3 + c];
    if (!(Math.abs(v) <= 1.01)) return null;
    data[i * 4 + c] = Math.round(Math.max(-1, Math.min(1, v)) * 127);
  }
  return { format: 'snorm8x4', stride: 4, data, unpack: () => { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = data[i * 4 + c] / 127; return o; } };
}

function uvForm(src: Float32Array, force = false): Form | null {
  const data = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    let v = src[i];
    if (!(v >= 0 && v <= 1)) { if (!force) return null; v = v > 1 ? 1 : 0; }
    data[i] = Math.round(v * 65535);
  }
  return { format: 'unorm16x2', stride: 4, data, unpack: () => { const o = new Float32Array(data.length); for (let i = 0; i < o.length; i++) o[i] = data[i] / 65535; return o; } };
}

const FORMS: Record<string, [number, Make]> = { normal: [3, normalForm], uv: [2, uvForm], tint: [4, halfForm], crown: [4, halfForm] };

function around(o: Any, k: string, what: 'type' | 'size') {
  const f = o?.[k];
  if (typeof f !== 'function') return;
  o[k] = function (this: Any, ...a: Any[]) {
    const was = asking;
    asking = what;
    try { return f.apply(this, a); } finally { asking = was; }
  };
}

function keys(ro: Any) {
  const proto = ro && Object.getPrototypeOf(ro);
  if (!proto || keyed.has(proto)) return;
  keyed.add(proto);
  around(proto, 'getGeometryCacheKey', 'type');
}

export function packVertices(renderer: THREE.WebGPURenderer | null | undefined) {
  const r = renderer as Any, be = r?.backend, utils = be?.attributeUtils, dev = be?.device, O = r?._objects;
  if (host) return host === r;
  if (be?.isWebGPUBackend !== true || typeof dev?.createBuffer !== 'function' || typeof dev.queue?.writeBuffer !== 'function' || typeof be.get !== 'function'
    || typeof utils?.createAttribute !== 'function' || typeof utils.getVertexBufferLayout !== 'function' || typeof utils.updateAttribute !== 'function'
    || typeof r.info?._getAttributeMemorySize !== 'function' || typeof O?.createRenderObject !== 'function' || !O._renderObjects) return false;
  host = r;
  const create = utils.createAttribute, layout = utils.getVertexBufferLayout, update = utils.updateAttribute;
  utils.createAttribute = function (this: Any, a: Any, usage: number) {
    const h = held.get(a), s = h ? undefined : sent.get(a);
    if (!h && !s) return create.call(this, a, usage);
    const d = be.get(a);
    if (d.buffer !== undefined) return;
    const data = h ? h.form.data : s!.make(a.array);
    d.buffer = dev.createBuffer({ label: a.name, size: data.byteLength, usage });
    dev.queue.writeBuffer(d.buffer, 0, data, 0, data.length);
  };
  utils.updateAttribute = function (this: Any, a: Any) {
    if (held.has(a)) return;
    const s = sent.get(a);
    if (!s) return update.call(this, a);
    const data = s.make(a.array);
    dev.queue.writeBuffer(be.get(a).buffer, 0, data, 0, data.length);
    a.clearUpdateRanges();
  };
  utils.getVertexBufferLayout = function (this: Any, ro: Any) {
    const was = asking;
    asking = 'type';
    let out: Any[];
    try { out = layout.call(this, ro); } finally { asking = was; }
    const list: Any[] = ro.getAttributes();
    for (const l of out) {
      const a = list[l.attributes[0].shaderLocation], f = held.get(a)?.form ?? sent.get(a);
      if (f) { l.arrayStride = f.stride; l.attributes[0].format = f.format; }
    }
    return out;
  };
  const info = r.info, size = info._getAttributeMemorySize;
  info._getAttributeMemorySize = function (a: Any) { return held.get(a)?.form.data.byteLength ?? sent.get(a)?.bytes ?? size.call(this, a); };
  const first = O._renderObjects.values().next().value;
  if (first) keys(first);
  else {
    const make = O.createRenderObject;
    O.createRenderObject = function (this: Any, ...a: Any[]) {
      O.createRenderObject = make;
      const ro = make.apply(this, a);
      keys(ro);
      return ro;
    };
  }
  if (!shared) {
    shared = true;
    around((THREE as Any).WGSLNodeBuilder?.prototype, 'getTypeFromAttribute', 'type');
    around(Perf.prototype, 'resources', 'size');
  }
  return true;
}

function cool(h: Held) { if (warm.delete(h)) warmBytes -= h.live!.byteLength; h.live = null; }
function tend() {
  timer = null;
  const now = performance.now();
  for (const h of warm) if (now - h.used > LINGER) cool(h);
  if (warm.size) wake();
}
function wake() { if (!timer) { timer = setTimeout(tend, 1000); (timer as { unref?: () => void }).unref?.(); } }

function read(h: Held): Any {
  if (asking === 'type') return BLANK;
  if (asking === 'size') return h.form.data;
  let v = h.live;
  if (!v) {
    v = h.ref?.deref() ?? null;
    if (!v) {
      const t0 = performance.now();
      v = h.form.unpack(); h.ref = new WeakRef(v); vertexStats.unpacked++; vertexStats.unpackMs += performance.now() - t0;
    }
    h.live = v; warm.add(h); warmBytes += v.byteLength;
    for (const o of warm) { if (warmBytes <= ROOM || o === h) break; cool(o); }
    wake();
  }
  h.used = performance.now();
  return v;
}

const fits = (a: Any, n: number) => !!a && a.isBufferAttribute === true && !a.normalized && !a.isInstancedBufferAttribute && !a.isStorageBufferAttribute && !a.isFloat16BufferAttribute
  && a.usage === THREE.StaticDrawUsage && a.itemSize === n && a.count >= LEAST && 'value' in (Object.getOwnPropertyDescriptor(a, 'array') ?? {}) && a.array instanceof Float32Array;

export function packMesh(g: THREE.BufferGeometry): string[] {
  const left: string[] = [], t0 = performance.now();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute, f = FORMS[name];
    if (held.has(a)) continue;
    if (sent.has(a)) { left.push(name); continue; }
    const form = host && f && fits(a, f[0]) && !host.backend.has?.(a) ? f[1](a.array as Float32Array) : null;
    if (!form) { left.push(name); continue; }
    vertexStats.was += a.array.byteLength; vertexStats.now += form.data.byteLength;
    if (coded(g, name)) {
      const make = (src: Float32Array) => { const t = performance.now(), out = f[1](src, true)!.data; vertexStats.ms += performance.now() - t; return out; };
      sent.set(a, { format: form.format, stride: form.stride, bytes: form.data.byteLength, make });
      left.push(name);
      continue;
    }
    const h: Held = { form, live: null, ref: null, used: 0 };
    held.set(a, h);
    Object.defineProperty(a, 'array', { configurable: true, enumerable: true, get: () => (asking === '' && h.live !== null ? h.live : read(h)), set: () => {} });
  }
  vertexStats.ms += performance.now() - t0;
  return left;
}

const waiting = new Set<THREE.BufferGeometry>(), offered = new WeakSet<object>();

export function packSoon(g: THREE.BufferGeometry) {
  if (!host || offered.has(g)) return;
  offered.add(g);
  if (!waiting.size) queueMicrotask(packWaiting);
  waiting.add(g);
}

export function packWaiting() {
  for (const g of waiting) packMesh(g);
  waiting.clear();
}

export const isPacked = (a: object) => held.has(a);
export const sentBytes = (a: object): number | undefined => sent.get(a)?.bytes;


import * as THREE from 'three/webgpu';
import { Perf } from '../../../core/perf.ts';

type Any = any;

const VERTEX = 1;
const USAGE = 0x20 | 0x04 | 0x08;
const STAGE = 1 << 16, MOST = 1 << 19;

export const onGpuStats = { bytes: 0, rebuilt: 0, uploads: 0 };

const hosts = new WeakMap<THREE.Object3D, Any>(), held = new WeakMap<object, OnGpu>(), watched = new WeakSet<object>(), keyed = new WeakSet<object>();
const BLANK = new Float32Array(0);
let asking: '' | 'type' | 'size' = '';

let stage = new Float32Array(0), owner: OnGpu | null = null, from = 0, used = 0;

function send() {
  if (!owner) return;
  const o = owner;
  owner = null;
  o.send(from, stage, used);
  used = 0;
  if (stage.length > MOST) stage = new Float32Array(0);
}

function around(o: Any, k: string, what: 'type' | 'size') {
  const f = o[k];
  o[k] = function (this: Any, ...a: Any[]) {
    const was = asking;
    asking = what;
    try { return f.apply(this, a); } finally { asking = was; }
  };
}

function keys(ro: Any) {
  const proto = Object.getPrototypeOf(ro);
  if (keyed.has(proto)) return;
  keyed.add(proto);
  if (typeof proto.getGeometryCacheKey === 'function') around(proto, 'getGeometryCacheKey', 'type');
}

let shared = false;
function watch(r: Any) {
  if (watched.has(r)) return;
  watched.add(r);
  around(r.backend.attributeUtils, 'getVertexBufferLayout', 'type');
  const info = r.info, size = info._getAttributeMemorySize;
  info._getAttributeMemorySize = function (a: Any) {
    const h = held.get(a?.isInterleavedBufferAttribute ? a.data : a);
    return h ? h.bytes : size.call(this, a);
  };
  const O = r._objects, first = O._renderObjects.values().next().value;
  if (first) keys(first);
  else {
    const create = O.createRenderObject;
    O.createRenderObject = function (this: Any, ...a: Any[]) {
      O.createRenderObject = create;
      const was = asking;
      asking = 'type';
      try { const ro = create.apply(this, a); keys(ro); return ro; } finally { asking = was; }
    };
  }
  if (shared) return;
  shared = true;
  around((THREE as Any).WGSLNodeBuilder.prototype, 'getTypeFromAttribute', 'type');
  around(Perf.prototype, 'resources', 'size');
}

const able = (r: Any) => {
  const be = r?.backend, G = r?._geometries, O = r?._objects;
  return be?.isWebGPUBackend === true && typeof be.device?.createBuffer === 'function' && typeof be.device.queue?.writeBuffer === 'function'
    && typeof be.get === 'function' && typeof be.attributeUtils?.getVertexBufferLayout === 'function'
    && typeof G?.initGeometry === 'function' && typeof G.updateAttribute === 'function'
    && typeof O?.createRenderObject === 'function' && !!O._renderObjects && typeof r.info?._getAttributeMemorySize === 'function'
    && typeof (THREE as Any).WGSLNodeBuilder?.prototype?.getTypeFromAttribute === 'function';
};

export function keepOnGpu(parent: THREE.Object3D, renderer: THREE.WebGPURenderer | undefined) {
  if (renderer) hosts.set(parent, renderer);
}

export const goesToGpu = (parent: THREE.Object3D) => able(hosts.get(parent));

export class OnGpu {
  readonly bytes: number;
  private length: number;
  private buf: THREE.InterleavedBuffer;
  private g: THREE.BufferGeometry;
  private device: Any;
  private gpu: Any;
  private fill: (out: Float32Array) => void;
  private plain: (a: Float32Array) => void;
  private sized: Any = null;
  private done = false;

  constructor(r: Any, g: THREE.BufferGeometry, buf: THREE.InterleavedBuffer, length: number, fill: (out: Float32Array) => void, plain: (a: Float32Array) => void) {
    this.g = g; this.buf = buf; this.length = length; this.bytes = length * 4; this.fill = fill; this.plain = plain;
    this.device = r.backend.device;
    this.gpu = this.device.createBuffer({ label: 'signage-merged', size: this.bytes, usage: USAGE });
    r.backend.get(buf).buffer = this.gpu;
    held.set(buf, this);
    Object.defineProperty(buf, 'array', { configurable: true, enumerable: true, get: () => this.read(), set: (a: Float32Array) => this.leave(a) });
    const G = r._geometries;
    if (!G.has(g)) G.initGeometry(g);
    G.updateAttribute(buf, VERTEX);
    onGpuStats.bytes += this.bytes;
    g.addEventListener('dispose', this.lost);
  }

  private lost = () => { this.gpu = null; this.read(true); };

  private read(now = false): Float32Array {
    if (!now && asking === 'type') return BLANK;
    if (!now && asking === 'size') return (this.sized ??= { buffer: { byteLength: this.bytes }, byteLength: this.bytes, length: this.length, BYTES_PER_ELEMENT: 4, constructor: Float32Array });
    const a = new Float32Array(this.length);
    this.fill(a);
    onGpuStats.rebuilt++;
    this.leave(a);
    return a;
  }

  private leave(a: Float32Array) {
    this.flush();
    this.end();
    Object.defineProperty(this.buf, 'array', { configurable: true, enumerable: true, writable: true, value: a });
    this.plain(a);
  }

  private end() {
    if (this.done) return;
    this.done = true;
    held.delete(this.buf);
    onGpuStats.bytes -= this.bytes;
    this.g.removeEventListener('dispose', this.lost);
  }

  open(at: number, n: number) {
    if (owner !== this || at !== from + used || used + n > stage.length) {
      send();
      if (n > stage.length) stage = new Float32Array(Math.max(STAGE, n));
      owner = this; from = at;
    }
    const o = used;
    used += n;
    return o;
  }

  send(at: number, a: Float32Array, n: number) {
    if (!this.gpu || !n) return;
    this.device.queue.writeBuffer(this.gpu, at * 4, a, 0, n);
    onGpuStats.uploads++;
  }

  flush() { if (owner === this) send(); }

  release() { this.flush(); this.end(); this.gpu = null; }
}

export const staging = () => stage;

export function onGpu(parent: THREE.Object3D, g: THREE.BufferGeometry, buf: THREE.InterleavedBuffer, length: number, fill: (out: Float32Array) => void, plain: (a: Float32Array) => void) {
  const r = hosts.get(parent);
  watch(r);
  (buf as { count: number }).count = length / buf.stride;
  return new OnGpu(r, g, buf, length, fill, plain);
}

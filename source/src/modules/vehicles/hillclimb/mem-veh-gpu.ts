
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { dropOnceSent } from '../../../core/gpu-pixels.ts';
import { ENTRY, NARROW, OFFSETS, Runs, WIDE, isVertices, narrow, rebase } from './mem-veh-pack.ts';


type Any = any;
const T = TSL as Any, W = THREE as Any;

const PER_ROW = 256, TEXELS = ENTRY / 4, WIDTH = PER_ROW * TEXELS, FIRST_ROWS = 64;
const SPARE = 8192;

export const narrowStats = { buffers: 0, before: 0, after: 0, table: 0, entries: 0, ms: 0, worst: 0, grown: 0 };

const mine = (a: Any) => { const b = a?.isInterleavedBufferAttribute === true ? a.data : a; return b?.stride === WIDE && isVertices(b) ? b : null; };
const bufferOf = (g: Any): Any | null => { const A = g?.attributes; return A ? mine(A.position) ?? mine(A.vcol) ?? mine(A.normal) ?? mine(A.uv) : null; };

function sheet(rows: number) {
  const t = new THREE.DataTexture(new Float32Array(rows * PER_ROW * ENTRY), WIDTH, rows, THREE.RGBAFormat, THREE.FloatType);
  t.name = 'vehicles.finishes';
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return dropOnceSent(t);
}

class Place extends W.Node {
  constructor() { super('float'); (this as Any).global = true; }
  isCacheable() { return false; }
  generate(b: Any) { return b.getAttribute('vcol', 'float').name; }
}

export function standIns(node: Any): Record<string, Any> {
  const at = T.floor(T.nodeObject(new Place()).add(0.5)).toVar();
  const row = T.floor(at.add(0.5).div(PER_ROW)).toVar(), col = at.sub(row.mul(PER_ROW)).mul(TEXELS).add(0.5).toVar(), y = T.int(row.add(0.5));
  const read = (k: number) => node.load(T.ivec2(T.int(col.add(k)), y));
  return Object.assign(Object.create(null), { vcol: T.varying(T.vec3(read(0).xyz)), surf: T.varying(read(1)), rig: T.varying(read(2)) });
}

interface Run { at: number; n: number }

class Narrow {
  private r: Any;
  private tex = sheet(FIRST_ROWS);
  private node: Any;
  private nodes: Record<string, Any>;
  private runs = new Runs();
  private held = new WeakMap<object, Run>();
  private most: number;
  private outside = false;

  constructor(r: Any) {
    this.r = r;
    this.most = Math.min(8192, r.backend.device.limits?.maxTextureDimension2D ?? 8192);
    this.node = T.texture(this.tex);
    this.node.mergeable = false;
    this.nodes = standIns(this.node);
    r.initTexture(this.tex);
    this.hook();
  }

  private get rows() { return (this.tex.image as Any).height as number; }

  private hook() {
    const r = this.r, be = r.backend, U = be.attributeUtils, N = r._nodes, self = this;
    const create = U.createAttribute, update = U.updateAttribute, destroy = U.destroyAttribute, layout = U.getVertexBufferLayout, make = N._createNodeBuilder;

    U.createAttribute = function (this: Any, a: Any, usage: number) {
      const b = mine(a);
      if (!b) return create.call(this, a, usage);
      const d = be.get(b);
      if (d.buffer !== undefined) return;
      const verts = self.fill(b);
      d.buffer = be.device.createBuffer({ label: 'vehicle vertices', size: Math.max(4, verts.byteLength), usage });
      if (verts.byteLength) be.device.queue.writeBuffer(d.buffer, 0, verts.buffer, 0, verts.byteLength);
      narrowStats.buffers++; narrowStats.before += b.count * WIDE * 4; narrowStats.after += verts.byteLength;
    };
    U.updateAttribute = function (this: Any, a: Any) {
      const b = mine(a);
      if (!b) return update.call(this, a);
      self.drop(b);
      const verts = self.fill(b);
      if (verts.byteLength) be.device.queue.writeBuffer(be.get(b).buffer, 0, verts.buffer, 0, verts.byteLength);
      b.clearUpdateRanges();
    };
    U.destroyAttribute = function (this: Any, a: Any) {
      const b = mine(a);
      if (b && self.held.has(b)) {
        self.drop(b);
        narrowStats.buffers--; narrowStats.before -= b.count * WIDE * 4; narrowStats.after -= b.count * NARROW * 4;
      }
      return destroy.call(this, a);
    };
    U.getVertexBufferLayout = function (this: Any, ro: Any) {
      const out = layout.call(this, ro);
      const b = bufferOf(ro.geometry);
      if (!b) return out;
      const attrs: Any[] = ro.getAttributes();
      const order: Any[] = [];
      for (const a of attrs) { const k = be.getBufferAttribute(a); if (!order.includes(k)) order.push(k); }
      const L = out[order.indexOf(b)];
      if (L) {
        L.arrayStride = NARROW * 4;
        for (const e of L.attributes) {
          const from = e.offset / 4;
          e.offset = OFFSETS[from];
          if (e.offset === 32) e.format = 'float32';
        }
      }
      return out;
    };
    N._createNodeBuilder = function (this: Any, ro: Any, m: Any) {
      const b = make.call(this, ro, m), v = bufferOf(b.geometry);
      if (v) {
        const was = b.context.getAttribute, nodes = self.nodes;
        b.context.getAttribute = (name: string, bb: Any) => nodes[name] ?? (was ? was(name, bb) : null);
      }
      return b;
    };
    const info = r.info, size = info?._getAttributeMemorySize;
    if (typeof size === 'function') info._getAttributeMemorySize = function (a: Any) { const b = mine(a); return b ? b.count * NARROW * 4 : size.call(this, a); };
  }

  private fill(b: Any) {
    const src = b.array as Float32Array, t0 = performance.now();
    const { verts, entries, count } = narrow(src, b.count);
    const at = this.runs.take(count);
    this.held.set(b, { at, n: count });
    rebase(verts, at);
    if (count) {
      if (this.runs.end > this.rows * PER_ROW) this.grow();
      const q = this.r.backend.device.queue, texture = this.r.backend.get(this.tex).texture;
      for (let i = 0; i < count;) {
        const e = at + i, x = e % PER_ROW, y = (e - x) / PER_ROW, left = count - i;
        const w = Math.min(left, PER_ROW - x), h = w === PER_ROW ? Math.floor(left / PER_ROW) : 1;
        q.writeTexture({ texture, mipLevel: 0, origin: { x: x * TEXELS, y, z: 0 } }, entries.buffer, { offset: i * ENTRY * 4, bytesPerRow: w * ENTRY * 4, rowsPerImage: h }, { width: w * TEXELS, height: h, depthOrArrayLayers: 1 });
        i += w * h;
      }
    }
    narrowStats.entries = this.runs.used; narrowStats.table = this.rows * WIDTH * 16;
    const ms = performance.now() - t0;
    narrowStats.ms += ms; if (ms > narrowStats.worst) narrowStats.worst = ms;
    return verts;
  }

  private grow() {
    const need = Math.ceil(this.runs.end / PER_ROW);
    if (need > this.most) throw new Error('[vehicles] finish table is full');
    const rows = Math.min(this.most, Math.max(need, Math.ceil(this.rows * 1.25)) + SPARE / PER_ROW);
    const old = this.tex, next = sheet(rows), be = this.r.backend, dev = be.device;
    this.r.initTexture(next);
    const enc = dev.createCommandEncoder();
    enc.copyTextureToTexture({ texture: be.get(old).texture }, { texture: be.get(next).texture }, [WIDTH, this.rows, 1]);
    dev.queue.submit([enc.finish()]);
    this.node.value = this.tex = next;
    narrowStats.grown++;
    if (this.outside) old.dispose(); else setTimeout(() => old.dispose(), 1000);
  }

  private drop(b: Any) {
    const h = this.held.get(b);
    if (!h) return;
    this.held.delete(b); this.runs.give(h.at, h.n);
    narrowStats.entries = this.runs.used;
  }

  tend() {
    if (this.rows * PER_ROW - this.runs.end >= SPARE || this.rows >= this.most) return;
    this.outside = true;
    try { this.grow(); } finally { this.outside = false; }
    narrowStats.table = this.rows * WIDTH * 16;
  }
}

let live: Narrow | null = null;

export function narrowVertices(renderer: unknown): boolean {
  const r = renderer as Any, be = r?.backend, U = be?.attributeUtils;
  if (be?.isWebGPUBackend !== true || !be.device || r._initialized === false || typeof r.initTexture !== 'function') return false;
  if (![U?.createAttribute, U?.updateAttribute, U?.destroyAttribute, U?.getVertexBufferLayout, r._nodes?._createNodeBuilder, W.Node].every((f) => typeof f === 'function')) return false;
  live = new Narrow(r);
  return true;
}

export function tendVertices() { live?.tend(); }

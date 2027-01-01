
import * as THREE from 'three/webgpu';

type Any = any;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;


type Code = 'f32' | 'f16' | 'unorm16' | 'snorm16';
const FORMAT: Record<Code, string> = { f32: 'float32', f16: 'float16', unorm16: 'unorm16', snorm16: 'snorm16' };
const HALF_MOST = 60000;

interface Field { code: Code; from: number; size: number; to: number; format: string }
interface Plan { stride: number; wide: number; count: number; fields: Field[]; at: Map<number, Field> }

export const compactStats = { buffers: 0, before: 0, after: 0 };

const plans = new WeakMap<object, Plan>();
let host: Any = null;

function halfOf(b: number): number {
  const sign = (b >>> 16) & 0x8000, e = ((b >>> 23) & 0xff) - 112, m = b & 0x7fffff;
  if (e > 0 && e < 31) return sign | ((e << 10) + ((m + 0x1000) >>> 13));
  if (e >= 31) return sign | 0x7bff;
  if (e < -10) return sign;
  const shift = 14 - e;
  return sign | (((m | 0x800000) + (1 << (shift - 1))) >>> shift);
}
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function half(v: number): number { f32[0] = v; return halfOf(u32[0]); }

function fits(code: Code, a: Float32Array, from: number, size: number, stride: number, count: number) {
  if (code === 'f32') return true;
  const lo = code === 'unorm16' ? -1e-4 : code === 'snorm16' ? -1.0001 : -HALF_MOST, hi = code === 'f16' ? HALF_MOST : 1.0001;
  let min = 0, max = 0;
  for (let i = 0, o = from; i < count; i++, o += stride) for (let c = o; c < o + size; c++) {
    const v = a[c];
    if (v < min) min = v; else if (v > max) max = v; else if (v !== v) return false;
  }
  return min >= lo && max <= hi;
}
function whole(a: Float32Array, from: number, size: number, stride: number, count: number) {
  for (let i = 0, o = from; i < count; i++, o += stride) for (let c = o; c < o + size; c++) { const v = a[c]; if (v !== (v | 0) || v < 0 || v > 2048) return false; }
  return true;
}

function planOf(parts: { code: Code; from: number; size: number }[], stride: number, count: number): Plan | null {
  let to = 0;
  const fields: Field[] = [], at = new Map<number, Field>();
  for (const p of parts.sort((x, y) => x.from - y.from)) {
    const each = p.code === 'f32' ? 4 : 2, n = p.code === 'f32' ? p.size : p.size + (p.size & 1);
    const f: Field = { ...p, to, format: n === 1 ? FORMAT[p.code] : `${FORMAT[p.code]}x${n}` };
    fields.push(f); at.set(p.from, f);
    to += n * each;
  }
  return to < stride * 4 ? { stride, wide: to, count, fields, at } : null;
}

function lay(plan: Plan, a: Float32Array): Uint8Array {
  const { stride, wide, count } = plan, buf = new ArrayBuffer(count * wide);
  const F = new Float32Array(buf), U = new Uint16Array(buf), S = new Int16Array(buf), B = new Uint32Array(a.buffer, a.byteOffset, a.length);
  const h = wide >> 1, w = wide >> 2;
  for (const { code, from, size, to } of plan.fields) for (let c = 0; c < size; c++) {
    let o = from + c, k = (to >> 1) + c;
    switch (code) {
      case 'f32': for (let i = 0, q = (to >> 2) + c; i < count; i++, o += stride, q += w) F[q] = a[o]; break;
      case 'f16': for (let i = 0; i < count; i++, o += stride, k += h) U[k] = halfOf(B[o]); break;
      case 'unorm16': for (let i = 0; i < count; i++, o += stride, k += h) U[k] = (Math.min(1, Math.max(0, a[o])) * 65535 + 0.5) | 0; break;
      case 'snorm16': for (let i = 0; i < count; i++, o += stride, k += h) S[k] = Math.round(Math.min(1, Math.max(-1, a[o])) * 32767); break;
      default: { const never: never = code; throw new Error(`unknown code ${never}`); }
    }
  }
  return new Uint8Array(buf);
}

const tally = (p: Plan, k: number) => { compactStats.buffers += k; compactStats.before += k * p.count * p.stride * 4; compactStats.after += k * p.count * p.wide; };

export function compactVertices(renderer: unknown) {
  const r = renderer as Any, be = r?.backend, u = be?.attributeUtils;
  if (host || be?.isWebGPUBackend !== true || be.compatibilityMode || !be.device?.queue) return;
  if ([be.get, be.has, be.getBufferAttribute, u?.createAttribute, u?.updateAttribute, u?.destroyAttribute, u?.getVertexBufferLayout].some((f) => typeof f !== 'function')) return;
  host = be;
  const create = u.createAttribute, update = u.updateAttribute, destroy = u.destroyAttribute, layout = u.getVertexBufferLayout;
  u.createAttribute = function (a: Any, usage: number) {
    const b = be.getBufferAttribute(a), p = plans.get(b);
    if (p === undefined) return create.call(this, a, usage);
    const d = be.get(b);
    if (d.buffer !== undefined) return;
    const out = lay(p, b.array);
    d.buffer = be.device.createBuffer({ label: b.name || 'character', size: out.byteLength, usage });
    be.device.queue.writeBuffer(d.buffer, 0, out);
    tally(p, 1);
  };
  u.updateAttribute = function (a: Any) {
    const b = be.getBufferAttribute(a), p = plans.get(b);
    if (p === undefined) return update.call(this, a);
    be.device.queue.writeBuffer(be.get(b).buffer, 0, lay(p, b.array));
    b.clearUpdateRanges();
  };
  u.destroyAttribute = function (a: Any) {
    const b = be.getBufferAttribute(a), p = plans.get(b);
    if (p !== undefined && be.has(b) && be.get(b).buffer !== undefined) tally(p, -1);
    return destroy.call(this, a);
  };
  u.getVertexBufferLayout = function (ro: Any) {
    const out: Any[] = layout.call(this, ro);
    const attrs: Any[] = ro.getAttributes();
    let any = false;
    for (let i = 0; i < attrs.length && !any; i++) any = plans.has(be.getBufferAttribute(attrs[i]));
    if (!any) return out;
    const seen = new Map<Any, Any>();
    for (let slot = 0; slot < attrs.length; slot++) {
      const a = attrs[slot], b = be.getBufferAttribute(a);
      let L = seen.get(b);
      if (L === undefined) seen.set(b, (L = out[seen.size]));
      const p = plans.get(b), f = p?.at.get(a.isInterleavedBufferAttribute ? a.offset : 0);
      if (!p || !f) continue;
      L.arrayStride = p.wide;
      const e = L.attributes.find((q: Any) => q.shaderLocation === slot);
      e.offset = f.to; e.format = f.format;
    }
    return out;
  };
  const info = r.info, size = info?._getAttributeMemorySize;
  if (typeof size === 'function') info._getAttributeMemorySize = function (a: Any) {
    const p = plans.get(a?.isInterleavedBufferAttribute ? a.data : a);
    return p ? p.count * p.wide : size.call(this, a);
  };
}

function codeOf(name: string, hair: boolean): Code {
  switch (name) {
    case 'aBones': case 'aFold': case 'csA': return 'f16';
    case 'aWeights': return 'unorm16';
    case 'csB': return hair ? 'f32' : 'f16';
    case 'normal': return 'snorm16';
    default: return 'f32';
  }
}

const inner = (a: Attr) => ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : null);

export function compactBody(g: THREE.BufferGeometry) {
  if (!host || g.userData.spec || !g.attributes.aBones) return;
  const hair = g.userData.surf === 'hair', groups = new Map<Any, [string, Attr][]>();
  for (const [k, a] of Object.entries(g.attributes)) {
    const b = inner(a) ?? a, l = groups.get(b);
    if (l) l.push([k, a]); else groups.set(b, [[k, a]]);
  }
  for (const [b, list] of groups) {
    if (plans.has(b) || !list.some(([k]) => codeOf(k, hair) !== 'f32')) continue;
    if (b.usage !== THREE.StaticDrawUsage || b.isInstancedBufferAttribute || b.isInstancedInterleavedBuffer || b.isStorageBufferAttribute) continue;
    if (host.has(b) && host.get(b).buffer !== undefined) continue;
    const a = b.array, shared = !!b.isInterleavedBuffer, stride: number = shared ? b.stride : b.itemSize;
    if (!(a instanceof Float32Array) || !(stride > 0) || a.length === 0 || a.length % stride) continue;
    const count = a.length / stride, parts: { code: Code; from: number; size: number }[] = [];
    let covered = 0;
    for (const [k, x] of list) {
      const from = shared ? (x as THREE.InterleavedBufferAttribute).offset : 0, size = x.itemSize;
      if (x.normalized || size < 1 || size > 4 || parts.some((p) => from < p.from + p.size && p.from < from + size)) { covered = -1; break; }
      let code = codeOf(k, hair);
      if (code !== 'f32' && (!fits(code, a, from, size, stride, count) || (k === 'aBones' && !whole(a, from, size, stride, count)))) code = 'f32';
      parts.push({ code, from, size }); covered += size;
    }
    if (covered !== stride) continue;
    const p = planOf(parts, stride, count);
    if (p) plans.set(b, p);
  }
}

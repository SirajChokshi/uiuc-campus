
import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';

const NONE = new Uint8Array(0);
const NAME = /^(.+)\.(map|normalMap|ormMap)$/;

export const streamStats = { levels: 0, bytes: 0, total: 0 };

interface Info { id: string; color: THREE.Color; roughness: number; metalness: number; meanHeight: number }
interface Held { t: Any; px: Uint8Array; bytes: number }

const live = new WeakMap<object, Held>(), retired = new WeakSet<object>();

function texel(i: Info, k: string) {
  if (k === 'normalMap') return new Uint8Array([128, 128, 255, 255]);
  if (k === 'ormMap') return new Uint8Array([255, i.roughness * 255, i.metalness * 255, i.meanHeight * 255]);
  const h = i.color.getHex();
  return new Uint8Array([h >> 16, (h >> 8) & 255, h & 255, 255]);
}

function gone(e: { target: Any }) {
  const t = e.target, h = live.get(t);
  if (!h) return;
  live.delete(t); retired.add(t);
  t.removeEventListener('dispose', gone);
  streamStats.bytes -= h.bytes;
  const img = t.image;
  img.data = h.px; img.width = img.height = 1;
  t.source.dataReady = true;
}

function hold(t: Any, px: Uint8Array, bytes: number) {
  live.set(t, { t, px, bytes });
  t.addEventListener('dispose', gone);
  streamStats.levels++; streamStats.bytes += bytes; streamStats.total += bytes;
}

function drop(r: Any, t: Any, px: Uint8Array) {
  const T = r._textures, be = r.backend;
  if (!T.has(t) || !be.has(t)) return;
  const o = T.get(t), d = be.get(t);
  if (o.isDefaultTexture !== false || o.version !== t.version || !d.texture) return;
  const img = t.image, bytes = img.data.byteLength;
  img.data = NONE; t.source.dataReady = false;
  hold(t, px, bytes);
}

function stale(ro: Any) {
  let any = false;
  for (const g of ro.getBindings()) for (const b of g.bindings) {
    if (b.isSampledTexture !== true || !b.textureNode) continue;
    const now = b.textureNode.value;
    if (retired.has(now)) any = true;
    else if (now && b._texture !== now && retired.has(b._texture)) b.update();
  }
  return any;
}

export function keepStreamed(renderer: unknown, lib: Any): boolean {
  const r = renderer as Any, B = r?._bindings, N = r?._nodes;
  if (!r?.backend?.isWebGPUBackend || typeof r.initTexture !== 'function' || typeof r._textures?.has !== 'function' || typeof lib?.surfaces !== 'function' || typeof lib.surface !== 'function') return false;
  let ids: Map<string, Info> | null = null;
  const opened = new Set<string>();

  const open = lib.surface;
  lib.surface = function (...a: Any[]) {
    const s = open.apply(this, a), id = s?.info?.id;
    if (!id) return s;
    const mark = () => { opened.add(id); };
    for (const k of ['nodes', 'textures']) {
      const get = Object.getOwnPropertyDescriptor(s, k)?.get;
      if (get) Object.defineProperty(s, k, { configurable: true, enumerable: true, get() { mark(); return get.call(this); } });
    }
    for (const k of ['load', 'onChange']) { const f = s[k]; if (typeof f === 'function') s[k] = function (...b: Any[]) { mark(); return f.apply(this, b); }; }
    return s;
  };

  const init = r.initTexture;
  r.initTexture = function (t: Any) {
    const out = init.call(this, t);
    const name: string = t?.name;
    if (!name || t.onUpdate || t.isDataTexture !== true || !name.endsWith('ap')) return out;
    const m = NAME.exec(name);
    if (!m || opened.has(m[1]) || live.has(t) || retired.has(t)) return out;
    const d = t.image?.data, own = t.source.dataReady === false;
    if (!(d instanceof Uint8Array) || (!d.length && !own) || t.image.width !== t.image.height) return out;
    ids ??= new Map((lib.surfaces() as Info[]).map((i) => [i.id, i]));
    const i = ids.get(m[1]);
    if (i && own) hold(t, texel(i, m[2]), 0);
    else if (i) drop(r, t, texel(i, m[2]));
    return out;
  };

  if (typeof B?.updateForRender === 'function' && typeof N?.updateForRender === 'function') {
    const bind = B.updateForRender;
    B.updateForRender = function (ro: Any) {
      if ((r._precompilationState || !B.get?.(ro)?.initialized) && stale(ro)) { N.updateForRender(ro); stale(ro); }
      return bind.call(this, ro);
    };
  }
  return true;
}

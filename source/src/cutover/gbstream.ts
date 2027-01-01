

import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';

type MapName = 'map' | 'normalMap' | 'ormMap';
interface Info { id: string; color: THREE.Color; roughness: number; metalness: number; meanHeight: number }
interface Level { t: Any; id: string; px: Uint8Array | null; texel: Uint8Array }

const NONE = new Uint8Array(0);
const NAME = /^(.+)\.(map|normalMap|ormMap)$/;

export const gbStreamStats = { freed: 0, bytes: 0, retired: 0, opened: 0, clones: 0, kept: 0 };

function detach(a: Uint8Array): number {
  const b = a.buffer as ArrayBuffer & { transfer?(n: number): ArrayBuffer }, n = b.byteLength;
  if (!n || !(b instanceof ArrayBuffer) || a.byteOffset !== 0 || a.byteLength !== n) return 0;
  try {
    if (typeof b.transfer === 'function') b.transfer(0);
    else structuredClone(b, { transfer: [b] });
  } catch { return 0; }
  return n;
}

function texel(i: Info, k: MapName): Uint8Array {
  switch (k) {
    case 'map': { const h = i.color.getHex(); return new Uint8Array([h >> 16, (h >> 8) & 255, h & 255, 255]); }
    case 'normalMap': return new Uint8Array([128, 128, 255, 255]);
    case 'ormMap': return new Uint8Array([255, i.roughness * 255, i.metalness * 255, i.meanHeight * 255]);
    default: { const never: never = k; return never; }
  }
}

export function watchOpened(lib: Any, opened: Set<string>) {
  const open = lib.surface;
  lib.surface = function (...a: Any[]) {
    const s = open.apply(this, a), id = s?.info?.id;
    if (!id) return s;
    const mark = () => { if (!opened.has(id)) { opened.add(id); gbStreamStats.opened++; } };
    for (const k of ['nodes', 'textures']) {
      const get = Object.getOwnPropertyDescriptor(s, k)?.get;
      if (get) Object.defineProperty(s, k, { configurable: true, enumerable: true, get() { mark(); return get.call(this); } });
    }
    for (const k of ['load', 'onChange']) { const f = s[k]; if (typeof f === 'function') s[k] = function (...b: Any[]) { mark(); return f.apply(this, b); }; }
    return s;
  };
}

export const canFree = (r: Any) => r?.backend?.isWebGPUBackend === true && typeof r.initTexture === 'function'
  && typeof r._textures?.has === 'function' && typeof r._textures?.get === 'function' && typeof r.backend.has === 'function';

export function freeStreamed(renderer: unknown, library: () => Any, opened: Set<string>) {
  const r = renderer as Any, T = r._textures, be = r.backend, B = r._bindings, N = r._nodes;
  const live = new WeakMap<object, Level>(), retired = new WeakSet<object>();
  let ids: Map<string, Info> | null = null, listed: Any = null;

  const infoOf = (id: string) => {
    const lib = library();
    if (!lib) return undefined;
    if (listed !== lib) { listed = lib; ids = new Map((lib.surfaces() as Info[]).map((i) => [i.id, i])); }
    return ids!.get(id);
  };
  const stored = (t: Any) => {
    if (!T.has(t) || !be.has(t)) return false;
    const o = T.get(t);
    return o.isDefaultTexture === false && o.version === t.version && !!be.get(t).texture;
  };
  const free = (l: Level) => {
    const px = l.px;
    if (!px) return;
    l.px = null;
    const n = detach(px);
    if (n) { gbStreamStats.freed++; gbStreamStats.bytes += n; }
  };
  const settle = (l: Level) => {
    const { t } = l;
    if (!l.px || t.onUpdate) return;
    const img = t.image;
    if (img.data === l.px) {
      if (opened.has(l.id)) { live.delete(t); t.removeEventListener('dispose', retire); l.px = null; return; }
      if (t.source.dataReady === false || !stored(t)) return;
      img.data = NONE; t.source.dataReady = false;
    } else if (t.source.dataReady !== false || img.data?.byteLength) return;
    free(l);
  };
  const retire = (e: { target: Any }) => {
    const t = e.target, l = live.get(t);
    if (!l) return;
    live.delete(t); retired.add(t);
    t.removeEventListener('dispose', retire);
    gbStreamStats.retired++;
    const img = t.image;
    if (l.px && img.data !== l.px && (t.source.dataReady !== false || img.data?.byteLength)) return;
    if (l.px && img.data === l.px && opened.has(l.id)) return;
    t.onUpdate = null;
    img.data = l.texel; img.width = img.height = 1;
    t.source.dataReady = true;
    free(l);
  };

  const init = r.initTexture;
  r.initTexture = function (t: Any) {
    const name: string = t?.name;
    if (!name || !name.endsWith('ap') || t.isDataTexture !== true || retired.has(t)) return init.call(this, t);
    let l = live.get(t);
    if (!l) {
      const m = NAME.exec(name), px = m && Object.getOwnPropertyDescriptor(t.image, 'data')?.value;
      const i = m && infoOf(m[1]);
      if (!m || !i || !(px instanceof Uint8Array) || !px.length || t.image.width !== t.image.height || px.length !== t.image.width * t.image.height * 4) return init.call(this, t);
      if (opened.has(m[1]) && !t.onUpdate) { gbStreamStats.kept++; return init.call(this, t); }
      if (t.source.dataReady === false) return init.call(this, t);
      const level: Level = (l = { t, id: m[1], px, texel: texel(i, m[2] as MapName) });
      live.set(t, level);
      const clone = t.clone;
      t.clone = function () { gbStreamStats.clones++; return clone.call(this); };
      const once = t.onUpdate;
      if (once) t.onUpdate = (x: Any) => { once.call(t, x); settle(level); };
      t.addEventListener('dispose', retire);
    }
    const out = init.call(this, t);
    settle(l);
    return out;
  };

  if (typeof B?.updateForRender !== 'function' || typeof N?.updateForRender !== 'function') return;
  const stale = (ro: Any) => {
    let any = false;
    for (const g of ro.getBindings()) for (const b of g.bindings) {
      if (b.isSampledTexture !== true || !b.textureNode) continue;
      const now = b.textureNode.value;
      if (retired.has(now)) any = true;
      else if (now && b._texture !== now && retired.has(b._texture)) b.update();
    }
    return any;
  };
  const bind = B.updateForRender;
  B.updateForRender = function (ro: Any) {
    if (gbStreamStats.retired && (r._precompilationState || !B.get?.(ro)?.initialized) && stale(ro)) { N.updateForRender(ro); stale(ro); }
    return bind.call(this, ro);
  };
}

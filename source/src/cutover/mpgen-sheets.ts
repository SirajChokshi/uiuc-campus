
import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';

const LEAST = 4 << 20;

export const sheetStats = { dropped: 0, bytes: 0, again: 0 };

interface Sheet { t: Any; cv: HTMLCanvasElement; w: number; h: number; paint: () => void; off: boolean; over: boolean; busy: boolean }

const sheets = new WeakMap<object, Sheet>();
let R: Any = null;

function sent(t: Any) {
  const T = R._textures, be = R.backend;
  if (!T.has(t) || !be.has(t)) return false;
  const o = T.get(t), d = be.get(t);
  return o.isDefaultTexture === false && o.version === t.version && !!d.texture && d.version === t.version;
}

function drop(s: Sheet) {
  if (s.over || s.off || s.busy || !sent(s.t)) return;
  const { t, cv } = s;
  s.w = cv.width; s.h = cv.height; s.off = true;
  t.source.data = { width: s.w, height: s.h };
  t.source.dataReady = false;
  cv.width = cv.height = 0;
  sheetStats.dropped++; sheetStats.bytes += s.w * s.h * 4;
}

function wake(s: Sheet, paint: boolean) {
  if (!s.off) return;
  s.off = false; sheetStats.bytes -= s.w * s.h * 4;
  s.cv.width = s.w; s.cv.height = s.h;
  s.t.source.data = s.cv; s.t.source.dataReady = true;
  if (paint) { sheetStats.again++; s.paint(); }
}

export function keepSheets(renderer: unknown): boolean {
  const r = renderer as Any, T = r?._textures;
  if (!r?.backend?.isWebGPUBackend || typeof T?.updateTexture !== 'function' || typeof r.backend.has !== 'function') return false;
  if (R) return R === r;
  R = r;
  const update = T.updateTexture;
  T.updateTexture = function (t: Any, o?: object) {
    const s = sheets.get(t?.source);
    if (s?.off && !(T.has(t) && T.get(t).initialized)) {
      wake(s, true);
      if (t !== s.t) endSheet(s.t);
    }
    return update.call(this, t, o);
  };
  return true;
}

export function holdSheet(t: THREE.Texture, cv: HTMLCanvasElement, paint: () => void) {
  if (!R) return;
  const had = sheets.get(t.source);
  if (had) { had.paint = paint; had.busy = false; return; }
  if (t.onUpdate) return;
  if (cv.width * cv.height * 4 < LEAST) return;
  const s: Sheet = { t, cv, w: cv.width, h: cv.height, paint, off: false, over: false, busy: false };
  sheets.set(t.source, s);
  t.onUpdate = () => queueMicrotask(() => drop(s));
}

export function openSheet(t: THREE.Texture) { const s = sheets.get(t.source); if (s) { s.busy = true; wake(s, false); } }

export function endSheet(t: THREE.Texture) {
  const s = sheets.get(t.source);
  if (!s) return;
  s.over = true; t.onUpdate = null;
  sheets.delete(t.source);
  wake(s, false);
}

import type { XZ } from '../../../core/data.ts';
import type { Photo, Photos } from '../phone-os/api.ts';
import type { Spec } from '../phone-os/map-view.ts';
import { ART_H, ART_W, frame, WIDTH, Kept, MAP_H, mapView, point, type Card } from './attach-model.ts';
import type { Msg } from './shared.ts';

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
export type PhotoCard = Extract<Card, { kind: 'photo' }>;

interface Shot {
  img: HTMLImageElement;
  state: 'loading' | 'ready' | 'gone';
  then?: () => void;
}

interface Bank {
  art: Kept<HTMLCanvasElement | null>;
  maps: Kept<HTMLElement>;
  shots: Kept<Shot>;
  frames: Kept<{ w: number; h: number }>;
  loaded: boolean;
  watching: Map<string, () => void>;
}

const banks = new WeakMap<object, Bank>();
const LIMIT = 48;

function bank(x: Msg): Bank {
  let b = banks.get(x.store);
  if (b) return b;
  const made: Bank = (b = {
    art: new Kept(LIMIT), maps: new Kept(LIMIT), shots: new Kept(LIMIT), frames: new Kept(400),
    loaded: false, watching: new Map(),
  });
  banks.set(x.store, made);
  const lib = x.os.phone.photos;
  Promise.resolve(lib?.ready).catch(() => {}).then(() => { made.loaded = true; });
  try { lib?.onChange?.(() => { for (const f of [...made.watching.values()]) f(); }); } catch {   }
  return made;
}

export function watch(x: Msg, key: string, f: (() => void) | null) {
  const w = bank(x).watching;
  w.delete(key);
  if (f) w.set(key, f);
  if (w.size > LIMIT) w.delete(w.keys().next().value!);
}

export function photoOf(lib: Photos | undefined, id: string): Photo | undefined {
  try { return id ? lib?.get(id) : undefined; } catch { return undefined; }
}

export function artOf(x: Msg, name: string): Draw | undefined {
  const f = name ? x.store.arts?.get?.(name) : undefined;
  return typeof f === 'function' ? f : undefined;
}

export function copyCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height; c.className = src.className;
  if (src.width && src.height) c.getContext('2d')?.drawImage(src, 0, 0);
  return c;
}

function lend<E extends HTMLElement>(e: E): E {
  if (e.isConnected && e.parentNode) {
    const twin = e instanceof HTMLCanvasElement ? copyCanvas(e) : (e.cloneNode(true) as HTMLElement);
    if (!(e instanceof HTMLCanvasElement)) {
      const from = e.querySelectorAll('canvas');
      twin.querySelectorAll('canvas').forEach((c, i) => c.replaceWith(copyCanvas(from[i])));
    }
    e.parentNode.replaceChild(twin, e);
  }
  return e;
}

export function paint(draw: Draw, scale = 1): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = ART_W * scale; c.height = ART_H * scale;
  const g = c.getContext('2d');
  if (!g) return null;
  try {
    g.save();
    if (scale !== 1) {
      const set = g.setTransform.bind(g) as (...n: number[]) => void;
      set(scale, 0, 0, scale, 0, 0);
      g.setTransform = ((a?: number | DOMMatrix2DInit, b: number = 0, c2: number = 0, d: number = 1, e: number = 0, f: number = 0) => {
        const m: number[] = typeof a === 'number' ? [a, b, c2, d, e, f] : [a?.a ?? 1, a?.b ?? 0, a?.c ?? 0, a?.d ?? 1, a?.e ?? 0, a?.f ?? 0];
        set(...m.map((n) => n * scale));
      }) as typeof g.setTransform;
      g.resetTransform = () => set(scale, 0, 0, scale, 0, 0);
    }
    draw(g, ART_W, ART_H);
    g.restore();
  } catch (e) { console.warn('[phone] art', e); return null; }
  return c;
}

export function artFor(x: Msg, key: string, name: string): HTMLCanvasElement | null {
  const draw = artOf(x, name);
  if (!draw) return null;
  const c = bank(x).art.get(key, () => paint(draw), draw);
  return c && lend(c);
}

export function mapFor(x: Msg, key: string, at: XZ): HTMLElement {
  const { phone, ui } = x.os;
  return lend(bank(x).maps.get(key, () => {
    let me: XZ | null = null;
    try { me = point(phone.me()); } catch {   }
    const v = mapView(at, me);
    const spec: Spec = { center: v.center, span: v.span, height: MAP_H, me: v.me, places: 'none', padding: { top: 16 }, pins: [{ at, color: 'red', shape: 'balloon', size: 11 }] };
    return ui.map(spec);
  }));
}

export function frameFor(x: Msg, key: string, c: PhotoCard, gone = false) {
  return bank(x).frames.get(key, () => {
    if (gone) return { w: WIDTH, h: 124 };
    const p = photoOf(x.os.phone.photos, c.photo);
    return p ? frame(p.w, p.h) : frame();
  });
}

export function urlOf(lib: Photos | undefined, id: string, size: 'thumb' | 'full'): Promise<string> {
  return Promise.resolve().then(() => lib?.url(id, size)).then((u) => (typeof u === 'string' ? u : ''), () => '');
}

export function shotFor(x: Msg, key: string, id: string): Shot | null {
  const b = bank(x), lib = x.os.phone.photos;
  if (!id || !lib) return null;
  const there = !!photoOf(lib, id);
  if (!there && b.loaded) { b.shots.forget(key); return null; }
  const had = b.shots.peek(key);
  if (had?.state === 'gone' && there) b.shots.forget(key);
  const s = b.shots.get(key, () => {
    const img = document.createElement('img');
    img.alt = ''; img.draggable = false; img.decoding = 'async';
    const s: Shot = { img, state: 'loading' };
    const settle = (st: Shot['state']) => { s.state = st; s.then?.(); };
    img.onload = () => settle('ready');
    img.onerror = () => {
      img.onerror = () => settle('gone');
      const was = img.src;
      void urlOf(lib, id, 'full').then((u) => { if (u && u !== was) img.src = u; else settle('gone'); });
    };
    void urlOf(lib, id, 'full').then((u) => u || urlOf(lib, id, 'thumb')).then((u) => { if (u) img.src = u; else settle('gone'); });
    return s;
  });
  if (s.state === 'gone') return null;
  lend(s.img);
  return s;
}

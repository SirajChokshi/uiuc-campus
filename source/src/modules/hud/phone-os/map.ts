import type { XZ } from '../../../core/data.ts';
import type { App } from '../app.ts';
import type { MapSpec } from './api.ts';
import { base, liveMap, solveRoute } from './livemap.ts';
import { headingOf, lookOf, MapRenderer, watchLook, type Scene } from './map-render.ts';
import { rest } from './map-rest.ts';
import { PALETTES } from './map-style.ts';
import { contentKey, frameView } from './map-view.ts';

const stock = base.draw;

const kept = new Map<string, HTMLCanvasElement>();
const widths = new Map<number, number>();
rest.hold(() => { for (const o of kept.values()) o.width = o.height = 0; kept.clear(); });
function keep(key: string, c: HTMLCanvasElement) {
  const copy = document.createElement('canvas');
  copy.width = c.width; copy.height = c.height;
  copy.getContext('2d', { alpha: false })?.drawImage(c, 0, 0);
  kept.set(key, copy);
  for (const [k, o] of kept) { if (kept.size <= 6) break; kept.delete(k); o.width = o.height = 0; }
}

const wakers = new WeakMap<Element, () => void>();
let sizes: ResizeObserver | undefined;
function wake(el: Element, f: () => void) {
  if (typeof ResizeObserver === 'undefined') return;
  sizes ??= new ResizeObserver((list) => { for (const e of list) if (e.contentRect.width) wakers.get(e.target)?.(); });
  wakers.set(el, f);
  sizes.observe(el);
}

export function stillMap(app: App, o: MapSpec): HTMLElement {
  if (o.height === 'fill' || o.follow) return liveMap(app, o).el;
  const box = document.createElement('div'), R = new MapRenderer(app, box), c = R.canvas;
  box.className = 'ph-map';
  const tall = o.height ?? 180;
  box.style.height = `${tall}px`;
  box.append(c);
  const me = app.me(), heading = headingOf(app);
  const path: readonly XZ[] = o.path?.length ? o.path : o.route ? solveRoute(app, o.route) : [];
  const sig = `${contentKey(o, path)}|${o.center ?? ''}|${o.span ?? ''}|${(o.me ?? true) ? `${Math.round(me[0])},${Math.round(me[1])},${Math.round((heading ?? 0) * 10)}` : ''}`;
  let shown = '', tries = 0, queued = false;

  const finish = (key: string) => { shown = key; box.dataset.ready = '1'; };
  const reuse = (key: string) => {
    const k = kept.get(key);
    if (!k || base.draw !== stock) return false;
    kept.delete(key); kept.set(key, k);
    c.width = k.width; c.height = k.height;
    c.getContext('2d')!.drawImage(k, 0, 0);
    finish(key);
    return true;
  };
  const guess = lookOf(box, app);
  box.style.background = PALETTES[guess].ground.land;
  const known = widths.get(tall);
  if (known) reuse(`${guess}|${known}x${tall}|${sig}`);

  const draw = () => {
    queued = false;
    if (!box.isConnected) { if (!sizes && tries++ < 20) later(); return; }
    if (!box.clientWidth && sizes) return;
    watchLook(box, later);
    const w = box.clientWidth || 320, h = box.clientHeight || tall, look = lookOf(box, app), key = `${look}|${w}x${h}|${sig}`;
    if (h === tall) widths.set(tall, w);
    box.style.background = PALETTES[look].ground.land;
    if (key === shown || reuse(key)) return;
    R.custom = base.draw === stock ? undefined : (g, cx, cz, rx, rz, k) => base.draw(app, g, cx, cz, rx, rz, k, box);
    const s: Scene = { spec: o, path, me, heading, look, w, h };
    if (R.draw(s, frameView(o, path, me, w, h))) { finish(key); if (!R.custom) keep(key, c); }
    else { shown = ''; delete box.dataset.ready; if (!R.custom || tries++ < 60) later(); }
  };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  wake(box, later);
  later();
  return box;
}

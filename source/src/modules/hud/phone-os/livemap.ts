import type { XZ } from '../../../core/data.ts';
import type { App } from '../app.ts';
import type { LiveMap, MapSpec } from './api.ts';
import { headingOf, lookOf, MapRenderer, watchLook, type Hit } from './map-render.ts';
import { PALETTES, tint, type Look } from './map-style.ts';
import { between, contentKey, ease, fitView, frameView, glideTime, sameView, settle, shiftPx, type Spec, type View } from './map-view.ts';
import { motion } from './motion.ts';

export { fitView, type View } from './map-view.ts';
export const mapColor = (c: string | undefined, d = '#0a84ff') => tint(c, d, 'dark');

const stock = (app: App, g: CanvasRenderingContext2D, cx: number, cz: number, rx: number, rz: number, k: number, _el: HTMLElement): boolean => app.atlas ? app.atlas.draw(g, cx, cz, rx, rz, k, 4) !== false : true;
export const base = { draw: stock };

export function solveRoute(app: App, r: NonNullable<MapSpec['route']>): readonly XZ[] {
  let path: readonly XZ[] = [];
  try { path = app.ctx.services.world?.route(r.from, r.to, r.mode ?? 'drive') ?? []; } catch { path = []; }
  return path.length < 2 ? [r.from, r.to] : path;
}

export interface PhoneMap extends LiveMap {
  readonly aim: View;
  readonly width: number;
  readonly height: number;
  jump(o: Partial<Spec>): void;
  change(o: Partial<Spec>): void;
  hit(x: number, y: number): Hit | undefined;
  readonly frames: number;
}

const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function liveMap(app: App, spec: MapSpec): LiveMap { return make(app, spec, false); }
export function phoneMap(app: App, spec: Spec): PhoneMap { return make(app, spec, true); }

function make(app: App, spec: Spec, own: boolean): PhoneMap {
  const frame = own ? frameView : fitView;
  let o: Spec = { ...spec };
  const el = document.createElement('div'), overlay = document.createElement('div'), R = new MapRenderer(app, el);
  el.className = 'ph-map ph-livemap';
  overlay.className = 'ph-map-over';
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  el.append(R.canvas, overlay);
  const size = () => {
    if (o.height === 'fill') Object.assign(el.style, { position: 'absolute', inset: '0', height: 'auto', margin: '0', borderRadius: '0' });
    else Object.assign(el.style, { position: '', inset: '', height: `${o.height ?? 180}px`, margin: '', borderRadius: '' });
  };
  size();
  el.style.background = PALETTES[lookOf(el, app)].ground.land;

  let path: readonly XZ[] = [], routeKey = '', w = 338, h = typeof o.height === 'number' ? o.height : 600;
  let queued = false, seen = false, born = 0, dirty = true, frames = 0, key = '', lastAsk = -1e9, look: Look | '' = '';
  let v: View = frame(o, [], app.me(), w, h), aim: View = v;
  let glide: { from: View; t0: number; ms: number; fn: (t: number) => number } | null = null;
  let me: XZ = app.me(), heading = headingOf(app);
  const subs = new Set<() => void>();
  const tell = () => { for (const f of subs) f(); };

  const solve = () => {
    if (o.path?.length) { path = o.path; routeKey = ''; return; }
    if (!o.route) { path = []; routeKey = ''; return; }
    const { from, to, mode = 'drive' } = o.route, k = `${from.map(Math.round)}|${to.map(Math.round)}|${mode}`;
    if (k === routeKey) return;
    routeKey = k;
    path = solveRoute(app, o.route);
  };

  const measure = () => {
    if (!el.clientWidth) return false;
    const nw = el.clientWidth, nh = el.clientHeight || h;
    if (nw === w && nh === h) return false;
    w = nw; h = nh;
    return true;
  };

  const go = (n: View, how: 'glide' | 'snap' | 'track') => {
    if (sameView(n, aim)) return;
    aim = n;
    let ms = how === 'snap' || !seen || motion.still || !el.isConnected ? 0 : glideTime(v, n);
    if (ms && how === 'track') ms = shiftPx(v, n) < 1.5 ? 0 : 220;
    if (!ms) { glide = null; v = n; dirty = true; tell(); return; }
    glide = { from: v, t0: performance.now(), ms, fn: glide || how === 'track' ? settle : ease };
    dirty = true;
  };

  const seenBy = () => (subs.size ? v : aim);
  const project = (p: XZ): [number, number] => { const q = seenBy(); return [q.ox + (p[0] - q.cx) * q.k, q.oy + (p[1] - q.cz) * q.k]; };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };

  const stirred = () => {
    if (!(o.me ?? true) && !o.follow) return false;
    const p = app.me(), y = headingOf(app);
    return Math.hypot(p[0] - me[0], p[1] - me[1]) * v.k > 0.75 || (y !== undefined && heading !== undefined && turn(y, heading) > 0.05);
  };

  function draw() {
    queued = false;
    if (!el.isConnected) { if (!seen && born++ < 60) later(); return; }
    if (!el.clientWidth && seen) { dirty = true; return; }
    const resized = measure();
    if (!seen || resized) {
      const first = !seen;
      seen = true; dirty = true;
      me = app.me(); heading = headingOf(app);
      const n = frame(o, path, me, w, h);
      glide = null; aim = v = n;
      if (first) watchLook(el, () => { dirty = true; later(); });
      tell();
    }
    const l = lookOf(el, app);
    if (l !== look) { look = l; el.style.background = PALETTES[l].ground.land; dirty = true; }
    if (glide) {
      const t = Math.min(1, (performance.now() - glide.t0) / glide.ms);
      v = between(glide.from, aim, glide.fn(t), Math.max(w, h));
      if (t >= 1) { v = aim; glide = null; }
      dirty = true;
      tell();
    }
    if (!dirty) return;
    dirty = false;
    R.custom = base.draw === stock ? undefined : (g, cx, cz, rx, rz, k) => base.draw(app, g, cx, cz, rx, rz, k, el);
    frames++;
    const done = R.draw({ spec: o, path, me, heading, look: l, w, h }, v, { aim: glide ? aim : undefined, fade: !motion.still });
    if (!done) dirty = true;
    if (dirty || glide) later();
  }

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (el.isConnected) { later(); watch(); } }).observe(el);

  let timer = 0, away = 0;
  const step = () => {
    timer = 0;
    if (!el.isConnected) { if (++away > 40) return; timer = window.setTimeout(step, 500); return; }
    away = 0;
    let next = 250;
    if (!document.hidden && el.getClientRects().length && (o.follow || (o.me ?? true))) {
      if (stirred()) {
        me = app.me(); heading = headingOf(app); dirty = true;
        if (o.follow || (subs.size && !o.center && !o.span && adrift())) go(frame(o, path, me, w, h), o.follow ? 'track' : 'glide');
        later();
        next = 100;
      }
    }
    timer = window.setTimeout(step, next);
  };
  const adrift = () => {
    const [x, y] = project(me), p = o.padding ?? {};
    return x < (p.left ?? 0) + 16 || x > w - (p.right ?? 0) - 16 || y < (p.top ?? 0) + 16 || y > h - (p.bottom ?? 0) - 16;
  };
  const watch = () => { if (!timer && (o.follow || (o.me ?? true))) { away = 0; timer = window.setTimeout(step, 250); } };

  const apply = (n: Partial<Spec>, snap: boolean) => {
    const was = o.height;
    o = { ...o, ...n };
    if (o.height !== was) { size(); dirty = true; }
    solve();
    const resized = measure();
    const moved = stirred();
    if (moved || !seen) { me = app.me(); heading = headingOf(app); }
    const k = contentKey(o, path);
    if (k !== key || moved || resized) { key = k; dirty = true; }
    const now = performance.now(), quick = now - lastAsk < 150;
    const next = frame(o, path, me, w, h);
    if (!sameView(next, aim)) {
      lastAsk = now;
      go(next, snap || resized || !seen ? 'snap' : quick && shiftPx(aim, next) < 60 && Math.abs(Math.log2(next.k / aim.k)) < 0.3 ? 'snap' : 'glide');
    } else if (snap && glide) { glide = null; v = aim; dirty = true; tell(); }
    watch();
    if (dirty || glide) later();
  };

  solve(); key = contentKey(o, path); aim = v = frame(o, path, me, w, h); watch(); later();
  return {
    el, overlay, project,
    unproject: (x, y) => { const q = seenBy(); return [q.cx + (x - q.ox) / q.k, q.cz + (y - q.oy) / q.k]; },
    update: (n) => apply(n, false),
    change: (n) => apply(n, false),
    jump: (n) => apply(n, true),
    onView(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
    hit: (x, y) => R.hit(x, y),
    get aim() { return aim; },
    get width() { return w; },
    get height() { return h; },
    get frames() { return frames; },
  };
}

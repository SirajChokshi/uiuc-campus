import { SCREEN } from './shell-logic.ts';
import { clamp01, glide, mix, sample, span, spring, type Curve, type Spring } from './shell-spring.ts';

export const motion = { still: false };
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

const RAISE: Spring = { response: 0.34, damping: 0.8 };
const OPEN: Spring = { response: 0.34, damping: 0.86 };
const SHUT: Spring = { response: 0.32, damping: 0.92 };
const SLIDE: Spring = { response: 0.34, damping: 1 };
const SHEET: Spring = { response: 0.36, damping: 0.9 };
const SOFT: Spring = { response: 0.26, damping: 1 };

const can = (el: Element | null | undefined): el is Element => !motion.still && !!el && typeof el.animate === 'function';
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const px = (v: number) => `${Math.round(v * 100) / 100}px`;
const num = (v: number) => Math.round(v * 10000) / 10000;

function after(a: Animation, ms: number, f: () => void) {
  let ran = false, timer: ReturnType<typeof setTimeout> | undefined;
  const go = () => { if (ran) return; ran = true; clearTimeout(timer); f(); };
  const guard = () => { timer = setTimeout(() => { if (a.playState === 'paused') guard(); else go(); }, ms + 400); };
  a.onfinish = go; a.oncancel = go;
  guard();
  return () => { ran = true; clearTimeout(timer); a.onfinish = a.oncancel = null; };
}

export function anim(el: Element, frames: Keyframe[], ms: number, easing = EASE, done?: () => void) {
  if (!can(el)) { done?.(); return; }
  let a: Animation;
  try { a = el.animate(frames, { duration: ms, easing }); } catch { done?.(); return; }
  if (done) after(a, ms, done);
}


interface Track { el: Element; at(v: number): Keyframe }
interface Run {
  curve: Curve;
  now(): [number, number];
  end(): void;
  cut(): [number, number];
}

function play(curve: Curve, tracks: Track[], o: { clean?(): void; done?(): void } = {}): Run {
  const n = curve.at.length - 1, t0 = clock();
  const anims = tracks.map((t) => t.el.animate(curve.at.map((v, i) => ({ ...t.at(v), offset: i / n })), { duration: curve.ms, easing: 'linear', fill: 'both' }));
  let over = false, last = 0;
  const stop = () => { over = true; hush(); for (const a of anims) a.cancel(); o.clean?.(); };
  const run: Run = {
    curve,
    now() {
      const a = anims[0], wall = clock() - t0;
      const t = a.playState === 'running' || a.playState === 'paused' ? Number(a.currentTime ?? 0) : Math.max(last, wall);
      last = t;
      return sample(curve, Math.min(t, curve.ms - 0.01));
    },
    end() { if (over) return; stop(); o.done?.(); },
    cut() { const v = run.now(); if (!over) stop(); return v; },
  };
  const hush = after(anims[0], curve.ms, () => run.end());
  return run;
}

const runs = new WeakMap<Element, Run>();
function turn(el: Element, rest: number, make: (from: number, v: number) => Curve, tracks: Track[], o: { clean?(): void; done?(): void } = {}) {
  const [from, v] = runs.get(el)?.cut() ?? [rest, 0];
  const r = play(make(from, v), tracks, { clean: () => { runs.delete(el); o.clean?.(); }, done: o.done });
  runs.set(el, r);
  return r;
}
export function settle(el: Element | null | undefined) { if (el) runs.get(el)?.end(); }
export const moving = (el: Element) => runs.has(el);


function held(v: number): Keyframe {
  const d = 1 - v;
  const y = d < 0 ? d * 60 : d * 104;
  return { transform: `translate(${num(d * 8)}%, ${num(y)}%) rotate(${num(d * 11)}deg) scale(${num(1 - d * 0.06)})` };
}

export const rise = (el: Element) => {
  if (!can(el)) { runs.get(el)?.cut(); return; }
  turn(el, 0, (f, v) => spring(RAISE, f, 1, Math.max(v, f === 0 ? 5 : 0), 0.002, 0.9), [{ el, at: held }]);
};
export const sink = (el: Element, done: () => void) => {
  if (!can(el)) { runs.get(el)?.cut(); done(); return; }
  turn(el, 1, (f, v) => {
    const ms = 150 + 130 * clamp01(f), lead = clamp01(-v / 6);
    return glide(f, 0, ms, (k) => mix(k * k * (1.6 - 0.6 * k), k, lead * 0.6));
  }, [{ el, at: held }], { done });
};

export function hintsIn(el: Element) {
  anim(el, [{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 0, transform: 'translateX(14px)', offset: 0.3 }, { opacity: 1, transform: 'none' }], 380, 'ease-out');
}


function extra(cls: string) {
  const e = document.createElement('div');
  e.className = cls; e.setAttribute('aria-hidden', 'true');
  return e;
}

interface Nav { top: HTMLElement; under: HTMLElement; run: Run }
const navs = new WeakMap<Element, Nav>();

function navigate(top: HTMLElement, under: HTMLElement, to: 0 | 1, done: () => void) {
  const box = top.parentElement;
  if (!can(top) || !box) { done(); return; }
  let from = 1 - to, v = 0;
  const was = navs.get(box);
  if (was) {
    if (was.top === top && was.under === under) [from, v] = was.run.cut();
    else was.run.end();
  }
  const dim = extra('ph-shell-dim');
  top.before(dim);
  top.classList.add('ph-shell-over');
  const dark = box.closest<HTMLElement>('[data-look]')?.dataset.look === 'dark';
  const depth = dark ? 0.4 : 0.12;
  const run = play(spring(SLIDE, from, to, v * 0.5, 0.003, 0.7), [
    { el: top, at: (p) => ({ transform: `translateX(${num((1 - p) * 100)}%)` }) },
    { el: under, at: (p) => ({ transform: `translateX(${num(-30 * p)}%)` }) },
    { el: dim, at: (p) => ({ opacity: num(depth * clamp01(p)) }) },
  ], {
    clean: () => { navs.delete(box); dim.remove(); top.classList.remove('ph-shell-over'); },
    done,
  });
  navs.set(box, { top, under, run });
}

export function pushIn(next: HTMLElement, prev: HTMLElement) {
  navigate(next, prev, 1, () => { prev.hidden = true; });
}
export function popOut(gone: HTMLElement, prev: HTMLElement) {
  const box = gone.parentElement, was = box && navs.get(box);
  if (was && was.top === gone && was.under !== prev && !was.under.isConnected) was.under = prev;
  navigate(gone, prev, 0, () => gone.remove());
  prev.hidden = false;
}


interface Rect { x: number; y: number; w: number; h: number }
interface Stage { home: HTMLElement; wall?: HTMLElement; dim: HTMLElement }
const stages = new WeakMap<Element, Stage>();
let source: HTMLElement | null = null;

export function stage(layer: HTMLElement, home: HTMLElement, wall?: HTMLElement) {
  stages.set(layer, { home, wall, dim: extra('ph-shell-dim') });
}
export function zoomFrom(el: HTMLElement | null | undefined) { source = el ?? null; }

function stageOf(layer: HTMLElement): Stage | undefined {
  let s = stages.get(layer);
  if (!s) {
    const home = layer.parentElement?.querySelector<HTMLElement>(':scope > .ph-home');
    if (home) { stage(layer, home, layer.parentElement!.querySelector<HTMLElement>(':scope > .ph-wall') ?? undefined); s = stages.get(layer); }
  }
  return s;
}

const RECEDE = 0.1;
function recede(layer: HTMLElement, s: Stage, to: 0 | 1, how: Spring) {
  const [from, v] = runs.get(s.home)?.cut() ?? [1 - to, 0];
  layer.prepend(s.dim);
  const tracks: Track[] = [
    { el: s.home, at: (p) => ({ transform: `scale(${num(1 - RECEDE * p)})` }) },
    { el: s.dim, at: (p) => ({ opacity: num(0.32 * clamp01(p)) }) },
  ];
  if (s.wall) tracks.push({ el: s.wall, at: (p) => ({ transform: `scale(${num(1 + 0.06 * p)})` }) });
  const r = play(spring(how, from, to, v, 0.004, 0.8), tracks, { clean: () => { runs.delete(s.home); s.dim.remove(); } });
  runs.set(s.home, r);
}

function local(layer: HTMLElement, r: DOMRect, src: HTMLElement | null, s?: Stage): Rect | null {
  const b = layer.getBoundingClientRect(), W = layer.offsetWidth, H = layer.offsetHeight;
  if (!b.width || !W || !r.width || !r.height) return null;
  const k = b.width / W;
  let x = (r.left - b.left) / k, y = (r.top - b.top) / k, w = r.width / k, h = r.height / k;
  const back = s && runs.get(s.home);
  if (back && (!src || s!.home.contains(src))) {
    const z = 1 - RECEDE * back.now()[0];
    x = W / 2 + (x - W / 2) / z; y = H / 2 + (y - H / 2) / z; w /= z; h /= z;
  }
  if (x + w < 0 || y + h < 0 || x > W || y > H) return null;
  return { x, y, w, h };
}

interface Zoom { run: Run; rect: Rect | null }
const zooms = new WeakMap<Element, Zoom>();
const leaving = new WeakMap<Element, Set<Run>>();

function fillOf(el: HTMLElement) {
  if (typeof getComputedStyle !== 'function') return '';
  const cs = getComputedStyle(el), bg = cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor;
  return !bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent' ? '' : bg;
}

function cover(src: HTMLElement | null, W: number, H: number, r: Rect) {
  const bg = src && fillOf(src);
  if (!src || !bg) return null;
  const cs = getComputedStyle(src), c = extra('ph-shell-cover');
  const z = Math.max(r.w / W, r.h / H);
  Object.assign(c.style, { background: bg, color: cs.color });
  const art = src.cloneNode(true) as HTMLElement, w = src.offsetWidth || r.w, h = src.offsetHeight || r.h;
  for (const a of ['id', 'data-tap', 'data-key', 'role']) art.removeAttribute(a);
  art.classList.remove('ph-focus', 'ph-shell-hid');
  Object.assign(art.style, { position: 'absolute', left: px((W - w) / 2), top: px((H - h) / 2), width: px(w), height: px(h), margin: '0', boxShadow: 'none', borderRadius: '0', transform: `scale(${num(r.w / w / z)})`, fontSize: cs.fontSize });
  c.append(art);
  return c;
}

function zoom(el: HTMLElement, client: DOMRect | null, to: 0 | 1, done?: () => void) {
  let src = source; source = null;
  const layer = el.parentElement;
  if (!can(el) || !layer) { zooms.get(el)?.run.cut(); done?.(); return; }
  const s = stageOf(layer);
  let from = 1 - to, v = 0, rect: Rect | null = null;
  const was = zooms.get(el);
  if (was) { rect = was.rect; [from, v] = was.run.cut(); }
  const others = leaving.get(layer) ?? new Set<Run>();
  leaving.set(layer, others);
  for (const o of [...others]) o.end();
  const inner = src && !src.classList.contains('ph-appicon') ? src.querySelector<HTMLElement>('.ph-appicon') : null;
  if (inner && client && !fillOf(src!)) { src = inner; client = inner.getBoundingClientRect(); }
  if (!was && client) rect = local(layer, client, src, s);
  const how = to ? OPEN : SHUT;
  const tracks: Track[] = [];
  let lid: HTMLElement | null = null, hid: HTMLElement | null = null;

  if (rect) {
    const W = layer.offsetWidth, H = layer.offsetHeight, r = rect;
    const r0 = Math.min(r.w, r.h) * (r.w > 100 ? 0.16 : 0.24);
    const cx = r.x + r.w / 2 - W / 2, cy = r.y + r.h / 2 - H / 2;
    lid = cover(src, W, H, r);
    if (lid) { el.append(lid); hid = src; hid!.classList.add('ph-shell-hid'); }
    const veiled = !!lid;
    tracks.push({ el, at: (p) => {
      const w = Math.max(1, mix(r.w, W, p)), h = Math.max(1, mix(r.h, H, p)), z = Math.max(w / W, h / H);
      const ix = Math.max(0, (W - w / z) / 2), iy = Math.max(0, (H - h / z) / 2), rad = mix(r0, SCREEN.r, clamp01(p)) / z;
      return {
        transform: `translate(${px(cx * (1 - p))}, ${px(cy * (1 - p))}) scale(${num(z)})`,
        clipPath: `inset(${px(iy)} ${px(ix)} round ${px(rad)})`,
        opacity: veiled ? 1 : num(span(p, 0, 0.3)),
      };
    } });
    if (lid) {
      tracks.push({ el: lid, at: (p) => ({ opacity: num(1 - span(p, 0.02, to ? 0.32 : 0.42)) }) });
      tracks.push({ el: lid.firstElementChild!, at: (p) => ({ opacity: num(1 - span(p, 0, to ? 0.16 : 0.24)) }) });
    }
  } else {
    tracks.push({ el, at: (p) => ({ opacity: num(clamp01(p * 1.3)), transform: `scale(${num(mix(0.9, 1, p))})`, clipPath: `inset(0px round ${SCREEN.r}px)` }) });
  }
  const curve = rect ? spring(how, from, to, v * 0.5, 0.004, 0.8) : spring(SOFT, from, to, 0, 0.01, 0.4);
  const run = play(curve, tracks, {
    clean: () => { zooms.delete(el); others.delete(run); lid?.remove(); hid?.classList.remove('ph-shell-hid'); },
    done,
  });
  zooms.set(el, { run, rect });
  if (!to) others.add(run);
  if (s) recede(layer, s, to, rect ? how : SOFT);
}

export function zoomIn(el: HTMLElement, from: DOMRect | null) { zoom(el, from, 1); }
export function zoomOut(el: HTMLElement, to: DOMRect | null, done: () => void) { zoom(el, to, 0, done); }
export function unzoom(el: Element) { zooms.get(el)?.run.end(); }

export function unlock(lock: HTMLElement, home: HTMLElement, done: () => void) {
  if (!can(lock)) { done(); return; }
  const curve = spring({ response: 0.36, damping: 1 }, 0, 1, 2, 0.004, 0.7);
  runs.get(lock)?.end(); runs.get(home)?.end();
  lock.style.pointerEvents = 'none';
  runs.set(lock, play(curve, [{ el: lock, at: (p) => ({ transform: `translateY(${num(-p * 100)}%)`, opacity: num(1 - span(p, 0.35, 0.95)) }) }],
    { clean: () => { runs.delete(lock); lock.style.pointerEvents = ''; }, done }));
  const h = play(curve, [{ el: home, at: (p) => ({ transform: `scale(${num(mix(1.12, 1, p))})`, opacity: num(span(p, 0.05, 0.7)) }) }], { clean: () => runs.delete(home) });
  runs.set(home, { ...h, now: () => [0, 0], cut: () => { h.cut(); return [0, 0]; } });
}


const tints = new WeakMap<Element, number[] | null>();

function tintOf(veil: HTMLElement) {
  let t = tints.get(veil);
  if (t === undefined) {
    const m = typeof getComputedStyle === 'function' ? /^rgba?\(([^)]+)\)/.exec(getComputedStyle(veil).backgroundColor)?.[1].split(/[,\s/]+/).map(Number) : undefined;
    t = m && m.length >= 3 && (m[3] ?? 1) > 0 ? [m[0], m[1], m[2], m[3] ?? 1] : null;
    tints.set(veil, t);
  }
  return t;
}

function lift(el: Element, to: 0 | 1, done?: () => void) {
  if (!can(el)) { runs.get(el)?.cut(); done?.(); return; }
  const p = el.parentElement, veil = p?.classList.contains('ph-veil') ? p : null;
  const tracks: Track[] = [{ el, at: (v) => ({ transform: `translateY(${num(Math.max(0, 1 - v) * 104)}%)` }) }];
  const c = veil && (to || tints.has(veil)) ? tintOf(veil) : null;
  if (veil && c) tracks.push({ el: veil, at: (v) => ({ backgroundColor: `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${num(c[3] * clamp01(v))})` }) });
  turn(el, 1 - to, (f, v) => to
    ? spring(SHEET, f, 1, Math.max(0, v), 0.004, 0.7)
    : glide(f, 0, 130 + 130 * clamp01(f), (k) => k * k * (3 - 2 * k) * 0.5 + (1 - (1 - k) ** 2) * 0.5),
  tracks, { done });
}

export const sheetIn = (el: Element) => { lift(el, 1); };
export const sheetOut = (el: Element, done: () => void) => { lift(el, 0, done); };

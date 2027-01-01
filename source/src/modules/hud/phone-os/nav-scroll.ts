import { motion } from './motion.ts';
import { glide, type Axis } from './nav-spatial.ts';

type Way = 'y' | 'x';
interface Glide { el: HTMLElement; way: Way; at: number; to: number; put: number }

const glides = new Map<HTMLElement, Partial<Record<Way, Glide>>>();
let raf = 0, last = 0;

const read = (el: HTMLElement, w: Way) => (w === 'y' ? el.scrollTop : el.scrollLeft);
const write = (el: HTMLElement, w: Way, v: number) => { if (w === 'y') el.scrollTop = v; else el.scrollLeft = v; };
const limit = (el: HTMLElement, w: Way) => Math.max(0, w === 'y' ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth);

function tick(now: number) {
  raf = 0;
  const dt = Math.max(0.001, (now - last) / 1000);
  last = now;
  for (const [el, g] of glides) {
    for (const w of ['y', 'x'] as const) {
      const s = g[w];
      if (!s) continue;
      if (!el.isConnected || Math.abs(read(el, w) - s.put) > 2) { delete g[w]; continue; }
      s.to = Math.min(s.to, limit(el, w));
      s.at = glide(s.at, s.to, dt);
      write(el, w, s.at);
      s.put = read(el, w);
      if (s.at === s.to) delete g[w];
    }
    if (!g.x && !g.y) glides.delete(el);
  }
  if (glides.size) raf = requestAnimationFrame(tick);
}

export const aim = (el: HTMLElement, w: Way = 'y') => glides.get(el)?.[w]?.to ?? read(el, w);

export function scrollTo(el: HTMLElement, to: number, w: Way = 'y', smooth = true) {
  to = Math.round(Math.min(limit(el, w), Math.max(0, to)));
  const g = glides.get(el) ?? {};
  if (!smooth || motion.still || typeof requestAnimationFrame !== 'function') { halt(el, w); write(el, w, to); return; }
  const cur = g[w];
  if (cur) { cur.to = to; return; }
  let at = read(el, w);
  if (Math.abs(at - to) < 1) return;
  at += Math.sign(to - at) * Math.min(2, Math.abs(to - at));
  write(el, w, at);
  g[w] = { el, way: w, at, to, put: read(el, w) };
  glides.set(el, g);
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

export function halt(el: HTMLElement, w?: Way) {
  const g = glides.get(el);
  if (!g) return;
  if (w) delete g[w]; else { delete g.x; delete g.y; }
  if (!g.x && !g.y) glides.delete(el);
}

export function land(root: HTMLElement) {
  for (const [el, g] of [...glides]) if (root.contains(el)) {
    for (const w of ['y', 'x'] as const) { const s = g[w]; if (s) write(el, w, s.to); }
    glides.delete(el);
  }
}

export const bars = new WeakMap<HTMLElement, { top: number; end: number }>();
export const insetTop = (el: HTMLElement) => (bars.get(el)?.top ?? 0) + (Number(el.dataset.inset) || 0);
export const insetEnd = (el: HTMLElement) => bars.get(el)?.end ?? 0;

export function scaleOf(el: HTMLElement, r = el.getBoundingClientRect()) {
  const k = el.offsetWidth ? r.width / el.offsetWidth : 1;
  return k > 0.05 && Number.isFinite(k) ? k : 1;
}

export function axis(el: HTMLElement, w: Way = 'y'): Axis {
  if (w === 'x') return { at: aim(el, 'x'), size: el.clientWidth, max: limit(el, 'x') };
  return { at: aim(el), size: el.clientHeight, max: limit(el, 'y'), inset0: insetTop(el), inset1: insetEnd(el) };
}

const scrolls = (o: string) => o === 'auto' || o === 'scroll' || o === 'overlay';

export function ways(el: HTMLElement): { x: boolean; y: boolean } {
  const marked = el.hasAttribute('data-scroll');
  const y = el.scrollHeight - el.clientHeight > 1, x = el.scrollWidth - el.clientWidth > 1;
  if (!y && !x) return { x: false, y: false };
  const cs = getComputedStyle(el);
  return {
    y: y && (scrolls(cs.overflowY) || (marked && cs.overflowY !== 'visible' && el.dataset.scroll !== 'x' && !scrolls(cs.overflowX))),
    x: x && (scrolls(cs.overflowX) || el.dataset.scroll === 'x'),
  };
}

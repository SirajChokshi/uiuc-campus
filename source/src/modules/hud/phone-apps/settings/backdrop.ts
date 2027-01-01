import { over, paintAt, parseColor, type RGBA } from './ink.ts';

const CLEAR: RGBA = [0, 0, 0, 0];
const PROPS = ['background-image', 'background-size', 'background-position', 'background-repeat', 'background-origin', 'background-blend-mode'];

interface Raster { data?: Uint8ClampedArray; w: number; h: number; failed?: boolean }
const rasters = new Map<string, Raster>();
let broken = false;

function raster(cs: CSSStyleDeclaration, w: number, h: number, ready: () => void): Raster | undefined {
  if (broken || typeof Image === 'undefined') return undefined;
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  const css = `width:${W}px;height:${H}px;` + PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
  const had = rasters.get(css);
  if (had) return had.data ? had : undefined;
  if (/url\((?!["']?data:)/.test(css)) return undefined;
  const k = Math.min(1, 96 / Math.max(W, H)), r: Raster = { w: Math.max(1, Math.round(W * k)), h: Math.max(1, Math.round(H * k)) };
  if (rasters.size > 48) rasters.delete(rasters.keys().next().value!);
  rasters.set(css, r);
  const esc = css.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = r.w; c.height = r.h;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, r.w, r.h);
      r.data = g.getImageData(0, 0, r.w, r.h).data;
      ready();
    } catch { broken = true; r.failed = true; }
  };
  img.onerror = () => { r.failed = true; };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="${esc}"></div></foreignObject></svg>`)}`;
  return undefined;
}

function average(data: Uint8ClampedArray, w: number, h: number, u: number, v: number, rx: number, ry: number): RGBA {
  const x0 = Math.max(0, Math.floor((u - rx) * w)), x1 = Math.min(w - 1, Math.floor((u + rx) * w));
  const y0 = Math.max(0, Math.floor((v - ry) * h)), y1 = Math.min(h - 1, Math.floor((v + ry) * h));
  let r = 0, g = 0, b = 0, a = 0, n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * w + x) * 4, al = data[i + 3];
    r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al; n++;
  }
  return a > 0 ? [r / a, g / a, b / a, a / n / 255] : CLEAR;
}

let probe: CanvasRenderingContext2D | null | undefined;
const media = new WeakMap<Element, Map<string, { at: number; c: RGBA | null }>>();

function pixels(el: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement, u: number, v: number): RGBA | null {
  const key = `${u.toFixed(2)},${v.toFixed(2)}`, now = performance.now();
  let seen = media.get(el);
  if (!seen || seen.size > 8) media.set(el, (seen = new Map()));
  const had = seen.get(key);
  if (had && now - had.at < 1500) return had.c;
  let c: RGBA | null = null;
  try {
    const w = el instanceof HTMLImageElement ? el.naturalWidth : el instanceof HTMLVideoElement ? el.videoWidth : el.width;
    const h = el instanceof HTMLImageElement ? el.naturalHeight : el instanceof HTMLVideoElement ? el.videoHeight : el.height;
    if (w && h) {
      if (probe === undefined) { const s = document.createElement('canvas'); s.width = s.height = 4; probe = s.getContext('2d', { willReadFrequently: true }); }
      if (probe) {
        const sw = Math.max(1, w * 0.12), sh = Math.max(1, Math.min(h, w * 0.05));
        probe.clearRect(0, 0, 4, 4);
        probe.drawImage(el, Math.max(0, Math.min(w - sw, u * w - sw / 2)), Math.max(0, Math.min(h - sh, v * h - sh / 2)), sw, sh, 0, 0, 4, 4);
        c = average(probe.getImageData(0, 0, 4, 4).data, 4, 4, 0.5, 0.5, 0.5, 0.5);
      }
    }
  } catch { c = null; }
  seen.set(key, { at: now, c });
  return c;
}

export interface Reading { c: RGBA; known: boolean }

export function paintOf(el: Element, cs: CSSStyleDeclaration, box: DOMRect, u: number, v: number, ready: () => void): Reading {
  const base = parseColor(cs.backgroundColor) ?? CLEAR, img = cs.backgroundImage;
  if (!img || img === 'none') return { c: base, known: true };
  const r = raster(cs, box.width, box.height, ready);
  if (r?.data) return { c: over(average(r.data, r.w, r.h, u, v, 0.08, 0.015), base), known: true };
  const sized = cs.backgroundSize.split(',').some((s) => !/^(auto( auto)?|100% 100%|cover)$/.test(s.trim()));
  const est = paintAt(img, base, u, v, box.width, box.height);
  return sized ? { c: est.c, known: false } : est;
}

interface Hit { el: Element; cs: CSSStyleDeclaration; box: DOMRect; alpha: number; pseudo?: boolean }

const zOf = (cs: CSSStyleDeclaration) => (cs.position === 'static' ? 0 : parseInt(cs.zIndex, 10) || 0);

function collect(el: Element, x: number, y: number, alpha: number, out: Hit[], budget: { n: number }): boolean {
  if (--budget.n < 0 || (el as HTMLElement).hidden) return false;
  const box = el.getBoundingClientRect();
  const inside = x >= box.left && x < box.right && y >= box.top && y < box.bottom;
  if (!inside && (box.width > 0 && box.height > 0) && el.childElementCount === 0) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none') return false;
  if (!inside && cs.overflow !== 'visible' && cs.display !== 'contents') return false;
  const a = alpha * (parseFloat(cs.opacity) || 0);
  if (a < 0.02) return false;
  const shown = inside && cs.visibility !== 'hidden';

  if (el instanceof SVGSVGElement) {
    if (shown && box.width > 120 && box.height > 40) { out.push({ el, cs, box, alpha: a }); }
    return false;
  }
  const kids = el.children;
  if (kids.length) {
    const order: { k: Element; z: number; i: number }[] = [];
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if ((k as HTMLElement).hidden) continue;
      const b = k.getBoundingClientRect();
      if ((y < b.top - 1 || y >= b.bottom + 1) && b.height > 0 && (k.childElementCount === 0 || y > b.bottom + 200 || y < b.top - 200)) continue;
      order.push({ k, z: kids.length > 1 ? zOf(getComputedStyle(k)) : 0, i });
    }
    if (order.length > 1) order.sort((p, q) => q.z - p.z || q.i - p.i);
    for (const o of order) if (o.z >= 0 && collect(o.k, x, y, a, out, budget)) return true;
    for (const o of order) if (o.z < 0 && collect(o.k, x, y, a, out, budget)) return true;
  }
  if (!shown) return false;
  if (el instanceof HTMLCanvasElement || el instanceof HTMLImageElement || el instanceof HTMLVideoElement) { out.push({ el, cs, box, alpha: a }); return a > 0.97 && el instanceof HTMLCanvasElement; }
  if (box.width > 200 && box.height > 40) for (const which of ['::after', '::before']) {
    const ps = getComputedStyle(el, which);
    if (covers(ps) && push(out, { el, cs: ps, box, alpha: a * (parseFloat(ps.opacity) || 0), pseudo: true })) return true;
  }
  return push(out, { el, cs, box, alpha: a });
}

const covers = (cs: CSSStyleDeclaration) => cs.content !== 'none' && cs.position === 'absolute' && cs.top === '0px' && cs.left === '0px' && cs.right === '0px' && cs.bottom === '0px';

function push(out: Hit[], h: Hit) {
  const c = parseColor(h.cs.backgroundColor), img = h.cs.backgroundImage !== 'none';
  if (!img && !(c && c[3] > 0)) return false;
  out.push(h);
  return !!c && c[3] * h.alpha > 0.97;
}

export function readAt(root: Element, x: number, y: number, ground: RGBA, ready: () => void, skip?: (el: Element) => boolean): Reading {
  const hits: Hit[] = [];
  const budget = { n: 400 };
  if (skip) {
    const kids = [...root.children].filter((k) => !skip(k));
    let done = false;
    for (let i = kids.length - 1; i >= 0 && !done; i--) done = collect(kids[i], x, y, 1, hits, budget);
    if (!done) { const cs = getComputedStyle(root); push(hits, { el: root, cs, box: root.getBoundingClientRect(), alpha: 1 }); }
  } else collect(root, x, y, 1, hits, budget);
  let c = ground, known = true;
  for (let i = hits.length - 1; i >= 0; i--) {
    const { el, cs, box, alpha, pseudo } = hits[i];
    const u = (x - box.left) / (box.width || 1), v = (y - box.top) / (box.height || 1);
    let r: Reading;
    if (!pseudo && el instanceof SVGSVGElement) { known = false; continue; }
    if (!pseudo && (el instanceof HTMLCanvasElement || el instanceof HTMLImageElement || el instanceof HTMLVideoElement)) {
      const under = parseColor(cs.backgroundColor);
      if (under) c = over(under, c);
      const p = pixels(el, u, v);
      r = p ? { c: p, known: true } : { c: CLEAR, known: false };
    } else r = paintOf(el, cs, box, u, v, ready);
    const top: RGBA = [r.c[0], r.c[1], r.c[2], r.c[3] * alpha];
    if (!r.known) known = false; else if (top[3] > 0.9) known = true;
    c = over(top, c);
  }
  return { c, known };
}

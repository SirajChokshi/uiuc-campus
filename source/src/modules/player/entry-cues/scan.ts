import type { Box } from './layer.ts';

const MEDIA = /^(CANVAS|IMG|VIDEO|svg|INPUT|BUTTON|PROGRESS)$/;
const SKIP = /^(STYLE|SCRIPT|LINK|TEMPLATE|BR)$/;
const BUDGET = 600;

const alpha = (c: string) => {
  if (!c || c === 'transparent') return 0;
  const m = /[,/]\s*([\d.]+)(%?)\s*\)$/.exec(c);
  if (!m || (c.startsWith('rgb(') && !c.includes('/'))) return 1;
  return +m[1] / (m[2] ? 100 : 1);
};

export class Scanner {
  private range = document.createRange();
  private out: Box[] = [];
  private ox = 0; private oy = 0; private w = 0; private h = 0; private left = 0;
  private skip: Element | null = null;

  scan(root: Element, skip: Element, w: number, h: number): Box[] {
    const r = root.getBoundingClientRect();
    this.out = []; this.ox = r.left; this.oy = r.top; this.w = w; this.h = h; this.left = BUDGET; this.skip = skip;
    for (const c of root.children) this.walk(c, 1, 0);
    return this.out;
  }

  private add(l: number, t: number, r: number, b: number) {
    l = Math.max(0, l - this.ox); t = Math.max(0, t - this.oy); r = Math.min(this.w, r - this.ox); b = Math.min(this.h, b - this.oy);
    if (r - l < 3 || b - t < 3) return;
    for (let i = this.out.length - 1; i >= 0; i--) {
      const o = this.out[i];
      if (l > o.x + o.w + 4 || r < o.x - 4 || t > o.y + o.h + 4 || b < o.y - 4) continue;
      const x0 = Math.min(l, o.x), y0 = Math.min(t, o.y), x1 = Math.max(r, o.x + o.w), y1 = Math.max(b, o.y + o.h);
      if ((x1 - x0) * (y1 - y0) > (o.w * o.h + (r - l) * (b - t)) * 1.8 + 400) continue;
      o.x = x0; o.y = y0; o.w = x1 - x0; o.h = y1 - y0;
      return;
    }
    this.out.push({ x: l, y: t, w: r - l, h: b - t });
  }

  private walk(e: Element, seen: number, depth: number) {
    if (e === this.skip || SKIP.test(e.tagName) || (e as HTMLElement).hidden || --this.left < 0) return;
    const s = getComputedStyle(e);
    if (s.display === 'none') return;
    const a = seen * +s.opacity;
    if (a < 0.15) return;
    if (s.visibility !== 'hidden') {
      const r = e.getBoundingClientRect(), big = r.width * r.height > this.w * this.h * 0.4;
      if (MEDIA.test(e.tagName)) { if (!big) this.add(r.left, r.top, r.right, r.bottom); return; }
      const wide = r.width > this.w * 0.45, solid = alpha(s.backgroundColor) * a > 0.2;
      const painted = solid || (s.backgroundImage !== 'none' && !/text/.test(s.backgroundClip)) || (parseFloat(s.borderTopWidth) > 0 && parseFloat(s.borderLeftWidth) > 0 && alpha(s.borderTopColor) > 0.3 && r.width > 20 && r.height > 20);
      if (painted && !big && !wide && r.width > 2 && r.height > 2) { this.add(r.left, r.top, r.right, r.bottom); return; }
      for (let n = e.firstChild; n; n = n.nextSibling) {
        if (n.nodeType !== 3 || !n.nodeValue!.trim()) continue;
        this.range.selectNodeContents(n);
        const q = this.range.getBoundingClientRect();
        this.add(q.left, q.top, q.right, q.bottom);
      }
    }
    if (depth < 10) for (let c = e.firstElementChild; c; c = c.nextElementSibling) this.walk(c, a, depth + 1);
  }
}

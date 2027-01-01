import type { Box } from './layout.ts';

const MOVE = /translate(?:3d)?\(\s*(-?[\d.]+)px[ ,]+(-?[\d.]+)px/;
const SKIP = '.gc-tl, .gc-tr, .gc-bl, .gc-br, .gc-bc, .gc-screens, .gc-bigmap, .gc-hurt, .gc-fade, style, script';
const MENUS = '[role="dialog"], [role="menu"], [aria-modal="true"]';

interface Other { el: HTMLElement; seen: string; box: Box; x: number; y: number; kx: number; ky: number; stale: boolean }

export class Others {
  private ui: HTMLElement;
  private own: HTMLElement;
  private list: Other[] = [];
  private known = new WeakMap<HTMLElement, Other>();
  private menus: HTMLElement[] = [];
  private wait = 0;
  private count = -1;
  private pins: Element;
  k = 1;

  constructor(ui: HTMLElement, pins: Element, own: HTMLElement) { this.ui = ui; this.pins = pins; this.own = own; }

  private scan(parent: Element, depth: number) {
    for (const c of parent.children) {
      if (!(c instanceof HTMLElement) || c === this.own) continue;
      if (MOVE.test(c.style.transform) || c.classList.contains('gc-bark') || c.classList.contains('gc-wpin')) {
        let o = this.known.get(c);
        if (!o) this.known.set(c, (o = { el: c, seen: '', box: { x: 0, y: 0, w: 0, h: 0 }, x: 0, y: 0, kx: 0, ky: 0, stale: true }));
        else o.stale = true;
        this.list.push(o);
      } else if (depth < 4 && !c.hidden && c.childElementCount && !c.matches(SKIP)) this.scan(c, depth + 1);
    }
  }

  look(dt: number) {
    this.wait -= dt;
    const n = this.pins.childElementCount;
    if (this.wait > 0 && n === this.count) return;
    this.wait = 0.3; this.count = n;
    this.list.length = 0;
    this.scan(this.ui, 0);
    this.menus = Array.from(this.ui.querySelectorAll<HTMLElement>(MENUS)).filter((m) => m.getClientRects().length > 0 && getComputedStyle(m).visibility !== 'hidden');
  }

  get menu() { for (let i = 0; i < this.menus.length; i++) if (this.menus[i].isConnected && !this.menus[i].hidden) return true; return false; }

  read(out: Box[], n: number) {
    for (let i = 0; i < this.list.length; i++) {
      const o = this.list[i], e = o.el;
      if (e.hidden || !e.isConnected || e.style.visibility === 'hidden' || e.style.opacity === '0') { o.stale = true; continue; }
      const m = MOVE.exec(e.style.transform);
      if (!m) continue;
      const x = +m[1], y = +m[2];
      if (o.stale || o.seen !== e.textContent) {
        o.stale = false; o.seen = e.textContent ?? '';
        this.measure(o, x, y);
      }
      if (o.box.w < 2) continue;
      const b = out[n] ?? (out[n] = { x: 0, y: 0, w: 0, h: 0 });
      b.x = o.x + (x - o.kx) * this.k; b.y = o.y + (y - o.ky) * this.k; b.w = o.box.w; b.h = o.box.h;
      n++;
    }
    return n;
  }

  private measure(o: Other, x: number, y: number) {
    const r = o.el.getBoundingClientRect();
    let l = r.left, t = r.top, rr = r.right, b = r.bottom;
    if (r.width < 2 || r.height < 2) {
      l = t = Infinity; rr = b = -Infinity;
      for (const k of o.el.children) {
        const q = k.getBoundingClientRect();
        if (q.width < 1) continue;
        l = Math.min(l, q.left); t = Math.min(t, q.top); rr = Math.max(rr, q.right); b = Math.max(b, q.bottom);
      }
    }
    if (!(rr > l)) { o.box.w = 0; return; }
    o.x = l; o.y = t; o.kx = x; o.ky = y; o.box.w = rr - l; o.box.h = b - t;
  }
}

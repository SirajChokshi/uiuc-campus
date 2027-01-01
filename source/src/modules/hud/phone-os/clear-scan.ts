import type { Rect } from './clear-layout.ts';

export interface Obstacle extends Rect { el: Element; name: string }

const SKIP = 'style,link,script,template,.ph-peek,.gc-screens,.gc-fade,.gc-hurt,.gc-fixture,.gc-wpin,.gc-bark,.gc-tocar,.gc-pursuer,[data-blackout],[data-clear-skip],[data-clear-twin],[data-yield]';
 
const FADES = '.gc-sub,.gc-banner,.gc-find,.gc-hints,.gc-radio,.gc-delta,.gc-toast';
const BUDGET = 400;

const clear = (c: string) => !c || c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);

function painted(s: CSSStyleDeclaration) {
  return !clear(s.backgroundColor) || s.backgroundImage !== 'none' || (parseFloat(s.borderTopWidth) > 0 && !clear(s.borderTopColor)) || (parseFloat(s.borderLeftWidth) > 0 && !clear(s.borderLeftColor));
}
function ownText(e: Element) {
  for (let n = e.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue!.trim()) return true;
  return false;
}
const nameOf = (e: Element) => (e.getAttribute('class') || e.id || e.tagName).trim().split(/\s+/).slice(0, 2).join('.');

function visible(e: Element, aside = false) {
  if ((e as HTMLElement).hidden) return false;
  if (!e.checkVisibility) return true;
  if (aside || e.hasAttribute('data-clear-yield')) return e.checkVisibility();
  if (!e.checkVisibility({ visibilityProperty: true })) {
    return e.classList.contains('gc-tr');
  }
  if (e.checkVisibility({ opacityProperty: true })) return true;
  return e.matches(FADES) || !!e.getAnimations?.().some((a) => a.playState === 'running');
}

function pinned(e: HTMLElement, r: DOMRect) {
  const st = e.style;
  if (!st || !(st.transform || st.translate) || r.width > 320 || r.height > 160) return false;
  if (Math.abs(e.offsetLeft) > 80 || Math.abs(e.offsetTop) > 80) return false;
  return /transform/.test(st.willChange || getComputedStyle(e).willChange);
}

let range: Range | undefined;
function ink(e: Element, r: DOMRect): Rect {
  range ??= document.createRange();
  let l = Infinity, t = Infinity, rt = -Infinity, b = -Infinity;
  const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(), i = 0; n && i < 40; n = walk.nextNode(), i++) {
    if (!n.nodeValue!.trim()) continue;
    range.selectNodeContents(n);
    const q = range.getBoundingClientRect();
    if (q.width < 1) continue;
    l = Math.min(l, q.left); t = Math.min(t, q.top); rt = Math.max(rt, q.right); b = Math.max(b, q.bottom);
  }
  return rt > l ? { left: l, top: t, right: rt, bottom: b } : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

export interface Scan { width: number; height: number; em: number; pad: number; taken: Obstacle[] }

export function scan(ui: HTMLElement): Scan {
  const R = ui.getBoundingClientRect(), W = R.width || innerWidth, H = R.height || innerHeight;
  const hud = ui.querySelector<HTMLElement>('.gc-hud');
  const m = Math.min(W, H);
  const em = (hud && parseFloat(getComputedStyle(hud).fontSize)) || Math.min(28, Math.max(11, m * 0.013 + 4.5));
  const pad = Math.min(48, Math.max(10, m * 0.026));
  const taken: Obstacle[] = [];
  let left = BUDGET;
  const add = (e: Element, r: Rect) => {
    const o = { left: Math.max(0, r.left - R.left), top: Math.max(0, r.top - R.top), right: Math.min(W, r.right - R.left), bottom: Math.min(H, r.bottom - R.top), el: e, name: nameOf(e) };
    if (o.right - o.left >= 6 && o.bottom - o.top >= 4) taken.push(o);
  };
  const kids = (e: Element, d: number, aside = false) => { for (let c = e.firstElementChild; c; c = c.nextElementSibling) visit(c, d + 1, aside); };
  const visit = (e: Element, d: number, up: boolean) => {
    if (left-- <= 0 || e.matches(SKIP) || !visible(e, up)) return;
    const aside = up || e.hasAttribute('data-clear-yield');
    const r = e.getBoundingClientRect(), tag = e.tagName;
    const leaf = tag === 'CANVAS' || tag === 'svg' || tag === 'IMG' || tag === 'VIDEO';
    const wide = r.width > W * 0.6, tall = r.height > H * 0.6;
    if (r.width < 2 || r.height < 2) {
      if (!leaf && d < 6 && e.firstElementChild && !pinned(e as HTMLElement, r)) kids(e, d, aside);
      return;
    }
    if (wide && tall) { if (!leaf && d < 6) kids(e, d, aside); return; }
    if (pinned(e as HTMLElement, r)) return;
    if (leaf) { add(e, r); return; }
    if (e.classList.contains('gc-dial')) {
      const g = e.querySelector('.gc-gauge')?.getBoundingClientRect(), lim = e.querySelector<HTMLElement>('.gc-limit');
      if (g && g.width > 4) { add(e, { left: lim && !lim.hidden && lim.getClientRects().length ? r.left : g.left, top: r.top, right: r.right, bottom: r.bottom }); return; }
    }
    const s = getComputedStyle(e);
    const fill = painted(s), text = ownText(e);
    if (!fill && !text && e.firstElementChild && d < 7) {
      const n = e.childElementCount;
      if (n <= 24 && (r.width * r.height > 9000 || wide || tall || e.classList.contains('gc-tr'))) {
        const before = taken.length;
        kids(e, d, aside);
        if (taken.length === before && r.width * r.height < W * H * 0.08 && !wide && !tall && (aside || s.visibility !== 'hidden') && hasInk(e, aside)) add(e, r);
        return;
      }
    }
    if (!fill && !text && !e.firstElementChild) return;
    if (s.visibility === 'hidden' && !aside) return;
    if (r.width > W * 0.55 && r.height < H * 0.5 && clear(s.backgroundColor)) { add(e, ink(e, r)); return; }
    add(e, r);
  };
  kids(ui, 0);
  return { width: W, height: H, em, pad, taken };
}

function hasInk(e: Element, aside: boolean) { return !!e.textContent?.trim() && [...e.children].some((c) => visible(c, aside) && c.getBoundingClientRect().width > 1); }

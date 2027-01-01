import type { AppHost, Content, Control, Glyph, Page, PageSpec, Params, PhoneApp } from './api.ts';
import { activate, Focus, reveal, tap, tapOf, type Mark } from './focus.ts';
import { glyph } from './glyphs.ts';
import { digitOf } from './input.ts';
import { color, div } from './kit.ts';
import { motion } from './motion.ts';
import { backLabel, backRoom, badgeText, collapse, settleAt, toastTime, wrapIndex } from './nav-layout.ts';
import { flourish, Stage } from './nav-motion.ts';
import { filled } from './nav-scheme.ts';
import { aim, bars, halt, insetEnd, land, scaleOf, scrollTo, ways } from './nav-scroll.ts';
import { Sheet } from './nav-sheet.ts';
import { Fuse, guard, Once, Stack, type How } from './nav-stack.ts';
import type { OS } from './os.ts';

type Style = NonNullable<PageSpec['style']>;
type Tab = NonNullable<PageSpec['tabs']>[number];
const STYLES: readonly Style[] = ['grouped', 'plain', 'bleed', 'full'];
function chevron() {
  const g = glyph({ path: 'M10.5 2 2 11l8.5 9' }, 'ph-back-chev');
  g.setAttribute('viewBox', '0 0 13 22');
  return g;
}

const str = (v: unknown) => (v === null || v === undefined ? '' : filled(String(v)));

function collect(c: unknown, out: Node[]) {
  if (Array.isArray(c)) { for (const k of c) collect(k, out); return; }
  if (c === null || c === undefined || typeof c === 'boolean' || c === '') return;
  if (typeof c === 'object') {
    if (!(c instanceof Node)) return;
    if (c instanceof DocumentFragment) out.push(...c.childNodes); else out.push(c);
    return;
  }
  out.push(document.createTextNode(filled(String(c))));
}

function swap(box: HTMLElement, want: Node[]) {
  const keep = new Set(want);
  for (const n of [...box.childNodes]) if (!keep.has(n)) box.removeChild(n);
  let at = box.firstChild;
  for (const n of want) { if (n === at) at = at.nextSibling; else box.insertBefore(n, at); }
}

let ruler: CanvasRenderingContext2D | null | undefined;
function textWidth(s: string, font: string) {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return s.length * 9;
  ruler.font = font;
  return ruler.measureText(s).width;
}

const broken = (title: string, text = 'Go back and try again.'): PageSpec => ({ build: (p) => p.ui.empty({ glyph: 'warning', title, text }) });
const valid = (s: unknown): s is PageSpec => !!s && typeof s === 'object' && typeof (s as PageSpec).build === 'function';

export class PageView implements Page {
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  readonly state: Record<string, unknown> = {};
  readonly nav: Focus;
  readonly app: Host;
  readonly spec: PageSpec;
  readonly sheet: boolean;
  readonly style: Style;
  visible = false;
  closed = false;
  sheetCtl?: Sheet;

  private own: PageSpec;
  private content: HTMLElement;
  private foot = div('ph-footer');
  private acts = div('ph-nav-acts');
  private small = div('ph-nav-title');
  private smallText = div('ph-nav-name');
  private smallSub = div('ph-nav-sub');
  private big = div('ph-large ph-nav-large');
  private bigText = div('ph-t-largeTitle');
  private bigSub = div('ph-t-subhead ph-secondary ph-nav-large-sub');
  private head?: HTMLElement;
  private side = div('ph-nav-side');
  private backBtn?: HTMLElement;
  private backText = div('ph-back-label');
  private bar?: HTMLElement;
  private grab?: HTMLElement;
  private tabs: Tab[];
  private cells: { t: Tab; el: HTMLElement; badge: HTMLElement }[] = [];
  private memo = new Map<string, { top: number; mark: Mark | null }>();
  private title: string;
  private sub: string;
  private prev: string;
  private depth: number;
  private large: boolean;
  private sig: unknown = '';
  private wait = 0.5;
  private cur = '';
  private top = 0;
  private stuck = true;
  private under = false;
  private probed = false;
  private floats = false;
  private ahead: HTMLElement | null = null;
  private bigH = 40;
  private painted = -1;
  private wanted: HTMLElement | null = null;
  private chosen = false;
  private dirty = false;
  private chrome: PageSpec['chrome'];
  private overBlack = false;
  private once = new Once(3);
  private report: (e: unknown) => void;
  private frameFuse: Fuse;
  private liveFuse: Fuse;
  private ctlFuse: Fuse;
  private watch?: ResizeObserver;
  private inner: { el: HTMLElement; x: number; y: number; i: number }[] = [];
  private held = new Set<string>();
  private wheeled = false;

  constructor(app: Host, spec: PageSpec, depth: number, sheet = false, prev = '') {
    this.app = app; this.sheet = sheet; this.depth = depth; this.prev = prev;
    this.report = (e) => console.error(`[phone] ${app.id}`, e);
    this.frameFuse = new Fuse(3, this.report); this.liveFuse = new Fuse(3, this.report); this.ctlFuse = new Fuse(5, this.report);
    this.own = valid(spec) ? spec : broken('Something went wrong');
    const proto = Object.getPrototypeOf(this.own);
    const s = (this.spec = Object.assign(Object.create(proto === Object.prototype || !proto ? Object.prototype : this.own), this.own) as PageSpec);
    if (this.own.keyUp) s.keyUp = (code) => this.lift(code);
    this.chrome = s.chrome;
    if (s.hints && !Array.isArray(s.hints)) s.hints = undefined;
    this.title = str(s.title ?? (depth === 0 && !sheet ? app.def.name : ''));
    this.sub = str(s.subtitle);
    const style = (this.style = STYLES.includes(s.style!) ? s.style! : 'grouped');
    this.large = style !== 'full' && (s.large ?? (depth === 0 && !sheet && !!this.title));
    this.tabs = Array.isArray(s.tabs) ? s.tabs.filter((t) => t && typeof t === 'object') : [];
    this.cur = this.tabs.find((t) => t.id === s.tab)?.id ?? this.tabs[0]?.id ?? '';

    this.content = div('ph-content');
    this.big.append(this.bigText, this.bigSub);
    this.body = div('ph-body', this.large ? this.big : null, this.content);
    this.body.dataset.zone = 'main';
    this.foot.dataset.zone = 'foot';
    this.el = div(`ph-page ph-${style}${this.large ? ' ph-has-large' : ''}${sheet ? ' ph-sheet' : ''}${s.className ? ` ${s.className}` : ''}`);
    this.under = style !== 'full' && !this.el.classList.contains('ph-legacy-page');
    this.el.classList.toggle('ph-under', this.under);
    this.nav = new Focus(this.el);
    this.nav.paged = true;
    if (style !== 'full') {
      this.body.setAttribute('data-scroll', '');
      this.nav.main = this.body;
      this.head = div('ph-nav', this.side, this.small, this.acts);
      this.head.dataset.zone = 'top';
      this.small.append(this.smallText, this.smallSub);
      this.small.setAttribute('role', 'heading');
      this.el.append(this.head);
      this.body.addEventListener('scroll', () => this.scrolled(), { passive: true });
      this.body.addEventListener('wheel', () => { halt(this.body); this.wheeled = true; }, { passive: true });
  
      this.paintBack();
    }
    this.el.append(this.body, this.foot);
    this.el.addEventListener('scroll', (e) => this.noteInner(e.target), { capture: true, passive: true });
    if (this.tabs.length) this.makeTabs();
    if (sheet && !this.el.classList.contains('ph-alert')) this.makeSheet();
    this.paintTitle();
    this.once.run(() => this.build());
  }

  get ui() { return this.app.ui; }
  get name() { return this.title; }
  get focused() { return this.nav.el; }
  get tab() { return this.cur; }
  set tab(v: string) {
    if (v === this.cur || this.closed) return;
    if (this.tabs.length && !this.tabs.some((t) => t.id === v)) return;
    const inBar = !!this.bar && !!this.nav.el && this.bar.contains(this.nav.el);
    const inTop = !!this.head && !!this.nav.el && this.head.contains(this.nav.el);
    halt(this.body);
    this.memo.set(this.cur, { top: this.scrollNow(), mark: inBar || inTop ? null : this.nav.mark() });
    this.cur = v;
    if (this.once.running) { this.once.run(() => {}); return; }
    const keep = inTop ? this.nav.keep() : null;
    this.frameFuse.reset(); this.liveFuse.reset(); this.ctlFuse.reset();
    this.wanted = null;
    this.once.run(() => this.build());
    if (this.closed) return;
    const m = this.memo.get(v);
    const to = m?.top ?? 0;
    this.place();
    this.top = to; this.stuck = true;
    this.body.scrollTop = this.spec.stickToEnd && !m ? this.body.scrollHeight : to;
    this.inner = [];
    if (keep) keep();
    else if (inBar) this.nav.set(this.cells.find((c) => c.t.id === this.cur)?.el ?? null, false);
    else if (this.wanted) this.applyWanted();
    else if (!this.nav.recall(m?.mark ?? null)) this.begin();
    this.painted = -1; this.scrolled();
    if (this.visible) flourish(this.content, [{ opacity: 0.35 }, { opacity: 1 }], 180, undefined, false);
  }

  focus(el: HTMLElement) {
    if (!el || !(el instanceof Element) || this.closed) return;
    const t = el.hasAttribute('data-tap') ? el : el.querySelector<HTMLElement>('[data-tap]') ?? el.closest<HTMLElement>('[data-tap]') ?? el;
    if (this.once.running || !this.visible) { this.wanted = t; if (!this.once.running && this.el.contains(t)) this.nav.set(t, false); return; }
    if (this.el.contains(t)) { this.chosen = true; this.nav.set(t); }
  }
  private applyWanted() {
    const t = this.wanted;
    this.wanted = null;
    if (!t || !this.el.contains(t)) return false;
    this.chosen = true;
    this.nav.set(t, false);
    if (this.visible) reveal(t, false);
    return true;
  }

  setTitle(t: string, s = '') {
    t = str(t); s = str(s);
    if (t === this.title && s === this.sub) return;
    this.title = t; this.sub = s;
    this.paintTitle();
    this.app.retitled(this);
  }
  setChrome(c: PageSpec['chrome']) {
    this.chrome = c === 'light' || c === 'dark' ? c : undefined;
    if (this.paintChrome(this.overBlack)) this.app.changed();
  }
  paintChrome(black: boolean) {
    this.overBlack = black;
    const v = this.chrome ?? (black ? 'light' : undefined);
    if (this.spec.chrome === v) return false;
    this.spec.chrome = v;
    return true;
  }
  setHints(h: PageSpec['hints']) {
    this.spec.hints = Array.isArray(h) ? h : undefined;
    this.app.changed();
  }


  private paintTitle() {
    this.smallText.textContent = this.bigText.textContent = this.title;
    this.smallSub.textContent = this.bigSub.textContent = this.sub;
    this.smallSub.hidden = this.bigSub.hidden = !this.sub;
    this.el.classList.toggle('ph-has-sub', !!this.sub);
    if (this.title) this.el.setAttribute('aria-label', this.title);
    if (this.el.isConnected) this.fit();
  }

  private click(el: HTMLElement, label: string, run: () => void) {
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', label);
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => { e.stopPropagation(); if (this.visible) run(); });
    return el;
  }

  private paintBack() {
    if (!this.head) return;
    if (this.sheet) {
      if (this.backBtn) return;
      this.backBtn = this.click(div('ph-back ph-done', glyph('close')), 'Close', () => this.dismiss());
      this.side.replaceChildren(this.backBtn);
    } else if (this.depth > 0) {
      this.backBtn ??= this.click(div('ph-back', chevron(), this.backText), 'Back', () => this.dismiss());
      this.backText.textContent = this.prev.length > 14 || !this.prev ? 'Back' : this.prev;
      if (this.backBtn.parentElement !== this.side) this.side.replaceChildren(this.backBtn);
    } else if (this.backBtn) { this.backBtn.remove(); this.backBtn = undefined; }
  }
  dismiss() { this.app.os.phone.sound('back'); this.app.back(); }

  moved(depth: number, prev: string) {
    if (depth === this.depth && prev === this.prev) return;
    this.depth = depth; this.prev = prev;
    this.paintBack();
    if (this.el.isConnected && !this.el.hidden) this.fit();
  }

  private fit() {
    const h = this.head;
    if (!h || !h.clientWidth) return;
    const font = getComputedStyle(h).fontFamily, w = h.clientWidth - 20;
    h.style.setProperty('--ph-nav-l', '0px'); h.style.setProperty('--ph-nav-r', '0px');
    let acts = 0;
    if (this.acts.childNodes.length) {
      const r = document.createRange(); r.selectNodeContents(this.acts);
      acts = Math.ceil(r.getBoundingClientRect().width / scaleOf(h)) + 6;
    }
    const title = this.title ? Math.max(textWidth(this.title, `600 17px ${font}`), this.sub ? textWidth(this.sub, `400 12px ${font}`) : 0) + 12 : 0;
    let left = 0;
    if (this.backBtn && !this.sheet) {
      const cap = parseFloat(getComputedStyle(this.small).maxWidth) || Infinity, need = Math.min(title, cap);
      const measure = (s: string) => Math.ceil(textWidth(s, `400 17px ${font}`));
      const room = backRoom(w, need, acts, 32, measure('Back'));
      const label = backLabel(this.prev, room, measure);
      this.backText.textContent = label;
      this.backText.hidden = !label;
      this.backBtn.classList.toggle('ph-back-bare', !label || getComputedStyle(this.backText).display === 'none');
      left = this.backBtn.offsetLeft + this.backBtn.offsetWidth - this.side.offsetLeft;
    } else if (this.backBtn) left = this.backBtn.offsetLeft + this.backBtn.offsetWidth - this.side.offsetLeft;
    const side = Math.max(left, acts);
    const even = w - side * 2 >= Math.min(title, 150) - 2;
    h.style.setProperty('--ph-nav-l', `${even ? side : 0}px`);
    h.style.setProperty('--ph-nav-r', `${even ? side : 0}px`);
    if (this.large) this.bigH = this.bigText.offsetHeight || 40;
  }

  private makeTabs() {
    const bar = (this.bar = div('ph-tabbar'));
    bar.dataset.zone = 'tabs';
    bar.setAttribute('role', 'tablist');
    const row = div('ph-tabs', div('ph-tab-thumb'));
    row.style.setProperty('--n', String(this.tabs.length));
    this.cells = this.tabs.map((t) => {
      const badge = div('ph-badge');
      const el = div('ph-tab', div('ph-tab-icon', guard(() => glyph(t.glyph ?? 'dot'), glyph('dot'), this.report), badge), div('ph-tab-label', str(t.label)));
      el.setAttribute('role', 'tab');
      tap(el, () => { if (t.id === this.cur) scrollTo(this.body, 0); else this.tab = t.id; }, { key: `tab:${t.id}`, label: str(t.label) });
      row.append(el);
      return { t, el, badge };
    });
    bar.append(row);
    this.el.classList.add('ph-has-tabs');
    this.el.append(bar);
  }
  private paintTabs() {
    if (!this.bar) return;
    const i = this.tabs.findIndex((t) => t.id === this.cur);
    (this.bar.firstElementChild as HTMLElement).style.setProperty('--i', String(Math.max(0, i)));
    for (const c of this.cells) {
      const on = c.t.id === this.cur;
      c.el.classList.toggle('on', on);
      c.el.setAttribute('aria-selected', String(on));
    }
    this.badges();
  }
  private badges() {
    for (const c of this.cells) {
      const b = c.t.badge ? badgeText(guard(() => c.t.badge!.call(c.t), 0, this.report)) : '';
      if (c.badge.textContent !== b) c.badge.textContent = b;
      if (c.badge.hidden !== !b) c.badge.hidden = !b;
    }
  }

  private makeSheet() {
    const grab = (this.grab = div('ph-grabber', div('ph-grabber-bar')));
    grab.addEventListener('mousedown', (e) => e.preventDefault());
    grab.addEventListener('click', (e) => { e.stopPropagation(); this.sheetCtl?.toggle(); });
    this.el.prepend(grab);
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.sheetCtl = new Sheet({
      el: this.el, body: this.body, handles: this.head ? [grab, this.head] : [grab], full: this.style === 'full',
      fit: () => {
        const head = this.head?.offsetHeight ?? 0, low = this.lowH();
        const inner = (this.large ? this.big.offsetHeight : 0) + this.content.offsetHeight;
        return head + inner + low;
      },
      dismiss: () => this.dismiss(),
    });
  }

  private lowH() { return (this.foot.hidden ? 0 : this.foot.offsetHeight) + (this.bar?.offsetHeight ?? 0); }

  private place() {
    if (!this.el.isConnected || this.el.hidden || !this.app.el.clientWidth) return;
    if (!this.foot.hidden) {
      const inner = [...this.foot.children].reduce((n, c) => n + (c as HTMLElement).offsetHeight, 0);
      this.foot.classList.toggle('ph-footer-long', inner > this.app.el.clientHeight * 0.55);
    }
    if (this.under && this.head) {
      const cs = getComputedStyle(this.body), hs = getComputedStyle(this.head);
      if (!this.probed) {
        this.probed = true;
        this.el.classList.remove('ph-under');
        this.floats = hs.position === 'absolute' || hs.position === 'fixed';
        this.el.classList.add('ph-under');
      }
      const custom = this.floats || cs.display !== 'block' || cs.overflowY === 'hidden' || cs.position !== 'static' || hs.display === 'none'
        || hs.backgroundColor !== 'rgba(0, 0, 0, 0)' || hs.backgroundImage !== 'none'
        || [...this.body.children].some((c) => c !== this.content && c !== this.big)
        || [...this.el.children].some((c) => c !== this.head && c !== this.body && c !== this.foot && c !== this.bar && c !== this.grab && getComputedStyle(c).position !== 'absolute')
        || [...this.content.children].some((c) => (c as HTMLElement).style?.position === 'absolute' && c.classList.contains('ph-map'));
      const navH = this.head.offsetHeight;
      this.el.style.setProperty('--ph-nav-h', `${navH}px`);
      const low = this.lowH();
      this.el.style.setProperty('--ph-low-h', `${low}px`);
      const off = (v: string, want: number) => Math.abs((parseFloat(v) || 0) - want) > 1.5;
      if (custom || off(cs.paddingTop, navH) || off(cs.paddingBottom, low) || off(cs.marginBottom, -low)) {
        this.under = false;
        this.el.classList.remove('ph-under');
        this.el.classList.toggle('ph-float', this.floats);
        bars.delete(this.body);
      } else {
        bars.set(this.body, { top: navH, end: low });
      }
    }
    if (this.sheetCtl) {
      const room = this.app.el.clientHeight;
      const top = (parseFloat(getComputedStyle(this.app.el).getPropertyValue('--ph-top')) || 50) + 10;
      this.sheetCtl.measure(room, top);
      this.app.stackSheets();
    }
    this.fit();
    this.painted = -1;
    this.scrolled();
  }

  private scrollNow() { return this.body.clientHeight ? aim(this.body) : this.top; }

  private scrolled() {
    const b = this.body;
    if (!this.head || !b.clientHeight) return;
    const y = Math.max(0, b.scrollTop), max = b.scrollHeight - b.clientHeight;
    if (this.visible) this.note();
    const key = Math.round(Math.min(y, 400)) * 2 + (max - y > 2 ? 1 : 0);
    if (key === this.painted) return;
    this.painted = key;
    const st = this.el.style;
    if (this.large) {
      const c = collapse(y, this.bigH);
      this.big.style.opacity = c.large.toFixed(3);
      this.bigText.style.transform = c.scale < 1 ? `scale(${c.scale.toFixed(4)})` : '';
      this.small.style.opacity = c.small.toFixed(3);
      this.small.style.transform = c.lift > 0 ? `translateY(${c.lift.toFixed(1)}px)` : '';
      st.setProperty('--ph-fold', c.bar.toFixed(3));
      this.el.classList.toggle('ph-scrolled', c.done);
    } else {
      st.setProperty('--ph-fold', y > 2 ? '1' : '0');
      this.el.classList.toggle('ph-scrolled', y > 2);
    }
    this.el.classList.toggle('ph-more', max - y > 2);
  }
  private note() {
    const b = this.body;
    if (!b.clientHeight) return;
    this.top = aim(b);
    this.stuck = b.scrollHeight - b.clientHeight - this.top < 40;
  }
  private rest() {
    if (!this.wheeled) return;
    this.wheeled = false;
    if (!this.large || !this.visible || motion.still) return;
    const to = settleAt(this.body.scrollTop, this.bigH, this.body.scrollHeight - this.body.clientHeight);
    if (to !== null) scrollTo(this.body, to);
  }


  private part(box: HTMLElement, f: ((p: Page) => Content) | undefined) {
    const nodes: Node[] = [];
    if (f) try { collect(f.call(this.own, this), nodes); } catch (e) { this.report(e); nodes.length = 0; }
    swap(box, nodes);
  }

  private build() {
    const s = this.own;
    if (s.live) this.sig = this.liveFuse.run(() => s.live!(), this.sig);
    const nodes: Node[] = [];
    try { collect(s.build(this), nodes); } catch (e) {
      this.report(e);
      nodes.length = 0;
      collect(guard(() => this.ui.empty({ glyph: 'warning', title: 'Something went wrong', text: 'Go back and try again.' }), div('', 'Something went wrong'), this.report), nodes);
    }
    if (this.closed) return;
    swap(this.content, nodes);
    this.part(this.foot, s.footer);
    this.foot.hidden = !this.foot.childNodes.length;
    this.el.classList.toggle('ph-has-foot', !this.foot.hidden);
    if (this.head) this.part(this.acts, s.actions);
    this.paintTabs();
  }

  private peers(el: HTMLElement) {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
    return cls ? [...this.el.getElementsByClassName(cls)] as HTMLElement[] : [];
  }
  private noteInner(t: EventTarget | null) {
    if (!(t instanceof HTMLElement) || t === this.body || !this.visible) return;
    let q = this.inner.find((o) => o.el === t);
    if (!q) { q = { el: t, x: 0, y: 0, i: this.peers(t).indexOf(t) }; this.inner.push(q); }
    q.x = t.scrollLeft; q.y = t.scrollTop;
  }
  private restoreInner() {
    this.inner = this.inner.filter((q) => {
      if (!q.x && !q.y) return false;
      const el = this.el.contains(q.el) ? q.el : this.peers(q.el)[q.i];
      if (!el) return false;
      q.el = el; el.scrollLeft = q.x; el.scrollTop = q.y;
      return true;
    });
  }

  refresh() {
    if (this.closed) return;
    if (this.once.running) { this.once.run(() => {}); return; }
    if (!this.visible) { this.dirty = true; this.once.run(() => this.build()); return; }
    this.rebuild();
  }
  private rebuild() {
    const b = this.body;
    land(this.el);
    const top = b.scrollTop, atEnd = b.scrollHeight - b.clientHeight - top < 40;
    const had = this.nav.el, keep = this.nav.keep();
    const footHad = !this.foot.hidden && !!this.foot.querySelector('[data-tap]');
    this.dirty = false;
    this.wanted = null;
    this.once.run(() => this.build());
    if (this.closed || !this.visible) return;
    this.place();
    this.restoreInner();
    b.scrollTop = this.spec.stickToEnd && atEnd ? b.scrollHeight : top;
    keep();
    if (this.ahead) this.ahead = this.nav.el;
    if (!this.applyWanted()) {
      const footNew = this.spec.stickToEnd && !footHad && !!this.foot.querySelector('[data-tap]');
      if (footNew && (!this.chosen || !had || !this.nav.el || atEnd)) { this.chosen = false; this.begin(); }
      else if (!this.nav.el && (had || !this.chosen)) this.begin();
    }
    this.painted = -1; this.scrolled();
  }

  private begin() {
    const mode = this.spec.focus ?? 'first', end = !!this.spec.stickToEnd;
    const footHas = !this.foot.hidden && !!this.foot.querySelector('[data-tap]');
    if (end && footHas) this.nav.start(mode, this.foot);
    else this.nav.start(end && mode === 'first' ? 'last' : mode, this.body);
    const f = this.nav.el;
    this.ahead = null;
    if (!f || !this.body.contains(f) || !ways(this.body).y) return;
    const auto = f.hasAttribute('data-autofocus');
    if ((auto && end) || (mode === 'last' && !auto)) { reveal(f, false); return; }
    const r = f.getBoundingClientRect(), v = this.body.getBoundingClientRect();
    if (end) { if (r.bottom < v.top + v.height * 0.3) this.nav.set(null); return; }
    const over = this.below(f);
    if (over <= 0) return;
    if (over <= 24) { reveal(f, false); return; }
    if (auto || over <= 200) this.ahead = f; else this.nav.set(null);
  }
  private below(f: HTMLElement) {
    const v = this.body.getBoundingClientRect(), k = scaleOf(this.body, v), r = f.getBoundingClientRect();
    const edge = v.bottom - insetEnd(this.body) * k;
    return (Math.min(r.bottom, r.top + 120 * k) - edge) / k - (aim(this.body) - this.body.scrollTop);
  }
  private catchUp(c: Control): boolean {
    const f = this.ahead;
    if (!f) return false;
    if (f !== this.nav.el || !this.body.contains(f) || this.below(f) <= 0) { this.ahead = null; return false; }
    const over = this.below(f), step = Math.max(120, this.body.clientHeight * 0.35);
    if (c === 'down' && over > step * 1.5) { scrollTo(this.body, aim(this.body) + step); return true; }
    if (c === 'down' || c === 'select') { this.ahead = null; reveal(f); this.app.os.phone.sound('move'); return true; }
    this.ahead = null;
    this.nav.set(null);
    return false;
  }


  show(_first: boolean) { this.app.wake(this); }
  hide() { this.app.sleep(this); }
  end() { this.app.drop(this); }
  close() { this.app.drop(this); }

  appear(first: boolean) {
    const top = this.top, stuck = this.stuck;
    this.visible = true;
    this.el.hidden = false; this.el.inert = false;
    const b = this.body;
    if (!first || this.dirty) {
      this.place();
      b.scrollTop = this.top;
      this.restoreInner();
      const wanted = this.wanted;
      if (first) {
        this.dirty = false;
      } else {
        const keep = this.nav.keep();
        this.dirty = false;
        this.once.run(() => this.build());
        if (this.closed || !this.visible) return;
        this.wanted ??= wanted;
        this.place();
        this.restoreInner();
        b.scrollTop = this.spec.stickToEnd && stuck ? b.scrollHeight : top;
        keep();
      }
    } else this.place();
    if (first) b.scrollTop = this.spec.stickToEnd ? b.scrollHeight : top;
    if (!this.applyWanted() && (first || (!this.nav.el && !this.chosen))) this.begin();
    this.painted = -1; this.scrolled();
    this.observe();
    this.wait = 0.5;
    if (this.own.onShow) guard(() => this.own.onShow!(this), undefined, this.report);
  }
  vanish() {
    if (!this.visible) return;
    const dropped = !this.body.clientHeight || !!this.el.closest('.ph-ghost') || (this.top > 0 && this.body.scrollTop === 0 && aim(this.body) === 0);
    if (dropped) halt(this.body); else land(this.el);
    if (!dropped) {
      this.note();
      for (const q of this.inner) if (this.el.contains(q.el) && q.el.clientHeight) { q.x = q.el.scrollLeft; q.y = q.el.scrollTop; }
    } else if (this.top && this.body.clientHeight) this.body.scrollTop = this.top;
    this.visible = false; this.el.inert = true;
    this.watch?.disconnect();
    this.sheetCtl?.release();
    for (const code of [...this.held]) this.lift(code);
    if (this.own.onHide) guard(() => this.own.onHide!(this), undefined, this.report);
  }
  gone() {
    this.vanish();
    if (this.closed) return;
    this.closed = true; this.el.inert = true;
    this.watch?.disconnect();
    if (this.own.onClose) guard(() => this.own.onClose!(this), undefined, this.report);
  }
  wantsBack() { return !!this.own.onBack && !!guard(() => this.own.onBack!(this), false, this.report); }

  private observe() {
    if (typeof ResizeObserver === 'undefined') return;
    this.watch ??= new ResizeObserver(() => {
      if (!this.visible) return;
      const b = this.body;
      this.place();
      if (this.spec.stickToEnd && this.stuck && aim(b) === b.scrollTop) b.scrollTop = b.scrollHeight;
    });
    this.watch.observe(this.content);
    this.watch.observe(this.foot);
    this.watch.observe(this.app.el);
  }

  frame(dt: number) {
    const s = this.own;
    if (s.frame) this.frameFuse.run(() => s.frame!(dt, this), undefined);
    if (!this.visible) return;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.5;
      if (s.live && this.liveFuse.run(() => s.live!(), this.sig) !== this.sig) this.refresh();
      else if (this.cells.length) this.badges();
    }
  }

  lift(code: string) {
    this.held.delete(code);
    if (this.own.keyUp) guard(() => this.own.keyUp!(code, this), undefined, this.report);
  }


  control(c: Control | null, code: string, repeat: boolean): boolean {
    if (this.closed) return false;
    const s = this.own;
    if (s.keyUp) this.held.add(code);
    if (s.control && this.ctlFuse.run(() => s.control!(c, { code, repeat }, this), false)) return true;
    if (!this.visible) return c !== null && c !== 'back';
    try { return this.handle(c, code, repeat); } finally { if (this.visible) this.note(); }
  }
  private handle(c: Control | null, code: string, repeat: boolean): boolean {
    switch (c) {
      case null: {
        const n = digitOf(code);
        if (n < 0) return false;
        if (repeat) return true;
        const foot = this.nav.visible(this.foot);
        const pool = foot.length && (this.spec.stickToEnd || foot.length > 1) ? foot : [...this.nav.visible(this.body), ...foot];
        const el = pool[n];
        if (!el) return false;
        this.el.closest('.ph-screen')?.classList.add('ph-keys');
        this.chosen = true;
        this.nav.set(el);
        this.app.os.phone.sound('move');
        return true;
      }
      case 'up': case 'down': case 'left': case 'right': {
        this.chosen = true;
        if (this.catchUp(c)) return true;
        if (c === 'down' && this.sheetCtl?.lowered && this.nav.el && this.body.contains(this.nav.el)) {
          const r = this.nav.el.getBoundingClientRect(), v = this.body.getBoundingClientRect();
          if (r.bottom > v.top + v.height * 0.6) this.sheetCtl.expand();
        }
        if (!this.nav.move(c) && (c === 'left' || c === 'right') && this.tabs.length > 1 && !repeat) {
          const i = this.tabs.findIndex((t) => t.id === this.cur) + (c === 'left' ? -1 : 1);
          if (i >= 0 && i < this.tabs.length) this.cycle(c === 'left' ? -1 : 1);
        }
        return true;
      }
      case 'select': {
        if (repeat || this.catchUp(c)) return true;
        const f = this.nav.el;
        if (f && this.nav.items().includes(f)) {
          this.chosen = true;
          if (!tapOf(f)?.disabled) flourish(f, [{ opacity: 0.6 }, { opacity: 1 }], 220, undefined, false);
          activate(f);
        } else if (!this.nav.move(this.spec.stickToEnd ? 'up' : 'down') || !this.nav.el) {
          if (!this.nav.el) this.nav.start('first', this.body);
          if (this.nav.el) reveal(this.nav.el);
        }
        return true;
      }
      case 'prev': case 'next':
        if (this.tabs.length > 1) { if (!repeat) this.cycle(c === 'prev' ? -1 : 1); return true; }
        return false;
      case 'zoomIn': case 'zoomOut':
        if (code.startsWith('Page')) { this.nav.page(c === 'zoomIn' ? -1 : 1); return true; }
        return false;
      case 'back': case 'alt': case 'alt2': return false;
      default: { const never: never = c; return never; }
    }
  }
  private cycle(d: number) {
    const i = wrapIndex(this.tabs.findIndex((q) => q.id === this.cur), d, this.tabs.length);
    this.app.os.phone.sound('toggle');
    this.tab = this.tabs[i].id;
  }
}

export interface HostShell { home(): void; leave(then?: () => void): void; changed(): void }

interface Raised { page: PageView; veil: HTMLElement }

export class Host implements AppHost {
  readonly el: HTMLElement;
  readonly os: OS;
  readonly def: PhoneApp;
  readonly params: Params;
  left = 0;
  private shell: HostShell;
  private nav: Stack<PageSpec, PageView>;
  private stage = new Stage();
  private raised: Raised[] = [];
  private last?: PageView;
  private pill?: HTMLElement;
  private pillLeft = 0;
  private pillText = '';
  private leaving = false;
  private asking = false;

  constructor(os: OS, def: PhoneApp, params: Params, shell: HostShell) {
    this.os = os; this.def = def; this.params = params ?? {}; this.shell = shell;
    this.el = div(`ph-app ph-theme${motion.still ? ' ph-still' : ''}`);
    this.el.dataset.app = def.id;
    if (def.tint) this.el.style.setProperty('--ph-tint', color(def.tint));
    if (def.tint === 'ink') this.el.style.setProperty('--ph-on-tint', 'var(--ph-bg)');
    this.look();
    this.nav = new Stack<PageSpec, PageView>({
      make: (spec, o) => (this.last = new PageView(this, spec, o.depth, o.sheet, o.below?.name ?? '')),
      add: (p, below, how) => this.add(p, below, how),
      remove: (p, below, how) => this.remove(p, below, how),
      moved: (p, depth, below) => p.moved(depth, below?.name ?? ''),
      settle: () => this.stage.settle(),
      changed: () => { this.arrange(); this.placeToast(); this.changed(); },
      home: () => this.home(),
    }, (e) => console.error(`[phone] ${def.id}`, e));
  }
  get stack(): PageView[] { return this.nav.pages; }
  get sheets(): { page: PageView; veil: HTMLElement }[] { return this.raised; }

  changed() { if (this.nav.top && this.nav.active && !this.nav.ended) guard(() => this.shell.changed(), undefined); }
  look() { const l = this.def.appearance ?? this.os.phone.appearance; if (this.el.dataset.look !== l) this.el.dataset.look = l; }
  get id() { return this.def.id; }
  get ctx() { return this.os.ctx; }
  get phone() { return this.os.phone; }
  get ui() { return this.os.ui; }
  get top(): PageView { return this.nav.top ?? (this.last ??= new PageView(this, { build: () => null }, 0)); }

  start() {
    this.nav.start(() => {
      const s = this.def.root?.(this);
      if (!valid(s)) throw new Error(`${this.def.id}: root() returned no page`);
      return s;
    }, () => broken(`${this.def.name} couldn’t open`));
  }
  wake(_p: PageView) { if (!this.nav.ended) { this.el.inert = false; this.nav.resume(); } }
  sleep(_p: PageView) { this.dropToast(); this.nav.suspend(); }

  private home() {
    if (this.nav.ended) return;
    if (this.nav.starting) { this.nav.whenStarted(() => this.home()); return; }
    if (this.nav.active) this.shell.home();
  }

  private add(p: PageView, below: PageView | undefined, how: How) {
    if (p.sheet) {
      const veil = div(`ph-veil${p.el.classList.contains('ph-alert') ? ' ph-veil-alert' : ''}`, p.el);
      veil.addEventListener('click', (e) => { if (e.target === veil && p.visible) p.dismiss(); });
      this.raised.push({ page: p, veil });
      this.el.insertBefore(veil, this.pill ?? null);
      if (how === 'raise') this.stage.raise(p.el);
      return;
    }
    const i = this.nav.pages.indexOf(p), above = this.nav.pages[i + 1];
    if (above) { p.el.hidden = true; p.el.inert = true; this.el.insertBefore(p.el, above.el); }
    else this.el.insertBefore(p.el, this.raised[0]?.veil ?? this.pill ?? null);
    if (how === 'push' && below) this.stage.push(p.el, below.el);
  }
  private remove(p: PageView, below: PageView | undefined, how: How) {
    if (p.sheet) {
      const i = this.raised.findIndex((r) => r.page === p);
      if (i < 0) return;
      const [r] = this.raised.splice(i, 1);
      r.veil.classList.add('out'); r.veil.inert = true;
      if (how === 'lower') this.stage.lower(p.el, p.sheetCtl?.drop ?? 0, () => r.veil.remove());
      else r.veil.remove();
      return;
    }
    p.el.inert = true;
    if (how === 'pop' && below && this.nav.pages[this.nav.pages.length - 1] === below) {
      below.el.hidden = false;
      this.stage.pop(p.el, below.el);
    } else p.el.remove();
  }
  private arrange() {
    if (this.nav.ended) return;
    const pages = this.nav.pages, top = pages[pages.length - 1];
    if (top) {
      this.last = this.nav.top;
      top.el.hidden = false;
      if (!this.stage.busy) for (const p of pages) if (p !== top) { p.el.hidden = true; p.el.inert = true; }
    }
    this.stackSheets();
  }
  stackSheets() {
    const n = this.raised.length;
    let covered = 0;
    for (let i = n - 1; i >= 0; i--) {
      const r = this.raised[i], c = r.page.sheetCtl;
      r.page.el.style.setProperty('--ph-behind', String(Math.min(covered, 2)));
      r.page.el.classList.toggle('ph-behind', covered > 0);
      if (c && c.tall && !c.lowered) covered++;
    }
    const top = this.nav.pages[this.nav.pages.length - 1];
    for (const p of this.nav.pages) p.el.classList.toggle('ph-behind', p === top && covered > 0);
    this.el.classList.toggle('ph-stacked', covered > 0);
    let again = false;
    for (const r of this.raised) if (r.page.paintChrome(covered > 0)) again = true;
    if (again) this.changed();
  }
  retitled(p: PageView) {
    const i = this.nav.pages.indexOf(p), above = i >= 0 ? this.nav.pages[i + 1] : undefined;
    above?.moved(i + 1, p.name);
  }

  push(spec: PageSpec) { return this.nav.push(spec); }
  replace(spec: PageSpec) { return this.nav.replace(spec); }
  back() { this.nav.back(); }
  drop(p: PageView) { this.nav.close(p); }
  popToRoot() { this.nav.popToRoot(); }
  sheet(spec: PageSpec) { return this.nav.sheet(spec); }

  confirm(o: { title: string; text?: string; action: string; cancel?: string; destructive?: boolean; run(): void }) {
    if (!o || this.nav.ended || this.asking) return;
    let done = false;
    const answer = (p: Page, yes: boolean) => {
      if (done) return;
      done = true;
      p.close();
      if (yes && typeof o.run === 'function') guard(() => o.run(), undefined, this.nav.report);
    };
    const btn = (label: string, cls: string, key: string, run: () => void, auto = false) => tap(div(`ph-btn ph-plain ph-alert-btn ${cls}`, div('', str(label))), run, { key, autofocus: auto });
    this.asking = true;
    try {
      const p = this.sheet({
        style: 'full', className: 'ph-alert',
        onClose: () => { done = true; },
        build: (pg) => [
          div('ph-alert-box',
            div('ph-alert-text', div('ph-alert-title', str(o.title)), o.text ? div('ph-alert-msg', str(o.text)) : null),
            btn(o.action || 'OK', o.destructive ? 'ph-alert-bad' : 'ph-alert-go', 'confirm', () => answer(pg, true))),
          div('ph-alert-box ph-alert-cancel', btn(o.cancel ?? 'Cancel', 'ph-alert-no', 'cancel', () => answer(pg, false), true)),
        ],
      });
      p.el.setAttribute('role', 'alertdialog');
      p.el.setAttribute('aria-modal', 'true');
      p.el.setAttribute('aria-label', str(o.title));
    } finally { this.asking = false; }
  }

  toast(text: string, g?: Glyph) {
    text = str(text);
    if (!text || this.nav.ended) return;
    if (this.pill && this.pillText === text) {
      this.pillLeft = toastTime(text);
      flourish(this.pill.firstElementChild!, [{ transform: 'scale(1.06)' }, { transform: 'scale(1)' }], 260);
      return;
    }
    this.dropToast();
    const icon = g ? guard<SVGSVGElement | null>(() => glyph(g), null) : null;
    const body = div('ph-toast-pill', icon, div('ph-toast-text', text));
    this.pill = div('ph-toast', body);
    this.pill.setAttribute('role', 'status');
    this.pillText = text;
    this.pillLeft = toastTime(text);
    this.placeToast();
    this.el.append(this.pill);
    flourish(body, [{ opacity: 0, transform: 'translateY(16px) scale(0.92)' }, { opacity: 1, transform: 'none' }], 340);
  }
  private placeToast() {
    if (!this.pill) return;
    const t = this.nav.top;
    let low = 0;
    if (t) {
      if (t.el.classList.contains('ph-alert')) low = t.el.offsetHeight - 20;
      else for (const c of t.el.children) if ((c.classList.contains('ph-footer') || c.classList.contains('ph-tabbar')) && !(c as HTMLElement).hidden) low += (c as HTMLElement).offsetHeight;
    }
    this.pill.style.bottom = `${low ? Math.min(low + 12, 420) : 40}px`;
  }
  private dropToast(fade = false) {
    const p = this.pill;
    if (!p) return;
    this.pill = undefined; this.pillText = '';
    if (fade) flourish(p.firstElementChild!, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(0.96)' }], 220, () => p.remove(), false);
    else p.remove();
  }

  leave(then?: () => void) {
    if (this.leaving) return;
    if (this.nav.starting) { this.leaving = true; this.nav.whenStarted(() => { this.leaving = false; this.leave(then); }); return; }
    if (this.nav.ended || !this.nav.active) {
      if (then && !this.os.phone.current) guard(then, undefined, this.nav.report);
      return;
    }
    this.leaving = true;
    try { this.shell.leave(then); } finally { this.leaving = false; }
  }
  onEnd(fn: () => void) { if (typeof fn === 'function') this.nav.onEnd(fn); }
  frame(dt: number) {
    this.nav.front?.frame(dt);
    if (this.pill && (this.pillLeft -= dt) <= 0) this.dropToast(true);
  }
  end() {
    if (this.nav.ended) return;
    this.last = this.nav.top ?? this.last;
    this.dropToast();
    this.nav.end();
    this.raised = [];
  }
}

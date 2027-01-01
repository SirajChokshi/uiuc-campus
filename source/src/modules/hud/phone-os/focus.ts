import type { TapOptions } from './api.ts';
import { filled } from './nav-scheme.ts';
import { aim, axis, insetEnd, insetTop, scaleOf, scrollTo, ways } from './nav-scroll.ts';
import { carry, entry, isVert, nearest, pageStep, plan, restore, revealAt, signOf, viewOf, type Box, type Dir, type Mark } from './nav-spatial.ts';

export interface Tappable extends TapOptions { run(): void }
const taps = new WeakMap<Element, Tappable>();
const owners = new WeakMap<Element, Focus>();
export const hooks = { sound: (_n: string) => {}, after: () => {} };

export const tapOf = (el: Element | null | undefined) => (el ? taps.get(el) : undefined);

export function activate(el: Element | null | undefined) {
  const t = tapOf(el);
  if (!t) return false;
  if (t.disabled) { hooks.sound('error'); return true; }
  hooks.sound('tap');
  try { t.run(); } catch (e) { console.error('[phone]', e); }
  return true;
}

export function tap<E extends HTMLElement>(el: E, run: () => void, o: TapOptions = {}): E {
  const had = taps.has(el);
  taps.set(el, { ...o, run });
  el.setAttribute('data-tap', '');
  if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
  if (o.key !== undefined && o.key !== null && o.key !== '') el.setAttribute('data-key', String(o.key));
  if (o.label) el.setAttribute('aria-label', filled(o.label));
  if (o.autofocus) el.setAttribute('data-autofocus', '');
  el.classList.toggle('ph-off', !!o.disabled);
  if (o.disabled) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
  if (!had) {
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      for (let p: Element | null = el; p; p = p.parentElement) { const f = owners.get(p); if (f) { f.point(el); break; } }
      activate(el); hooks.after();
    });
  }
  return el;
}

export type { Box, Dir, Mark };
export { nearest };

const CHROME = '.ph-nav,.ph-tabbar';
const ZONES = ['top', 'main', 'foot', 'tabs'] as const;
type Zone = (typeof ZONES)[number];

interface Item { el: HTMLElement; box: Box; ys: HTMLElement[]; xs: HTMLElement[]; zone: Zone | '' }

class Scene {
  items: Item[] = [];
  private k: number;
  private o: DOMRect;
  private known = new Map<HTMLElement, { x: boolean; y: boolean }>();
  private root: HTMLElement;
  constructor(root: HTMLElement, els: HTMLElement[]) {
    this.root = root;
    this.o = root.getBoundingClientRect();
    this.k = scaleOf(root, this.o);
    for (const el of els) {
      const ys: HTMLElement[] = [], xs: HTMLElement[] = [];
      let zone: Zone | '' = '';
      for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
        const w = this.ways(p);
        if (w.y) ys.push(p);
        if (w.x) xs.push(p);
        if (!zone && p.dataset.zone) zone = p.dataset.zone as Zone;
      }
      this.items.push({ el, box: this.box(el, ys, xs), ys, xs, zone });
    }
  }
  ways(p: HTMLElement) {
    let w = this.known.get(p);
    if (!w) this.known.set(p, (w = ways(p)));
    return w;
  }
  raw(el: HTMLElement): Box {
    const r = el.getBoundingClientRect(), k = this.k;
    return { left: (r.left - this.o.left) / k, right: (r.right - this.o.left) / k, top: (r.top - this.o.top) / k, bottom: (r.bottom - this.o.top) / k };
  }
  box(el: HTMLElement, ys: HTMLElement[], xs: HTMLElement[]): Box {
    const b = this.raw(el);
    for (const s of ys) { const d = aim(s) - s.scrollTop; b.top -= d; b.bottom -= d; }
    for (const s of xs) { const d = aim(s, 'x') - s.scrollLeft; b.left -= d; b.right -= d; }
    return b;
  }
  view(s: HTMLElement): Box {
    const b = this.raw(s);
    return { ...b, top: b.top + insetTop(s), bottom: b.bottom - insetEnd(s) };
  }
  seen(it: Item, from: Item | null): Box {
    const b = { ...it.box };
    for (const s of it.ys) if (!from?.ys.includes(s)) {
      const v = this.view(s), h = Math.min(b.bottom - b.top, v.bottom - v.top);
      const t = Math.min(Math.max(b.top, v.top), v.bottom - h);
      b.top = t; b.bottom = t + h;
    }
    for (const s of it.xs) if (!from?.xs.includes(s)) {
      const v = this.raw(s), w = Math.min(b.right - b.left, v.right - v.left);
      const l = Math.min(Math.max(b.left, v.left), v.right - w);
      b.left = l; b.right = l + w;
    }
    return b;
  }
  shows(it: Item, slack = 0) {
    for (const s of it.ys) { const v = this.view(s); if (it.box.bottom < v.top - slack || it.box.top > v.bottom + slack) return false; }
    for (const s of it.xs) { const v = this.raw(s); if (it.box.right < v.left - slack || it.box.left > v.right + slack) return false; }
    return true;
  }
  range(it: Item, s: HTMLElement): [number, number] {
    const off = aim(s) - this.raw(s).top, b = this.seen(it, { ...it, ys: [s] });
    return [b.top + off, b.bottom + off];
  }
}

const labelOf = (el: HTMLElement) => (el.getAttribute('aria-label') || el.querySelector('.ph-row-title')?.textContent || el.textContent || '').trim().slice(0, 60);
const zoneOf = (el: Element, root: Element) => {
  const z = el.closest<HTMLElement>('[data-zone]');
  if (z && root.contains(z)) return z.dataset.zone!;
  const s = el.closest('[data-scroll]');
  return s && root.contains(s) ? 'scroll' : '';
};
function marks(els: HTMLElement[], root: Element): Mark[] {
  const n = new Map<string, number>();
  return els.map((el) => {
    const zone = zoneOf(el, root), index = n.get(zone) ?? 0;
    n.set(zone, index + 1);
    return { key: el.getAttribute('data-key'), label: labelOf(el), zone, index };
  });
}

export class Focus {
  el: HTMLElement | null = null;
  main: HTMLElement | null = null;
  paged = false;
  private root: HTMLElement;
  private col: number | undefined;
  private back: HTMLElement | null = null;
  private last: Mark | null = null;
  constructor(root: HTMLElement) { this.root = root; owners.set(root, this); }

  items(): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const e of this.root.querySelectorAll<HTMLElement>('[data-tap]')) {
      const off = e.closest('[hidden],[inert]');
      if (off && off !== this.root && this.root.contains(off)) continue;
      if (e.getClientRects().length > 0) out.push(e);
    }
    return out;
  }
  set(el: HTMLElement | null, scroll = true) {
    if (this.el && this.el !== el) this.el.classList.remove('ph-focus');
    this.el = el;
    this.col = undefined;
    if (!el) { this.last = null; return; }
    el.classList.add('ph-focus');
    if (scroll) reveal(el);
  }
  point(el: HTMLElement) { if (this.paged && this.el !== el && !el.closest('.ph-tabbar')) this.set(el, false); }

  start(mode: 'first' | 'last' | 'none' = 'first', within?: HTMLElement) {
    const all = this.items();
    const auto = all.find((e) => e.hasAttribute('data-autofocus') && !tapOf(e)?.disabled) ?? all.find((e) => e.hasAttribute('data-autofocus'));
    if (auto) return this.set(auto, false);
    if (mode === 'none') return this.set(null);
    const inner = within ? all.filter((e) => within.contains(e)) : all;
    const pool = inner.length ? inner : all.filter((e) => !e.closest(CHROME));
    const ok = pool.filter((e) => !tapOf(e)?.disabled), list = ok.length ? ok : pool;
    this.set((mode === 'last' ? list[list.length - 1] : list[0]) ?? null, false);
  }

  private go(to: HTMLElement, d?: Dir, from?: Box, box?: Box) {
    const col = d && from && box ? carry(this.col, from, box, d) : undefined;
    if (this.el && this.main?.contains(this.el) && !this.main.contains(to)) this.back = this.el;
    this.set(to);
    this.col = col;
    hooks.sound('move');
    return true;
  }
  private slide(s: HTMLElement, to: number) { scrollTo(s, to); return true; }

  move(d: Dir): boolean {
    const all = this.items();
    if (!all.length) return this.main && isVert(d) ? this.drift(this.main, signOf(d)) : false;
    const cur = this.el && all.includes(this.el) ? this.el : null;
    if (!cur) return this.enter(all, d);
    const t = tapOf(cur);
    if (t?.adjust && !isVert(d)) {
      if (!t.disabled) { try { t.adjust(d === 'left' ? -1 : 1); hooks.sound('toggle'); } catch (e) { console.error('[phone]', e); } }
      return true;
    }
    const sc = new Scene(this.root, all), me = sc.items[all.indexOf(cur)];
    return isVert(d) ? this.vert(sc, me, d as 'up' | 'down') : this.side(sc, me, d);
  }

  private drift(s: HTMLElement, sign: 1 | -1) {
    if (!ways(s).y) return false;
    const st = plan(axis(s), sign, null, null);
    return st.kind === 'scroll' && this.slide(s, st.to);
  }

  private enter(all: HTMLElement[], d: Dir): boolean {
    const sc = new Scene(this.root, all);
    const body = sc.items.filter((i) => !i.el.closest(CHROME));
    const shown = body.filter((i) => sc.shows(i));
    const ok = shown.filter((i) => !tapOf(i.el)?.disabled);
    let pool = ok.length ? ok : shown;
    if (this.main && isVert(d)) {
      const inMain = pool.filter((i) => i.zone === 'main');
      if (inMain.length) pool = inMain;
      else {
        const sign = signOf(d), ahead = sc.items.filter((i) => i.zone === 'main').map((i) => sc.range(i, this.main!));
        const v = axis(this.main), { lo, hi } = viewOf(v);
        const next = sign > 0 ? ahead.filter((r) => r[0] >= hi).sort((a, b) => a[0] - b[0])[0] : ahead.filter((r) => r[1] <= lo).sort((a, b) => b[1] - a[1])[0];
        if (ways(this.main).y) {
          const st = plan(v, sign, null, next ?? null);
          if (st.kind === 'scroll') return this.slide(this.main, st.to);
          if (st.kind === 'move' && next) pool = sc.items.filter((i) => i.zone === 'main' && sc.range(i, this.main!)[0] === next[0]);
        }
        if (pool[0]?.zone !== 'main') {
          const z = this.zoneAfter(sc, 'main', sign);
          if (z.length) pool = z;
        }
      }
    }
    if (!pool.length) pool = body.length ? body : sc.items;
    if (!pool.length) return false;
    const pick = this.edge(sc, pool, d === 'up' ? 'up' : 'down');
    return pick ? this.go(pick.el) : false;
  }

  private edge(sc: Scene, pool: Item[], d: 'up' | 'down', x?: number): Item | undefined {
    if (!pool.length) return undefined;
    if (pool[0].zone === 'tabs') return pool.find((i) => i.el.getAttribute('aria-selected') === 'true') ?? pool[0];
    const boxes = pool.map((i) => sc.seen(i, null));
    if (x === undefined) {
      const sorted = pool.map((it, i) => ({ it, b: boxes[i] })).sort((a, b) => (Math.abs(a.b.top - b.b.top) > 8 ? a.b.top - b.b.top : a.b.left - b.b.left));
      return (d === 'down' ? sorted[0] : sorted[sorted.length - 1]).it;
    }
    return pool[Math.max(0, entry(boxes, x, d))];
  }

  private zoneAfter(sc: Scene, z: Zone, sign: 1 | -1): Item[] {
    for (let i = ZONES.indexOf(z) + sign; i >= 0 && i < ZONES.length; i += sign) {
      const got = sc.items.filter((it) => it.zone === ZONES[i]);
      if (got.length) return got;
    }
    return [];
  }

  private pick(sc: Scene, me: Item, pool: Item[], d: Dir): Item | undefined {
    const i = nearest(me.box, pool.map((it) => sc.seen(it, me)), d, this.col);
    return i < 0 ? undefined : pool[i];
  }

  private vert(sc: Scene, me: Item, d: 'up' | 'down'): boolean {
    const sign = signOf(d);
    const outer = me.ys[me.ys.length - 1];
    if (outer && !sc.shows({ ...me, xs: [] }, 40)) {
      const here = sc.items.filter((i) => i.ys.includes(outer) && sc.shows(i, -12));
      const it = this.edge(sc, here, d, this.col ?? (me.box.left + me.box.right) / 2);
      if (it) return this.go(it.el);
      if (this.drift(outer, sign)) return true;
    }
    let rest = sc.items.filter((i) => i !== me && i.zone === me.zone);
    for (const s of me.ys) {
      const inside = rest.filter((i) => i.ys.includes(s));
      const to = this.pick(sc, me, inside, d);
      const st = plan(axis(s), sign, sc.range(me, s), to ? sc.range(to, s) : null);
      if (st.kind === 'scroll') return this.slide(s, st.to);
      if (st.kind === 'move' && to) return this.go(to.el, d, me.box, to.box);
      rest = rest.filter((i) => !i.ys.includes(s));
    }
    const to = this.pick(sc, me, rest, d);
    if (to) return this.go(this.into(sc, me, to, d), d, me.box, to.box);
    if (!me.zone) return false;

    const x = this.col ?? (me.box.left + me.box.right) / 2;
    for (let i = ZONES.indexOf(me.zone) + sign; i >= 0 && i < ZONES.length; i += sign) {
      const z = ZONES[i], group = sc.items.filter((it) => it.zone === z);
      if (z === 'main' && this.main) {
        const m = this.main, v = axis(m), { lo, hi } = viewOf(v);
        const kept = group.find((it) => it.el === this.back && sc.shows(it));
        if (kept) return this.go(kept.el);
        const shown = group.filter((it) => sc.shows(it, -8));
        if (shown.length) { const it = this.edge(sc, shown, d, x)!; return this.go(it.el, d, me.box, it.box); }
        if (ways(m).y) {
          const rs = group.map((it) => ({ it, r: sc.range(it, m) }));
          const next = (sign > 0 ? rs.filter((q) => q.r[0] >= hi - 8).sort((a, b) => a.r[0] - b.r[0]) : rs.filter((q) => q.r[1] <= lo + 8).sort((a, b) => b.r[1] - a.r[1]))[0];
          const st = plan(v, sign, sign > 0 ? [lo - 1, lo] : [hi, hi + 1], next ? next.r : null);
          if (st.kind === 'scroll') return this.slide(m, st.to);
          if (next) return this.go(next.it.el);
        }
        continue;
      }
      const it = this.edge(sc, group, d, x);
      if (it) return this.go(it.el, d, me.box, it.box);
    }
    return false;
  }

  private into(sc: Scene, me: Item, to: Item, d: 'up' | 'down'): HTMLElement {
    const s = to.ys.find((q) => !me.ys.includes(q));
    if (!s || sc.shows(to)) return to.el;
    const shown = sc.items.filter((i) => i.ys.includes(s) && sc.shows(i));
    return this.edge(sc, shown, d, this.col ?? (me.box.left + me.box.right) / 2)?.el ?? to.el;
  }

  private side(sc: Scene, me: Item, d: Dir): boolean {
    let rest = sc.items.filter((i) => i !== me && i.zone === me.zone);
    for (const s of me.xs) {
      const inside = rest.filter((i) => i.xs.includes(s));
      const to = this.pick(sc, me, inside, d);
      if (to) return this.go(to.el, d, me.box, to.box);
      rest = rest.filter((i) => !i.xs.includes(s));
    }
    rest = rest.filter((i) => i.xs.every((s) => me.xs.includes(s)) || sc.shows(i));
    const to = this.pick(sc, me, rest, d);
    return to ? this.go(to.el, d, me.box, to.box) : false;
  }

  page(sign: 1 | -1, whole = false): boolean {
    const s = this.main;
    if (!s || !ways(s).y) return false;
    const v = axis(s), { lo, hi } = viewOf(v);
    scrollTo(s, whole ? (sign > 0 ? v.max : 0) : v.at + sign * Math.max(pageStep(v), (hi - lo) * 0.8));
    if (this.el && s.contains(this.el)) {
      const sc = new Scene(this.root, this.items());
      const me = sc.items.find((i) => i.el === this.el);
      if (me && (whole || !sc.shows(me, -12))) {
        const it = this.edge(sc, sc.items.filter((i) => s.contains(i.el) && sc.shows(i, -12)), whole && sign > 0 ? 'up' : 'down');
        if (it) this.set(it.el, false);
      }
    }
    return true;
  }

  visible(within: HTMLElement): HTMLElement[] {
    const sc = new Scene(this.root, this.items().filter((e) => within.contains(e)));
    return sc.items.filter((i) => sc.shows(i, -8)).map((i) => i.el);
  }

  mark(): Mark | null {
    const all = this.items(), i = this.el ? all.indexOf(this.el) : -1;
    return i >= 0 ? marks(all, this.root)[i] : null;
  }
  recall(m: Mark | null): boolean {
    if (!m) return false;
    const all = this.items(), k = restore(m, marks(all, this.root));
    if (k < 0) return false;
    this.set(all[k], false);
    return true;
  }

  keep(): () => void {
    const el = this.el;
    if (!el) return () => {};
    const before = this.items(), i = before.indexOf(el);
    const was = i >= 0 ? marks(before, this.root)[i] : this.last ?? { key: el.getAttribute('data-key'), label: labelOf(el), zone: zoneOf(el, this.root), index: 0 };
    this.last = was;
    const col = this.col;
    return () => {
      if (this.el !== el && this.el && this.root.contains(this.el)) return;
      const all = this.items();
      if (all.includes(el)) { el.classList.add('ph-focus'); return; }
      el.classList.remove('ph-focus');
      const k = restore(was, marks(all, this.root));
      this.el = null;
      this.set(k >= 0 ? all[k] : null, false);
      if (k >= 0) this.col = col; else this.last = was;
    };
  }
}

export function reveal(el: HTMLElement, smooth = true) {
  let shiftY = 0, shiftX = 0;
  const r = el.getBoundingClientRect();
  for (let s = el.parentElement; s; s = s.parentElement) {
    if (owners.has(s)) break;
    const w = ways(s);
    if (!w.x && !w.y) continue;
    const b = s.getBoundingClientRect(), k = scaleOf(s, b);
    const kin = [...s.querySelectorAll<HTMLElement>('[data-tap]')].filter((e) => e !== el && e.getClientRects().length > 0).map((e) => e.getBoundingClientRect());
    if (w.y) {
      const v = axis(s), a = (r.top - b.top) / k + s.scrollTop - shiftY, z = a + r.height / k;
      const to = revealAt(v, a, z, { first: !kin.some((q) => q.bottom <= r.top + 4), last: !kin.some((q) => q.top >= r.bottom - 4) });
      scrollTo(s, to, 'y', smooth);
      shiftY += to - s.scrollTop;
    }
    if (w.x) {
      const v = axis(s, 'x'), a = (r.left - b.left) / k + s.scrollLeft - shiftX, z = a + r.width / k;
      const to = revealAt(v, a, z, { margin: 24, first: !kin.some((q) => q.right <= r.left + 4), last: !kin.some((q) => q.left >= r.right - 4) });
      scrollTo(s, to, 'x', smooth);
      shiftX += to - s.scrollLeft;
    }
  }
}

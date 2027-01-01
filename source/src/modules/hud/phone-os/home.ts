import type { Control, Params, PhoneApp, WidgetSpec } from './api.ts';
import { Focus, hooks, tap, type Dir } from './focus.ts';
import { aimOf, badgeText, bands, choose, drag, enter, fit, isWide, labelSize, layout, metrics, rect, recover, settle, step, widgetOf, type Layout, type Metrics, type Slot } from './home-layout.ts';
import { appIcon, color, div, el, put } from './kit.ts';
import { anim, motion } from './motion.ts';
import { arrange, badgeOf, safe, type OS } from './os.ts';
import { frost } from './wallpaper.ts';

const MEMORY = 'home.focus';
const SPRING = 'cubic-bezier(0.3, 1.4, 0.5, 1)';

interface Item {
  app: PhoneApp;
  slot: Slot;
  el: HTMLElement;
  root: HTMLElement;
  face: HTMLElement;
  label?: HTMLElement;
  badge?: HTMLElement;
  count: number;
  body?: HTMLElement;
  spec?: WidgetSpec;
  live: string;
  name: string;
}

class HomeFocus extends Focus {
  private home: Home;
  constructor(root: HTMLElement, home: Home) { super(root); this.home = home; }
  override items() { return this.home.focusable(); }
  override set(e: HTMLElement | null, scroll = true) { super.set(this.home.aim(e, scroll), false); }
  override move(d: Dir) { return this.home.move(d); }
  override start(mode: 'first' | 'last' | 'none' = 'first') {
    if (mode === 'none') return this.set(null);
    const all = this.items();
    this.set(mode === 'last' ? all[all.length - 1] ?? null : this.home.entry(), false);
  }
  place(e: HTMLElement | null) { super.set(e, false); }
}

type Launch = (id: string, from: HTMLElement, params?: Params) => void;

const px = (n: number) => `${n}px`;
function box(e: HTMLElement, x: number, y: number, w?: number, h?: number) {
  e.style.left = px(x); e.style.top = px(y);
  if (w !== undefined) e.style.width = px(w);
  if (h !== undefined) e.style.height = px(h);
}

export class Home {
  readonly el = div('ph-home');
  readonly nav: Focus = new HomeFocus(this.el, this);
  page = 0;
  private os: OS;
  private launch: Launch;
  private view = div('ph-home-view');
  private track = div('ph-home-track');
  private dots = div('ph-home-dots');
  private pill = div('ph-home-pill');
  private dock = div('ph-dock');
  private glass = div('ph-dock-frost');
  private tray = div('ph-dock-glass', this.glass);
  private items = new Map<string, Item>();
  private byEl = new WeakMap<Element, Item>();
  private sheets: HTMLElement[] = [];
  private plan: Layout = layout([], [], 6);
  private m: Metrics = metrics();
  private sig = '';
  private look = '';
  private last: string | null = null;
  private saved: string | null = null;
  private column?: number;
  private via: string | null = null;
  private front: string | null = null;
  private wheel = { sum: 0, at: 0, turned: -1e9, held: false };
  private swipe?: { id: number; x: number; y: number; k: number; dx: number; v: number; t: number; on: boolean };
  private swiped = false;

  constructor(os: OS, launch: Launch) {
    this.os = os; this.launch = launch;
    this.el.classList.toggle('ph-home-still', this.still);
    this.view.append(this.track);
    this.dots.append(this.pill);
    this.dock.append(this.tray);
    this.el.append(this.view, this.dots, this.dock);
    this.pointer();
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (this.el.clientWidth && this.sig) this.update(); }).observe(this.el);
    const ev = os.ctx?.events;
    ev?.on('phone:close', () => { this.remember(); this.swipe = undefined; this.el.classList.remove('ph-swiping'); this.show(this.page, false); });
    ev?.on('phone:app', ({ app }) => {
      this.front = app;
      if (app) {
        if (this.via !== `w:${app}`) this.via = null;
        const it = this.items.get(app);
        if (it) { this.last = this.via ?? app; this.follow(it.slot, false); }
        this.remember();
      } else this.via = null;
    });
  }

  get pages() { return this.plan.pages.length; }
  private get still() { return this.os.still || motion.still; }
  private get focus() { return this.nav as HomeFocus; }
  private get current() { return this.nav.el ? this.byEl.get(this.nav.el) : undefined; }

  iconOf(id: string) {
    const via = this.via === `w:${id}` ? this.items.get(this.via) : undefined;
    return (via ?? this.items.get(id))?.face;
  }

  update(force = false) {
    if (!this.sig) {
      const kept = this.os.phone.load<unknown>(MEMORY, null);
      this.last = this.saved = typeof kept === 'string' ? kept : null;
    }
    const { dock, grid } = arrange(this.os.apps.values());
    const groups = bands([...grid, ...dock]);
    const w = this.el.clientWidth || this.m.w, h = this.el.clientHeight || this.m.h;
    const sig = `${w}x${h}|${grid.map((a) => a.id).join()}|${dock.map((a) => a.id).join()}|${groups.map((g) => g.map((a) => `${a.id}${isWide(a) ? '+' : ''}`).join()).join(';')}`;
    let stale = sig !== this.sig;
    if (!stale) for (const a of [...grid, ...dock]) { const it = this.items.get(a.id); if (!it || it.app !== a || it.name !== a.name) { stale = true; break; } }
    if (stale) { this.sig = sig; this.build(grid, dock, groups, w, h); }
    this.paint();
    for (const it of this.items.values()) {
      if (it.body) this.refresh(it, force);
      else this.badge(it, badgeOf(it.app), !force && !stale);
    }
    if (!this.current) this.restore();
  }

  go(page: number, animate = true) {
    const to = Math.max(0, Math.min(this.pages - 1, page));
    const from = this.current?.slot;
    this.show(to, animate);
    if (from && from.page >= 0 && from.page !== to) {
      const s = enter(this.plan, to, from);
      this.focusOn(s ?? this.plan.dock[0]);
    } else if (!from) this.focusOn(enter(this.plan, to));
    return to;
  }

  control(c: Control | null, repeat = false) {
    if ((c !== 'prev' && c !== 'next') || this.pages < 2) return false;
    if (repeat) return true;
    const was = this.page;
    if (this.go(was + (c === 'next' ? 1 : -1)) !== was) hooks.sound('move');
    return true;
  }


  focusable() { return [...(this.plan.pages[this.page] ?? []), ...this.plan.dock].map((s) => this.items.get(s.key)!.el); }
  entry() { const s = enter(this.plan, this.page); return s ? this.items.get(s.key)!.el : null; }

  aim(e: HTMLElement | null, scroll: boolean) {
    if (!e) return e;
    let it = this.byEl.get(e) ?? this.byEl.get(e.closest('[data-home]') ?? e);
    if (!it) return e;
    if (scroll && this.via === `w:${it.slot.id}` && it.slot.kind === 'app') it = this.items.get(this.via) ?? it;
    this.note(it.slot);
    this.follow(it.slot, false);
    return it.el;
  }

  move(d: Dir) {
    const it = this.current;
    if (!it || (it.slot.page >= 0 && it.slot.page !== this.page)) { this.focusOn(enter(this.plan, this.page)); return !!this.nav.el; }
    const to = step(this.plan, it.slot, d, this.page, this.column);
    if (!to) return false;
    const turned = to.page !== this.page;
    if (turned) this.show(to.page, true);
    const keep = d === 'up' || d === 'down' ? this.column : undefined;
    this.focusOn(to.slot, keep);
    hooks.sound('move');
    return true;
  }

  private note(s: Slot, column?: number) { this.last = s.key; this.column = aimOf(s, column); }
  private focusOn(s: Slot | undefined, column?: number) {
    const it = s && this.items.get(s.key);
    if (it) this.note(it.slot, column);
    this.focus.place(it?.el ?? null);
  }
  private restore(was?: Slot) {
    const s = recover(this.plan, this.last, was, this.page);
    if (s) this.follow(s, false);
    this.focusOn(s);
  }
  private remember() {
    if (this.last === this.saved || !this.last) return;
    this.saved = this.last;
    this.os.phone.store(MEMORY, this.last);
  }
  private follow(s: Slot, animate: boolean) { if (s.page >= 0 && s.page !== this.page) this.show(s.page, animate); }


  private build(grid: PhoneApp[], dock: PhoneApp[], groups: PhoneApp[][], w: number, h: number) {
    const was = this.current?.slot;
    const top = parseFloat(getComputedStyle(this.el).getPropertyValue('--ph-top')) || 50;
    const m = (this.m = choose(metrics(w, h, top, dock.length > 0), metrics(w, h, top, dock.length > 0, true), grid.length, groups));
    const plan = (this.plan = layout(grid, dock, m.rows, groups));
    const apps = new Map([...grid, ...dock].map((a) => [a.id, a]));
    const s = this.el.style;
    s.setProperty('--hm-icon', px(m.icon)); s.setProperty('--hm-gap', px(m.gap)); s.setProperty('--hm-line', px(m.line));
    s.setProperty('--hm-room', px(m.dx));

    while (this.sheets.length > plan.pages.length) this.sheets.pop()!.remove();
    while (this.sheets.length < plan.pages.length) {
      const p = div('ph-home-page');
      p.style.left = `${this.sheets.length * 100}%`;
      this.sheets.push(p); this.track.append(p);
    }

    const old = this.items;
    this.items = new Map();
    for (const slot of plan.all.values()) {
      const app = apps.get(slot.id)!;
      let it = old.get(slot.key);
      if (!it || it.app !== app || it.name !== app.name || it.slot.kind !== slot.kind || (it.slot.page < 0) !== (slot.page < 0)) it = slot.kind === 'app' ? this.cell(app, slot) : this.widget(app, slot);
      it.slot = slot;
      this.items.set(slot.key, it);
      const r = rect(m, slot);
      const host = slot.page < 0 ? this.dock : this.sheets[slot.page];
      if (slot.page < 0) box(it.root, r.x - m.dock.x, r.y - m.dock.y, r.w, r.h);
      else box(it.root, r.x, r.y, r.w, r.h + (it.body && m.bare ? 0 : m.gap + m.line));
      if (it.root.parentElement !== host) host.append(it.root);
      if (it.body) { it.face.parentElement!.style.height = px(r.h); it.label!.hidden = !!m.bare; this.fitIn(it); }
      if (it.label) {
        const size = labelSize(app.name, Math.max(m.dx, r.w) - 10);
        it.label.style.fontSize = size < 12 ? px(size) : '';
      }
    }
    for (const [k, it] of old) if (this.items.get(k) !== it) it.root.remove();

    this.dock.hidden = !dock.length;
    box(this.dock, m.dock.x, m.dock.y, m.dock.w, m.dock.h);
    this.dock.style.borderRadius = px(m.dock.r);
    box(this.glass, -m.dock.x, -m.dock.y, m.w, m.h);
    this.dots.style.top = px(m.dots);

    this.dots.hidden = plan.pages.length < 2;
    if (this.pill.childElementCount !== plan.pages.length) {
      this.pill.replaceChildren(...plan.pages.map((_, i) => {
        const d = el('i');
        d.addEventListener('click', (e) => { e.stopPropagation(); if (i !== this.page) { hooks.sound('move'); this.go(i); } });
        return d;
      }));
    }
    this.show(Math.min(this.page, plan.pages.length - 1), false);
    this.restore(was);
    const front = this.front && this.os.phone.current === this.front ? plan.all.get(this.front) : undefined;
    if (front) this.follow(front, false);
  }

  private open(it: Item) {
    this.via = it.body ? it.slot.key : null;
    this.note(it.slot);
    this.focus.place(it.el);
    this.remember();
    const spec = it.spec && (widgetOf(it.app) ?? it.spec);
    this.launch(it.app.id, it.face, spec?.params ? safe(() => spec.params!(), undefined) ?? undefined : undefined);
    if (this.os.phone.current !== it.app.id) this.via = null;
  }

  private item(app: PhoneApp, slot: Slot, e: HTMLElement, face: HTMLElement, label?: HTMLElement, root = e): Item {
    const it: Item = { app, slot, el: e, root, face, label, count: 0, live: '', name: app.name };
    e.dataset.home = slot.key;
    tap(e, () => this.open(it), { key: slot.key, label: app.name });
    this.byEl.set(e, it);
    return it;
  }

  private cell(app: PhoneApp, slot: Slot) {
    const ic = appIcon(app.icon);
    const label = slot.page < 0 ? undefined : div('ph-cell-name', app.name);
    const c = div('ph-cell', div('ph-cell-icon', ic), label);
    c.dataset.app = app.id;
    return this.item(app, slot, c, ic, label);
  }

  private widget(app: PhoneApp, slot: Slot) {
    const body = div(`ph-widget ph-w-${slot.kind}`);
    const face = div('ph-wface', body);
    const label = div('ph-cell-name', app.name);
    const c = div(`ph-wcell ph-wcell-${slot.kind}`, face, label);
    c.dataset.widget = app.id;
    c.style.setProperty('--ph-tint', color(app.tint ?? 'blue'));
    const it = this.item(app, slot, body, body, label, c);
    label.addEventListener('click', (e) => { e.stopPropagation(); body.click(); });
    it.body = body;
    it.spec = widgetOf(app);
    it.live = this.liveOf(it);
    this.fill(it);
    return it;
  }

  private liveOf(it: Item) { return String(safe(() => it.spec?.live?.() ?? '', '')); }

  private refresh(it: Item, force: boolean) {
    const spec = widgetOf(it.app);
    if (!spec) return;
    it.spec = spec;
    if (!force && !spec.live) return;
    const live = this.liveOf(it);
    if (!force && live === it.live) return;
    it.live = live;
    this.fill(it);
    this.fitIn(it);
  }

  private fill(it: Item) {
    const body = it.body!;
    body.replaceChildren();
    put(body, safe(() => it.spec!.build(this.os.phone), null));
    const kids = [...body.childNodes].filter((n) => n.nodeType === 1 || n.textContent?.trim());
    const only = kids.length === 1 && kids[0] instanceof HTMLElement ? kids[0] : null;
    body.classList.toggle('ph-w-bleed', !!only && only.matches('.ph-card, .ph-map, .ph-hero, .ph-stat, img, canvas'));
    body.classList.toggle('ph-w-one', !!only);
  }

  private fitIn(it: Item) {
    const body = it.body!;
    if (body.classList.contains('ph-w-bleed')) return;
    const kids = [...body.children] as HTMLElement[];
    if (!kids.length || !body.clientHeight) return;
    for (const k of kids) k.style.removeProperty('zoom');
    const cs = getComputedStyle(body);
    if (kids.length === 1 && !parseFloat(cs.paddingTop)) return;
    body.classList.add('ph-w-measure');
    const have = body.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const k = body.getBoundingClientRect().height / (body.offsetHeight || 1) || 1;
    const need = () => {
      let lo = Infinity, hi = -Infinity;
      for (const c of kids) {
        const b = c.getBoundingClientRect();
        if (!b.height) continue;
        const spill = c.clientHeight && c.scrollHeight > c.clientHeight + 4 && getComputedStyle(c).overflowY === 'visible' ? ((c.scrollHeight - c.clientHeight) * b.height) / c.offsetHeight : 0;
        lo = Math.min(lo, b.top); hi = Math.max(hi, b.bottom + spill);
      }
      return hi > lo ? (hi - lo) / k : 0;
    };
    const zoom = (z: number) => { for (const c of kids) c.style.setProperty('zoom', String(z)); };
    const z = fit(need(), have);
    if (z < 1) {
      zoom(z);
      const again = fit(need() / z, have);
      if (again > z + 0.02) zoom(again);
    }
    body.classList.remove('ph-w-measure');
  }

  private badge(it: Item, n: number, animate: boolean) {
    if (n === it.count) return;
    const was = it.count;
    it.count = n;
    it.el.setAttribute('aria-label', n ? `${it.name}, ${n} new` : it.name);
    if (!n) {
      const b = it.badge; it.badge = undefined;
      if (b && animate && !this.still) anim(b, [{ transform: 'none', opacity: 1 }, { transform: 'scale(0.3)', opacity: 0 }], 180, 'ease-in', () => b.remove());
      else b?.remove();
      return;
    }
    const text = badgeText(n);
    it.badge ??= it.el.firstElementChild!.appendChild(div('ph-badge'));
    it.badge.textContent = text;
    it.badge.classList.toggle('ph-badge-long', text.length > 2);
    if (animate && !this.still) anim(it.badge, [{ transform: `scale(${was ? 1.25 : 0.2})` }, { transform: 'none' }], 320, SPRING);
  }

  private paint() {
    const p = this.os.phone, look = `${p.prefs.wallpaper}:${p.appearance}`;
    if (look === this.look) return;
    this.look = look;
    this.glass.style.background = frost(p.prefs.wallpaper, p.appearance);
  }


  private show(page: number, animate: boolean) {
    this.page = page;
    const jump = !animate || this.still;
    if (jump) this.track.classList.add('ph-jump');
    this.track.style.transform = `translateX(${-page * 100}%)`;
    if (jump) { void this.track.offsetWidth; this.track.classList.remove('ph-jump'); }
    this.sheets.forEach((s, i) => { s.classList.toggle('on', i === page); s.setAttribute('aria-hidden', String(i !== page)); });
    [...this.pill.children].forEach((d, i) => d.classList.toggle('on', i === page));
  }

  private pointer() {
    const v = this.view;
    v.addEventListener('pointerdown', (e) => {
      this.swiped = false;
      if (e.button !== 0 || this.pages < 2) return;
      const k = v.getBoundingClientRect().width / (v.offsetWidth || 1) || 1;
      this.swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, k, dx: 0, v: 0, t: e.timeStamp, on: false };
    });
    v.addEventListener('pointermove', (e) => {
      const s = this.swipe;
      if (!s || s.id !== e.pointerId) return;
      if (!(e.buttons & 1)) { this.drop(e.timeStamp); return; }
      const dx = (e.clientX - s.x) / s.k, dy = (e.clientY - s.y) / s.k;
      if (!s.on) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
        s.on = true; this.swiped = true;
        v.setPointerCapture?.(e.pointerId);
        this.track.classList.add('ph-jump');
        this.el.classList.add('ph-swiping');
      }
      const dt = e.timeStamp - s.t;
      if (dt > 0) s.v = s.v * 0.4 + ((dx - s.dx) / dt) * 0.6;
      s.dx = dx; s.t = e.timeStamp;
      this.track.style.transform = `translateX(calc(${-this.page * 100}% + ${drag(this.page, this.pages, dx)}px))`;
    });
    const end = (e: PointerEvent) => { if (this.swipe?.id === e.pointerId) this.drop(e.timeStamp); };
    v.addEventListener('pointerup', end);
    v.addEventListener('pointercancel', end);
    v.addEventListener('lostpointercapture', (e) => { if (e.target === v) end(e); });
    v.addEventListener('click', (e) => { if (this.swiped) { this.swiped = false; e.stopPropagation(); e.preventDefault(); } }, true);
    v.addEventListener('dragstart', (e) => e.preventDefault());
    this.el.addEventListener('wheel', (e) => {
      if (this.pages < 2) return;
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 30 : 1);
      const w = this.wheel, idle = e.timeStamp - w.at;
      w.at = e.timeStamp;
      if (idle > 220) { w.sum = 0; w.held = false; }
      else if (w.held && Math.abs(d) >= 100 && e.timeStamp - w.turned > 450) { w.sum = 0; w.held = false; }
      if (w.held) return;
      w.sum += d;
      if (Math.abs(w.sum) < 40) return;
      w.held = true; w.turned = e.timeStamp;
      const was = this.page;
      if (this.go(was + Math.sign(w.sum)) !== was) hooks.sound('move');
    }, { passive: true });
  }

  private drop(t: number) {
    const s = this.swipe;
    this.swipe = undefined;
    if (!s?.on) return;
    this.el.classList.remove('ph-swiping');
    this.track.classList.remove('ph-jump');
    void this.track.offsetWidth;
    const to = settle(this.page, this.pages, s.dx, t - s.t > 100 ? 0 : s.v, this.m.w);
    if (to !== this.page) hooks.sound('move');
    this.go(to);
  }
}

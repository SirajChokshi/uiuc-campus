import { hint } from '../dom.ts';
import type { Control, PhoneApp } from './api.ts';
import { activate, Focus, tap, type Dir } from './focus.ts';
import { agoText, cashText, clockText, dateText, groupBy, moreText, quickApps, skyOf, type Group } from './notify-core.ts';
import { LiveCard } from './notify-live.ts';
import { inlines, takeKeys } from './notify-route.ts';
import { bounce, card, div, GLYPH_FOR, ico, leave, play, setText, svg, threadFor, waitingLines, type Card } from './notify-view.ts';
import { safe, type OS, type Posted } from './os.ts';

interface Stop { els: HTMLElement[]; home?: number; item?: Item }
interface Item { n: Posted; g: Group<Posted>; c: Card; row: HTMLElement; stack: boolean; open: boolean }

class LockFocus extends Focus {
  onMove: (d: Dir) => boolean = () => false;
  onStart: () => HTMLElement | null = () => null;
  onSet: (el: HTMLElement | null) => void = () => {};
  move(d: Dir) { return this.onMove(d); }
  start() { this.set(this.onStart(), false); }
  set(el: HTMLElement | null, scroll = true) { super.set(el, scroll); this.onSet(el); }
}

export class Lock {
  readonly el = div('ph-lock');
  readonly nav: Focus;
  private os: OS;
  private unlock: () => void;
  private f: LockFocus;
  private sig = '';
  private wsig = '';
  private qsig = '';
  private padlock = div('nt-padlock');
  private day = div('ph-lock-day');
  private time = div('ph-lock-time');
  private widgets = div('nt-widgets');
  private lives = div('nt-lives');
  private groups = div('nt-groups');
  private list = div('ph-lock-list', div('nt-stackbox', this.lives, this.groups));
  private left = div('nt-quick-slot');
  private right = div('nt-quick-slot');
  private go: HTMLElement;
  private foot: HTMLElement;
  private liveCards = new Map<string, LiveCard>();
  private stops: Stop[] = [];
  private items: Item[] = [];
  private opened = new Set<string>();
  private tray: { item: Item; el: HTMLElement } | null = null;
  private seen = new Set<string>();
  private moved = false;
  private built = false;
  private locked = false;
  private tips = div('nt-tips');
  private tipSig = '';

  constructor(os: OS, unlock: () => void) {
    this.os = os; this.unlock = unlock;
    const f = (this.f = new LockFocus(this.el));
    this.nav = f;
    f.onMove = (d) => this.move(d);
    f.onStart = () => this.first();
    f.onSet = (el) => this.focused(el);
    this.list.setAttribute('data-scroll', '');
    this.list.dataset.inset = '8';
    this.go = tap(div('ph-unlock', ico(os, 'up', 'nt-go-ico'), div('nt-go-label', 'Unlock')), () => this.open(), { key: 'unlock', label: 'Unlock' });
    this.foot = div('nt-foot', this.left, this.go, this.right);
    this.el.append(div('ph-lock-top', this.padlock, this.day, this.time, this.widgets), this.list, this.foot);
    this.swipe();
    takeKeys(os, (c, repeat) => this.keys(c, repeat));
    inlines.set(os, { on: () => this.on, arrived: () => this.update() });
  }

  private get on() { return this.locked && !this.el.hidden && this.el.isConnected && !this.os.phone.current; }

  private open() {
    this.locked = false;
    this.padlock.replaceChildren(ico(this.os, 'unlock'));
    this.tips.remove(); this.tipSig = '';
    this.unlock();
  }

  update(force = false) {
    const { os } = this, p = os.phone;
    this.locked = true;
    if (force) {
      this.opened.clear(); this.tray = null; this.moved = false; this.built = false; this.seen.clear();
      this.sig = this.wsig = this.qsig = '';
      this.padlock.replaceChildren(ico(os, 'lock'));
      this.el.classList.toggle('nt-short', (this.el.clientHeight || 720) < 700 || os.notices.length + os.lives.size > 3 && os.lives.size > 0);
    }
    const look = p.appearance;
    if (this.el.dataset.look !== look) this.el.dataset.look = look;
    setText(this.time, clockText(p.hour()));
    setText(this.day, dateText(p.played));
    this.paintWidgets();
    this.paintQuick();
    this.paintLives();
    const sig = os.notices.map((n) => `${n.id}:${n.at}:${n.title}:${n.body}:${threadFor(os, n)?.unread ?? 0}`).join('|');
    if (sig !== this.sig) { this.sig = sig; this.build(); }
    else for (const it of this.items) setText(it.c.when, agoText(p.played - it.n.at));
    if (!this.f.el || !this.f.el.isConnected) this.f.set(this.first(), false);
    if (force) {
      this.list.scrollTop = 0;
      const f = this.f.el;
      if (f && this.list.contains(f) && f.getBoundingClientRect().bottom > this.list.getBoundingClientRect().bottom) this.f.set(f);
      this.enter();
    }
    this.edges();
  }

  private enter() {
    if (this.os.still) return;
    const kids = [...this.lives.children, ...this.groups.children].slice(0, 6);
    kids.forEach((k, i) => bounce(this.os, k, (v) => ({ opacity: String(Math.min(1, v * 1.6)), transform: `translateY(${((1 - v) * 26).toFixed(1)}px) scale(${(0.96 + 0.04 * v).toFixed(3)})` }), 520, 0.8, 80 + i * 45));
  }

  private first(): HTMLElement { return this.items[0]?.c.el ?? this.go; }

  private has(id: string) { const a = this.os.apps.get(id); return !!a && (!a.available || safe(() => a.available!(), false)); }


  private paintWidgets() {
    const { os } = this, p = os.phone, S = os.ctx.services;
    const sky = skyOf(S.env?.weather, p.hour(), S.env?.night), cash = cashText(os.ctx.state.money);
    const rep = safe(() => S.activities?.reputation, undefined);
    const unread = safe(() => p.messages.unread, 0);
    const sig = `${sky.glyph}${sky.temp}|${cash}|${rep ? `${rep.level}:${rep.points}` : unread}|${this.has('weather')}`;
    if (sig === this.wsig) return;
    this.wsig = sig;
    const keep = this.f.el && this.widgets.contains(this.f.el) ? this.f.el.getAttribute('data-key') : null;
    const link = (e: HTMLElement, key: string, label: string, ...apps: string[]) => {
      const id = apps.find((a) => this.has(a));
      e.setAttribute('aria-label', label);
      return id ? tap(e, () => p.open(id), { key, label }) : e;
    };
    const weather = link(div('nt-w nt-w-wide',
      div('nt-w-head', ico(os, sky.glyph), div('nt-w-big', `${sky.temp}°`)),
      div('nt-w-line', sky.label), div('nt-w-sub', `H:${sky.high}° L:${sky.low}°`)), 'w:sky', `${sky.label}, ${sky.temp} degrees`, 'weather');
    const wallet = link(div('nt-w nt-w-round', ico(os, 'wallet'), div(`nt-w-val${cash.length > 5 ? ' nt-long' : ''}`, cash)), 'w:cash', `Cash ${cash}`, 'wallet', 'bank', 'stats');
    let third: HTMLElement;
    if (rep && Number.isFinite(rep.level)) {
      const span = (rep.next ?? 0) - rep.from, v = span > 0 ? Math.min(1, Math.max(0, (rep.points - rep.from) / span)) : 1;
      third = link(div('nt-w nt-w-gauge', svg('0 0 60 60', 'nt-gauge', `<path d="M13.7 46.3A23 23 0 1 1 46.3 46.3" pathLength="100"/><path class="on" d="M13.7 46.3A23 23 0 1 1 46.3 46.3" pathLength="100" stroke-dasharray="${(v * 100).toFixed(1)} 100"/>`),
        div('nt-w-num', rep.level), div('nt-w-cap', ico(os, 'star-fill'))), 'w:rep', `Level ${rep.level}, ${rep.title}`, 'stats', 'activities');
    } else third = link(div('nt-w nt-w-round', ico(os, 'message-fill'), div('nt-w-val', unread)), 'w:msg', `${unread} unread`, 'messages');
    this.widgets.replaceChildren(weather, wallet, third);
    if (keep) this.f.set(this.widgets.querySelector<HTMLElement>(`[data-key="${keep}"]`) ?? this.first(), false);
  }

  private paintQuick() {
    const [l, r] = quickApps((id) => this.has(id), [...this.os.apps.keys()]);
    const sig = `${l}|${r}`;
    if (sig === this.qsig) return;
    this.qsig = sig;
    const put = (slot: HTMLElement, id: string | undefined, side: string) => {
      const a: PhoneApp | undefined = id ? this.os.apps.get(id) : undefined;
      if (!a) { slot.replaceChildren(); return; }
      const g = GLYPH_FOR[a.id] ?? a.icon.glyph ?? 'grid';
      slot.replaceChildren(tap(div('nt-quick', ico(this.os, g)), () => this.os.phone.open(a.id), { key: `q:${side}`, label: a.name }));
    };
    put(this.left, l, 'l'); put(this.right, r, 'r');
  }

  private paintLives() {
    const now = [...this.os.lives].slice(0, 2);
    for (const [k, c] of this.liveCards) if (!now.some(([q]) => q === k)) { c.el.remove(); this.liveCards.delete(k); }
    for (const [k, a] of now) {
      let c = this.liveCards.get(k);
      if (c) c.set(a); else { this.liveCards.set(k, (c = new LiveCard(this.os, k, a))); this.lives.append(c.el); }
    }
    this.lives.hidden = !now.length;
  }


  private build() {
    const { os } = this, was = this.f.el, key = was?.getAttribute('data-key'), at = this.stops.findIndex((s) => !!was && s.els.includes(was));
    const top = this.list.scrollTop, fresh: HTMLElement[] = [], known = this.built;
    this.tray = null; this.stops = []; this.items = [];
    const groups = groupBy(os.notices);
    for (const a of this.opened) if ((groups.find((g) => g.app === a)?.items.length ?? 0) < 2) this.opened.delete(a);
    const out: HTMLElement[] = [];
    for (const g of groups) {
      const open = this.opened.has(g.app);
      const box = div(`nt-group${open ? ' nt-opened' : ''}`);
      box.dataset.app = g.app;
      if (open) {
        const less = tap(div('nt-chip', 'Show less'), () => this.fold(g.app, false), { key: `g:${g.app}:less` });
        const all = tap(div('nt-chip nt-chip-x', ico(os, 'x')), () => this.dismiss(g.items, box), { key: `g:${g.app}:clear`, label: 'Clear all' });
        box.append(div('nt-ghead', div('nt-gname', os.apps.get(g.app)?.name ?? 'Notifications'), less, all));
        this.stops.push({ els: [less, all] });
        for (const n of g.items) box.append(this.item(n, g, false, true));
      } else box.append(this.item(g.items[0], g, g.items.length > 1, false));
      if (known && !this.seen.has(g.items[0].id)) fresh.push(box);
      out.push(box);
    }
    if (!groups.length && !os.lives.size) out.push(div('nt-none', 'No Notifications'));
    this.seen = new Set(os.notices.map((n) => n.id)); this.built = true;
    this.groups.replaceChildren(...out);
    this.list.scrollTop = top;
    for (const b of fresh) bounce(os, b, (v) => ({ opacity: String(Math.min(1, v * 1.5)), transform: `scale(${(0.9 + 0.1 * v).toFixed(3)})` }), 480, 0.75);
    if (!was) return;
    if (!this.moved) { this.f.set(this.first(), false); return; }
    if (was.isConnected) return;
    const same = key ? this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`) : null;
    const near = this.stops[Math.min(Math.max(at, 0), this.stops.length - 1)];
    this.f.set(same ?? (at >= 0 && near ? near.els[0] : this.first()), false);
  }

  private item(n: Posted, g: Group<Posted>, stack: boolean, open: boolean) {
    const { os } = this;
    const c = card(os, n, waitingLines(os, n));
    tap(c.el, () => os.openNotice(n), { key: `n:${n.id}` });
    const row = div('nt-row', c.el);
    const it: Item = { n, g, c, row, stack, open };
    if (stack) {
      const more = g.items.length - 1;
      const m = div('nt-more', div('nt-more-t', moreText(more, g.app)), ico(os, 'down'));
      m.addEventListener('click', (e) => { e.stopPropagation(); os.phone.sound('tap'); this.fold(g.app, true); });
      c.main.append(m);
      row.classList.add('nt-stacked');
      if (more > 1) row.classList.add('nt-deep');
      const layers = div('nt-layers', div('nt-layer'), more > 1 ? div('nt-layer nt-layer2') : null);
      layers.addEventListener('click', (e) => { e.stopPropagation(); this.fold(g.app, true); });
      row.append(layers);
    } else {
      const x = div('nt-x', ico(os, 'x'));
      x.addEventListener('click', (e) => { e.stopPropagation(); this.dismiss([n], row); });
      row.append(x);
    }
    this.items.push(it);
    this.stops.push({ els: [c.el], item: it });
    if (c.acts) {
      this.stops.push({ els: [...c.acts.children] as HTMLElement[], item: it });
      for (const b of c.acts.children) b.addEventListener('click', () => { this.moved = true; this.update(); });
    }
    return row;
  }

  private fold(app: string, on: boolean) {
    if (on) this.opened.add(app); else this.opened.delete(app);
    this.moved = true;
    const id = this.os.notices.find((n) => n.app === app)?.id;
    this.f.set(null);
    this.build();
    const it = this.items.find((i) => i.n.id === id);
    if (it) {
      this.f.set(it.c.el);
      const box = it.row.parentElement!;
      if (on) [...box.children].forEach((k, i) => { if (i) play(this.os, k, [{ opacity: i === 1 ? 1 : 0, transform: `translateY(${-(i - 1) * 40}px) scale(${i === 1 ? 1 : 0.94})` }, { opacity: 1, transform: 'none' }], 380); });
      else play(this.os, box, [{ transform: 'scale(0.97)' }, { transform: 'none' }], 300);
    }
    this.edges();
  }

  private dismiss(list: readonly Posted[], el: HTMLElement) {
    this.moved = true;
    if (el.classList.contains('nt-going')) return;
    el.classList.add('nt-going');
    leave(this.os, el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-70%) scale(0.96)' }], 220, () => {
      for (const n of list) this.os.phone.dismiss(n.id);
      this.update();
    });
  }

  private showTray(it: Item) {
    this.hideTray();
    const el = tap(div('nt-clear', it.stack ? 'Clear All' : 'Clear'), () => this.dismiss(it.stack ? it.g.items : [it.n], it.row), { key: `c:${it.n.id}` });
    it.row.append(el); it.row.classList.add('nt-swiped');
    this.tray = { item: it, el };
    this.f.set(el, false);
  }
  private hideTray() {
    if (!this.tray) return;
    this.tray.el.remove(); this.tray.item.row.classList.remove('nt-swiped');
    this.tray = null;
  }


  private rows(): Stop[] {
    const tappable = (e: Element) => [...e.querySelectorAll<HTMLElement>('[data-tap]')];
    const w = tappable(this.widgets), foot = tappable(this.foot);
    return [
      ...(w.length ? [{ els: w, home: 0 }] : []),
      ...[...this.liveCards.values()].map((c) => ({ els: [c.el] })),
      ...this.stops,
      { els: foot, home: foot.indexOf(this.go) },
    ];
  }

  private move(d: Dir): boolean {
    const cur = this.f.el;
    this.moved = true;
    const to = (e: HTMLElement | undefined | null) => { if (!e || e === cur) return false; this.f.set(e); this.os.phone.sound('move'); this.edges(); return true; };
    if (this.tray) {
      const it = this.tray.item;
      if (d === 'right') return false;
      this.hideTray();
      this.f.set(it.c.el, false);
      if (d === 'left') { this.os.phone.sound('move'); return true; }
      return this.move(d);
    }
    const rows = this.rows(), i = rows.findIndex((r) => !!cur && r.els.includes(cur));
    if (i < 0) return to(this.first());
    const r = rows[i];
    if (d === 'up' || d === 'down') {
      const n = rows[i + (d === 'up' ? -1 : 1)];
      if (!n) return false;
      return to(n.els[n.home ?? 0] ?? n.els[0]);
    }
    const s = d === 'left' ? -1 : 1, j = r.els.indexOf(cur!);
    if (r.els[j + s]) return to(r.els[j + s]);
    const it = r.item;
    if (!it) return false;
    if (s > 0) {
      if (it.stack) { this.os.phone.sound('tap'); this.fold(it.g.app, true); } else { this.os.phone.sound('move'); this.showTray(it); }
      return true;
    }
    if (it.open) { this.os.phone.sound('back'); this.fold(it.g.app, false); return true; }
    return false;
  }

  private keys(c: Control, repeat: boolean): boolean {
    if (!this.on) return false;
    if (c === 'select' && !repeat && this.f.el?.classList.contains('ph-notice-act')) { this.moved = true; activate(this.f.el); this.update(); return true; }
    if (c === 'back' && this.tray) { if (!repeat) { const it = this.tray.item; this.hideTray(); this.f.set(it.c.el, false); } return true; }
    if (c === 'back' && this.opened.size) {
      const it = this.stops.find((s) => !!this.f.el && s.els.includes(this.f.el))?.item;
      const app = it?.open ? it.g.app : (this.f.el?.closest<HTMLElement>('.nt-opened')?.dataset.app);
      if (app) { if (!repeat) { this.os.phone.sound('back'); this.fold(app, false); } return true; }
    }
    if (c === 'alt2') { if (!repeat) this.open(); return true; }
    if (c === 'alt') {
      const it = this.stops.find((s) => !!this.f.el && s.els.includes(this.f.el))?.item ?? this.tray?.item;
      if (it && !repeat) { this.os.phone.sound('back'); this.dismiss(it.stack ? it.g.items : [it.n], it.row); }
      return !!it;
    }
    return false;
  }

  private focused(el: HTMLElement | null) {
    if (this.tray && el !== this.tray.el) this.hideTray();
    this.el.classList.toggle('nt-on-go', el === this.go);
    const it = el ? this.stops.find((s) => s.els.includes(el))?.item : undefined;
    const sig = !el || this.el.hidden ? '' : `${it ? (it.stack ? 's' : it.open ? 'o' : 'i') : ''}`;
    const foot = this.el.closest('.gc-screen')?.querySelector('.gc-foot');
    if (!foot) return;
    if (!el) { this.tips.remove(); this.tipSig = '-'; return; }
    if (sig === this.tipSig && this.tips.parentElement === foot) return;
    this.tipSig = sig;
    this.tips.replaceChildren(
      ...(sig === 's' ? [hint('→', 'Show all', ['D-pad →'])] : sig === 'o' ? [hint('←', 'Show less', ['D-pad ←'])] : []),
      ...(sig ? [hint('E', 'Clear', ['X'])] : []),
      hint('R', 'Unlock', ['Y']),
    );
    if (this.tips.parentElement !== foot) foot.append(this.tips);
  }

  private edges() {
    const l = this.list, over = l.scrollHeight - l.clientHeight > 2;
    l.classList.toggle('nt-over', over);
    l.classList.toggle('nt-scrolled', over && l.scrollTop > 2);
  }

  private swipe() {
    let y0 = 0, down = false;
    this.list.addEventListener('scroll', () => this.edges(), { passive: true });
    this.el.addEventListener('pointerdown', (e) => {
      const t = e.target as Element;
      down = !t.closest('[data-tap],.nt-layers,.nt-x') && !(this.list.contains(t) && this.list.classList.contains('nt-over'));
      y0 = e.clientY;
    });
    this.el.addEventListener('pointerup', (e) => { if (down && y0 - e.clientY > 50) this.open(); down = false; });
    this.el.addEventListener('pointerleave', () => { down = false; });
  }
}

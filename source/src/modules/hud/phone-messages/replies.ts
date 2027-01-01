import './replies.css';
import { say } from '../dom.ts';
import type { AppHost, Content, Glyph, Page, Thread } from '../phone-os/api.ts';
import { safe } from '../phone-os/os.ts';
import { choices, current, density, firstChoice, PressGuard, quietText, sameOffer, signature, Turns, type Choice } from './replies-model.ts';
import type { Msg } from './shared.ts';
import { blockOf } from './store.ts';

const UP: Glyph = { path: 'M12 18.5v-13M6.5 11L12 5.5l5.5 5.5' };
const SPARK: Glyph = { path: 'M10 4l1.6 4.9L16.5 10.5l-4.9 1.6L10 17l-1.6-4.9L3.5 10.5l4.9-1.6zM18 14l.8 2.2L21 17l-2.2.8L18 20l-.8-2.2L15 17l2.2-.8z', fill: true };
const FLY = 400;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)', SPRING = 'cubic-bezier(0.3, 1.3, 0.5, 1)';

const views = new WeakMap<Page, Composer>();
const guards = new WeakMap<object, PressGuard>();
const turns = new WeakMap<object, Turns>();
const AIM = 0.3, MOST = 0.38;

export function composer(x: Msg, app: AppHost, t: Thread, p: Page): Content {
  let v = views.get(p);
  if (!v || v.id !== t.contact.id) views.set(p, (v = new Composer(x, app, t.contact.id, p)));
  v.update(t);
  return v.el;
}

class Composer {
  readonly el: HTMLDivElement;
  readonly id: string;
  private x: Msg;
  private app: AppHost;
  private p: Page;
  private list: HTMLDivElement;
  private guard: PressGuard;
  private shown: Choice[] = [];
  private rows: HTMLElement[] = [];
  private sig = '';
  private prompt: string | undefined;
  private built = false;
  private scroll = 0;
  private tall = 0;
  private claim = false;
  private sized = false;
  private unwatch?: () => void;
  private ghost?: { el: HTMLElement; from: number; chosen: number; text: string };
  private grow?: Animation;

  constructor(x: Msg, app: AppHost, id: string, p: Page) {
    this.x = x; this.app = app; this.id = id; this.p = p;
    this.list = x.os.ui.div('pm-replies-list');
    this.list.setAttribute('data-scroll', '');
    this.list.setAttribute('role', 'group');
    this.list.setAttribute('aria-label', 'Replies');
    this.list.addEventListener('scroll', () => { if (this.list.isConnected) { this.scroll = this.list.scrollTop; this.edges(); } }, { passive: true });
    this.el = x.os.ui.div(`pm-replies${x.os.still ? ' pm-replies-still' : ''}`);
    let g = guards.get(x.store);
    if (!g) guards.set(x.store, (g = new PressGuard()));
    this.guard = g;
  }

  private get still() { return this.x.os.still || !this.el.animate; }
  private read(t: Thread) {
    const { store } = this.x;
    if (store.idle(this.id)) return choices(t.replies, true);
    let k = turns.get(store);
    if (!k) turns.set(store, (k = new Turns()));
    const { turn, cut } = k.of(`${this.id}|${t.prompt ?? ''}`, t.replies);
    return choices(t.replies, false, turn, cut);
  }

  update(t: Thread) {
    const next = this.read(t), quiet = next.length ? '' : quietText(t, this.x.store.incoming(this.id));
    const sig = next.length ? signature(next, t.prompt) : `quiet:${quiet}`;
    const f = this.p.focused;
    if (sig !== this.sig) {
      const before = this.shown, same = t.prompt === this.prompt && sameOffer(before, next);
      const from = this.ghost?.from ?? this.tall;
      const lost = !!f && this.rows.includes(f as HTMLElement) && !next.some((c) => c.key === f.getAttribute('data-key') && !c.why);
      this.sig = sig; this.prompt = t.prompt; this.shown = next;
      if (!same) this.scroll = 0;
      this.draw(quiet);
      if (this.built && !this.still) this.enter(same ? before : [], from);
      this.follow(t);
      const reading = this.x.store.idle(this.id) && !!f?.isConnected && !this.el.contains(f) && !before.length;
      if (next.length && this.built && (!same || lost) && !reading) this.claim = true;
    }
    this.built = true;
    this.fit();
    queueMicrotask(() => this.settle());
  }

  private settle() {
    if (!this.el.isConnected) return;
    this.fit();
    if (this.scroll && this.list.scrollTop !== this.scroll) this.list.scrollTop = this.scroll;
    this.edges();
    if (!this.el.getAnimations?.().length) this.tall = this.el.offsetHeight;
    if (!this.claim || !this.p.visible) return;
    this.claim = false;
    const i = firstChoice(this.shown);
    if (i >= 0 && this.rows[i] !== this.p.focused) this.p.focus(this.rows[i]);
  }

  private fit() {
    const host = this.el.parentElement, screen = (this.p.el?.closest('.ph-screen') as HTMLElement | null) ?? this.p.el;
    if (!screen?.offsetHeight) return;
    const cs = host && host !== this.p.el ? getComputedStyle(host) : null, pad = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : host ? 0 : 36;
    const cap = `${Math.max(120, Math.floor(screen.offsetHeight * MOST - pad))}px`;
    if (this.list.style.maxHeight !== cap) this.list.style.maxHeight = cap;
    if (!this.sized && this.shown.length && this.list.isConnected && this.list.clientWidth) {
      this.sized = true;
      const aim = screen.offsetHeight * AIM - pad;
      for (const d of ['snug', 'tight']) {
        if (this.list.scrollHeight <= aim || this.list.dataset.density === 'tight') break;
        this.list.dataset.density = d;
      }
    }
  }
  private edges() {
    const l = this.list, more = l.scrollHeight - l.clientHeight;
    l.classList.toggle('pm-more-below', more > 2 && l.scrollTop < more - 2);
    l.classList.toggle('pm-more-above', more > 2 && l.scrollTop > 2);
  }

  private follow(t: Thread) {
    this.unwatch?.(); this.unwatch = undefined;
    if (!t.replies.some((r) => typeof r.blocked === 'function')) return;
    let seen = false;
    this.unwatch = this.x.store.watch(() => {
      if (!this.el.isConnected) return false;
      if (!this.p.visible) return !seen;
      seen = true;
      const now = this.x.store.thread(this.id);
      if (!now) return false;
      if (signature(this.read(now), now.prompt) !== this.sig) this.p.refresh();
      return true;
    });
  }

  private draw(quiet: string) {
    const { ui } = this.x.os;
    this.rows = [];
    this.el.classList.toggle('pm-replies-quiet', !this.shown.length);
    if (!this.shown.length) {
      const bar = ui.div('pm-quiet', ui.div('pm-quiet-dot', ui.glyph(SPARK)), ui.div('pm-quiet-field', ui.div('pm-quiet-text', quiet), ui.div('pm-quiet-send', ui.glyph(UP))));
      bar.setAttribute('aria-label', quiet);
      this.el.replaceChildren(bar);
      return;
    }
    const first = firstChoice(this.shown);
    this.list.dataset.density = density(this.shown);
    this.sized = false;
    this.rows = this.shown.map((c, i) => this.row(c, i === first));
    this.list.replaceChildren(...this.rows);
    this.el.replaceChildren(this.list);
  }

  private row(c: Choice, auto: boolean) {
    const { ui } = this.x.os, r = c.reply;
    let sub: HTMLElement | null = null;
    if (c.why) sub = ui.div('pm-hint pm-why', say(c.why));
    else if (c.hint.length) sub = ui.div('pm-hint', ...c.hint.flatMap((h, i) => [i ? ui.el('span', 'pm-hint-sep', '\u00a0· ') : null, ui.el('span', h.money ? 'pm-hint-money' : '', say(h.text))]));
    const el = ui.div(`pm-reply pm-is-${c.intent}${c.lead ? ' pm-lead' : ''}${c.why ? ' pm-blocked' : ''}${sub ? ' pm-two' : ''}`,
      ui.div('pm-say', ui.div('pm-say-text', r.text), sub),
      c.lead ? ui.div('pm-go', ui.glyph(UP)) : null);
    ui.tap(el, () => this.choose(c, el), { key: c.key, autofocus: auto, label: c.label });
    if (c.why) el.setAttribute('aria-disabled', 'true');
    return el;
  }

  private choose(c: Choice, el: HTMLElement) {
    const { store } = this.x, { phone } = this.x.os;
    if (!this.rows.includes(el) || this.guard.held(store.time)) return;
    const t = store.thread(this.id), r = t && current(t.replies, c.reply);
    if (!r) { this.p.refresh(); return; }
    const why = blockOf(r);
    if (why) {
      phone.sound('error'); phone.haptic(0.15);
      if (!this.still) el.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(2px)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
      if (why !== c.why) this.p.refresh();
      return;
    }
    this.guard.take(store.time);
    phone.haptic(c.intent === 'accept' ? 0.35 : 0.2);
    if (r.leave) {
      el.classList.add('pm-sent');
      this.el.classList.add('pm-leaving');
      this.app.leave(() => { if (!store.reply(this.id, r.id)) this.guard.release(); });
      if (phone.isOpen && this.p.visible) { el.classList.remove('pm-sent'); this.el.classList.remove('pm-leaving'); this.p.refresh(); }
      return;
    }
    this.lift(el);
    const b = this.p.body;
    if (b) b.scrollTop = b.scrollHeight;
    if (!store.reply(this.id, r.id)) { this.guard.release(); this.drop(); }
    queueMicrotask(() => { if (this.el.isConnected && this.p.visible) { const now = store.thread(this.id); if (now && this.stale(now)) this.p.refresh(); } });
  }
  private stale(t: Thread) {
    const next = this.read(t);
    return (next.length ? signature(next, t.prompt) : `quiet:${quietText(t, this.x.store.incoming(this.id))}`) !== this.sig;
  }

  private drop() { this.ghost?.el.remove(); this.ghost = undefined; }

  private lift(el: HTMLElement) {
    this.drop();
    if (this.still || !this.el.isConnected) return;
    safe(() => {
      const chosen = this.rows.indexOf(el), from = this.el.offsetHeight, g = this.list.cloneNode(true) as HTMLElement;
      g.className = 'pm-replies-list pm-replies-ghost';
      g.removeAttribute('data-scroll'); g.setAttribute('aria-hidden', 'true'); g.inert = true;
      const kids = [...g.children] as HTMLElement[];
      for (const k of kids) { k.removeAttribute('data-tap'); k.removeAttribute('data-key'); k.removeAttribute('data-autofocus'); k.classList.remove('ph-focus'); }
      const inner = this.x.os.ui.div('pm-replies-ghost-in', ...kids);
      inner.style.transform = `translateY(${-this.list.scrollTop}px)`;
      g.style.height = `${this.list.offsetHeight}px`;
      g.append(inner);
      this.ghost = { el: g, from, chosen, text: el.querySelector('.pm-say-text')?.textContent ?? '' };
    }, undefined);
  }

  private enter(kept: Choice[], from: number) {
    const g = this.ghost;
    this.ghost = undefined;
    const stays = (c: Choice) => kept.some((k) => k.key === c.key);
    if (g) {
      const kids = [...(g.el.firstElementChild?.children ?? [])] as HTMLElement[];
      this.el.append(g.el);
      kids.forEach((k, i) => {
        if (i === g.chosen) {
          k.classList.add('pm-sent');
          queueMicrotask(() => this.fly(k, g.text));
        } else if (kept.length) k.style.visibility = 'hidden';
        else k.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(0.97)' }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
      });
      const done = () => g.el.remove();
      const hold = g.el.animate([{ opacity: 1 }, { opacity: 1 }], { duration: FLY + 40 });
      hold.onfinish = done; hold.oncancel = done;
    }
    const wait = g ? 150 : 0;
    if (this.shown.length) this.rows.forEach((row, i) => {
      if (stays(this.shown[i])) return;
      row.animate([{ opacity: 0, transform: 'translateY(14px) scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: wait + Math.min(i, 4) * 35, easing: SPRING, fill: 'backwards' });
    });
    else this.el.firstElementChild?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: wait, easing: EASE, fill: 'backwards' });
    if (from > 0) queueMicrotask(() => {
      if (!this.el.isConnected) return;
      this.grow?.cancel();
      const to = (this.tall = this.el.offsetHeight);
      if (Math.abs(to - from) < 2) return;
      const b = this.p.body, pinned = b.scrollHeight - b.clientHeight - b.scrollTop < 60;
      const a = (this.grow = this.el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 300, easing: EASE }));
      if (!pinned) return;
      const pin = () => { if (this.grow !== a) return; b.scrollTop = b.scrollHeight; if (a.playState === 'running') requestAnimationFrame(pin); };
      a.onfinish = () => { b.scrollTop = b.scrollHeight; };
      requestAnimationFrame(pin);
    });
  }

  private bubble(text: string): HTMLElement | null {
    const want = text.trim();
    if (!want) return null;
    let at: Node | null = this.p.body.lastChild, hops = 0;
    if (!at) return null;
    while (at.lastChild) at = at.lastChild;
    const walk = document.createTreeWalker(this.p.body, NodeFilter.SHOW_TEXT);
    walk.currentNode = at;
    for (let n: Node | null = at; n && hops < 40; n = walk.previousNode(), hops++) {
      if (n.nodeType !== 3 || n.textContent?.trim() !== want) continue;
      let el = n.parentElement;
      for (let e = el, i = 0; e && e !== this.p.body && i < 3; e = e.parentElement, i++) {
        if (e.textContent?.trim() !== want) break;
        el = e;
        const cs = getComputedStyle(e);
        if (cs.backgroundImage !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(cs.backgroundColor)) return e;
      }
      return el;
    }
    return null;
  }

  private fly(k: HTMLElement, text: string) {
    if (!k.isConnected) return;
    const to = safe(() => this.bubble(text), null), a = k.getBoundingClientRect();
    const press: Keyframe[] = [{ transform: 'none', opacity: 1, easing: 'ease-out' }, { transform: 'scale(0.95)', opacity: 1, offset: 0.2, easing: 'cubic-bezier(0.3, 0.1, 0.2, 1)' }];
    k.style.transformOrigin = '50% 50%';
    if (to && a.width) {
      const b = to.getBoundingClientRect(), z = a.width / (k.offsetWidth || 1), body = this.p.body;
      const drift = this.grow?.playState === 'running' ? Math.min(this.el.offsetHeight - this.tall, Math.max(0, body.scrollTop)) : 0;
      const sc = Math.max(0.7, Math.min(1, b.width / a.width));
      const shift = (b.right - a.right) / z - (k.offsetWidth * (1 - sc)) / 2, dy = (b.top + b.height / 2 - (a.top + a.height / 2)) / z + drift;
      k.animate([...press, { transform: `translate(${shift}px, ${dy}px) scale(${sc})`, opacity: 0.9, offset: 0.78 }, { transform: `translate(${shift}px, ${dy}px) scale(${sc})`, opacity: 0 }], { duration: FLY, fill: 'forwards' });
      to.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: FLY, easing: 'linear' });
      return;
    }
    k.animate([...press, { transform: 'translate(14px, -44px) scale(0.92)', opacity: 0 }], { duration: FLY, fill: 'forwards' });
  }
}

import { quick, told } from './actions.ts';
import type { Control } from './api.ts';
import { activate, tap } from './focus.ts';
import { capFor } from './input.ts';
import { acts, agoText, BannerQueue, type Banner } from './notify-core.ts';
import { Peek } from './notify-peek.ts';
import { inlines, takeKeys } from './notify-route.ts';
import { bounce, caps, card, div, fillBody, freshLine, leave, nudge, play, setText, type Card } from './notify-view.ts';
import type { OS, Posted } from './os.ts';

export function ago(os: OS, n: Posted) { return agoText(os.phone.played - n.at); }

export function noticeCard(os: OS, n: Posted, keys?: HTMLElement | null) {
  return tap(card(os, n, n.body ? [n.body] : [], '', keys).el, () => os.openNotice(n), { key: `n:${n.id}` });
}

export class Banners {
  readonly inside = div('ph-banners ph-theme');
  readonly outside: HTMLElement;
  private os: OS;
  private peek: Peek;
  private q: BannerQueue<Posted>;
  private within = false;
  private inline = false;
  private told: Posted | null = null;
  private box: HTMLElement | null = null;
  private shown: Card | null = null;
  private count = div('nt-count');
  private at = -1;
  private hover = false;
  private dt = 0;
  private visible = () => this.within || (this.peek.fits && this.peek.free(this.dt));
  private ready = (b: Banner<Posted>) => this.os.phone.isOpen || ((b.urgent || b.heard || acts(b.n) || this.os.calm()) && this.peek.roomy(0) && this.peek.free(this.dt));

  constructor(os: OS, hint: () => HTMLElement) {
    this.os = os;
    this.peek = new Peek(os, hint);
    this.outside = this.peek.el;
    this.inside.setAttribute('role', 'status');
    this.q = new BannerQueue<Posted>({
      show: (b, swap) => this.show(b, swap),
      update: (b) => this.update(b),
      hide: (b, now) => this.hide(b, now),
      ring: (b) => { os.phone.sound(b.n.sound || 'notify'); os.phone.haptic(0.25); },
    });
    takeKeys(os, (c, repeat, pass) => this.keys(c, repeat, pass), true);
  }

  get current(): Posted | null { return this.q.current?.n ?? null; }

  post(n: Posted) {
    const line = freshLine(this.os, n);
    this.dt = 1;
    this.q.post(line && line !== n.body ? { ...n, body: line } : n, () => this.os.phone.isOpen || (this.peek.roomy(0) && this.peek.free(1)));
  }
  clear() { this.q.end(true); }
  drop(id: string) { this.q.drop(id); }
  reset() { this.q.reset(); this.peek.hide(true); this.inside.replaceChildren(); }
  has(id: string) { return this.q.has(id); }

  tick(dt: number) {
    quick.tick(dt);
    this.peek.roomy(dt);
    if (this.q.idle) { this.q.tick(dt, this.visible, this.ready); return; }
    this.dt = dt;
    if (this.inline && this.q.current && !inlines.get(this.os)?.on()) this.q.end(true);
    this.q.held = this.within && (this.hover || this.at >= 0);
    this.q.tick(dt, this.visible, this.ready);
    if (!this.within) this.peek.tick(dt);
  }

  private announce(n: Posted) { this.told = n; told(this.os, n, 'shown'); }
  private unannounce() {
    const was = this.told;
    quick.drop(); this.told = null;
    if (was) queueMicrotask(() => told(this.os, was, 'hidden'));
  }

  private show(b: Banner<Posted>, swap: boolean) {
    if (swap) this.unannounce();
    const p = this.os.phone, again = swap && this.within === p.isOpen;
    this.within = p.isOpen;
    const lock = this.within ? inlines.get(this.os) : undefined;
    this.inline = !!lock?.on();
    if (this.inline) { this.lift(true); lock!.arrived(); } else if (this.within) this.lower(b, again);
    else if (!this.peek.show(b, again)) { quick.drop(); return false; }
    this.announce(b.n);
  }
  private update(b: Banner<Posted>) {
    const was = this.told;
    if (was && (was.id !== b.n.id || acts(was) || acts(b.n))) { this.unannounce(); this.paint(b); this.announce(b.n); } else { this.told = b.n; this.paint(b); }
  }
  private hide(_b: Banner<Posted>, now: boolean) {
    this.unannounce();
    if (this.within) this.lift(now); else this.peek.hide(now);
  }

  private paint(b: Banner<Posted>) {
    if (!this.within) { this.peek.update(b); return; }
    if (this.inline) { inlines.get(this.os)?.arrived(); return; }
    const c = this.shown;
    if (!c || !this.box) return;
    if (c.acts || acts(b.n)) { this.lower(b, true); return; }
    setText(c.title, b.n.title);
    fillBody(c.body, b.lines);
    this.tally(b);
    nudge(this.os, c, c.el);
  }
  private tally(b: Banner<Posted>) { this.count.hidden = b.count < 2; setText(this.count, String(b.count)); }


  private lower(b: Banner<Posted>, swap: boolean) {
    const os = this.os, p = os.phone;
    this.choose(-1);
    const app = p.current ? os.apps.get(p.current) : undefined;
    this.inside.dataset.look = app?.appearance ?? p.appearance;
    const c = (this.shown = card(os, b.n, b.lines, 'nt-banner'));
    c.title.after(this.count);
    this.tally(b);
    tap(c.el, () => os.openNotice(b.n), { key: `n:${b.n.id}` });
    if (c.acts) c.when.replaceWith(div('nt-reach', caps(capFor('alt'), 'X'), 'Respond'));
    c.el.append(div('nt-grab'));
    const old = this.box, box = (this.box = div('nt-drop', c.el));
    this.hover = false;
    this.drag(box);
    if (old) old.remove();
    this.inside.replaceChildren(box);
    if (swap && old) play(os, box, [{ opacity: 0.4, transform: 'scale(0.95)' }, { opacity: 1, transform: 'none' }], 300);
    else {
      const h = box.offsetHeight + 70;
      bounce(os, box, (v) => ({ transform: `translateY(${((v - 1) * h).toFixed(1)}px) scale(${(0.9 + 0.1 * Math.min(1, v)).toFixed(3)})` }), 600, 0.68);
    }
  }

  private lift(now: boolean) {
    const box = this.box;
    this.choose(-1);
    this.box = null; this.shown = null; this.hover = false;
    if (!box) return;
    if (now) { box.remove(); return; }
    box.style.pointerEvents = 'none';
    box.classList.add('nt-going');
    const from = box.style.transform || 'translateY(0px)';
    leave(this.os, box, [{ transform: from }, { transform: `translateY(${-(box.offsetHeight + 80)}px) scale(0.96)` }], 260, () => box.remove());
  }

  private drag(box: HTMLElement) {
    let y0 = 0, dy = 0, down = false, moved = false, k = 1;
    box.addEventListener('pointerenter', () => { if (this.box === box) this.hover = true; });
    box.addEventListener('pointerleave', () => { if (this.box === box) this.hover = false; });
    box.addEventListener('pointerdown', (e) => { down = true; moved = false; y0 = e.clientY; dy = 0; k = box.getBoundingClientRect().width / (box.offsetWidth || 1) || 1; });
    box.addEventListener('pointermove', (e) => {
      if (!down || this.box !== box) return;
      dy = (e.clientY - y0) / k;
      if (!moved && Math.abs(dy) > 6) { moved = true; box.setPointerCapture(e.pointerId); }
      if (moved) box.style.transform = `translateY(${dy < 0 ? dy : dy * 0.2}px)`;
    });
    const up = () => {
      if (!down) return;
      down = false;
      if (!moved || this.box !== box) return;
      if (dy < -24) { this.q.end(); return; }
      const from = box.style.transform; box.style.transform = '';
      play(this.os, box, [{ transform: from }, { transform: 'none' }], 260);
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); moved = false; } }, true);
  }

  private buttons(): HTMLElement[] { return this.shown?.acts ? [...this.shown.acts.children] as HTMLElement[] : []; }

  private choose(i: number) {
    const list = this.buttons(), was = this.at;
    this.at = list.length ? Math.min(i, list.length - 1) : -1;
    list.forEach((b, j) => b.classList.toggle('ph-focus', j === this.at));
    this.inside.parentElement?.classList.toggle('nt-in-banner', this.at >= 0);
    this.box?.classList.toggle('nt-held', this.at >= 0);
    if (this.at < 0 && was >= 0 && this.q.current) this.q.current.left = Math.max(this.q.current.left, 2.5);
  }

  private keys(c: Control, repeat: boolean, pass: () => boolean | 'pass'): boolean | 'passed' {
    if (!this.within || !this.shown?.acts) return false;
    const list = this.buttons(), sound = (s: string) => this.os.phone.sound(s);
    if (this.at < 0) {
      if (c === 'alt') { if (!repeat) { this.choose(0); sound('move'); } return true; }
      if (c === 'up' && !repeat) {
        const root = this.inside.parentElement, find = () => [...(root?.querySelectorAll<HTMLElement>('.ph-focus') ?? [])].find((e) => !this.inside.contains(e) && !e.closest('[hidden],[inert]')) ?? null;
        const before = find(), body = before?.closest<HTMLElement>('[data-scroll]'), top = body?.scrollTop ?? 0;
        const r = pass();
        if (r !== 'pass' && before && find() === before && (body?.scrollTop ?? 0) === top && !before.closest('.ph-legacy-page')) { this.choose(0); sound('move'); return true; }
        return 'passed';
      }
      return false;
    }
    switch (c) {
      case 'left': case 'right': {
        const i = Math.max(0, Math.min(list.length - 1, this.at + (c === 'left' ? -1 : 1)));
        if (i !== this.at) { this.choose(i); sound('move'); }
        return true;
      }
      case 'select': if (!repeat) activate(list[this.at]); return true;
      case 'alt': if (!repeat) activate(list[0]); return true;
      case 'up': return true;
      case 'down': case 'back': if (!repeat) { this.choose(-1); sound('back'); } return true;
      default: this.choose(-1); return false;
    }
  }
}

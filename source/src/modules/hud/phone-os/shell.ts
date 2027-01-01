import { BINDINGS, PAD_BINDINGS } from '../../../core/input.ts';
import { keyLabel } from '../../../core/keymap.ts';
import { strollOf } from '../../player/ninput/stroll.ts';
import type { App, Screen } from '../app.ts';
import { clicks, device, h, hint } from '../dom.ts';
import { buttonName } from '../pad.ts';
import { keyName } from '../util.ts';
import type { Control, Params, PhoneApp } from './api.ts';
import { Clearance } from './clear-phone.ts';
import { activate, tapOf, type Focus } from './focus.ts';
import { Home } from './home.ts';
import { awayKey, capFor, controlOf, fixCaps, isPhoneKey, walks as walkKey } from './input.ts';
import { scheme, schemeName } from './nav-scheme.ts';
import { offerKey } from './notify-route.ts';
import { div } from './kit.ts';
import { Lock } from './lock.ts';
import * as M from './motion.ts';
import type { Banners } from './notices.ts';
import { safe, type OS, type Posted } from './os.ts';
import { Host } from './pages.ts';
import { body } from './shell-body.ts';
import { ARROWS, fit, hintsFor, KEEP, landing, linked, shown, Sway, type Shown } from './shell-logic.ts';
import { StatusBar } from './status.ts';
import { wallpaper } from './wallpaper.ts';

const CODES: Record<string, string> = { Q: 'KeyQ', C: 'KeyC', E: 'KeyE', R: 'KeyR', F: 'KeyF', '[': 'BracketLeft', ']': 'BracketRight', Space: 'Space', W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD' };
const ARROW_ART = '<svg class="ph-shell-arrows" viewBox="0 0 52 20" aria-label="Arrow keys"><path d="M1 10l9-7v14zM19 2l7 9H12zM33 18l-7-9h14zM51 10l-9 7V3z"/></svg>';

export class Shell implements Screen {
  readonly toggle = 'phone';
  readonly el: HTMLElement;
  readonly device = div('ph-device');
  readonly screen = div('ph-screen ph-theme');
  open = false;
  host: Host | null = null;
  locked = false;
  next?: { app?: string; params?: Params };
  private os: OS;
  private hud: App;
  private banners: Banners;
  private wall = div('ph-wall');
  private layer = div('ph-layer');
  private home: Home;
  private lock: Lock;
  private status: StatusBar;
  private hints = h('div', 'ph-hints');
  private foot = h('div', 'gc-foot ph-foot', this.hints);
  private kept = new Map<string, Host>();
  private wait = 0;
  private closedAt = -1e9;
  private ghost?: HTMLElement;
  private place: ReturnType<typeof body>;
  private fitted = '';
  private painted = '';
  private hinted = '';
  private landing = false;
  private before = new Set<Posted>();
  private parting: Host | null = null;
  private ended: Host | null = null;
  private sway = new Sway();
  private pressedOut = false;
  private room: Clearance;

  constructor(os: OS, hud: App, banners: Banners) {
    this.os = os; this.hud = hud; this.banners = banners;
    this.home = new Home(os, (id, from, params) => this.launch(id, params ?? {}, from));
    this.lock = new Lock(os, () => this.unlock());
    this.status = new StatusBar(os);
    const bar = div('ph-homebar', h('i'));
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    bar.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.open) return;
      if (this.locked) this.unlock(); else if (this.host) { this.os.phone.sound('back'); this.goHome(); } else this.hud.close(this);
      clicks.after();
    });
    this.screen.append(this.wall, this.home.el, this.layer, this.lock.el, this.status.el, banners.inside, bar);
    this.lock.el.hidden = true;
    M.stage(this.layer, this.home.el, this.wall);
    this.place = body(this.device, this.screen);
    this.el = h('div', `gc-screen ph-wrap-screen${M.motion.still ? ' ph-shell-still' : ''}`, this.device, this.foot);
    this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-label', 'Phone');
    this.mouse();
    this.room = new Clearance(os.ctx.ui, this.el, this.device, this.foot);
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (this.open) this.fit(); }).observe(this.el);
  }

  private mouse() {
    const el = this.el;
    el.addEventListener('pointerdown', (e) => { this.pressedOut = e.target === el; });
    el.addEventListener('click', (e) => {
      const out = e.target === el && (this.pressedOut || e.detail === 0);
      this.pressedOut = false;
      if (out && this.open) this.hud.close(this);
    });
    el.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) this.screen.classList.remove('ph-keys'); });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.open) return;
      this.stepBack();
      clicks.after();
    });
  }

  focus(e?: { id: string }) { if (e && !this.banners.current) this.next = { app: 'journal', params: { entry: e.id } }; }

  private fit() {
    const wrap = this.el, w = wrap.offsetWidth, hh = wrap.offsetHeight;
    if (!w || !hh) return;
    const ui = wrap.getBoundingClientRect().width / w || 1, s = parseFloat(wrap.closest<HTMLElement>('.gc')?.style.getPropertyValue('--scale') ?? '') || this.hud.settings.scale || 1;
    const sig = `${w}x${hh}@${ui.toFixed(3)}*${s}`;
    if (sig === this.fitted) return;
    this.fitted = sig;
    const f = fit(w * ui, hh * ui, s, ui);
    this.place(f);
    this.foot.hidden = !f.hints;
    Object.assign(this.foot.style, { right: `${w - f.left}px`, bottom: `${hh - f.top - f.height}px`, fontSize: `${f.hint}px` });
  }

  onShow() {
    this.reattach();
    this.part();
    this.open = true;
    this.pressedOut = false;
    this.fit();
    const peek = this.banners.current;
    this.banners.reset();
    this.paint();
    this.screen.classList.add('ph-keys');
    const asked = this.next; this.next = undefined;
    const now = this.os.phone.played;
    this.expire(now);
    if (this.host && this.os.apps.get(this.host.id) !== this.host.def) this.dropHost();
    const notes = this.os.notices;
    const to = landing({
      asked, banner: peek, away: now - this.closedAt, held: !!this.host?.top, locked: this.locked,
      notices: notes.length, fresh: notes.filter((n) => !this.before.has(n)).length, has: (id) => this.os.apps.has(id),
    });
    this.landing = true;
    try {
      this.home.el.inert = false;
      this.home.update(true);
      switch (to.to) {
        case 'app': {
          if (to.banner && peek) this.os.phone.dismiss(peek.id);
          this.setLock(false);
          const def = this.os.apps.get(to.app)!;
          if (!def.root) this.dropHost();
          this.launch(to.app, to.params, null);
          break;
        }
        case 'run':
          this.setLock(false); this.dropHost();
          if (peek) { this.os.phone.dismiss(peek.id); safe(() => peek.run?.(), undefined); }
          break;
        case 'resume':
          this.setLock(false);
          this.home.el.inert = true;
          this.host!.top.show(false);
          break;
        case 'lock': this.dropHost(); this.setLock(true); break;
        case 'home': this.dropHost(); this.setLock(false); break;
        default: { const never: never = to; void never; }
      }
    } finally { this.landing = false; }
    if (!this.open) return;
    this.home.el.inert = this.locked || !!this.host;
    this.hinted = ''; this.wait = 0.5;
    this.sync();
    this.room.tick(0, true);
    if (!this.el.hidden) { M.rise(this.device); M.hintsIn(this.foot); }
    this.os.ctx.events.emit('phone:open', { app: this.host?.id ?? null });
  }
  onClose() {
    const quiet = this.landing && !M.moving(this.device);
    this.open = false; this.closedAt = this.os.phone.played;
    this.before = new Set(this.os.notices);
    this.banners.reset();
    this.room.release();
    const parent = this.el.parentElement;
    if (!quiet && !M.motion.still && parent && !this.el.hidden) {
      const g = (this.ghost = h('div', 'gc-screen ph-wrap-screen ph-ghost'));
      g.inert = true;
      g.setAttribute('aria-hidden', 'true');
      parent.append(g); g.append(this.device);
      M.sink(this.device, () => { g.remove(); if (this.ghost === g) { this.ghost = undefined; this.el.prepend(this.device); this.part(); this.still(); } });
    } else { this.part(); this.still(); }
    this.host?.top?.hide();
    this.os.ctx.events.emit('phone:close', {});
  }
  reattach() {
    if (this.device.parentElement === this.el) return;
    this.ghost?.remove(); this.ghost = undefined; this.el.prepend(this.device);
  }
  private still() { this.sway.rest(); this.device.style.translate = this.device.style.rotate = ''; }

  private paint() {
    const look = this.os.phone.appearance, bg = wallpaper(this.os.phone.prefs.wallpaper, look);
    if (this.screen.dataset.look !== look) this.screen.dataset.look = look;
    if (bg !== this.painted) { this.painted = bg; this.wall.style.background = bg; }
    const night = (this.os.ctx.services.env?.night ?? (look === 'dark' ? 1 : 0)) > 0.5;
    this.device.classList.toggle('ph-shell-night', night);
    this.host?.look();
  }
  private setLock(on: boolean) {
    M.settle(this.lock.el);
    this.locked = on; this.lock.el.hidden = !on; this.home.el.inert = on || !!this.host;
    if (on) { this.lock.nav.set(null); this.lock.update(true); }
  }
  unlock() {
    if (!this.locked) return;
    this.os.phone.sound('unlock');
    this.locked = false; this.home.el.inert = !!this.host;
    this.lock.el.inert = true;
    this.sync();
    M.unlock(this.lock.el, this.home.el, () => { this.lock.el.inert = false; if (!this.locked) this.lock.el.hidden = true; });
  }

  launch(id: string, params: Params = {}, from: HTMLElement | null = null): boolean {
    const def = this.os.apps.get(id);
    if (!def) return false;
    if (!def.root) {
      if (this.locked) this.setLock(false);
      safe(() => def.launch?.(this.os.phone), undefined);
      if (this.open) this.sync();
      return true;
    }
    if (this.locked || !this.lock.el.hidden) this.setLock(false);
    const clear = () => { for (const n of [...this.os.notices]) if (n.app === id && !n.run) this.os.phone.dismiss(n.id); };
    if (this.host?.id === id && this.host.def === def && !linked(params) && this.host.top) {
      clear();
      if (!this.host.top.visible) this.host.top.show(false); else this.host.top.refresh();
      this.home.el.inert = true;
      this.sync();
      return true;
    }
    const rect = from?.getBoundingClientRect() ?? null;
    const swap = !!this.host;
    this.dropHost();
    clear();
    let host = this.kept.get(id);
    this.kept.delete(id);
    if (host && (linked(params) || this.os.phone.played - host.left > KEEP || host.def !== def || !host.top)) { this.end(host); host = undefined; }
    const fresh = !host;
    const made: Host = host ?? this.make(def, params);
    this.host = made; made.look();
    made.el.inert = false;
    this.layer.append(made.el);
    this.home.el.inert = true;
    if (fresh) made.start(); else made.top.show(false);
    if (this.host !== made) { if (this.open) this.sync(); return true; }
    if (!this.landing && this.open) {
      M.zoomFrom(swap ? null : from);
      M.zoomIn(made.el, swap ? null : rect);
    } else M.unzoom(made.el);
    this.sync();
    this.os.ctx.events.emit('phone:app', { app: id });
    return true;
  }
  private make(def: PhoneApp, params: Params) {
    const host: Host = new Host(this.os, def, params, {
      home: () => { if (this.host === host) this.goHome(); },
      leave: (f) => { if (this.host === host) this.leave(f); else if (f) safe(f, undefined); },
      changed: () => { if (this.host === host) this.sync(); },
    });
    return host;
  }
  private end(host: Host) { safe(() => host.end(), undefined); }
  private expire(now: number) {
    for (const [id, k] of this.kept) if (now - k.left > KEEP || now < k.left) { this.kept.delete(id); this.end(k); }
  }
  private keeps(host: Host) { return !!host.def.resume && this.os.apps.get(host.id) === host.def && !!host.top; }
  private release(host: Host) {
    if (this.keeps(host)) { host.left = this.os.phone.played; this.kept.set(host.id, host); } else this.end(host);
  }
  private dropHost(animate = false) {
    const host = this.host;
    if (!host) return;
    this.host = null; this.home.el.inert = this.locked;
    host.top?.hide();
    this.release(host);
    const gone = () => { if (this.host !== host) { host.el.inert = false; host.el.remove(); } };
    if (animate && this.open && !this.landing) {
      host.el.inert = true; this.home.update();
      const icon = this.home.iconOf(host.id);
      M.zoomFrom(icon);
      M.zoomOut(host.el, icon?.getBoundingClientRect() ?? null, gone);
    } else { M.unzoom(host.el); M.settle(this.home.el); gone(); }
  }
  private part() {
    const host = this.parting;
    if (!host) return;
    this.parting = null;
    if (this.ended !== host) this.release(host);
    this.ended = null;
    if (this.host !== host) { host.el.inert = false; host.el.remove(); }
  }
  forget(id: string) {
    const k = this.kept.get(id);
    if (k) { this.kept.delete(id); this.end(k); }
    if (this.host?.id === id) { if (this.open) this.goHome(); else this.dropHost(); }
  }
  goHome() {
    const id = this.host?.id;
    if (!id) { if (this.locked && this.open) this.unlock(); return; }
    this.dropHost(true);
    const icon = this.home.iconOf(id), c = icon?.closest<HTMLElement>('[data-tap], .ph-cell');
    if (c) this.home.nav.set(c);
    this.sync();
    this.os.ctx.events.emit('phone:app', { app: null });
  }
  leave(then?: () => void) {
    const host = this.host;
    if (host && this.open && !this.landing && !M.motion.still && !this.el.hidden) {
      this.part();
      this.host = null; this.parting = host;
      host.top?.hide();
      M.unzoom(host.el);
      host.el.inert = true;
      if (!this.keeps(host)) { this.end(host); this.ended = host; }
    } else this.dropHost();
    this.hud.closeAll();
    if (!this.ghost) this.part();
    if (then) safe(then, undefined);
  }

  sync() {
    const top = this.host?.top, look = this.host ? this.host.el.dataset.look : 'dark';
    const chrome = top?.spec.chrome ?? (this.host ? (look === 'dark' ? 'light' : 'dark') : 'light');
    if (this.screen.dataset.chrome !== chrome) this.screen.dataset.chrome = chrome;
    const own = top?.spec.chrome ? '1' : '';
    if (this.screen.dataset.chromeSet !== own) this.screen.dataset.chromeSet = own;
    this.screen.classList.toggle('ph-in-app', !!this.host);
    this.screen.classList.toggle('ph-locked', this.locked);
    this.status.update();
    this.showHints();
  }

  private showHints() {
    const top = this.host?.top, walks = !!this.os.ctx.input?.strolling;
    const taken = (cap: string) => {
      const c = CODES[cap];
      return !!c && fixCaps([cap], ARROWS)[0] === cap && (isPhoneKey(c) || (walks && walkKey(c)));
    };
    let list: Shown[];
    if (top?.spec.hints) list = top.spec.hints.map((k) => shown(k, taken)).filter((k): k is Shown => !!k);
    else if (top) {
      const f = top.focused, t = tapOf(f);
      const code = awayKey();
      const pad = Object.entries(PAD_BINDINGS.menu).find(([, c]) => (BINDINGS.phone as readonly string[]).includes(c));
      list = hintsFor({
        at: 'app', pick: !!f || !!top.el.querySelector('[data-tap], .gc-row'), adjust: !!t?.adjust && !t.disabled && f!.getAttribute('role') !== 'switch',
        tabs: (top.spec.tabs?.length ?? 0) > 1, sheet: !!top.sheet,
        away: code ? (scheme() ? schemeName(code) : keyLabel(keyName(code))) : '', awayPad: pad ? buttonName(Number(pad[0])) : '',
      }).map((k) => (k.label === 'Tabs' ? shown({ keys: k.keys, pad: k.pad, label: k.label }, taken)! : k));
    } else if (this.locked) {
      const key = this.lock.nav.el?.getAttribute('data-key') ?? '';
      list = hintsFor({ at: 'lock', pick: !!this.lock.nav.el && key !== 'unlock' });
    } else list = hintsFor({ at: 'home', pick: true });
    list = list.map((k) => (k.label === 'Close' && top ? k : { ...k, keys: fixCaps(k.keys, ARROWS, capFor) }));
    const sig = JSON.stringify(list);
    if (sig === this.hinted) return;
    this.hinted = sig;
    this.hints.replaceChildren(...list.map((k) => {
      const e = hint(k.keys, k.label, k.pad.length ? k.pad : null);
      if (k.keys[0] === ARROWS) e.querySelector('kbd')!.innerHTML = ARROW_ART;
      return e;
    }));
  }

  back() {
    if (offerKey(this.os, 'back', false, 'Escape', () => false)?.took) return;
    if (this.host) this.host.back(); else this.hud.close(this);
  }
  private stepBack() {
    if (this.host) this.os.phone.sound('back');
    this.back();
  }

  key(code: string, repeat: boolean, e?: KeyboardEvent): boolean | 'pass' {
    const t = e?.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) { if (code !== 'Escape') return 'pass'; t.blur(); return true; }
    const c = controlOf(code, !e && device.pad, !!e && isPhoneKey(code));
    if (c && !this.screen.classList.contains('ph-keys')) this.screen.classList.add('ph-keys');
    const offered = c && !this.el.classList.contains('camera-framing') ? offerKey(this.os, c, repeat, code, () => this.handle(c, code, repeat)) : undefined;
    return offered ? offered.out : this.handle(c, code, repeat);
  }
  private handle(c: Control | null, code: string, repeat: boolean): boolean {
    if (this.host) {
      const top = this.host.top;
      if (top?.control(c, code, repeat)) { if (c && this.open) this.showHints(); return true; }
      if (c === 'back') { if (code === 'Escape') return false; if (!repeat) this.stepBack(); return true; }
      return false;
    }
    if (c === 'back') { if (code === 'Escape') return false; if (!repeat) this.back(); return true; }
    if (!this.locked && this.home.control(c, repeat)) return true;
    const r = this.flat(this.locked ? this.lock.nav : this.home.nav, c, repeat);
    if (r && this.locked) this.showHints();
    return r;
  }
  private flat(f: Focus, c: Control | null, repeat: boolean) {
    if (c === 'up' || c === 'down' || c === 'left' || c === 'right') { f.move(c); return true; }
    if (c === 'select') { if (!repeat) { if (!activate(f.el) && this.locked) this.unlock(); } return true; }
    return false;
  }
  keyUp(code: string) { const t = this.host?.top; if (t?.spec.keyUp) safe(() => t.spec.keyUp!(code, t), undefined); }

  frame(dt: number) {
    if (dt === 0 && this.open) this.showHints();
    if (this.open) this.room.tick(dt, dt === 0);
    this.host?.frame(dt);
    if (!M.motion.still && dt > 0) this.hold(dt);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.5;
    this.fit(); this.paint(); this.sync();
    if (this.locked) this.lock.update(); else if (!this.host) this.home.update();
  }
  private hold(dt: number) {
    const { input, services } = this.os.ctx, P = services.player;
    const v = input.strolling && P?.mode === 'foot' ? P.velocity : null;
    const speed = v ? Math.hypot(v.x, v.z) : 0;
    if (!this.sway.step(dt, speed, speed > 0.3 ? strollOf(input)?.x ?? 0 : 0)) return;
    const s = this.sway, on = s.x !== 0 || s.y !== 0;
    this.device.style.translate = on ? `${s.x.toFixed(2)}px ${s.y.toFixed(2)}px` : '';
    this.device.style.rotate = on ? `${s.turn.toFixed(3)}deg` : '';
  }
}

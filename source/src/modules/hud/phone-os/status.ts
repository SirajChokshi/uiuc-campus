import { readAt, type Reading } from '../phone-apps/settings/backdrop.ts';
import { inkFor, luma, needsHalo, onBlack, type Ink, type RGBA } from '../phone-apps/settings/ink.ts';
import { OBJECTIVE } from '../phone-apps/settings/live.ts';
import { beforeIsland, compactText, compactWidth, fraction, IDLE_WIDTH, inIsland, shapeOf, textWidth, type Shown } from '../phone-apps/settings/live.ts';
import type { Glyph, LiveActivity } from './api.ts';
import { glyph } from './glyphs.ts';
import { controlOf, isPhoneKey } from './input.ts';
import { scheme, schemeCode } from './nav-scheme.ts';
import { appIcon, div } from './kit.ts';
import { anim } from './motion.ts';
import { safe, type OS } from './os.ts';

export const shortClock = (hour: number) => { const m = Math.floor((((hour || 0) % 24) + 24) % 24 * 60 + 1e-6) % 1440, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}`; };

const SVG = 'http://www.w3.org/2000/svg';
function svg(cls: string, w: number, h: number, body: string, box = `0 0 ${w} ${h}`) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.setAttribute('width', String(w)); s.setAttribute('height', String(h));
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = body;
  return s;
}

const SIGNAL = [4, 6, 9, 11].map((h, i) => `<rect x="${i * 4.67}" y="${11 - h}" width="3" height="${h}" rx="1"/>`).join('');
const WIFI = '<path d="M0.58 3.78A10.5 10.5 0 0 1 15.42 3.78L14.29 4.91A8.9 8.9 0 0 0 1.71 4.91ZM3.12 6.32A6.9 6.9 0 0 1 12.88 6.32L11.75 7.45A5.3 5.3 0 0 0 4.25 7.45ZM8 11.2L5.95 9.15A2.9 2.9 0 0 1 10.05 9.15Z" stroke="currentColor" stroke-width="0.7" stroke-linejoin="round"/>';
const battery = (level: number) => '<rect x="0.5" y="0.5" width="23" height="11" rx="3.6" fill="none" stroke="currentColor" stroke-width="1" opacity="0.38"/>'
  + `<rect x="2" y="2" width="${Math.max(2, Math.round(20 * level))}" height="8" rx="2.2"/>`
  + '<path d="M25 4v4c.9-.35 1.5-1.1 1.5-2S25.9 4.35 25 4z" opacity="0.42"/>';
const MOON = 'M13.2 8.6A5.9 5.9 0 0 1 5.6.9a.5.5 0 0 0-.66-.62A6.6 6.6 0 1 0 13.8 9.27a.5.5 0 0 0-.6-.67z';

const set = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; };
const BLACK: RGBA = [0, 0, 0, 1];

interface Flash { glyph: Glyph; text: string; color: string }

export class StatusBar {
  readonly el: HTMLElement;
  private time = div('ph-time');
  private moon = svg('ph-sb-moon', 13, 13, `<path d="${MOON}"/>`, '0 0 14 14');
  private left = div('ph-sb-left', this.time, this.moon);
  private right = div('ph-status-right', svg('ph-sb-signal', 17, 11, SIGNAL), svg('ph-sb-wifi', 16, 12, WIFI), svg('ph-sb-battery', 27, 12, battery(0.8)));
  private island = div('ph-island');
  private bubble = div('ph-sb-bubble');
  private scrim = div('ph-sb-scrim');
  private os: OS;

  private shown: Shown[] = [];
  private pick = '';
  private shape = '';
  private open = false;
  private where = '';
  private quiet: boolean;
  private fresh = true;
  private flash: Flash | null = null;
  private flashTimer = 0;
  private parts: { short?: HTMLElement; ring?: SVGElement; title?: HTMLElement; detail?: HTMLElement; bar?: HTMLElement; value?: HTMLElement; foot?: HTMLElement } = {};
  private later = 0;
  private again = () => this.tint();

  constructor(os: OS) {
    this.os = os;
    this.quiet = !!os.phone.prefs.quiet;
    this.el = div(`ph-status${os.still ? ' ph-sb-still' : ''}`, this.scrim, this.left, this.right, this.bubble, this.island);
    this.el.style.setProperty('--sb-w', `${IDLE_WIDTH}px`);
    this.scrim.hidden = true; this.bubble.hidden = true;
    this.island.setAttribute('aria-hidden', 'true');
    for (const e of [this.island, this.bubble, this.scrim]) e.addEventListener('mousedown', (m) => m.preventDefault());
    this.island.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.lead) return;
      if (this.open) this.launch(); else this.expand(true);
    });
    this.bubble.addEventListener('click', (e) => { e.stopPropagation(); const s = this.shown.find((q) => q !== this.lead); if (s) { this.pick = s.key; this.expand(true); } });
    this.scrim.addEventListener('click', (e) => { e.stopPropagation(); this.expand(false); });
    this.el.addEventListener('contextmenu', (e) => { if (this.open) { e.preventDefault(); e.stopPropagation(); this.expand(false); } });
    if (typeof addEventListener === 'function') addEventListener('keydown', (e) => this.key(e), true);
    os.ctx?.events?.on('phone:close', () => { this.open = false; this.pick = ''; this.fresh = true; this.unflash(); this.draw(); });
  }

  private get lead(): Shown | undefined { return this.shown.find((s) => s.key === this.pick) ?? this.shown[0]; }
  private get screen(): HTMLElement | null { return this.el.parentElement; }

  update() {
    const { phone } = this.os;
    set(this.time, shortClock(phone.hour()));
    const quiet = !!phone.prefs.quiet;
    this.el.classList.toggle('ph-sb-quiet', quiet);
    if (quiet !== this.quiet) {
      this.quiet = quiet;
      if (phone.isOpen && !this.fresh) this.announce({ glyph: 'moon-fill', text: quiet ? 'On' : 'Off', color: quiet ? onBlack('indigo') : '#aeaeb2' });
    }
    const locked = !!this.screen?.classList.contains('ph-locked');
    const where = `${phone.current ?? ''}|${locked}`;
    if (where !== this.where) { this.where = where; this.open = false; this.pick = ''; }
    for (const f of beforeIsland) safe(f, undefined);
    this.shown = inIsland(this.os.lives, phone.current, locked);
    if (this.pick && !this.shown.some((s) => s.key === this.pick)) { this.pick = ''; this.open = false; }
    if (!this.shown.length) this.open = false;
    this.fresh = false;
    this.draw();
    this.tint();
  }

  expand(on: boolean) {
    if (on === this.open || (on && !this.lead)) return;
    this.open = on;
    if (on) { this.pick = this.lead!.key; this.unflash(); } else this.pick = '';
    this.os.phone.sound(on ? 'toggle' : 'back');
    if (on) this.os.phone.haptic(0.2);
    this.draw();
  }

  private launch() {
    const s = this.lead;
    this.open = false; this.pick = '';
    if (s && this.os.apps.has(s.a.app)) { this.os.phone.sound('tap'); this.os.phone.open(s.a.app, s.a.params); }
    this.update();
  }

  private key(e: KeyboardEvent) {
    if (!this.open || !this.os.phone.isOpen || !this.el.isConnected || this.el.closest('[hidden]') || e.metaKey || e.ctrlKey) return;
    const c = controlOf(scheme() ? schemeCode(e.code) : e.code, false, isPhoneKey(e.code));
    if (!c) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    if (c === 'select') this.launch();
    else if (c === 'back' || c === 'up') this.expand(false);
    else if ((c === 'left' || c === 'right' || c === 'prev' || c === 'next') && this.shown.length > 1) {
      const i = this.shown.indexOf(this.lead!), d = c === 'left' || c === 'prev' ? -1 : 1;
      this.pick = this.shown[(i + d + this.shown.length) % this.shown.length].key;
      this.os.phone.sound('toggle'); this.draw();
    }
  }

  private announce(f: Flash) {
    this.unflash();
    this.flash = f;
    this.flashTimer = window.setTimeout(() => { this.unflash(); this.draw(); }, 1600);
  }
  private unflash() { if (this.flashTimer) clearTimeout(this.flashTimer); this.flashTimer = 0; this.flash = null; }

  private draw() {
    const s = this.lead, f = this.open ? null : this.flash;
    const other = s && !this.open && !f ? this.shown.find((q) => q !== s) : undefined;
    const mode = f ? 'flash' : !s ? 'idle' : this.open ? 'open' : 'live';
    const shape = `${mode}|${f ? f.text : shapeOf(s)}|${shapeOf(other)}|${this.open ? this.shown.map((q) => q.key).join() : ''}`;
    if (shape !== this.shape) {
      const was = this.shape.split('|')[0];
      this.shape = shape;
      this.build(mode, s, f, other);
      if (was && was !== mode && mode !== 'idle') for (const k of this.island.children) {
        if (mode === 'open') anim(k, [{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 0, transform: 'scale(0.86)', offset: 0.2 }, { opacity: 1, transform: 'none' }], 420);
        else anim(k, [{ opacity: 0, transform: 'scale(0.7)' }, { opacity: 1, transform: 'none' }], 320);
      }
    }
    this.fill(mode, s?.a, f);
  }

  private build(mode: string, s: Shown | undefined, f: Flash | null, other: Shown | undefined) {
    const I = this.island; this.parts = {}; const P = this.parts;
    I.className = `ph-island${mode === 'live' || mode === 'open' ? ' live' : ''} is-${mode}`;
    this.el.classList.toggle('ph-wide', mode !== 'idle');
    this.el.classList.toggle('ph-sb-open', mode === 'open');
    this.el.classList.toggle('ph-sb-pair', !!other);
    this.scrim.hidden = mode !== 'open';
    if (s && mode !== 'flash') { I.removeAttribute('aria-hidden'); I.setAttribute('role', 'button'); I.setAttribute('aria-expanded', String(mode === 'open')); }
    else { I.setAttribute('aria-hidden', 'true'); I.removeAttribute('role'); I.removeAttribute('aria-expanded'); I.removeAttribute('aria-label'); }
    I.style.setProperty('--sb-c', f ? f.color : onBlack(s?.a.color));

    this.bubble.hidden = !other;
    if (other) {
      this.bubble.style.setProperty('--sb-c', onBlack(other.a.color));
      this.bubble.setAttribute('role', 'button'); this.bubble.setAttribute('aria-label', other.a.title);
      this.bubble.replaceChildren(this.mark(other.a, 18));
    }

    if (f) { I.replaceChildren(div('ph-sb-lead', glyph(f.glyph)), (P.short = div('ph-sb-trail'))); return; }
    if (!s) { I.replaceChildren(); return; }
    const a = s.a;
    if (mode === 'live') {
      P.short = div('ph-sb-trail');
      I.replaceChildren(div('ph-sb-lead', this.mark(a, 20)), P.short);
      return;
    }
    const app = this.os.apps.get(a.app);
    const badge = div('ph-sb-badge', this.mark(a, 40));
    P.title = div('ph-sb-title'); P.detail = div('ph-sb-detail'); P.value = div('ph-sb-value');
    P.bar = div('ph-sb-bar', document.createElement('i'));
    const head = div('ph-sb-head', div('ph-sb-app', app?.name ?? ''), this.shown.length > 1 ? div('ph-sb-dots', ...this.shown.map((q) => {
      const d = div(q === s ? 'on' : '');
      d.addEventListener('click', (e) => { e.stopPropagation(); this.pick = q.key; this.os.phone.sound('toggle'); this.draw(); });
      return d;
    })) : null);
    const go = app ? div('ph-sb-go', div('', `Open ${app.name}`), glyph('chevron')) : null;
    P.foot = div('ph-sb-foot', P.bar, go);
    I.replaceChildren(div(s.key === OBJECTIVE ? 'ph-sb-card gc-whole' : 'ph-sb-card', head, div('ph-sb-main', badge, div('ph-sb-text', P.title, P.detail), P.value), P.foot));
  }

  private mark(a: LiveActivity, size: number): Element {
    const app = this.os.apps.get(a.app);
    if (!a.glyph && app?.icon) return appIcon(app.icon, size);
    return glyph(a.glyph ?? 'dot');
  }

  private fill(mode: string, a: LiveActivity | undefined, f: Flash | null) {
    const P = this.parts, screen = this.screen?.clientWidth || 338;
    let w = IDLE_WIDTH, h = 32;
    if (f) { set(P.short!, f.text); w = compactWidth(textWidth(f.text), screen); }
    else if (a && mode === 'live') {
      const t = compactText(a), v = fraction(a.progress);
      this.island.setAttribute('aria-label', [a.title, t].filter(Boolean).join(', '));
      if (t) { P.ring = undefined; set(P.short!, t); w = compactWidth(textWidth(t), screen); }
      else {
        if (!P.ring) { P.ring = svg('ph-sb-ring', 18, 18, '<circle cx="9" cy="9" r="7"/><circle class="on" cx="9" cy="9" r="7" pathLength="100"/>'); P.short!.replaceChildren(P.ring); }
        P.ring.lastElementChild!.setAttribute('stroke-dasharray', `${(v ?? 1) * 100} 100`);
        w = compactWidth(18, screen);
      }
      if (!this.bubble.hidden) w = Math.min(w, 144);
    } else if (a && mode === 'open') {
      const v = fraction(a.progress);
      set(P.title!, a.title ?? ''); set(P.detail!, a.detail ?? ''); set(P.value!, String(a.short ?? ''));
      P.detail!.hidden = !a.detail; P.value!.hidden = !a.short;
      P.bar!.hidden = v === undefined;
      if (v !== undefined) P.bar!.style.setProperty('--v', String(v));
      P.foot!.hidden = v === undefined && P.foot!.childElementCount < 2;
      w = screen - 16;
      const card = this.island.firstElementChild as HTMLElement;
      if (card.style.width !== `${w}px`) card.style.width = `${w}px`;
      h = Math.max(96, card.offsetHeight || 150);
    }
    const W = `${w}px`, H = `${h}px`;
    if (this.el.style.getPropertyValue('--sb-w') !== W) this.el.style.setProperty('--sb-w', W);
    if (this.el.style.getPropertyValue('--sb-h') !== H) this.el.style.setProperty('--sb-h', H);
  }


  private tint() {
    const scr = this.screen;
    if (!scr || !scr.isConnected || !scr.clientWidth) return;
    safe(() => this.shade(scr), undefined);
  }

  private shade(scr: HTMLElement) {
    const given: Ink = scr.dataset.chrome === 'dark' ? 'dark' : 'light';
    const box = scr.getBoundingClientRect(), k = box.width / (scr.clientWidth || 1) || 1;
    const y = box.top + 26 * k, xs = [box.left + box.width * 0.17, box.left + box.width * 0.83];
    const bx = box.left + box.width / 2, by = box.bottom - 10 * k;
    const inApp = scr.classList.contains('ph-in-app');
    let top: Ink = given, bottom: Ink = given, halo = false;

    if (inApp) {
      const apps = [...scr.querySelectorAll<HTMLElement>('.ph-app')].filter((e) => !e.inert);
      const app = apps[apps.length - 1];
      if (app) {
        const usual: Ink = app.dataset.look === 'dark' ? 'light' : 'dark';
        if (app.getAnimations?.().some((m) => m.playState === 'running')) { this.soon(); }
        const ab = app.getBoundingClientRect(), ak = ab.width / (app.clientWidth || 1) || 1;
        const skip = (e: Element) => e.classList.contains('ph-veil') || e.classList.contains('ph-toast') || (e as HTMLElement).inert;
        const at = (fx: number, py: number) => readAt(app, ab.left + ab.width * fx, ab.top + py * ak, BLACK, this.again, skip);
        if (given === usual && !scr.dataset.chromeSet) {
          const r = [at(0.17, 26), at(0.83, 26)];
          if (r.every((q) => q.known)) ({ ink: top, halo } = judge(r, given, false));
        }
        const low = at(0.5, (app.clientHeight || 720) - 10);
        if (low.known) bottom = inkFor(luma(low.c), given === usual ? given : top);
      }
    } else {
      const skip = (e: Element) => e === this.el || e.classList.contains('ph-homebar') || e.classList.contains('ph-banners') || e.classList.contains('ph-layer');
      const r = xs.map((x) => readAt(scr, x, y, BLACK, this.again, skip));
      if (r.every((q) => q.known)) ({ ink: top, halo } = judge(r, given, true));
      const low = readAt(scr, bx, by, BLACK, this.again, skip);
      if (low.known) bottom = inkFor(luma(low.c), given, true);
    }
    if (this.el.dataset.ink !== top) this.el.dataset.ink = top;
    this.el.classList.toggle('ph-sb-halo', halo);
    if (scr.dataset.sbLow !== bottom) scr.dataset.sbLow = bottom;
  }

  private soon() {
    if (this.later) return;
    this.later = window.setTimeout(() => { this.later = 0; this.tint(); }, 420);
  }
}

function judge(r: Reading[], given: Ink, wall: boolean): { ink: Ink; halo: boolean } {
  const ls = r.map((q) => luma(q.c)), l = ls.reduce((a, b) => a + b, 0) / ls.length;
  const ink = inkFor(l, given, wall);
  return { ink, halo: needsHalo(l, ink, Math.max(...ls) - Math.min(...ls)) };
}

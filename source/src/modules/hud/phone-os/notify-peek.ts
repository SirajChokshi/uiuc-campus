
import './clear.css';
import { cap, say } from '../dom.ts';
import { quick, quickAction } from './actions.ts';
import { answerName } from './nav-scheme.ts';
import { layout, type Form, type Size, type Spot } from './clear-layout.ts';
import { scan } from './clear-scan.ts';
import { clockText, type Banner } from './notify-core.ts';
import { bounce, card, div, fillBody, ico, leave, nudge, play, setText, stop, svg, type Card } from './notify-view.ts';
import type { OS, Posted } from './os.ts';
import * as walls from './wallpaper.ts';

const WIDTH: Record<Form, number> = { phone: 340, card: 320, mini: 280 };
const STATUS = '<path d="M1.5 8h1.6a.9.9 0 01.9.9v2.2a.9.9 0 01-.9.9H1.5a.9.9 0 01-.9-.9V8.9a.9.9 0 01.9-.9zm4.6-2.4h1.6a.9.9 0 01.9.9v4.6a.9.9 0 01-.9.9H6.1a.9.9 0 01-.9-.9V6.5a.9.9 0 01.9-.9zm4.6-2.6h1.6a.9.9 0 01.9.9v7.2a.9.9 0 01-.9.9h-1.6a.9.9 0 01-.9-.9V3.9a.9.9 0 01.9-.9zm4.6-2.6h1.6a.9.9 0 01.9.9v9.8a.9.9 0 01-.9.9h-1.6a.9.9 0 01-.9-.9V1.3a.9.9 0 01.9-.9z"/>'
  + '<path d="M29.5 2.6c2.2 0 4.3.9 5.9 2.4l1.2-1.2a10 10 0 00-14.2 0l1.2 1.2a8.4 8.4 0 015.9-2.4zm0 3.4c1.4 0 2.6.5 3.6 1.4l1.2-1.2a6.9 6.9 0 00-9.6 0l1.2 1.2c1-.9 2.2-1.4 3.6-1.4zm0 5.4l2.3-2.4a3.4 3.4 0 00-4.6 0z"/>'
  + '<rect x="42.5" y=".5" width="22" height="11" rx="3.6" fill="none" stroke="currentColor" opacity=".45"/><rect x="44.2" y="2.2" width="15.5" height="7.6" rx="2.2"/><path d="M66 4v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2z" opacity=".5"/>';
const SPARE = { light: 'linear-gradient(160deg, #f59e6c, #7c5cd6 55%, #16306e)', dark: 'linear-gradient(160deg, #3a1d2e, #1a1440 55%, #070d24)' };
const EVERY = 0.3;

function wallOf(id: string, look: 'light' | 'dark') {
  try { const w = (walls as { wallpaper?: (id: string, look: 'light' | 'dark') => unknown }).wallpaper?.(id, look); if (typeof w === 'string' && w) return w; } catch {   }
  return SPARE[look];
}

export class Peek {
  readonly el = div('ph-peek ph-theme');
  private os: OS;
  private hint: () => HTMLElement;
  private dock = div('nt-dock');
  private lift = div('nt-lift');
  private time = div('nt-time');
  private slot = div('nt-slot');
  private key = div('nt-key');
  private verb = div('nt-verb');
  private screen: HTMLElement;
  private device: HTMLElement;
  private shown: Card | null = null;
  private count = div('nt-count');
  private spot: Spot | null = null;
  private sizes: Partial<Record<Form, Size>> = {};
  private wait = 0;
  private keyWas = '';
  private up = false;
  private full = false;
  private retry = 0;
  private hud: HTMLElement | null = null;
  private corner: HTMLElement | null = null;
  private prompts: HTMLElement | null = null;
  private blind = false;
  private look = 0;
  private twin = '';
  private twinEl: Element | null = null;

  constructor(os: OS, hint: () => HTMLElement) {
    this.os = os; this.hint = hint;
    this.el.hidden = true;
    this.el.setAttribute('role', 'status');
    const bar = div('nt-bar', this.time, div('nt-island'), svg('0 0 68 12', 'nt-status', STATUS));
    this.screen = div('nt-screen', div('nt-wall'), bar, this.slot, div('nt-open', this.key, this.verb, ico(os, 'up', 'nt-open-up')));
    this.device = div('nt-device', this.screen);
    this.lift.append(this.device);
    this.dock.append(this.lift);
    this.dock.style.transform = 'translate(0px, 0px)';
    this.el.append(this.dock);
    this.device.addEventListener('click', (e) => { e.stopPropagation(); os.phone.open(); });
  }

  private seek() {
    if (this.hud?.isConnected) return;
    const root = this.el.parentElement;
    this.hud = root?.querySelector<HTMLElement>(':scope > .gc-hud') ?? null;
    this.corner = this.hud?.querySelector<HTMLElement>(':scope > .gc-br') ?? null;
    this.prompts = this.hud?.querySelector<HTMLElement>('.gc-prompts') ?? null;
    this.look = 0;
  }

  free(dt = 0) {
    const { ctx } = this.os, root = this.el.parentElement, P = ctx.services.player;
    if (!root || ctx.input.blocked || ctx.state.paused || P?.dead) return false;
    this.seek();
    if (this.hud?.hidden || root.classList.contains('gc-arriving') || root.classList.contains('gc-open')) return false;
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.blind = !!this.corner && this.corner.checkVisibility?.({ visibilityProperty: true }) === false; }
    return !this.blind;
  }
  roomy(dt: number) { if (this.retry > 0) this.retry -= dt; return this.retry <= 0; }
  get fits() { return !this.full; }

  private get driving() { const m = this.os.ctx.services.player?.mode; return m === 'drive' || m === 'ride'; }

  show(b: Banner<Posted>, swap: boolean): boolean {
    const p = this.os.phone, look = p.appearance, was = swap && this.up;
    this.el.dataset.look = look;
    (this.screen.firstElementChild as HTMLElement).style.background = wallOf(p.prefs.wallpaper, look);
    setText(this.time, clockText(p.hour()));
    this.untwin();
    const via = quickAction() as 'interact', label = b.n.actions?.[0]?.label, key = label !== undefined ? cap(via) : null;
    const c = (this.shown = card(this.os, b.n, b.lines, '', key));
    if (key) {
      key.hidden = true;
      let drawnFor = '';
      quick.bind(this.os, b.n, (on) => {
        const now = on && via !== 'interact' ? answerName(!!this.os.ctx.input.usingPad) : '';
        if (now && now !== drawnFor) { drawnFor = now; const k = cap(via); key.className = k.className; key.textContent = k.textContent; if (k.dataset.b) key.dataset.b = k.dataset.b; else delete key.dataset.b; }
        if (key.hidden === on) { key.hidden = !on; this.twin = on ? say(label!) : ''; this.untwin(this.twin); }
      });
    }
    c.title.after(this.count);
    this.tally(b);
    this.slot.replaceChildren(c.el);
    setText(this.verb, b.n.app === 'messages' ? 'Reply' : 'Open');
    this.paintKey(true);
    this.el.hidden = false;
    this.el.classList.remove('nt-going');
    if (!was) this.spot = null;
    this.measure();
    if (!this.place(!was)) { this.hide(true); return false; }
    this.wait = 0.1;
    this.up = true;
    if (was) play(this.os, c.el, [{ opacity: 0, transform: 'translateY(14px) scale(0.96)' }, { opacity: 1, transform: 'none' }], 320);
    else if (this.spot!.form === 'phone') {
      const h = this.device.offsetHeight + 30;
      bounce(this.os, this.lift, (v) => ({ transform: `translateY(${((1 - v) * h).toFixed(1)}px) rotate(${((1 - v) * 5).toFixed(2)}deg)` }), 620, 0.74);
      play(this.os, c.el, [{ opacity: 0, transform: 'translateY(10px) scale(0.94)' }, { opacity: 1, transform: 'none' }], 360, { delay: 110 });
    } else {
      const w = this.device.offsetWidth + 60;
      bounce(this.os, this.lift, (v) => ({ transform: `translateX(${((1 - v) * w).toFixed(1)}px)` }), 520, 0.82);
    }
    return true;
  }

  update(b: Banner<Posted>) {
    const c = this.shown;
    if (!c) return;
    if (c.acts || b.n.actions?.length) { if (!this.show(b, true)) this.full = true; return; }
    setText(c.title, b.n.title);
    fillBody(c.body, b.lines);
    this.tally(b);
    this.measure();
    if (!this.place(false)) this.full = true;
    nudge(this.os, c, this.device);
  }

  private tally(b: Banner<Posted>) { this.count.hidden = b.count < 2; setText(this.count, String(b.count)); }

  hide(now: boolean) {
    this.untwin();
    this.full = false;
    if (!this.up && !now) return;
    this.up = false; this.shown = null;
    const gone = () => { if (this.up) return; this.el.hidden = true; this.el.classList.remove('nt-going'); this.slot.replaceChildren(); stop(this.lift); };
    if (now || this.el.hidden) { stop(this.lift); gone(); return; }
    this.el.classList.add('nt-going');
    const to = this.spot && this.spot.form !== 'phone' ? `translateX(${this.device.offsetWidth + 80}px)` : `translateY(${this.device.offsetHeight + 40}px) rotate(3deg)`;
    leave(this.os, this.lift, [{ transform: 'none' }, { transform: to }], 280, gone);
  }

  tick(dt: number) {
    if (!this.up) return;
    if (this.twin && !this.twinEl?.isConnected) this.mark();
    if ((this.wait -= dt) > 0) return;
    if (!this.place(false)) this.full = true;
    this.paintKey(false);
    setText(this.time, clockText(this.os.phone.hour()));
  }

  private mark() {
    this.twinEl = null;
    for (const e of this.prompts?.children ?? []) {
      if ((e.querySelector('span') ?? e).textContent === this.twin) { e.setAttribute('data-clear-twin', ''); this.twinEl = e; return; }
    }
  }
  private untwin(next = '') { this.twinEl?.removeAttribute('data-clear-twin'); this.twinEl = null; this.twin = next; if (next) this.mark(); }

  private paintKey(force: boolean) {
    const k = this.os.phone.keyName();
    if (!force && k === this.keyWas) return;
    this.keyWas = k;
    this.key.replaceChildren(this.hint());
  }

  private measure() {
    const was = this.dock.dataset.form, out: Partial<Record<Form, Size>> = {};
    for (const f of (this.driving ? ['card', 'mini'] : ['phone', 'card', 'mini']) as Form[]) {
      this.dock.dataset.form = f;
      out[f] = { w: WIDTH[f], h: this.device.offsetHeight || 160 };
    }
    if (was) this.dock.dataset.form = was;
    this.sizes = out;
  }

  private place(snap: boolean) {
    this.wait = EVERY;
    const root = this.el.parentElement;
    if (!root) return false;
    const driving = this.driving;
    if (driving === !!this.sizes.phone) this.measure();
    const v = scan(this.os.ctx.ui ?? root);
    const s = layout.peek(v, { sizes: this.sizes, driving, was: this.spot });
    if (!s) { this.retry = 1; return false; }
    const o = this.spot;
    this.spot = s;
    if (o && o.form === s.form && o.left === s.left && o.top === s.top && Math.abs(o.scale - s.scale) < 0.005) return true;
    this.dock.classList.toggle('nt-snap', snap || this.os.still || o?.form !== s.form);
    this.dock.dataset.form = s.form;
    this.dock.style.transform = `translate(${s.left}px, ${s.top}px) scale(${s.scale.toFixed(3)})`;
    return true;
  }
}

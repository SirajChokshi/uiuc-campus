import type { Ctx } from '../../../core/types.ts';
import type { PoliceService } from '../../police/api.ts';
import { chaseShown } from '../peaceful-hud/block.ts';
import { cap, device, h, reachable, set, show } from '../dom.ts';
import { controlsStamp, told } from '../keys-text/words.ts';
import { Pursuit, type Callout, type PursuitView } from './pursuit.ts';

const CSS = `
.gc-pursuit { position: absolute; left: 50%; top: var(--pad); translate: -50% 0; width: min(32em, 44vw); display: flex; flex-direction: column; align-items: center; pointer-events: none; text-shadow: var(--shade); font-variant-numeric: tabular-nums; }
.gc-phone-open .gc-pursuit, .gc-arriving .gc-pursuit { visibility: hidden; }
.gc-hud:has(> .gc-pursuit:not([hidden])) > .gc-radio { top: calc(var(--pad) + 6.6em); }
.gc-hud:has(> .gc-radio:not([hidden])) .gc-pursuit-call { margin-top: 8.6em; }
.gc .gc-chase.gc-pursuit-gauge { --k: #ff7a86; --f: #ffc94a; position: relative; width: 100%; min-width: 0; margin: 0; display: grid; grid-template-columns: 1fr auto; align-items: end; gap: 0.3em 0.8em; padding: 0.5em 2.6em 0.55em; text-align: left; white-space: nowrap; color: var(--k);
  font: italic 800 1.35em/1 var(--display); letter-spacing: 0.06em; background: linear-gradient(90deg, transparent, rgba(7, 11, 20, 0.8) 10%, rgba(7, 11, 20, 0.8) 90%, transparent); }
.gc .gc-pursuit-gauge.lose { --k: #ffc860; }
.gc .gc-pursuit-gauge.cool { --k: #9ccbff; --f: #6fb0ff; }
.gc .gc-pursuit-gauge.safe { --k: #8ff0b8; --f: #52d391; }
.gc .gc-pursuit-gauge.arrest { --k: #ff8a92; --f: #f2535f; }
.gc .gc-pursuit-gauge > span { grid-area: 1 / 1; }
.gc .gc-pursuit-gauge .gc-bar { grid-area: 2 / 1 / 3 / 3; height: 0.62em; background: rgba(150, 165, 190, 0.28); box-shadow: 0 0 0 1.5px rgba(5, 8, 14, 0.85); }
.gc .gc-pursuit-gauge .gc-bar i { background: var(--f); z-index: 1; }
.gc .gc-pursuit-gauge .gc-bar::after { content: ''; position: absolute; inset: 0; z-index: 3; background: linear-gradient(rgba(255, 255, 255, 0.3) 0 35%, transparent 35%), repeating-linear-gradient(90deg, transparent 0 calc(10% - 1.5px), rgba(5, 8, 14, 0.55) calc(10% - 1.5px) 10%); }
.gc .gc-pursuit-gauge small { grid-area: 3 / 1 / 4 / 3; font: 600 0.68em/1.15 var(--sans); font-style: normal; letter-spacing: 0.01em; color: #eef2f8; text-align: center; overflow: hidden; text-overflow: ellipsis; }
.gc .gc-pursuit-gauge .gc-bar .gc-pursuit-gauge-slip { position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0); background: repeating-linear-gradient(-45deg, #ffb347 0 5px, #c9822a 5px 10px); }
.gc .gc-pursuit-gauge .gc-bar .gc-pursuit-gauge-gain { position: absolute; top: 0; bottom: 0; z-index: 2; background: #fff; opacity: 0; }
.gc .gc-pursuit-gauge .gc-bar .gc-pursuit-gauge-mark { position: absolute; top: 0; bottom: 0; width: 3px; margin-left: -1.5px; z-index: 4; background: #8ff0b8; }
.gc .gc-pursuit-gauge-side { grid-area: 1 / 2; font: italic 700 0.8em/1 var(--display); letter-spacing: 0.05em; color: #dfe6f0; }
.gc .gc-pursuit-gauge-side.up { color: #ffe08a; }
.gc-tr .gc-chase.gc-pursuit-gauge { width: 13em; padding: 0.4em 0.6em 0.45em 1.4em; margin-top: 0.3em; font-size: 1.1em; background: linear-gradient(270deg, rgba(7, 11, 20, 0.82) 70%, transparent); }
.gc-tr .gc-pursuit-gauge small { text-align: right; font-size: 0.8em; white-space: normal; }
.gc-pursuit-call { --k: #ff5a66; margin-top: 1.1em; width: max-content; min-width: 18em; max-width: 60vw; padding: 0.5em 3.5em 0.6em; text-align: center; background: linear-gradient(90deg, transparent, rgba(60, 8, 16, 0.82) 18%, rgba(60, 8, 16, 0.82) 82%, transparent); }
.gc-pursuit-call.chance { --k: #6fe8a8; background: linear-gradient(90deg, transparent, rgba(6, 48, 32, 0.8) 18%, rgba(6, 48, 32, 0.8) 82%, transparent); }
.gc-pursuit-title { display: flex; align-items: center; justify-content: center; gap: 0.35em; font: italic 800 2.5em/1 var(--display); letter-spacing: 0.03em; text-transform: uppercase; color: #fff; white-space: nowrap; }
.gc-pursuit-call.chance .gc-pursuit-title { font-size: 1.9em; color: var(--k); }
.gc-pursuit-title svg { width: 0.8em; height: 0.8em; fill: none; stroke: var(--k); stroke-width: 4; stroke-linecap: square; }
.gc-pursuit-hint { display: flex; align-items: center; justify-content: center; gap: 0.5em; margin-top: 0.35em; font-size: 1.2em; font-weight: 700; color: #fff; }
.gc-pursuit-hint kbd { text-shadow: none; }
.gc-pursuit-fuse { position: relative; height: 0.3em; margin: 0.5em 1em 0; background: rgba(255, 255, 255, 0.18); }
.gc-pursuit-fuse i { position: absolute; inset: 0; background: var(--k); transform-origin: 50% 50%; }
.gc-pursuit.docked { top: 20%; }
.gc-pursuit.docked .gc-pursuit-call { margin-top: 0; scale: 0.85; }
.gc-hud:has(> .gc-banner:not([hidden])) .gc-pursuit-call { visibility: hidden; }
@media (max-aspect-ratio: 1/1), (max-width: 820px) { .gc-pursuit { top: 34%; width: 80vw; } .gc-pursuit-title { font-size: 2em; } }
`;

const SVG = 'http://www.w3.org/2000/svg';
function chevron(dir: number) {
  const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  s.setAttribute('viewBox', '0 0 24 24');
  p.setAttribute('d', dir < 0 ? 'M12 5l-7 7 7 7M20 5l-7 7 7 7' : 'M4 5l7 7-7 7M12 5l7 7-7 7');
  s.append(p);
  return s;
}

const scale = (e: HTMLElement, k: number) => { const t = `scaleX(${(Math.round(Math.min(1, Math.max(0, k)) * 200) / 200).toFixed(3)})`; if (e.style.transform !== t) e.style.transform = t; };
const fade = (e: HTMLElement, k: number) => { const t = (Math.round(Math.min(1, Math.max(0, k)) * 50) / 50).toString(); if (e.style.opacity !== t) e.style.opacity = t; };

let styled = false;

export class PursuitGauge {
  private model = new Pursuit();
  private view: PursuitView | null = null;
  private el: HTMLElement;
  private stars: HTMLElement;
  private dock = h('div', 'gc-pursuit');
  private slip = h('u', 'gc-pursuit-gauge-slip');
  private gain = h('u', 'gc-pursuit-gauge-gain');
  private mark = h('u', 'gc-pursuit-gauge-mark');
  private side = h('em', 'gc-pursuit-gauge-side');
  private title = h('b');
  private left = chevron(-1);
  private right = chevron(1);
  private hint = h('div', 'gc-pursuit-hint');
  private fuse = h('i');
  private fuseBar = h('div', 'gc-pursuit-fuse', this.fuse);
  private call = h('div', 'gc-pursuit-call', h('div', 'gc-pursuit-title', this.left, this.title, this.right), this.hint, this.fuseBar);
  private shown = '';
  private since = 0;
  private mounted = false;
  private centred = false;
  private bus: HTMLElement | null = null;
  private lookAt = 0;
  private drop = 0;

  private ctx: Ctx | null = null;
  static live: PursuitGauge | null = null;

  constructor(el: HTMLElement, stars: HTMLElement) { this.el = el; this.stars = stars; PursuitGauge.live = this; }

  absorb(t: string) {
    const P = this.ctx?.services.police;
    return chaseShown() && !!this.view && this.centred && !!P && P.level > 0 && !!P.status?.gauge && !this.dock.parentElement?.hidden && this.model.absorb(t);
  }

  read(P: PoliceService, now: number) {
    const S = this.ctx?.services, driving = S?.player?.mode === 'drive';
    return (this.view = this.model.update(P, now, driving, driving ? S?.takedown?.of(S.player.vehicle) : null));
  }

  private mount(root: HTMLElement) {
    if (!styled) { styled = true; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); }
    this.el.querySelector('.gc-bar')!.append(this.slip, this.gain, this.mark);
    this.el.append(this.side);
    this.el.classList.add('gc-pursuit-gauge');
    this.call.setAttribute('role', 'status');
    this.call.hidden = true;
    this.dock.append(this.call);
    root.append(this.dock);
    this.mounted = true;
  }

  paint(ctx: Ctx, root: HTMLElement) {
    this.ctx = ctx;
    const S = ctx.services, P = S.police, pl = S.player, now = ctx.time;
    if (!P || !(P.level > 0) || !pl || !chaseShown()) {
      if (this.view) { this.view = null; this.dock.hidden = true; }
      return;
    }
    const v = this.view ?? this.read(P, now);
    if (!v) return;
    if (!this.mounted) this.mount(root);
    show(this.dock, true);
    const A = S.activities, centre = !A?.active && !A?.objective && !S.transit?.riding && innerWidth > 820 && innerWidth > innerHeight;
    if (centre !== this.centred) {
      this.centred = centre;
      if (centre) this.dock.prepend(this.el); else this.stars.after(this.el);
    }
    this.dock.classList.toggle('docked', !centre);
    if (now >= this.lookAt || now < this.lookAt - 1) {
      this.lookAt = now + 0.25;
      if (!this.bus?.isConnected) this.bus = ctx.ui?.querySelector<HTMLElement>('.tr-wait') ?? null;
      const drop = centre && this.bus?.style.display === 'flex' ? this.bus.offsetTop + this.bus.offsetHeight + 8 : 0;
      if (drop !== this.drop) { this.drop = drop; this.dock.style.top = drop ? `${drop}px` : ''; }
    }

    scale(this.slip, v.slip > (v.fill ?? 0) ? v.slip : 0);
    show(this.mark, v.mark > 0);
    if (v.mark > 0) { const l = `${Math.round(v.mark * 100)}%`; if (this.mark.style.left !== l) this.mark.style.left = l; }
    const up = !!v.credit && v.mode !== 'arrest';
    set(this.side, up ? v.credit : v.label && v.fill !== null ? `${v.label} ${Math.round(Math.max(v.fill, v.slip) * 100)}%` : '');
    this.side.classList.toggle('up', up);
    if (up) {
      const l = `${(v.creditFrom * 100).toFixed(1)}%`, w = `${(Math.max(0, (v.fill ?? 0) - v.creditFrom) * 100).toFixed(1)}%`;
      if (this.gain.style.left !== l) this.gain.style.left = l;
      if (this.gain.style.width !== w) this.gain.style.width = w;
    }
    fade(this.gain, up ? 0.85 - v.creditAge * 0.7 : 0);
    this.paintCall(!centre && v.call?.tone === 'chance' ? null : v.call, now, !!ctx.config.capture);
  }

  private paintCall(c: Callout | null, now: number, still: boolean) {
    show(this.call, !!c);
    if (!c) { this.shown = ''; return; }
    const key = `${c.id}|${c.hint}|${c.side}|${device.pad}${device.layout}${controlsStamp()}`;
    if (key !== this.shown) {
      if (!this.shown.startsWith(`${c.id}|`)) this.since = now;
      this.shown = key;
      set(this.title, c.title);
      this.left.style.display = c.side < 0 || c.side === 2 ? '' : 'none';
      this.right.style.display = c.side > 0 ? '' : 'none';
      this.hint.replaceChildren(...(c.key && reachable(c.key) ? [cap(c.key)] : []), told(c.hint));
      this.call.classList.toggle('chance', c.tone === 'chance');
    }
    show(this.fuseBar, c.fuse !== null);
    if (c.fuse !== null) scale(this.fuse, c.fuse);
    const k = still ? 1 : Math.min(1, (now - this.since) / 0.16);
    fade(this.call, 0.4 + k * 0.6);
    const t = k >= 1 ? '' : `scale(${(1 + 0.18 * (1 - k) ** 2).toFixed(3)})`;
    if (this.call.style.transform !== t) this.call.style.transform = t;
  }
}

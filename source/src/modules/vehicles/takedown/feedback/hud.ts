import type { Ctx } from '../../../../core/types.ts';
import { clamp } from '../core.ts';
import { untilShiftEnds } from '../hard-td-feel/company.ts';
import { Room, yields } from '../hard-td-feel/room.ts';
import { measureAtHome } from '../../../hud/move-layout/bridge.ts';
import { place, placeCall, type Box, type CallSpot, type Spot } from './layout.ts';
import type { Call, Tone } from './model.ts';

export const TONES: Record<Tone, string> = { good: '#52d391', gold: '#ffc24d', cool: '#6fb7ff', bad: '#f2535f', plain: '#e8edf5' };
const LIFE = [1.1, 1.7, 2.4];

const CSS = `
.td-hud { position: absolute; inset: 0; overflow: hidden; pointer-events: none; color: var(--fg, #f5f7fb); font-family: var(--sans, "GC Sans", "Segoe UI", system-ui, sans-serif); font-size: var(--hud-size, clamp(11px, 1.3vmin + 4.5px, 28px)); font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
.td-hud *, .td-hud *::before, .td-hud *::after { box-sizing: border-box; }
.td-hud [hidden] { display: none !important; }
.gc-scene > .td-hud, .gc-busted > .td-hud, .gc-arriving .td-hud, .gc-phone-open .td-hud { visibility: hidden; }
.gc-hud:has(> .gc-banner:not([hidden])) .td-call { visibility: hidden; }
.td-dock { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; gap: 0.45em; }
.td-card { --k: #ff6a1f; position: relative; isolation: isolate; width: 100%; padding: 0.55em 1.2em 0.7em; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8); }
.td-card::after { content: ''; position: absolute; inset: 0 -2.5em; z-index: -1; background: linear-gradient(90deg, transparent, rgba(8, 12, 22, 0.84) 14%, rgba(8, 12, 22, 0.84) 86%, transparent); }
.td-card::before { content: ''; position: absolute; inset: 0 -1.5em auto; height: 2px; background: linear-gradient(90deg, transparent, var(--k) 25%, var(--k) 75%, transparent); }
.td-head { display: flex; align-items: baseline; gap: 0.6em; margin-bottom: 0.3em; white-space: nowrap; }
.td-tag { flex: none; font: 700 0.85em/1 var(--display, "GC Display", sans-serif); letter-spacing: 0.16em; text-transform: uppercase; color: color-mix(in srgb, var(--k) 75%, #fff); }
.td-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font: italic 800 1.5em/1.1 var(--display, "GC Display", sans-serif); letter-spacing: 0.03em; text-transform: uppercase; padding-right: 0.1em; }
.td-pct { flex: none; text-transform: uppercase; font: italic 800 1.35em/1 var(--display, "GC Display", sans-serif); }
.td-bar { position: relative; height: 0.7em; background: rgba(150, 165, 190, 0.26); box-shadow: 0 0 0 1.5px rgba(5, 8, 14, 0.9); overflow: hidden; }
.td-bar i, .td-bar b { position: absolute; inset: 0; transform-origin: 0 50%; }
.td-bar b { background: #fff3e0; opacity: 0.85; }
.td-bar i { background: linear-gradient(90deg, color-mix(in srgb, var(--f, #ff6a1f) 75%, #000), var(--f, #ff6a1f)); }
.td-bar::after { content: ''; position: absolute; inset: 0; background: linear-gradient(rgba(255, 255, 255, 0.28) 0 35%, transparent 35%), repeating-linear-gradient(90deg, transparent 0 calc(10% - 1.5px), rgba(5, 8, 14, 0.6) calc(10% - 1.5px) 10%); }
.td-bar u { position: absolute; inset: 0; background: #fff; opacity: 0; z-index: 1; }
.td-hold { display: grid; grid-template-columns: auto 1fr 2.6em; align-items: center; gap: 0.6em; font: italic 800 1.15em/1 var(--display, "GC Display", sans-serif); letter-spacing: 0.06em; text-transform: uppercase; color: color-mix(in srgb, var(--f) 70%, #fff); white-space: nowrap; }
.td-life:not([hidden]) + .td-hold { margin-top: 0.6em; }
.td-hold .td-bar { height: 0.6em; }
.td-hold .td-bar::after { background: linear-gradient(rgba(255, 255, 255, 0.28) 0 35%, transparent 35%), repeating-linear-gradient(90deg, transparent 0 calc(25% - 2px), rgba(5, 8, 14, 0.75) calc(25% - 2px) 25%); }
.td-hold.slip .td-bar i { background: repeating-linear-gradient(-45deg, var(--f) 0 5px, color-mix(in srgb, var(--f) 55%, #000) 5px 10px); }
.td-hold span:last-child { text-align: right; }
.td-pit.threat { font-size: 1.5em; background: rgba(60, 8, 16, 0.92); }
.td-fuse { position: absolute; left: 0; right: 0; bottom: -0.3em; height: 0.25em; background: #ffd0d4; transform-origin: 50% 50%; }
.td-edge { position: absolute; top: 10%; bottom: 10%; width: 18%; opacity: 0; background: radial-gradient(ellipse 100% 50% at 0 50%, rgba(255, 40, 60, 0.95), rgba(255, 40, 60, 0.45) 45%, transparent); }
.td-edge.r { right: 0; scale: -1 1; }
.td-edge.l { left: 0; }
.td-pit { --k: #ffc24d; position: relative; display: flex; align-items: center; gap: 0.5em; padding: 0.3em 0.9em; background: rgba(8, 12, 22, 0.88); box-shadow: inset 0 0 0 1.5px var(--k), 0 0 1em color-mix(in srgb, var(--k) 45%, transparent); color: #fff; font: italic 800 1.25em/1.1 var(--display, "GC Display", sans-serif); letter-spacing: 0.08em; text-transform: uppercase; white-space: nowrap; }
.td-pit b { color: var(--k); font-weight: 800; }
.td-pit svg { width: 1.1em; height: 1.1em; fill: none; stroke: var(--k); stroke-width: 3.5; stroke-linecap: square; }
.td-call { --k: #fff; position: absolute; left: 0; top: 0; width: max-content; min-width: 16em; padding: 0.45em 5em 0.55em; text-align: center; opacity: 0; will-change: transform, opacity;
  background: linear-gradient(90deg, transparent, var(--k), transparent) top / 80% 2px no-repeat, linear-gradient(90deg, transparent, var(--k), transparent) bottom / 60% 1px no-repeat, radial-gradient(closest-side, color-mix(in srgb, var(--k) 26%, transparent), transparent), linear-gradient(90deg, transparent, rgba(6, 10, 18, 0.5) 15%, rgba(6, 10, 18, 0.78) 32%, rgba(6, 10, 18, 0.78) 68%, rgba(6, 10, 18, 0.5) 85%, transparent); }
.td-word { width: max-content; margin: 0 auto; padding: 0 0.2em; font: italic 800 3.1em/1.05 var(--display, "GC Display", sans-serif); letter-spacing: 0.02em; text-transform: uppercase; white-space: nowrap; color: transparent;
  background: linear-gradient(180deg, #fff 8%, color-mix(in srgb, var(--k) 45%, #fff) 50%, var(--k) 95%); -webkit-background-clip: text; background-clip: text; filter: drop-shadow(0 2px 0 rgba(8, 10, 16, 0.85)) drop-shadow(0 0 8px rgba(0, 0, 0, 0.5)); }
.td-note { width: max-content; margin: 0.2em auto 0; font: 700 1.3em/1.1 var(--display, "GC Display", sans-serif); letter-spacing: 0.12em; text-transform: uppercase; color: #f1f4f9; text-shadow: 0 1px 2px #000; white-space: nowrap; }
.td-note:empty { display: none; }
.td-call.minor { min-width: 0; padding: 0.25em 2.5em 0.3em; display: flex; align-items: baseline; gap: 0.7em; background: linear-gradient(90deg, transparent, rgba(6, 10, 18, 0.72) 25%, rgba(6, 10, 18, 0.72) 75%, transparent); }
.td-call.minor .td-word { font-size: 1.7em; }
.td-call.minor .td-note { margin: 0; font-size: 1.25em; color: var(--k); }
.td-call.final .td-word { font-size: 3.8em; }
`;

export interface View {
  role: 'hunter' | 'hunted';
  name: string;
  health: number | null;
  down: boolean;
  hold: { word: string; value: number; slipping: boolean; done: boolean } | null;
  pit: -1 | 0 | 1;
  fuse: number;
}

function el(parent: Element | null, cls = '', tag = 'div') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.append(e);
  return e;
}
const text = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
const hide = (e: Element, h: boolean) => { if (e.hasAttribute('hidden') !== h) e.toggleAttribute('hidden', h); };
const css = (e: HTMLElement, k: 'transform' | 'opacity' | 'width', v: string) => { if (e.style[k] !== v) e.style[k] = v; };
const tint = (e: HTMLElement, k: string, v: string) => { if (e.style.getPropertyValue(k) !== v) e.style.setProperty(k, v); };
const scaleX = (e: HTMLElement, k: number) => css(e, 'transform', `scaleX(${clamp(k).toFixed(3)})`);
const ease = (t: number) => t * t * (3 - 2 * t);
const toward = (a: number, b: number, d: number) => (a < b ? Math.min(b, a + d) : Math.max(b, a - d));

function chevrons(parent: HTMLElement, dir: number) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24');
  p.setAttribute('d', dir < 0 ? 'M11 5l-7 7 7 7M20 5l-7 7 7 7' : 'M4 5l7 7-7 7M13 5l7 7-7 7');
  s.append(p); parent.append(s);
  return s as unknown as HTMLElement;
}

const huds = new WeakMap<Ctx, Hud>();

export class Hud {
  static of(ctx: Ctx): Hud | null {
    if (typeof document === 'undefined' || !ctx.ui?.append) return null;
    let h = huds.get(ctx);
    if (!h) huds.set(ctx, (h = new Hud(ctx)));
    return h;
  }

  private ctx: Ctx;
  private users = new Set<object>();
  private owner: object | null = null; private score = -Infinity; private seen = -1; private clock = -1;
  private host: HTMLElement; private root: HTMLElement; private dock: HTMLElement; private card: HTMLElement;
  private life: HTMLElement; private tag: HTMLElement; private name: HTMLElement; private pct: HTMLElement; private bar: HTMLElement; private trail: HTMLElement; private fill: HTMLElement; private flash: HTMLElement;
  private hold: HTMLElement; private holdWord: HTMLElement; private holdFill: HTMLElement; private holdPct: HTMLElement;
  private pit: HTMLElement; private pitL: HTMLElement; private pitR: HTMLElement; private pitWord: HTMLElement; private pitHint: HTMLElement; private fuse: HTMLElement; private edge: HTMLElement;
  private call: HTMLElement; private word: HTMLElement; private note: HTMLElement;

  private room: Room; private before = ''; private handed = false; private tall = 0;
  private alpha = 0; private shown = 1; private lag = 1; private wait = 0; private jolt = 0; private pitIn = 0; private t = 0; private want = false;
  private age = 9; private span = 1; private rank = -1; private caller: object | null = null;
  private look = 0; private spot: Spot = { x: 0, top: 0, width: 300 }; private at: Spot | null = null; private put: CallSpot = { x: 0, top: 0, scale: 1 }; private em = 14;

  private constructor(ctx: Ctx) {
    this.ctx = ctx; this.room = new Room(ctx.ui);
    this.host = ctx.ui.querySelector<HTMLElement>('.gc-hud') ?? ctx.ui;
    this.root = el(null, 'td-hud');
    el(this.root, '', 'style').textContent = CSS;
    this.edge = el(this.root, 'td-edge l');
    this.dock = el(this.root, 'td-dock');
    this.card = el(this.dock, 'td-card');
    this.life = el(this.card, 'td-life');
    const head = el(this.life, 'td-head');
    this.tag = el(head, 'td-tag', 'span'); this.name = el(head, 'td-name', 'span'); this.pct = el(head, 'td-pct', 'span');
    this.bar = el(this.life, 'td-bar'); this.bar.setAttribute('role', 'progressbar');
    this.trail = el(this.bar, '', 'b'); this.fill = el(this.bar, '', 'i'); this.flash = el(this.bar, '', 'u');
    this.hold = el(this.card, 'td-hold');
    this.holdWord = el(this.hold, '', 'span'); this.holdFill = el(el(this.hold, 'td-bar'), '', 'i'); this.holdPct = el(this.hold, '', 'span');
    this.pit = el(this.dock, 'td-pit');
    this.pitL = chevrons(this.pit, -1); this.pitWord = el(this.pit, '', 'b'); this.pitHint = el(this.pit, '', 'span'); this.pitR = chevrons(this.pit, 1); this.fuse = el(this.pit, 'td-fuse', 'i');
    this.call = el(this.root, 'td-call'); this.call.setAttribute('role', 'status');
    this.word = el(this.call, 'td-word'); this.note = el(this.call, 'td-note');
    hide(this.hold, true); hide(this.pit, true); hide(this.call, true);
    this.dock.style.opacity = '0';
    this.host.append(this.root);
  }

  join(u: object) { this.users.add(u); }

  offer(u: object, score: number, v: View, dt: number) {
    const now = this.ctx.time ?? 0;
    if (u !== this.owner) {
      if (this.owner && now - this.seen < 0.25 && score <= this.score + 10) return;
      this.owner = u; this.shown = this.lag = v.health ?? 1; this.wait = this.jolt = 0; this.look = 0;
    }
    this.score = score; this.seen = now; this.want = true;
    this.paint(v, dt);
  }
  withdraw(u: object) { if (u === this.owner) { this.owner = null; this.want = false; this.score = -Infinity; } }

  say(u: object, c: Call, span = 0) {
    const busy = this.age < this.span - 0.3;
    if (busy && (c.rank < this.rank || (c.rank === 0 && this.age < 0.4))) return;
    for (const g of this.host.querySelectorAll(':scope > .td-ghost')) g.remove();
    this.caller = u; this.rank = c.rank; this.age = 0; this.span = span || (LIFE[c.rank] ?? 1.7); this.handed = span > 0;
    this.room.look(); this.before = this.room.words;
    this.call.className = `td-call${c.rank === 0 ? ' minor' : c.rank === 2 ? ' final' : ''}`;
    this.call.style.setProperty('--k', TONES[c.tone]);
    this.word.textContent = c.text; this.note.textContent = c.note;
    hide(this.call, false);
    this.look = 0;
    this.measure();
    this.drawCall();
  }

  amend(u: object, c: Call) {
    if (this.caller !== u || this.age >= this.span || this.word.textContent !== c.text) return;
    text(this.note, c.note); this.look = 0;
  }
  hush(u: object) { this.withdraw(u); if (this.caller === u) this.quiet(); }
  private quiet() { hide(this.call, true); this.age = this.span; this.rank = -1; this.caller = null; }

  private paint(v: View, dt: number) {
    const hunted = v.role === 'hunted';
    tint(this.card, '--k', v.down ? (hunted ? TONES.bad : TONES.good) : hunted ? TONES.bad : '#ff6a1f');
    hide(this.life, v.health === null);
    if (v.health !== null) {
      const h = clamp(v.health);
      if (h < this.shown - 0.015 && this.wait <= 0) { this.wait = 0.5; this.jolt = Math.min(1, 0.4 + (this.shown - h) * 4); }
      this.shown += (h - this.shown) * (1 - Math.exp(-dt * 16));
      if (Math.abs(h - this.shown) < 0.002) this.shown = h;
      if (this.lag <= this.shown) this.lag = this.shown; else if ((this.wait -= dt) <= 0) this.lag = toward(this.lag, this.shown, dt * 0.7);
      this.jolt = toward(this.jolt, 0, dt * 3);
      text(this.tag, hunted ? '' : 'Target'); hide(this.tag, hunted);
      text(this.name, v.name); text(this.pct, v.down ? (hunted ? 'Stopped' : 'Down') : `${Math.ceil(h * 100)}%`);
      tint(this.bar, '--f', v.down ? (hunted ? TONES.bad : TONES.good) : hunted ? (h > 0.55 ? TONES.good : h > 0.28 ? TONES.gold : TONES.bad) : h > 0.3 ? '#ff7a2e' : TONES.bad);
      scaleX(this.fill, this.shown); scaleX(this.trail, this.lag);
      css(this.flash, 'opacity', (this.jolt * 0.45).toFixed(2));
      css(this.card, 'transform', this.jolt > 0 ? `translateX(${(Math.sin(this.jolt * 22) * this.jolt * 0.3).toFixed(2)}em)` : '');
    }
    const H = v.hold;
    hide(this.card, v.health === null && !H);
    if (this.hold.hasAttribute('hidden') === !!H) this.look = 0;
    hide(this.hold, !H);
    if (H) {
      text(this.holdWord, H.word); text(this.holdPct, `${Math.floor(clamp(H.value) * 100)}%`);
      scaleX(this.holdFill, H.value);
      tint(this.hold, '--f', hunted ? (H.slipping ? TONES.good : TONES.bad) : H.done ? TONES.good : H.slipping ? TONES.gold : TONES.cool);
      this.hold.classList.toggle('slip', H.slipping);
    }
    this.pitIn = toward(this.pitIn, v.pit ? 1 : 0, dt * (v.pit ? 8 : 5));
    hide(this.pit, this.pitIn <= 0);
    if (v.pit) {
      text(this.pitWord, hunted ? 'PIT incoming' : 'PIT ready'); text(this.pitHint, hunted ? 'Swerve or brake' : 'Steer in');
      this.pit.classList.toggle('threat', hunted);
      hide(this.fuse, v.fuse < 0);
      if (v.fuse >= 0) scaleX(this.fuse, v.fuse);
      const edge = `td-edge ${v.pit > 0 ? 'l' : 'r'}`;
      if (this.edge.className !== edge) this.edge.className = edge;
      tint(this.pit, '--k', hunted ? TONES.bad : TONES.gold);
      hide(this.pitL, v.pit > 0); hide(this.pitR, v.pit < 0);
      css(v.pit < 0 ? this.pitL : this.pitR, 'transform', `translateX(${(v.pit * (0.5 + 0.5 * Math.sin(this.t * 12)) * 0.2).toFixed(2)}em)`);
    }
    css(this.edge, 'opacity', hunted && this.pitIn > 0 ? (this.pitIn * (0.8 + 0.2 * Math.sin(this.t * 14))).toFixed(2) : '0');
    if (this.pitIn > 0) { css(this.pit, 'opacity', this.pitIn.toFixed(2)); css(this.pit, 'transform', `scale(${(1.15 - 0.15 * ease(this.pitIn)).toFixed(3)})`); }
  }

  tick(dt: number) {
    const now = this.ctx.time ?? 0;
    if (now === this.clock) return;
    this.clock = now; this.t += dt;
    const on = this.want && !this.ctx.input?.blocked;
    this.alpha = toward(this.alpha, on ? 1 : 0, dt * 4);
    if (on || this.age < this.span) {
      const tall = this.dock.offsetHeight;
      if (this.room.look() || tall !== this.tall) this.look = 0;
      this.tall = tall;
      const w = this.room.words;
      if (this.age < this.span && w !== this.before) {
        if (!w) this.before = '';
        else if (yields(this.rank, this.age, true)) this.span = Math.min(this.span, this.age + 0.2);
        this.before = w;
      }
    }
    else this.room.reset();
    if ((this.look -= dt) <= 0 && (on || this.age < this.span)) this.measure();
    const a = (this.at ??= { ...this.spot }), k = this.alpha <= 0.01 ? 1 : 1 - Math.exp(-dt * 12);
    a.x += (this.spot.x - a.x) * k; a.top += (this.spot.top - a.top) * k; a.width = this.spot.width;
    css(this.dock, 'opacity', ease(this.alpha).toFixed(2));
    if (!on) css(this.edge, 'opacity', '0');
    css(this.dock, 'width', `${Math.round(a.width)}px`);
    css(this.dock, 'transform', `translate(${Math.round(a.x - a.width / 2)}px,${Math.round(a.top - (1 - ease(this.alpha)) * this.em * 0.6)}px)`);
    if (this.age < this.span) {
      this.age += dt;
      if (this.age >= this.span) { hide(this.call, true); this.rank = -1; this.caller = null; }
      else this.drawCall();
    }
  }

  private drawCall() {
    const a = this.age, i = clamp(a / 0.14), o = ease(clamp((this.span - a) / 0.35)), big = this.rank > 0;
    const s = big ? (i < 1 ? 1.5 - 0.55 * i * i : 0.95 + 0.05 * ease(clamp((a - 0.14) / 0.12))) : 1.15 - 0.15 * i;
    css(this.call, 'opacity', (Math.min(1, 0.3 + a / 0.08) * o).toFixed(2));
    css(this.call, 'transform', `translate(${Math.round(this.put.x)}px,${Math.round(this.put.top - (1 - o) * this.em * 0.5)}px) translateX(-50%) scale(${(s * this.put.scale).toFixed(3)})`);
  }

  private measure() { measureAtHome(this.ctx.ui, () => { this.survey(); return `${Math.round(this.spot.x)},${Math.round(this.spot.top)},${Math.round(this.put.x)},${Math.round(this.put.top)}`; }); }

  private survey() {
    this.look = 0.25;
    const R = this.root.getBoundingClientRect();
    if (!R.width) return;
    const em = (this.em = parseFloat(getComputedStyle(this.root).fontSize) || 14);
    const box = (e: Element | null): Box | null => {
      if (!e || e.hasAttribute('hidden')) return null;
      const b = e.getBoundingClientRect();
      return b.width > 1 && b.height > 1 ? { left: b.left - R.left, top: b.top - R.top, right: b.right - R.left, bottom: b.bottom - R.top } : null;
    };
    const all = (list: Iterable<Element>) => { const out: Box[] = []; for (const e of list) { const b = box(e); if (b) out.push(b); } return out; };
    const q = (s: string) => this.host.querySelector(s);
    const tl = q('.gc-tl'), tr = q('.gc-tr');
    const left = tl ? all(tl.children) : all(this.ctx.ui.querySelectorAll('.jobs-panel'));
    const right = tr ? all([...tr.children].filter((c) => !c.classList.contains('gc-toasts'))) : [];
    const middle = all(this.ctx.ui.querySelectorAll('.gc-radio, .gc-pursuit:not(.docked) > .gc-chase, .ex-compass, .pt-top, .skate-now, .tr-wait'));
    const pad = tl ? tl.getBoundingClientRect().top - R.top : em;
    const room = { width: R.width, height: R.height, em, pad: pad > 0 ? pad : em, left, right, middle, need: em * 9 };
    this.spot = place(room);
    this.room.clear(this.want ? this.spot.top + this.dock.offsetHeight : 0, em * 0.4);
    if (this.age >= this.span) return;
    const blocks = all(this.ctx.ui.querySelectorAll('.gc-pursuit-call'));
    for (const row of this.ctx.ui.querySelectorAll<HTMLElement>('.jobs-layer > div')) {
      if (row.style.textAlign !== 'center' || !(parseFloat(row.style.opacity) > 0.05)) continue;
      for (const w of row.children) {
        const b = box(w);
        if (b) blocks.push({ ...b, left: R.width / 2 - em * 10, right: R.width / 2 + em * 10 });
      }
    }
    const under = this.want ? this.spot.top + this.dock.offsetHeight + em * 0.8 : Math.max(this.spot.top, R.height * 0.12);
    const from = this.rank > 0 ? Math.max(under, R.height * 0.17) : under;
    const words = this.rank > 0 ? Math.max(this.word.offsetWidth, this.note.offsetWidth) : this.word.offsetWidth + this.note.offsetWidth + em;
    this.put = placeCall(room, this.spot.x, from, words, this.call.offsetHeight || em * 5, blocks);
  }

  leave(u: object) {
    this.users.delete(u);
    this.withdraw(u);
    const mine = this.caller === u;
    if (mine && this.rank === 2 && this.age < this.span - 0.4) this.linger();
    else if (mine) { hide(this.call, true); this.age = this.span; this.rank = -1; }
    if (mine) this.caller = null;
    if (this.users.size) return;
    this.room.reset();
    this.root.remove();
    huds.delete(this.ctx);
  }

  private linger() {
    if (typeof this.call.animate !== 'function') { hide(this.call, true); this.age = this.span; this.rank = -1; return; }
    const ghost = el(null, 'td-hud'), c = this.call.cloneNode(true) as HTMLElement, rest = Math.max(0.8, this.span - this.age);
    ghost.classList.add('td-ghost');
    el(ghost, '', 'style').textContent = CSS;
    c.style.opacity = '1'; ghost.append(c); this.host.append(ghost);
    hide(this.call, true); this.age = this.span; this.rank = -1;
    const a = c.animate([{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: rest * 1000, fill: 'forwards' });
    const off = this.handed ? untilShiftEnds(this.ctx, () => { off(); ghost.remove(); }) : () => {};
    a.onfinish = a.oncancel = () => { off(); ghost.remove(); };
  }
}

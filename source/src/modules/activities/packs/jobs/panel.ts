import { keyLabel } from '../../../../core/keymap.ts';
import type { Ctx } from '../../../../core/types.ts';
import * as caps from '../../keys-jobs/caps.ts';
import { clamp, ease, toward } from './rules.ts';

export const GOOD = '#5fc98a', WARN = '#f7bb45', BAD = '#ef5a62', COOL = '#6fb7ff', GREY = '#8a94a3';
export const healthColor = (k: number) => (k > 0.55 ? GOOD : k > 0.28 ? WARN : BAD);
export interface Bar { label: string; value: number; text?: string; color?: string;   urgent?: boolean }

const el = (parent: HTMLElement, css: string, text = '') => {
  const e = document.createElement('div');
  e.style.cssText = css; e.textContent = text; parent.append(e);
  return e;
};
const SHADE = 'var(--shade,0 1px 3px #000)';
const DISPLAY = 'var(--display,"GC Display","Arial Narrow",sans-serif)';
const ROOT = 'pointer-events:none;color:var(--fg,#f4f6f9);font-family:var(--sans,"GC Sans","Segoe UI",system-ui,sans-serif);font-size:var(--hud-size,clamp(11px,1.3vmin + 4.5px,24px));font-weight:600;line-height:1.25';
const CAPTION = `position:absolute;left:50%;top:106%;transform:translateX(-50%);white-space:nowrap;font:700 1.1em/1 ${DISPLAY};letter-spacing:.1em;text-shadow:${SHADE}`;
const PAD: Record<string, string> = { E: 'X', F: 'Y', H: 'LS', Shift: 'B' };
const CAP = /\[(E|F|H|Shift)\]|\((F)\)/;
const POP = 2.1;

export const forPad = (t: string) => t.replace(/ or click/g, '').replace(/\blook to switch\b/i, (m) => `${m[0] === 'L' ? 'Use' : 'use'} the right stick to switch`);

interface Cell { row: HTMLElement; label: HTMLElement; text: HTMLElement; fill: HTMLElement; trail: HTMLElement; bar: Bar; shown: number; lag: number; hold: number; open: number; live: boolean; key: string }

export class Panel {
  private box: HTMLElement; private layer: HTMLElement; private glow: HTMLElement; private rows: HTMLElement; private hint: HTMLElement; private pop: HTMLElement; private popText: HTMLElement; private popNote: HTMLElement;
  private cells: Cell[] = [];
  private alpha = 0; private t = 0; private popAge = POP; private minor = false; private flashLeft = 0; private color: string;
  private ctx: Ctx;
  private gauge?: { dot: HTMLElement; ring: HTMLElement; wrap: HTMLElement; k: number; on: boolean };
  private lane?: { dot: HTMLElement; band: HTMLElement; y: number };

  constructor(ctx: Ctx, title: string, color: string) {
    this.ctx = ctx; this.color = color;
    const slot = ctx.ui.querySelector<HTMLElement>('.gc-hud .gc-tl');
    this.layer = document.createElement('div');
    this.layer.className = 'jobs-layer';
    this.layer.style.cssText = `position:absolute;inset:0;overflow:hidden;${ROOT}`;
    (slot?.parentElement ?? ctx.ui).prepend(this.layer);
    this.glow = el(this.layer, 'position:absolute;inset:0;opacity:0');
    this.box = document.createElement('div');
    this.box.className = 'jobs-panel';
    this.box.style.cssText = `${ROOT};${slot ? 'margin-top:.45em;font-size:1em' : 'position:absolute;left:2.6vmin;top:22%;width:min(23em,40vw)'};padding:.65em 1.2em .7em 1em;border-left:.25em solid ${color};border-radius:.15em .25em .25em .15em;background:linear-gradient(90deg,rgba(11,15,23,.88),rgba(11,15,23,.7) 80%,rgba(11,15,23,.55));opacity:0;overflow:hidden`;
    if (slot) slot.insertBefore(this.box, slot.querySelector('.gc-effects')); else this.layer.append(this.box);
    el(this.box, `color:color-mix(in srgb,${color} 78%,#fff);font:700 1.02em/1.2 ${DISPLAY};letter-spacing:.1em;text-transform:uppercase`, title);
    this.rows = el(this.box, '');
    this.hint = el(this.box, 'margin-top:.5em;color:#e2e6ed;font-weight:500;display:none;text-wrap:balance');
    this.pop = el(this.layer, 'position:absolute;left:0;right:0;top:16%;text-align:center;opacity:0;will-change:transform,opacity;text-shadow:0 2px 3px #000e,0 0 14px #000a');
    this.popText = el(this.pop, `font:italic 800 2.5em/1 ${DISPLAY};text-transform:uppercase;letter-spacing:.01em`);
    this.popNote = el(this.pop, `margin-top:.3em;font:700 1.45em/1 ${DISPLAY};color:#fff;letter-spacing:.04em`);
  }

  bars(list: Bar[]) {
    list.forEach((b, i) => {
      let c = this.cells[i];
      if (!c) {
        const row = el(this.rows, 'display:grid;grid-template-rows:0fr;opacity:0'), clip = el(row, 'overflow:hidden;min-height:0'), box = el(clip, 'padding-top:.45em');
        const top = el(box, 'display:flex;justify-content:space-between;gap:1em;margin-bottom:.2em');
        const label = el(top, 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap'), text = el(top, 'white-space:nowrap;font-variant-numeric:tabular-nums;color:#dfe4eb');
        const track = el(box, 'position:relative;height:.5em;background:rgba(255,255,255,.14);border-radius:2px;overflow:hidden');
        const bar = 'position:absolute;inset:0;transform-origin:0 50%';
        c = this.cells[i] = { row, label, text, trail: el(track, `${bar};background:rgba(255,255,255,.55)`), fill: el(track, bar), bar: b, shown: b.value, lag: b.value, hold: 0, open: 0, live: true, key: '' };
      }
      if (c.bar.label !== b.label || !c.live) { c.shown = c.lag = clamp(b.value); c.hold = 0; c.key = ''; }
      else if (clamp(b.value) < c.shown - 0.02 && c.hold <= 0) c.hold = 0.45;
      c.bar = b; c.live = true;
    });
    for (let i = list.length; i < this.cells.length; i++) this.cells[i].live = false;
  }

  private warning = ''; private refusal = ''; private refuseLeft = 0; private hintText = ''; private painted = '';
  warn(t: string) { this.warning = t; }
  refuse(t: string) { this.refusal = t; this.refuseLeft = 1.6; }
  say(t: string) { this.hintText = t; }
  private paintHint(dt: number) {
    this.refuseLeft = Math.max(0, this.refuseLeft - dt);
    const pad = this.ctx.input.usingPad, t = (this.refuseLeft > 0 && this.refusal) || this.warning || this.hintText;
    const tone = this.refuseLeft > 0 ? '#ff9aa0' : this.warning ? WARN : '#e2e6ed', key = `${caps.live() ? caps.stamp(this, this.ctx.input) : pad}|${tone}|${t}`;
    if (key !== this.painted) {
      if (t && t.slice(0, 10) !== this.painted.split('|')[2]?.slice(0, 10)) this.hintIn = 0.35;
      this.painted = key;
      this.hint.style.display = t ? 'block' : 'none'; this.hint.style.color = tone;
      this.hint.replaceChildren();
      if (caps.live()) caps.draw(this.hint, t, this.ctx.input, this); else (pad ? forPad(t) : t).split(/(\[(?:E|F|H|Shift)\]|\(F\))/).forEach((part) => {
        const m = part.match(CAP);
        if (!m || m[0] !== part) { if (part) this.hint.append(part); return; }
        const k = m[1] ?? m[2], cap = document.createElement('kbd'), name = pad ? PAD[k] : keyLabel(k);
        cap.textContent = name; cap.style.margin = '0 .1em';
        if (pad) { cap.className = 'gc-pad'; cap.dataset.b = name; }
        this.hint.append(cap);
      });
    }
    this.hintIn = toward(this.hintIn, 1, dt * 4);
    const nudge = this.refuseLeft > 1.3 ? Math.sin(this.refuseLeft * 60) * 0.25 : 0;
    if (this.hintMoved || this.hintIn < 1 || nudge) { this.hint.style.opacity = this.hintIn.toFixed(2); this.hint.style.transform = nudge ? `translateX(${nudge.toFixed(2)}em)` : ''; this.hintMoved = this.hintIn < 1 || !!nudge; }
  }
  private hintIn = 1; private hintMoved = false;

  balance(x: number, y: number, braced = false) {
    if (!this.gauge) {
      const wrap = el(this.layer, 'position:absolute;left:calc(50% + 17em);bottom:38%;width:6.4em;height:6.4em;margin-left:-3.2em;border-radius:50%;background:radial-gradient(circle,rgba(11,15,23,.6),rgba(11,15,23,.4) 70%,transparent 71%);opacity:0');
      const ring = el(wrap, `position:absolute;inset:22%;border-radius:50%;border:.16em solid ${GOOD};transition:background-color .2s`);
      el(wrap, CAPTION, 'LOAD BALANCE');
      this.gauge = { wrap, ring, k: 0, on: true, dot: el(wrap, 'position:absolute;left:50%;top:50%;width:1.05em;height:1.05em;margin:-.525em;border-radius:50%;box-shadow:0 0 .4em #000a') };
    }
    this.gauge.on = true;
    const m = Math.hypot(x, y), k = m > 1.6 ? 1.6 / m : 1, c = m > 1 ? BAD : m > 0.75 ? WARN : GOOD;
    this.gauge.dot.style.transform = `translate(${(x * k * 1.8).toFixed(2)}em,${(-y * k * 1.8).toFixed(2)}em)`;
    this.gauge.dot.style.background = c; this.gauge.ring.style.borderColor = braced ? COOL : c;
    this.gauge.ring.style.background = braced ? 'rgba(111,183,255,.3)' : m > 1 ? 'rgba(239,90,98,.3)' : 'rgba(95,201,138,.15)';
  }
  hideBalance() { if (this.gauge) this.gauge.on = false; }

  spacing(k: number, held: boolean, side: number, dt: number) {
    const to = 2.7 + clamp(k, -0.3, 1.6) * 4.4;
    if (!this.lane) {
      const wrap = el(this.layer, 'position:absolute;right:max(var(--pad,20px),3em);top:42%;width:3.6em;height:11.6em;border-radius:.4em;background:rgba(11,15,23,.72)');
      el(wrap, 'position:absolute;left:0;right:0;margin:0 auto;width:1.8em;top:.5em;height:1.5em;border-radius:.2em;background:#f26a1b');
      const band = el(wrap, 'position:absolute;left:.35em;right:.35em;top:2.9em;height:5em;border-radius:.25em;border:.14em solid');
      el(wrap, CAPTION, 'FORMATION');
      this.lane = { band, y: to, dot: el(wrap, 'position:absolute;left:1.25em;top:0;width:1.1em;height:1.6em;border-radius:.3em;box-shadow:0 0 .4em #000a') };
    }
    const c = held ? GOOD : BAD;
    this.lane.y += (to - this.lane.y) * (1 - Math.exp(-dt * 10));
    this.lane.dot.style.transform = `translate(${(clamp(side, -1, 1) * 0.8).toFixed(2)}em,${this.lane.y.toFixed(2)}em)`;
    this.lane.dot.style.background = c; this.lane.band.style.borderColor = c; this.lane.band.style.background = held ? 'rgba(95,201,138,.2)' : 'rgba(239,90,98,.16)';
  }

  callout(text: string, color = '#fff', note = '', minor = false) {
    if (minor && this.popAge < 1.5 && !this.minor) return;
    this.minor = minor;
    if (caps.live()) { text = caps.plain(text, this.ctx.input); note = caps.plain(note, this.ctx.input); }
    this.popText.textContent = text; this.popNote.textContent = note; this.popNote.style.display = note ? 'block' : 'none';
    this.popText.style.color = color === '#fff' ? color : `color-mix(in srgb,${color} 75%,#fff)`;
    this.popAge = 0; this.paintPop();
  }
  private paintPop() {
    const a = this.popAge, i = clamp(a / 0.16), o = clamp((POP - a) / 0.45), back = 1 + 0.16 * (1 - i) * (1 - i);
    this.pop.style.opacity = (Math.min(1, a / 0.08 + 0.4) * ease(o)).toFixed(2);
    this.pop.style.transform = `translateY(${((1 - ease(o)) * -0.6).toFixed(2)}em) scale(${back.toFixed(3)})`;
  }
  flash(color: string) { this.glow.style.boxShadow = `inset 0 0 9em 1.5em ${color}`; this.flashLeft = 1; }

  tick(dt: number) {
    this.t += dt;
    const was = this.alpha, want = this.ctx.input.blocked ? 0 : 1;
    this.alpha = toward(was, want, dt * 3.5);
    if (was !== this.alpha) {
      const e = ease(this.alpha);
      this.box.style.opacity = this.layer.style.opacity = e.toFixed(2);
      this.box.style.transform = e < 1 ? `translateX(${((1 - e) * -1).toFixed(2)}em)` : '';
    }
    const pulse = 0.65 + 0.35 * Math.cos(this.t * 9);
    for (const c of this.cells) {
      const o = toward(c.open, c.live ? 1 : 0, dt * 4);
      if (o !== c.open) { c.open = o; c.row.style.gridTemplateRows = `${ease(o).toFixed(3)}fr`; c.row.style.opacity = o.toFixed(2); }
      if (!c.live) continue;
      const b = c.bar, v = clamp(b.value);
      c.shown += (v - c.shown) * (1 - Math.exp(-dt * 14));
      if (Math.abs(v - c.shown) < 0.002) c.shown = v;
      if (c.lag <= c.shown) c.lag = c.shown; else if ((c.hold -= dt) <= 0) c.lag = toward(c.lag, c.shown, dt * 0.8);
      const text = b.text ?? `${Math.round(v * 100)}%`, color = b.color ?? healthColor(v);
      const key = `${b.label}|${text}|${caps.live() ? caps.turn(this.ctx.input) : ''}|${color}|${c.shown.toFixed(3)}|${c.lag.toFixed(3)}|${b.urgent ? pulse.toFixed(1) : ''}`;
      if (key === c.key) continue;
      c.key = key;
      const label = caps.plain(b.label, this.ctx.input), shown = b.text ? caps.plain(text, this.ctx.input) : text;
      if (c.label.textContent !== label) c.label.textContent = label;
      if (c.text.textContent !== shown) c.text.textContent = shown;
      c.label.style.color = b.urgent ? '#ff9aa0' : '';
      c.fill.style.transform = `scaleX(${c.shown.toFixed(3)})`; c.fill.style.background = color; c.fill.style.opacity = b.urgent ? pulse.toFixed(2) : '1';
      c.trail.style.transform = `scaleX(${c.lag.toFixed(3)})`;
    }
    this.paintHint(dt);
    const g = this.gauge;
    if (g) {
      const k = toward(g.k, g.on ? 1 : 0, dt * 3.5);
      if (k !== g.k) { g.k = k; g.wrap.style.opacity = ease(k).toFixed(2); g.wrap.style.transform = `scale(${(0.8 + 0.2 * ease(k)).toFixed(3)})`; }
    }
    if (this.flashLeft > 0) {
      this.flashLeft = toward(this.flashLeft, 0, dt * 1.6);
      this.glow.style.opacity = (0.45 * ease(this.flashLeft > 0.85 ? (1 - this.flashLeft) / 0.15 : this.flashLeft / 0.85)).toFixed(2);
      this.box.style.borderLeftColor = this.flashLeft > 0.3 ? BAD : this.color;
    }
    if (this.popAge < POP) { this.popAge = Math.min(POP, this.popAge + dt); this.paintPop(); }
  }

  remove() {
    if (typeof this.box.animate !== 'function' || this.alpha < 0.05) { this.box.remove(); this.layer.remove(); return; }
    for (const e of [this.box, this.layer]) {
      e.className = '';
      const a = e.animate([{ opacity: this.alpha }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
      a.onfinish = a.oncancel = () => e.remove();
    }
  }
}

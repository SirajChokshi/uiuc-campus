import { keyLabel } from '../../../../core/keymap.ts';
import type { Input } from '../../../../core/input.ts';
import { classicName, gameCap, gameWord, live, LiveLines, stamp } from '../../keys-games/prompts.ts';
import { chase, clamp, damp, ease, fmt, MEDAL_TINTS, nextMark, rankOf, type Ladder } from './score.ts';

const KEYS: Record<string, [string, string]> = { E: ['E', 'X'], Space: ['Space', 'A'], WASD: ['W A S D', 'LS'] };
const PAD: Record<string, string> = { A: '#3c9a3f', B: '#d2403a', X: '#2f72d0', Y: '#d9a20f' };
export const SANS = "'GC Sans', 'Segoe UI', system-ui, sans-serif", DISPLAY = "'GC Display', 'Arial Narrow', 'GC Sans', system-ui, sans-serif";
export const SHADE = '0 1px 2px #000f,0 0 4px #0009,0 0 .6em #0008';
export const PANEL = 'background:linear-gradient(90deg,rgba(11,15,23,.88),rgba(11,15,23,.74));border-radius:.25em';

export function div(parent: HTMLElement, css: string, text = '') {
  const e = document.createElement('div');
  e.style.cssText = css; if (text) e.textContent = text;
  parent.append(e);
  return e;
}
export const fade = (e: HTMLElement, a: number) => { const v = a <= 0.01 ? '0' : a >= 0.99 ? '1' : a.toFixed(2); if (e.style.opacity !== v) e.style.opacity = v; };

type Spot = { x: number; y: number; on: boolean };
type V = { x: number; y: number; z: number };
export function place(e: HTMLElement, p: Spot) {
  const v = p.on ? 'inherit' : 'hidden';
  if (e.style.visibility !== v) e.style.visibility = v;
  if (p.on) e.style.transform = `translate(${(p.x * innerWidth).toFixed(1)}px,${(p.y * innerHeight).toFixed(1)}px)`;
}
export function tag(parent: HTMLElement, css: string, html = '') {
  const o = div(parent, 'position:absolute;left:0;top:0;will-change:transform;opacity:0');
  const i = div(o, `position:absolute;left:0;bottom:0;transform:translateX(-50%);transform-origin:50% 100%;white-space:nowrap;${css}`);
  i.innerHTML = html;
  return { o, i };
}

export class Popups {
  private live: { o: HTMLElement; i: HTMLElement; at: V; t: number }[] = [];
  private layer: HTMLElement;
  constructor(layer: HTMLElement) { this.layer = layer; }
  add(at: V, text: string, color = '#fff', sub = '', big = true) {
    for (const p of this.live) if (Math.hypot(p.at.x - at.x, p.at.z - at.z) < 2.5) p.t = Math.max(p.t, 1.15);
    const { o, i } = tag(this.layer, `text-align:center;color:${color};font:${big ? `italic 800 2.1em/1 ${DISPLAY}` : `600 1.15em/1.2 ${SANS}`};text-shadow:${SHADE}`);
    o.style.zIndex = '20';
    if (sub) div(i, `font:600 ${big ? '.62em' : '1em'}/1.5 ${SANS};color:#f4f6f9`, sub);
    div(i, '', text);
    this.live.push({ o, i, at: { x: at.x, y: at.y, z: at.z }, t: 0 });
  }
  tick(dt: number, to: (v: V) => Spot) {
    this.live = this.live.filter((p) => {
      p.t += dt;
      if (p.t > 1.3) { p.o.remove(); return false; }
      const s = to(p.at);
      place(p.o, { x: s.x, y: s.y - ease(p.t / 1.3) * 0.05, on: s.on });
      fade(p.o, Math.min(p.t * 10, (1.3 - p.t) * 3));
      p.i.style.transform = `translateX(-50%) scale(${(1 + 0.25 * (1 - ease(p.t / 0.15))).toFixed(3)})`;
      return true;
    });
  }
}

export class Board {
  root: HTMLElement; panel: HTMLElement; layer: HTMLElement;
  best: number;
  private input: Input; private ladder: Ladder;
  private num: HTMLElement; private goal: HTMLElement; private rec: HTMLElement; private side: HTMLElement; private bar: HTMLElement; private fill: HTMLElement; private note: HTMLElement;
  private call: HTMLElement; private callBig: HTMLElement; private callSmall: HTMLElement; private hint: HTMLElement;
  private seen = new Map<HTMLElement, string>();
  private left = 0; private span = 1; private bump = 0; private alpha = 0; private hintA = 0; private hintOn = false;
  private want = 0; private drawn = 0;
  shown = false; private lift = 0;
  private lines: LiveLines; private pairs: [string, string, string?][] = [];

  constructor(parent: HTMLElement, input: Input, color: string, ladder: Ladder, best: number) {
    this.input = input; this.lines = new LiveLines(input); this.ladder = ladder; this.best = best;
    this.root = document.createElement('div');
    this.root.className = 'quadlife-ui';
    this.root.style.cssText = `position:absolute;inset:0;pointer-events:none;overflow:hidden;font:500 clamp(11px,1.3vmin + 4.5px,28px)/1.35 ${SANS};color:#f4f6f9;opacity:0;visibility:hidden;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums`;
    parent.prepend(this.root);
    this.layer = div(this.root, 'position:absolute;inset:0;isolation:isolate');
    this.panel = div(this.root, `position:absolute;left:50%;top:clamp(10px,2.6vmin,48px);transform:translateX(-50%);width:24em;box-sizing:border-box;padding:.55em 1.1em .65em;${PANEL};border-top:.2em solid ${color};display:grid;grid-template-columns:auto 1fr auto;gap:.4em 1em;align-items:center;text-shadow:0 1px 2px #0008`);
    this.num = div(this.panel, `font:italic 800 2.7em/1 ${DISPLAY};padding-right:.08em;transform-origin:left center`);
    const mid = div(this.panel, 'min-width:0;white-space:nowrap;overflow:hidden');
    this.goal = div(mid, `font:700 1.35em/1.15 ${DISPLAY};text-transform:uppercase;letter-spacing:.03em`);
    this.rec = div(mid, 'font-weight:500;color:#a3adbb');
    this.side = div(this.panel, `font:italic 800 2.2em/1 ${DISPLAY};text-align:right;white-space:nowrap;padding-right:.08em`);
    this.bar = div(this.panel, 'grid-column:1/4;height:.35em;border-radius:.2em;background:#ffffff26;overflow:hidden');
    this.fill = div(this.bar, `height:100%;width:100%;transform-origin:left;transform:scaleX(0);background:${color}`);
    this.note = div(this.panel, 'grid-column:1/4;display:none;text-align:center;font-weight:600;font-size:1.05em;color:#d3d9e2;white-space:nowrap');
    this.call = div(this.root, `position:absolute;left:0;right:0;top:24%;text-align:center;opacity:0;text-shadow:${SHADE};padding:.6em 0 .8em;background:linear-gradient(90deg,transparent 18%,rgba(6,9,15,.5) 40%,rgba(6,9,15,.5) 60%,transparent 82%)`);
    this.callBig = div(this.call, `font:italic 800 3.8em/1 ${DISPLAY};text-transform:uppercase;letter-spacing:.01em`);
    this.callSmall = div(this.call, 'margin-top:.35em;color:#f4f6f9;font-weight:600;font-size:1.25em');
    this.hint = div(this.root, 'position:absolute;left:50%;bottom:calc(clamp(10px,2.6vmin,48px) + .6em);transform:translateX(-50%);display:flex;gap:.5em;font-weight:600;font-size:1.05em;white-space:nowrap;opacity:0');
    this.setScore(0); this.bump = 0;
  }
  private text(e: HTMLElement, t: string) { if (this.seen.get(e) === t) return false; this.seen.set(e, t); e.textContent = t; return true; }
  private prop(e: HTMLElement, k: 'color' | 'display' | 'background', v: string) { const key = `${k}`; if (e.dataset[key] !== v) { e.dataset[key] = v; e.style[k] = v; } }

  setScore(n: number, quiet = false) {
    const l = this.ladder, r = rankOf(n, l);
    if (this.text(this.num, fmt(n)) && !quiet) this.bump = 1;
    this.prop(this.num, 'color', MEDAL_TINTS[r]);
    this.text(this.goal, chase(n, l, this.best));
    this.text(this.rec, this.best ? `Your best ${fmt(this.best)}` : `Gold ${fmt(l.gold)}`);
    const from = [0, l.bronze, l.silver, l.gold][r], to = nextMark(n, l, this.best);
    this.want = to > from ? clamp((n - from) / (to - from), 0, 1) : 1;
    if (this.want < this.drawn - 0.3) this.drawn = 0;
    this.prop(this.fill, 'background', MEDAL_TINTS[Math.min(3, r + 1)]);
  }
  setSide(t: string, warn = false) { this.text(this.side, t); this.prop(this.side, 'color', warn ? '#ff7b82' : '#fff'); }
  setNote(t: string, color = '#d3d9e2') { if (this.text(this.note, t)) this.note.style.display = t ? 'block' : 'none'; this.prop(this.note, 'color', color); }

  cap(k: string, tint = '') {
    const pad = this.input.usingPad, t = this.key(k), round = pad && PAD[t];
    const base = 'display:inline-grid;place-items:center;height:1.7em;font-size:.92em;font-weight:700;line-height:1;vertical-align:middle;box-shadow:inset 0 -.14em 0 #0005;';
    return round ? `<span style="${base}width:1.8em;height:1.8em;border-radius:50%;background:${round};color:#fff">${t}</span>`
      : `<span style="${base}min-width:1em;padding:0 .45em;border-radius:${pad ? '1em' : '.25em'};background:${tint || '#f4f6f9'};color:#11151c">${t}</span>`;
  }
  key(k: string) { if (live(this.input)) return gameCap(this.input, k, ' ') ?? k; k = classicName(k, 'WASD'); return this.input.usingPad ? KEYS[k]?.[1] ?? k : keyLabel(KEYS[k]?.[0] ?? k); }
  word(k: string) { return (live(this.input) ? gameWord(k) : null) ?? this.key(k); }
  write(e: HTMLElement, t: string) { this.lines.write(e, t); }
  keys(...pairs: [string, string, string?][]) {
    this.pairs = pairs;
    this.hintOn = pairs.length > 0;
    if (!this.hintOn) return;
    const sig = stamp(this.input) + pairs.map(([k, a, c]) => `${this.key(k)}=${a}=${c ?? ''}`).join('|');
    if (this.seen.get(this.hint) === sig) return;
    this.seen.set(this.hint, sig);
    this.hint.innerHTML = pairs.map(([k, a, c]) => `<span style="display:flex;gap:.55em;align-items:center;padding:.35em .9em .35em .4em;border-radius:.3em;background:rgba(11,15,23,.8)">${this.cap(k, c)}<span>${a}</span></span>`).join('');
  }
  shout(big: string, small = '', color = '#fff', span = 1.5) {
    this.callBig.textContent = big; this.lines.write(this.callSmall, small); this.callSmall.style.display = small ? '' : 'none';
    this.call.style.color = color;
    this.left = this.span = span;
  }
  moveCall(top: string, shift = 0) { this.call.style.top = top; this.call.style.left = `${shift}%`; this.call.style.right = `${-shift}%`; }
  tick(dt: number) {
    const on = this.shown && !this.input.blocked;
    this.alpha = this.input.blocked ? 0 : clamp(this.alpha + (on ? dt * 3 : -dt * 3), 0, 1);
    fade(this.root, this.alpha);
    this.root.style.visibility = this.alpha > 0 ? 'visible' : 'hidden';
    if (this.alpha <= 0) return;
    if (this.lines.tick() && this.hintOn) this.keys(...this.pairs);
    this.hintA = clamp(this.hintA + (this.hintOn ? dt * 4 : -dt * 2.5), 0, 1); fade(this.hint, this.hintA);
    const sub = this.hintA > 0 || this.hintOn ? document.querySelector<HTMLElement>('.gc-sub') : null, lift = sub && sub.offsetParent && sub.offsetHeight ? sub.offsetHeight + 12 : 0;
    this.lift += (lift - this.lift) * damp(10, dt);
    if (this.hintA > 0) this.hint.style.transform = `translate(-50%,${(-this.lift).toFixed(1)}px)`;
    this.drawn += (this.want - this.drawn) * damp(10, dt); this.fill.style.transform = `scaleX(${this.drawn.toFixed(3)})`;
    if (this.bump > 0) { this.bump = Math.max(0, this.bump - dt * 5); this.num.style.transform = `scale(${(1 + this.bump * 0.14).toFixed(3)})`; }
    if (this.left > 0 || this.call.style.opacity !== '0') {
      this.left = Math.max(0, this.left - dt);
      const age = this.span - this.left, inn = ease(age / 0.16);
      fade(this.call, Math.min(inn, this.left / 0.35));
      this.call.style.transform = `translateY(-50%) scale(${(1.15 - 0.15 * inn).toFixed(3)})`;
    }
  }
  remove() { this.root.remove(); }
}

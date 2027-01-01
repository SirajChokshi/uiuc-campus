import { keyLabel } from '../../../../core/keymap.ts';
import type { Input } from '../../../../core/input.ts';
import { classicName, gameCaps, gameWord, live, LiveLines, OR, stamp } from '../../keys-games/prompts.ts';
import { clamp, medal, nextGoal, type Ladder } from './rules.ts';

const KEYS: Record<string, [string[], string[]]> = {
  E: [['E'], ['X']], Shoot: [['Space'], ['A']], Space: [['Space'], ['A']], AD: [['A', 'D'], ['LS']], Move: [['WASD'], ['LS']], Shift: [['Shift'], ['B']], Aim: [['WASD'], ['LS']],
};
export const MEDALS = ['#ffffff', '#e39a5c', '#d5dce6', '#ffcc33'];

const CSS = `
.pt, .pt * { box-sizing: border-box; }
.pt { position: absolute; inset: 0; pointer-events: none; overflow: hidden; color: var(--fg, #f4f6f9); font: 600 var(--hud-size, 13px)/1.3 var(--sans, system-ui); opacity: 0; }
.pt kbd { display: inline-grid; place-items: center; min-width: 1.65em; height: 1.65em; padding: 0 .4em; }
.pt.own kbd { border-radius: .25em; background: #f4f6f9; color: #11151c; font: 700 .86em/1 system-ui; }
.pt-top { position: absolute; left: 50%; top: var(--pad, 12px); translate: -50% 0; display: flex; flex-direction: column; align-items: center; gap: .5em; }
.pt-panel { position: relative; display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: .45em 1.1em; min-width: 22em; max-width: 44vw; padding: .6em 1.1em .7em; background: var(--bg, rgba(11,15,23,.82)); border-top: .2em solid var(--c); border-radius: .2em .2em .3em .3em; font-variant-numeric: tabular-nums; }
.pt-score { min-width: 1.5em; font: italic 800 2.5em/1 var(--display, system-ui); transform-origin: 30% 60%; }
.pt-clock.vs { font: italic 800 2.5em/1 var(--display, system-ui); min-width: 1.5em; }
.pt-score small, .pt-clock small { display: block; font: normal 700 .44em/1.1 var(--display, system-ui); letter-spacing: .1em; text-transform: uppercase; color: var(--muted, #a3adbb); }
.pt-mid { display: grid; gap: .15em; white-space: nowrap; text-align: center; }
.pt-goal { font: 700 1.3em/1.1 var(--display, system-ui); letter-spacing: .08em; text-transform: uppercase; }
.pt-best { color: var(--muted, #a3adbb); font-size: .92em; font-weight: 500; }
.pt-clock { min-width: 2.6em; text-align: right; font: 700 1.9em/1 var(--display, system-ui); white-space: nowrap; transform-origin: 70% 60%; }
.pt-clock.warn { color: var(--bad, #ef5a62); }
.pt-pips { grid-column: 1 / 4; display: flex; gap: 3px; }
.pt-pips i { flex: 1; height: .35em; background: rgba(255,255,255,.16); }
.pt-pips i.split { margin-right: .6em; }
.pt-info { grid-column: 1 / 4; text-align: center; color: #ffd38a; white-space: nowrap; font-size: 1em; line-height: 1.2; }
.pt-info:empty { display: none; }
.pt-hint { position: absolute; left: 50%; top: var(--pt-low, 9em); translate: -50% 0; display: flex; gap: 1.2em; padding: .4em .9em; background: var(--bg, rgba(11,15,23,.82)); border-radius: .25em; white-space: nowrap; font-size: 1.05em; }
.pt-hint:empty { display: none; }
.pt-hint span { display: inline-flex; align-items: center; gap: .4em; }
.pt-hint kbd:last-of-type { margin-right: .15em; }
.pt-call { position: absolute; left: 50%; top: calc(var(--pt-low, 9em) + 3.6em); width: 26em; margin-left: -13em; text-align: center; opacity: 0; text-shadow: var(--shade, 0 1px 3px #000, 0 0 8px #000a); }
.pt-call.side { left: max(12em, 19%); top: 32%; width: 22em; margin-left: -11em; }
.pt-call.small b { font-size: 2.3em; }
.pt-call b { display: block; font: italic 800 3em/1.05 var(--display, system-ui); text-transform: uppercase; letter-spacing: .01em; }
.pt-call b:empty { display: none; }
.pt-call div { margin-top: .3em; color: #fff; font: 700 1.4em/1.2 var(--display, system-ui); letter-spacing: .03em; }
.pt-meter { position: absolute; left: 76%; top: 56%; width: 1.5em; height: min(17em, 34vh); translate: -50% -50%; background: var(--bg, rgba(11,15,23,.82)); border-radius: .2em; box-shadow: 0 0 0 .12em rgba(255,255,255,.75), 0 .4em 1.4em #0006; opacity: 0; }
.pt-meter > * { position: absolute; }
.pt-over { left: 2px; right: 2px; top: 2px; background: repeating-linear-gradient(135deg, #ef5a6299 0 5px, #ef5a6233 5px 10px); }
.pt-fill { left: 3px; right: 3px; bottom: 3px; top: 3px; transform-origin: 50% 100%; background: var(--c); }
.pt-zone { left: -.4em; right: -.4em; background: rgba(82,211,145,.42); border: .16em solid #6dffae; border-radius: .15em; }
.pt-meter.in .pt-zone { background: rgba(82,211,145,.75); box-shadow: 0 0 1em #52d391; }
.pt-meter.in .pt-fill { background: #52d391; } .pt-meter.hot .pt-fill { background: var(--bad, #ef5a62); }
.pt-needle { left: -.55em; right: -.55em; height: .32em; margin-bottom: -.16em; background: #fff; box-shadow: 0 0 .4em #000; }
.pt-label { left: 2.6em; top: 50%; translate: 0 -50%; white-space: nowrap; font: 700 1.3em/1.2 var(--display, system-ui); text-transform: uppercase; letter-spacing: .08em; text-shadow: var(--shade, 0 1px 4px #000); }
.pt-arrow { position: absolute; left: 0; top: 0; opacity: 0; }
.pt-arrow svg { position: absolute; left: -1.1em; top: -1.1em; width: 2.2em; height: 2.2em; }
.pt-arrow span { position: absolute; left: 0; top: 1.3em; translate: -50% 0; white-space: nowrap; font: 700 1.2em var(--display, system-ui); text-shadow: var(--shade, 0 1px 4px #000); }
.pt-edge { position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at center, transparent 58%, rgba(120,255,180,.28)); }
.pt-edge.bad { background: radial-gradient(ellipse at center, transparent 58%, rgba(239,90,98,.32)); }
.pt-edge.gold { background: radial-gradient(ellipse at center, transparent 58%, rgba(255,204,51,.3)); }
`;

const PIPS = { now: '#fff', hit: '#52d391', miss: '#ef5a62', bonus: '#ffcc33', wait: 'rgba(255,255,255,.16)' };
let styled = false;
const ease = (k: number) => k * k * (3 - 2 * k);

export class Board {
  root: HTMLElement;
  private score: HTMLElement; private goal: HTMLElement; private best: HTMLElement; private clock: HTMLElement; private pips: HTMLElement;
  private info: HTMLElement; private meter: HTMLElement; private fill: HTMLElement; private zone: HTMLElement; private over: HTMLElement; private needle: HTMLElement; private meterLabel: HTMLElement;
  private call: HTMLElement; private big: HTMLElement; private sub: HTMLElement; private hint: HTMLElement; private arrow: HTMLElement; private arrowText: HTMLElement; private edge: HTMLElement;
  private seen = new Map<object, string>();
  private callT = 0; private callLen = 1;
  private input: Input;
  private ladder: Ladder; record: number;
  private panel: HTMLElement; private side: boolean | 'small' = false;
  private shown = false; private k = 0; private meterOn = false; private meterK = 0; private hintK = 0; private arrowOn = false; private arrowK = 0;
  private popS = 0; private popC = 0; private nudge = 0; private flashK = 0; private lastScore = 0;
  private pairs: [string, string][] = [];
  private lines: LiveLines;
  private names?: [string, string];

  constructor(parent: HTMLElement, input: Input, color: string, ladder: Ladder, record: number, pips: number) {
    this.input = input; this.lines = new LiveLines(input); this.ladder = ladder; this.record = record;
    if (!styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); }
    const hud = parent.querySelector<HTMLElement>('.gc-hud .gc-pins') ?? parent.querySelector<HTMLElement>('.gc-hud');
    this.root = document.createElement('div');
    this.root.className = hud ? 'pastimes-ui pt' : 'pastimes-ui pt own';
    this.root.style.setProperty('--c', color);
    (hud ?? parent).prepend(this.root);
    this.edge = this.el('pt-edge');
    this.panel = this.el('pt-panel', this.el('pt-top'));
    this.score = this.el('pt-score', this.panel);
    const mid = this.el('pt-mid', this.panel);
    this.goal = this.el('pt-goal', mid); this.best = this.el('pt-best', mid);
    this.clock = this.el('pt-clock', this.panel);
    this.pips = this.el('pt-pips', this.panel);
    for (let i = 0; i < pips; i++) this.el(pips > 12 && i % 4 === 3 && i < pips - 1 ? 'split' : '', this.pips, 'i');
    this.info = this.el('pt-info', this.panel);
    this.hint = this.el('pt-hint');
    this.meter = this.el('pt-meter');
    this.over = this.el('pt-over', this.meter); this.fill = this.el('pt-fill', this.meter); this.zone = this.el('pt-zone', this.meter);
    this.needle = this.el('pt-needle', this.meter); this.meterLabel = this.el('pt-label', this.meter);
    this.call = this.el('pt-call'); this.big = this.el('', this.call, 'b'); this.sub = this.el('', this.call);
    this.arrow = this.el('pt-arrow');
    this.arrow.innerHTML = `<svg viewBox="0 0 28 28"><path d="M26 14 6 3l5 11-5 11z" fill="${color}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
    this.arrowText = this.el('', this.arrow, 'span');
  }
  private el(cls: string, p: HTMLElement = this.root, tag = 'div') { const e = document.createElement(tag); if (cls) e.className = cls; p.append(e); return e; }
  private text(e: HTMLElement, t: string, name?: string) {
    if (this.seen.get(e) === t) return;
    this.seen.set(e, t);
    if (name) e.replaceChildren(Object.assign(document.createElement('small'), { textContent: name }), t);
    else e.textContent = t;
  }

  versus(me: string, them: string) { this.names = [me, them]; this.clock.classList.add('vs'); this.pips.children[Math.floor(this.pips.children.length / 2) - 1]?.classList.add('split'); }
  match(mine: number, theirs: number, goal: string, best: string) {
    if (this.seen.get(this.score) !== String(mine) && mine) this.popS = 1;
    if (this.seen.get(this.clock) !== String(theirs) && theirs) this.popC = 1;
    this.text(this.score, String(mine), this.names?.[0]); this.text(this.clock, String(theirs), this.names?.[1]);
    this.text(this.goal, goal); this.text(this.best, best);
  }
  setScore(n: number) {
    if (n > this.lastScore) this.popS = 1;
    this.lastScore = n;
    this.text(this.score, String(n));
    this.score.style.color = MEDALS[medal(n, this.ladder).rank];
    this.text(this.goal, nextGoal(n, this.ladder, this.record));
    this.text(this.best, this.record ? `Your best: ${this.record}` : `Gold: ${this.ladder.gold}`);
  }
  setClock(t: string, warn = false) {
    if (warn && this.seen.get(this.clock) !== t) this.popC = 0.7;
    this.text(this.clock, t); this.clock.classList.toggle('warn', warn);
  }
  pip(i: number, state: keyof typeof PIPS) { const e = this.pips.children[i] as HTMLElement | undefined; if (e) e.style.background = PIPS[state]; }
  setInfo(t: string) { this.text(this.info, t); }
  key(k: string) { if (live(this.input)) return gameWord(k) ?? k; k = classicName(k); const pair = KEYS[k]?.[this.input.usingPad ? 1 : 0]; return pair ? pair.map((c) => (this.input.usingPad ? c : keyLabel(c))).join('/').replace('LS', 'left stick') : k; }
  setHint(...pairs: [string, string][]) {
    this.pairs = pairs;
    const pad = this.input.usingPad, sig = `${pad}${stamp(this.input)}|${pairs.map(([k, a]) => `${k}=${a}`).join('|')}`;
    if (this.seen.get(this.hint) === sig) return;
    this.seen.set(this.hint, sig);
    if (!pairs.length) return;
    if (!this.hint.childElementCount) this.hintK = 0;
    this.hint.replaceChildren(...pairs.map(([k, a]) => {
      const s = document.createElement('span');
      const own = live(this.input) ? gameCaps(this.input, k) : null;
      for (const c of own ?? KEYS[classicName(k)]?.[pad ? 1 : 0] ?? [k]) {
        if (c === OR) { s.append('/'); continue; }
        const b = this.el(pad ? 'gc-pad' : '', s, 'kbd');
        b.textContent = pad || own ? c : keyLabel(c); if (pad) b.dataset.b = c;
      }
      s.append(a);
      return s;
    }));
  }
  gauge(on: boolean, v = 0, lo = 0, hi = 0, label = '', x = 0.76, y = 0.56, danger = false, tint = '') {
    this.meterOn = on;
    if (!on) return;
    const inside = v >= lo && v <= hi, layout = `${lo.toFixed(3)}|${hi}|${x}|${y}|${danger}`;
    if (this.seen.get(this.meter) !== layout) {
      this.seen.set(this.meter, layout);
      this.meter.style.left = `${clamp(x, 0.2, 0.84) * 100}%`; this.meter.style.top = `${clamp(y, 0.42, 0.66) * 100}%`;
      this.zone.style.bottom = `${lo * 100}%`; this.zone.style.height = `${(hi - lo) * 100}%`;
      this.over.style.bottom = `${hi * 100}%`; this.over.hidden = !danger;
    }
    this.meter.classList.toggle('in', inside); this.meter.classList.toggle('hot', v > hi && danger);
    this.fill.style.transform = `scaleY(${clamp(v, 0, 1)})`;
    this.needle.style.bottom = `${clamp(v, 0, 1) * 100}%`;
    this.meterLabel.style.color = tint;
    this.text(this.meterLabel, label);
  }
  aside(on: boolean | 'small') { if (on !== this.side) { this.side = on; this.call.classList.toggle('side', on === true); this.call.classList.toggle('small', on === 'small'); } }
  shout(t: string, sub = '', color = '#fff', len = 1.4) {
    this.big.textContent = t; this.call.style.color = color; this.lines.write(this.sub, sub);
    this.callT = this.callLen = len;
  }
  get shouting() { return this.callT > 0.2 && !!this.big.textContent; }
  flash(kind: 'good' | 'bad' | 'gold', k = 1) { this.edge.className = `pt-edge ${kind}`; this.flashK = k; }
  deny() { this.nudge = 1; }
  point(on: boolean, x = 0, y = 0, ang = 0, label = '') {
    this.arrowOn = on;
    if (!on) return;
    this.arrow.style.transform = `translate(${x}px,${y}px)`;
    (this.arrow.firstChild as SVGElement).style.transform = `rotate(${ang}rad)`;
    this.text(this.arrowText, label);
  }
  tick(dt: number) {
    this.k = clamp(this.k + (this.shown ? 4 : -3.5) * dt, 0, 1);
    this.root.style.opacity = String(ease(this.k));
    this.root.style.visibility = this.k > 0 && !this.input.blocked ? '' : 'hidden';
    if (this.k <= 0) return;
    if (this.k < 1) this.panel.style.transform = `translateY(${(1 - ease(this.k)) * -1.5}em)`; else if (this.panel.style.transform) this.panel.style.transform = '';
    this.lines.tick();
    this.setHint(...this.pairs);
    const low = `${this.panel.offsetTop + this.panel.parentElement!.offsetTop + this.panel.offsetHeight + 8}px`;
    if (this.seen.get(this) !== low) { this.seen.set(this, low); this.root.style.setProperty('--pt-low', low); }
    this.meterK = this.fade(this.meter, this.meterK, this.meterOn, dt);
    this.arrowK = this.fade(this.arrow, this.arrowK, this.arrowOn, dt);
    this.hintK = this.fade(this.hint, this.hintK, this.pairs.length > 0, dt);
    this.popS = this.pop(this.score, this.popS, dt); this.popC = this.pop(this.clock, this.popC, dt);
    if (this.nudge > 0) { this.nudge = Math.max(0, this.nudge - dt * 3); this.hint.style.transform = this.nudge ? `translateX(${Math.sin(this.nudge * 18) * this.nudge * 0.6}em)` : ''; }
    if (this.flashK > 0) { this.flashK = Math.max(0, this.flashK - dt * 2.2); this.edge.style.opacity = String(Math.sin(Math.min(1, (1 - this.flashK) * 6) * 1.57) * this.flashK); }
    this.callT = Math.max(0, this.callT - dt);
    const t = this.callLen - this.callT, inn = ease(clamp(t / 0.16, 0, 1));
    this.call.style.opacity = String(Math.min(inn * 1.5, clamp(this.callT / 0.35, 0, 1)));
    if (this.callT > 0) this.call.style.transform = `scale(${1.25 - inn * 0.25}) translateY(${-t * 0.4}em)`;
  }
  private fade(e: HTMLElement, k: number, on: boolean, dt: number) {
    const n = clamp(k + (on ? 6 : -5) * dt, 0, 1);
    if (n !== k || !e.style.opacity) e.style.opacity = String(ease(n));
    return n;
  }
  private pop(e: HTMLElement, k: number, dt: number) {
    if (k <= 0) return 0;
    k = Math.max(0, k - dt * 4);
    e.style.transform = k ? `scale(${1 + k * 0.3})` : '';
    return k;
  }
  set visible(v: boolean) { this.shown = v; }
  remove() { this.root.remove(); }
}

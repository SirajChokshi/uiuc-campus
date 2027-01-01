import { drawn } from '../keys-story/words.ts';
import { MARK, type Hit } from './sessionplan.ts';

const CSS = `
.sv { position: absolute; left: 50%; top: 7%; translate: -50% 0; width: min(26em, 80vw); padding: .7em 1.1em .9em; pointer-events: none; color: var(--fg, #f4f6f9); background: var(--bg, rgba(11,15,23,.82)); border-top: .2em solid #f0560e; border-radius: .25em; font: 600 var(--hud-size, 13px)/1.3 var(--sans, system-ui); text-align: center; }
.sv b { display: block; font: 700 1.35em/1.2 var(--display, system-ui); letter-spacing: .08em; text-transform: uppercase; }
.sv span { display: block; min-height: 1.3em; margin: .15em 0 .5em; color: var(--muted, #a3adbb); }
.sv-bar { position: relative; height: .9em; background: rgba(255,255,255,.14); border-radius: .2em; }
.sv-bar i { position: absolute; top: 0; bottom: 0; }
.sv-zone { background: rgba(82,211,145,.4); border-left: 2px solid #6dffae; border-right: 2px solid #6dffae; }
.sv-fill { left: 0; background: #f0560e; border-radius: .2em; }
.sv-needle { width: .3em; margin: -.25em 0 -.25em -.15em; background: #fff; box-shadow: 0 0 .4em #000; }
.sv-pips { display: flex; gap: 3px; margin-top: .6em; }
.sv-pips:empty { display: none; }
.sv-pips u { flex: 1; height: .35em; background: rgba(255,255,255,.16); }
`;
const TINT: Record<Hit, string> = { great: '#52d391', good: '#ffcc33', miss: '#ef5a62' };
let styled = false;

export class SessionPanel {
  private root: HTMLElement; private note: HTMLElement; private fill: HTMLElement; private pips: HTMLElement;

  constructor(parent: HTMLElement, title: string, beat = 0, reps = 0) {
    if (!styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); }
    const el = (tag: string, cls = '', to?: HTMLElement) => { const e = document.createElement(tag); e.className = cls; to?.append(e); return e; };
    this.root = el('div', 'sv');
    el('b', '', this.root).textContent = title;
    this.note = el('span', '', this.root);
    const bar = el('div', 'sv-bar', this.root);
    if (beat) {
      const z = el('i', 'sv-zone', bar), half = Math.min(0.3, 0.3 / beat);
      z.style.left = `${(MARK - half) * 100}%`; z.style.width = `${half * 200}%`;
    }
    this.fill = el('i', beat ? 'sv-needle' : 'sv-fill', bar);
    this.fill.dataset.mode = beat ? 'left' : 'width';
    this.pips = el('div', 'sv-pips', this.root);
    for (let i = 0; i < reps; i++) el('u', '', this.pips);
    (parent.querySelector('.gc-hud .gc-pins') ?? parent.querySelector('.gc-hud') ?? parent).append(this.root);
  }
  show(k: number, note?: string, hits?: readonly Hit[]) {
    this.fill.style.setProperty(this.fill.dataset.mode!, `${(Math.max(0, Math.min(1, k)) * 100).toFixed(1)}%`);
    if (note !== undefined) note = drawn(note);
    if (note !== undefined && this.note.textContent !== note) this.note.textContent = note;
    hits?.forEach((h, i) => { (this.pips.children[i] as HTMLElement).style.background = TINT[h]; });
  }
  remove() { this.root.remove(); }
}

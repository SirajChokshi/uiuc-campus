import { h, icon, set, text } from '../dom.ts';
import type { Motion, Moves } from './motion.ts';
import type { Gauge, Words } from './trip.ts';

const bar = (f: number) => `translateX(${((f - 1) * 100).toFixed(1)}%)`;

export function spinner(m: Motion, g: Moves) {
  const ring = h('i'), el = h('span', 'gct-spin', ring);
  if (m.calm) g.loop(ring, [{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], 2.4, 0, 'ease-in-out');
  else g.loop(ring, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], 0.9);
  return el;
}

export class Meter {
  readonly el: HTMLElement;
  private label = text('span', 'gct-label', '');
  private pct = text('span', 'gct-pct', '');
  private fill = h('div', 'gct-fill');
  private words: string | Words;
  private g: Moves;
  private shown = 0;
  private known = false;
  private over = false;

  constructor(m: Motion, g: Moves, words: string | Words, cls = '') {
    this.g = g; this.words = words;
    set(this.label, typeof words === 'string' ? words : words[0]);
    const sweep = h('div', 'gct-sweep');
    if (!m.calm) g.loop(sweep, [{ transform: 'translateX(-100%)' }, { transform: 'translateX(340%)' }], 1.5, 0, 'cubic-bezier(0.45, 0, 0.55, 1)');
    this.el = h('div', `gct-meter ${cls}`, h('div', 'gct-row', spinner(m, g), h('span', 'gct-tick', icon('check')), this.label, this.pct), h('div', 'gct-track', this.fill, sweep));
  }

  update(q: Gauge, dt: number) {
    if (this.over || !q.known) return;
    if (!this.known) { this.known = true; this.el.classList.add('known'); }
    if (typeof this.words !== 'string') set(this.label, this.words[q.stage]);
    this.shown += (q.value - this.shown) * Math.min(1, dt * 8);
    if (q.value - this.shown < 0.002) this.shown = q.value;
    this.fill.style.transform = bar(Math.max(0.02, this.shown));
    set(this.pct, `${Math.round(this.shown * 100)}%`);
  }

  aside(e: HTMLElement) { this.pct.before(e); }

  done(label: string) {
    this.over = true;
    this.el.classList.add('known', 'over');
    set(this.label, label); set(this.pct, '');
    this.g.play(this.fill, [{ transform: bar(this.known ? this.shown : 0.3) }, { transform: bar(1) }], 0.35, 0, 'ease-out');
  }
}

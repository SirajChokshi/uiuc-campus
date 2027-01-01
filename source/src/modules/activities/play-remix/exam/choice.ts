import { BAD, GOOD, type Panel } from '../../packs/roadtrips/ui.ts';

const CSS = `
.ex-pick{pointer-events:none;font-variant-numeric:tabular-nums;margin-top:.4em;padding:.4em .8em .45em;background:rgba(11,15,23,.88);border-left:.25em solid #ffc23d;border-radius:.15em .25em .25em .15em;display:none}
.gc-open .ex-pick{visibility:hidden}
.ex-pick.on{display:block}
.ex-head{display:flex;justify-content:space-between;gap:1em;font:700 1.15em/1.1 var(--display);text-transform:uppercase;letter-spacing:.03em;color:#ffc23d;margin-bottom:.25em}
.ex-head span:last-child{color:#fff;white-space:nowrap}
.ex-sides{display:grid;gap:.25em}
.ex-sides>div{padding:.15em .5em;background:rgba(255,255,255,.07);border-left:.2em solid #ffc23d}
.ex-sides>div+div{border-left-color:#9fd0ff}
.ex-sides b{display:block;font-size:1.05em;color:#fff}
.ex-sides p{margin:0;font-size:.92em;color:#cfd6e0}
.ex-sides .up{color:${GOOD}}.ex-sides .down{color:${BAD}}
`;

export interface Side { act: string; gains: string[]; costs: string[] }

const el = (tag: string, to: HTMLElement, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; to.append(e); return e; };

export class Choice {
  private box: HTMLElement; private head: HTMLElement; private far: HTMLElement; private sides: HTMLElement;
  private ui: Panel; private key: unknown = null;
  constructor(ui: Panel) {
    this.ui = ui;
    this.box = el('div', ui.box.parentElement!, 'ex-pick');
    ui.box.after(this.box);
    el('style', this.box, '', CSS);
    const h = el('div', this.box, 'ex-head');
    this.head = el('span', h); this.far = el('span', h);
    this.sides = el('div', this.box, 'ex-sides');
  }
  show(key: unknown, title: string, status: string, sides: () => Side[]) {
    if (key !== this.key) {
      this.key = key; this.head.textContent = title; this.sides.replaceChildren();
      for (const s of sides()) {
        const d = el('div', this.sides); el('b', d, '', this.ui.keys(s.act));
        const p = el('p', d);
        [...s.gains.map((t) => ['up', t]), ...s.costs.map((t) => ['down', t])].forEach(([c, t], i) => { if (i) p.append(' · '); el('span', p, c, t); });
        if (!p.childNodes.length) p.textContent = 'Clean sheet';
      }
      this.box.classList.add('on');
    }
    if (this.far.textContent !== status) this.far.textContent = status;
  }
  remove() { this.box.remove(); }
  hide() { if (this.key) { this.key = null; this.box.classList.remove('on'); } }
}

import { keyLabel, keyWords } from '../../../core/keymap.ts';
import { inUnits } from '../../hud/move-guide/units.ts';
import { Yielding } from '../controls/clearance.ts';
import { dress, merged, SUMMARY_CSS } from '../nhome/summary.ts';

const CSS = `
.gm-own{position:absolute;inset:0;pointer-events:none;color:#f4f6f9;font:500 clamp(11px,1.3vmin + 4.5px,28px)/1.35 system-ui,sans-serif;--display:system-ui,sans-serif;--bg:rgba(11,15,23,.82);--gold:#f7bb45;--muted:#a3adbb}
.gm-own *{box-sizing:border-box}.gm-own kbd{display:inline-grid;place-items:center;min-width:1.65em;height:1.65em;padding:0 .4em;border-radius:.25em;background:#f4f6f9;color:#11151c;font:700 .86em system-ui}
.gm-own .gm-l{position:absolute;left:2em;top:2em;width:min(23em,40vw)}
.gm{--c:var(--gold);margin-top:.5em;padding:.7em 1em .75em;border-left:.25em solid var(--c);border-radius:.15em .25em .25em .15em;background:linear-gradient(90deg,rgba(11,15,23,.92),rgba(11,15,23,.8))}
.gc-tl:has(> .gc-obj[hidden]) .gm{margin-top:0}
.gc-tl .gm:not(.off) ~ .gm,.gc-tl > .gc-effects:not(:empty) ~ .gm{margin-top:.5em}
.gm.off,.gm[hidden]{display:none}
.gm{animation:gm-in .3s ease-out}
@keyframes gm-in{from{opacity:0;transform:translateX(-.8em)}}
.gc-open .gm{visibility:hidden}
.gm.aside:not(.off){opacity:0}
.gm-eye{display:flex;justify-content:space-between;gap:1em;color:color-mix(in srgb,var(--c) 78%,#fff);font:700 1.02em/1.2 var(--display);letter-spacing:.1em;text-transform:uppercase}
.gm-eye span:last-child:not(:first-child){color:#d3d9e2;letter-spacing:.04em}
.gm-title{margin-top:.25em;font:700 1.55em/1.1 var(--display);letter-spacing:.01em;overflow-wrap:anywhere}
.gm-text{margin-top:.3em;color:#dfe4eb;line-height:1.35}
.gm-meta{display:flex;flex-wrap:wrap;gap:.2em 1em;margin-top:.4em;color:#d3d9e2;font:600 1.15em/1.15 var(--display);letter-spacing:.02em}
.gm-meta .pay{color:#86eba9}
.gm-acts{display:flex;flex-wrap:wrap;align-items:center;gap:.4em 1.1em;margin-top:.65em;font-weight:600}
.gm-acts span{display:inline-flex;align-items:center;gap:.5em}
.gm-acts .dim{color:#b9c2ce;font-weight:500}
.gm-bar{position:relative;height:.38em;margin-top:.5em;background:rgba(255,255,255,.14);border-radius:1px;overflow:hidden}
.gm-bar i{position:absolute;inset:0;transform-origin:0 50%;background:var(--b,var(--c))}
.gm-fuse{height:.16em;margin-top:.7em;opacity:.7}
.gm-row{display:flex;align-items:center;gap:.9em}
.gm-medal{flex:none;width:3.3em;height:3.3em;filter:drop-shadow(0 .2em .5em rgba(0,0,0,.4))}
.gm-list{margin-top:.55em;display:grid;gap:.2em;color:#dfe4eb}
.gm-list div{display:flex;justify-content:space-between;gap:1em}
.gm-list b{font:700 1.12em/1.2 var(--display);white-space:nowrap;color:#fff}
.gm-rank{margin-top:.75em;padding-top:.65em;border-top:1px solid rgba(255,255,255,.12)}
.gm-rank-top{display:flex;align-items:baseline;gap:.55em;font-weight:600}
.gm-rank-top em{font:italic 800 1.5em/1 var(--display);color:var(--gold)}
.gm-rank-top b{margin-left:auto;font:700 1.25em/1 var(--display);color:var(--gold);white-space:nowrap}
.gm-rank small{display:block;margin-top:.4em;font-size:.92em;color:#c3cbd6}
.gm.up .gm-rank-top em{font-size:1.9em}
.gm-foot{display:flex;align-items:center;gap:.6em;margin-top:.7em;color:#c3cbd6;font-size:.92em;white-space:nowrap}
.gm-foot .gm-bar{flex:1;margin:0;height:.28em;--b:var(--gold)}
.gm-meter{display:grid;grid-template-columns:auto 1fr;gap:.35em .8em;align-items:center;margin-top:.45em;font-weight:600;color:#dfe4eb}
.gm-meter .gm-bar{margin:0;height:.5em}
.gm-eye span.gm-stars:last-child{color:var(--gold);font-family:system-ui,sans-serif;letter-spacing:.08em!important;font-size:1.15em}
.gm-note{margin-top:.45em;color:#ffd38a;font-weight:600}
.gm-note:empty,.gm-acts:empty,.gm-text:empty{display:none}
.gm-bar i{transition:transform .15s linear}.gm-fuse i{transition:none}
.gm.hit{animation:gm-hit .35s}
.gm-pop{align-self:center;padding:.45em 1.2em .5em;border-left:0;border-radius:.3em;text-align:center;background:rgba(11,15,23,.8)}
.gm-pop .gm-stars{font:700 1.6em/1 var(--display);color:var(--gold);letter-spacing:.1em!important}
.gm-pop div:last-child{margin-top:.25em;font:600 1.2em/1.2 var(--display)}
.gm-pop b{color:#86eba9}
${SUMMARY_CSS}@keyframes gm-hit{25%{transform:translateX(-.4em)}60%{transform:translateX(.3em)}}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  e.append(...kids);
  return e;
}
const div = (cls: string, ...kids: (Node | string)[]) => el('div', cls, '', ...kids);
const put = (e: HTMLElement, t: string) => { t = inUnits(t); if (e.textContent !== t) e.textContent = t; };

function bar(cls = '') {
  const i = el('i'), e = div(`gm-bar ${cls}`, i);
  let was = -1, col = '';
  return { e, set(v: number, c = '') {
    const k = Math.round(Math.min(1, Math.max(0, v)) * 200) / 200;
    if (k !== was) { was = k; i.style.transform = `scaleX(${k})`; }
    if (c !== col) { col = c; e.style.setProperty('--b', c || 'var(--c)'); }
  } };
}
type Bar = ReturnType<typeof bar>;

function medalIcon(color: string) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 48 48'); s.setAttribute('class', 'gm-medal');
  s.innerHTML = `<path d="M13 2h9l6 16h-9z" fill="#e84a27"/><path d="M35 2h-9l-6 16h9z" fill="#2f5fb3"/>`
    + `<circle cx="24" cy="30" r="16" fill="${color}"/><circle cx="24" cy="30" r="12" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.6"/>`
    + `<path d="M24 21.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9-4.3-4.1 5.9-.8z" fill="rgba(255,255,255,.85)"/>`;
  return s;
}

export interface Hint { key: string; text: string; dim?: boolean }
export interface RankView { level: number; title: string; fill: number }
export interface OfferView { eyebrow: string; aside?: string; title: string; text: string; color: string; pay?: string; meta?: string[]; hints: Hint[]; rank?: RankView }
export interface ResultView { eyebrow: string; title: string; color: string; medal?: string; rows: [string, string][]; gain: string; before: number; rank: RankView; note: string; up: boolean; hints?: Hint[]; summary?: string; earned?: string }
export interface MeterView { eyebrow: string; stars: string; color: string; gauges: { name: string; value: number }[]; tip: string; note: string }

const tone = (v: number) => (v > 0.6 ? '#5fc98a' : v > 0.3 ? '#f7bb45' : '#ef5a62');

class Slot {
  e: HTMLElement;
  private on = false;
  constructor(cls: string, to: HTMLElement, first = false) {
    this.e = div(`gm off gm-${cls}`);
    if (first) to.prepend(this.e); else to.append(this.e);
  }
  show(on: boolean) { if (on !== this.on) { this.on = on; this.e.classList.toggle('off', !on); } }
}

export class Cards {
  private offerS: Slot; private resultS: Slot; private meterS: Slot; private popS: Slot;
  private offerKey = ''; private fuse?: Bar; private metaEl?: HTMLElement;
  private meterKey = ''; private gauges: Bar[] = []; private mStars?: HTMLElement; private mEye?: HTMLElement; private mTip?: HTMLElement; private mNote?: HTMLElement;
  private resultBar?: Bar; private result?: ResultView;
  pad = false;
  readonly space: Yielding;

  constructor(ui: HTMLElement) {
    ui.append(el('style', '', CSS));
    let left = ui.querySelector<HTMLElement>('.gc-hud .gc-tl'), low = ui.querySelector<HTMLElement>('.gc-hud .gc-bc');
    if (!left || !low) {
      const own = div('gm-own'); ui.prepend(own);
      left = div('gm-l'); low = div('');
      low.style.cssText = 'position:absolute;left:50%;bottom:8em;translate:-50% 0';
      own.append(left, low);
    }
    this.meterS = new Slot('live', left);
    this.resultS = new Slot('result', left);
    this.offerS = new Slot('offer', left);
    this.popS = new Slot('pop', low, true);
    this.space = new Yielding(left);
  }

  private hints(list: Hint[]) {
    return div('gm-acts', ...list.map((h) => {
      const k = el('kbd', this.pad ? 'gc-pad' : '', this.pad ? h.key : keyLabel(h.key));
      if (this.pad) k.dataset.b = h.key;
      return el('span', h.dim ? 'dim' : '', '', k, h.text);
    }));
  }

  offer(v: OfferView | null, left?: number) {
    const fresh = !!v && this.offerS.e.classList.contains('off');
    this.offerS.show(!!v);
    if (fresh) this.space.tick(0, true);
    if (!v) return;
    const key = JSON.stringify([v.eyebrow, v.aside, v.title, v.text, v.color, v.pay, v.hints, v.rank, left !== undefined, this.pad]);
    const meta = (m: HTMLElement) => m.replaceChildren(...(v.pay ? [el('span', 'pay', v.pay)] : []), ...(v.meta ?? []).map((t) => el('span', '', t)));
    if (key !== this.offerKey) {
      this.offerKey = key;
      const e = this.offerS.e;
      e.style.setProperty('--c', v.color);
      this.metaEl = div('gm-meta'); meta(this.metaEl); this.metaEl.dataset.m = v.meta?.join() ?? '';
      this.fuse = left !== undefined ? bar('gm-fuse') : undefined;
      const kids: Node[] = [div('gm-eye', el('span', '', v.eyebrow), ...(v.aside ? [el('span', '', v.aside)] : [])), el('div', 'gm-title', v.title), el('div', 'gm-text', v.text)];
      if (v.pay || v.meta?.length) kids.push(this.metaEl);
      kids.push(this.hints(v.hints));
      if (v.rank) { const b = bar(); b.set(v.rank.fill); kids.push(div('gm-foot', `Lv ${v.rank.level} · ${v.rank.title}`, b.e)); }
      if (this.fuse) kids.push(this.fuse.e);
      e.replaceChildren(...kids);
      this.space.tick(0, true);
    } else if (this.metaEl && this.metaEl.dataset.m !== v.meta?.join()) { this.metaEl.dataset.m = v.meta?.join() ?? ''; meta(this.metaEl); }
    if (left !== undefined) this.fuse?.set(left);
  }

  reveal(v: ResultView) {
    this.result = v = merged(v);
    const e = this.resultS.e;
    e.style.setProperty('--c', v.color);
    e.classList.toggle('up', v.up);
    const head = div('', div('gm-eye', el('span', '', v.eyebrow)), el('div', 'gm-title', v.title));
    this.resultBar = bar();
    this.resultBar.set(v.up ? 0 : v.before, '#f7bb45');
    e.replaceChildren(div('gm-row', ...(v.medal ? [medalIcon(v.medal)] : []), head),
      ...(v.rows.length ? [div('gm-list', ...v.rows.map(([a, b]) => div('', el('span', '', a), el('b', '', b))))] : []),
      div('gm-rank', div('gm-rank-top', el('em', '', v.up ? `Level ${v.rank.level}!` : `Lv ${v.rank.level}`), el('span', '', v.rank.title), el('b', '', v.gain)), this.resultBar.e, el('small', '', v.note)), ...(v.hints?.length ? [this.hints(v.hints)] : []));
    dress(e, v);
    this.resultS.show(true);
    this.space.tick(0, true);
  }
  age(t: number) {
    if (!this.result || !this.resultBar) return;
    const from = this.result.up ? 0 : this.result.before, k = Math.min(1, Math.max(0, (t - 0.08) * 4));
    this.resultBar.set(from + (this.result.rank.fill - from) * (1 - (1 - k) ** 3), '#f7bb45');
    if (t >= 1) { this.result = undefined; this.resultS.show(false); }
  }

  meter(v: MeterView | null) {
    this.meterS.show(!!v);
    if (!v) return;
    const key = v.color + v.gauges.map((g) => g.name).join('|');
    if (key !== this.meterKey) {
      this.meterKey = key;
      const e = this.meterS.e;
      e.style.setProperty('--c', v.color);
      this.gauges = v.gauges.map(() => bar());
      this.mEye = el('span'); this.mStars = el('span', 'gm-stars'); this.mTip = el('span', 'pay'); this.mNote = el('div', 'gm-note');
      e.replaceChildren(div('gm-eye', this.mEye, this.mStars), div('gm-meter', ...v.gauges.flatMap((g, i) => [el('span', '', g.name), this.gauges[i].e])), div('gm-meta', this.mTip), this.mNote);
    }
    put(this.mEye!, v.eyebrow); put(this.mStars!, v.stars); put(this.mTip!, v.tip); put(this.mNote!, this.pad ? v.note : keyWords(v.note));
    v.gauges.forEach((g, i) => this.gauges[i].set(g.value, tone(g.value)));
  }
  jolt() { const c = this.meterS.e.classList; c.remove('hit'); void this.meterS.e.offsetWidth; c.add('hit'); }

  pop(stars: string, parts: (string | { good: string })[] | null) {
    this.popS.show(!!parts);
    if (parts) this.popS.e.replaceChildren(el('div', 'gm-stars', stars), div('', ...parts.map((p) => (typeof p === 'string' ? p : el('b', '', p.good)))));
  }
}

import type { Ctx } from '../../../core/types.ts';
import { h, set, show } from '../dom.ts';
import { iconSprite } from './icons.ts';
import { areaOf, clock, pursuitOf, reading, type Reading } from './model.ts';
import { alarm, legend } from './paint.ts';

const CSS = `
.gc-pmap { --k: #9ccbff; --f: #6fb0ff; display: flex; flex-direction: column; color: #eef2f8; font-variant-numeric: tabular-nums; text-shadow: none; }
.gc-pmap[data-pace='fast'] { --k: #8ff0b8; --f: #52d391; }
.gc-pmap[data-pace='slow'] { --k: #ffc860; --f: #e8a23a; }
.gc-pmap[data-pace='held'] { --k: #ff9a8a; --f: #b9786e; }
.gc-pmap-row { display: flex; align-items: center; gap: 0.45em; min-width: 0; white-space: nowrap; }
.gc-pmap-head { font: italic 700 1.2em/1.1 var(--display); letter-spacing: 0.05em; text-transform: uppercase; color: var(--k); }
.gc-pmap-head b { font-weight: 800; color: #fff; text-transform: none; }
.gc-pmap-pace { margin-left: auto; min-width: 0; display: flex; align-items: center; gap: 0.3em; font-size: 0.9em; }
.gc-pmap-pace::before { content: '»'; font-style: normal; font-size: 1.25em; line-height: 0.8; }
.gc-pmap[data-pace='slow'] .gc-pmap-pace::before { content: '›'; }
.gc-pmap[data-pace='held'] .gc-pmap-pace::before { content: ''; width: 0.45em; height: 0.7em; border-inline: 0.16em solid currentColor; box-sizing: border-box; }
.gc-pmap-bar { position: relative; height: 0.4em; background: rgba(150, 165, 190, 0.28); overflow: hidden; }
.gc-pmap-bar i { position: absolute; inset: 0; transform-origin: 0 50%; background: var(--f); }
.gc-pmap[data-pace='fast'] .gc-pmap-cool i { background: repeating-linear-gradient(-60deg, #52d391 0 6px, #8ff0b8 6px 10px); }
.gc-pmap[data-pace='held'] .gc-pmap-cool i { background: repeating-linear-gradient(-45deg, #b9786e 0 4px, #7d504a 4px 8px); }
.gc-pmap-cover { color: #8ff0b8; font-weight: 600; }
.gc-pmap-wary { font-weight: 600; }
.gc-pmap-cover span, .gc-pmap-want { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gc-pmap svg { flex: none; width: 1.15em; height: 1.15em; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.gc-pmap-meter { flex: none; width: 3.2em; margin-left: auto; }
.gc-pmap-meter i { background: currentColor; }
.gc-pmap-want { color: #c9d2df; font-weight: 600; }

.gc-pmap.mini { gap: 0.3em; padding: 0.35em 0.6em 0.45em; background: rgba(8, 12, 20, 0.92); box-shadow: 0 0 0 1.5px rgba(5, 8, 14, 0.9); font-size: 0.95em; }
.gc-pmap.mini .gc-pmap-cover .gc-pmap-meter { display: none; }
.gc-pmap-pair { display: flex; gap: 0.7em; align-items: center; }
.gc-pmap-pair:not(:has(> :not([hidden]))) { display: none; }
.gc-pmap-pair > .gc-pmap-cover { flex: 1; }
.gc-pmap-pair > .gc-pmap-wary { flex: 1 0 auto; }
.gc-pmap-pair > .gc-pmap-cover:not([hidden]) + .gc-pmap-wary { flex: none; }
.gc-pmap-pair > .gc-pmap-cover:not([hidden]) + .gc-pmap-wary span { display: none; }

.gc .gc-stage > .gc-pmap.full { top: 0; left: 0; width: 248px; max-width: calc(100% - 60px); box-sizing: border-box; gap: 7px; padding: 10px 12px; pointer-events: none; font-size: 13px;
  background: rgba(11, 16, 27, 0.95); border: 1px solid rgba(170, 195, 235, 0.22); border-top: 3px solid #ff8a46; border-radius: 3px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); }
.gc-bigmap.gc-swappable .gc-stage > .gc-pmap.full { top: 50px; }
.gc-pmap-title { font: 700 17px/1 var(--display); letter-spacing: 0.08em; text-transform: uppercase; color: #ffb48a; }
.gc-pmap.full .gc-pmap-head { font-size: 17px; }
.gc-pmap.full .gc-pmap-cool { height: 8px; }
.gc-pmap-note { color: #c9d2df; }
.gc-pmap-key { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 6px; padding-top: 7px; border-top: 1px solid rgba(170, 195, 235, 0.16); font-size: 12px; color: #dfe6f0; }
.gc-pmap-key div { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
.gc-pmap-key canvas { width: 24px; height: 24px; margin: -3px -2px; flex: none; }
.gc-pmap-key u { flex: none; width: 16px; height: 0; margin: 0 2px; border-top: 3px dashed #becde1; }
@media (max-width: 820px), (max-aspect-ratio: 1/1) { .gc-pmap.mini .gc-pmap-head { font-size: 1.05em; letter-spacing: 0.02em; gap: 0.25em; } .gc-pmap.mini { padding-inline: 0.4em; } }
@media (max-height: 560px) and (min-width: 701px) { .gc-bigmap.picked .gc-pmap.full, .gc-pmap-key { display: none; } }
@media (max-width: 700px) { .gc .gc-stage > .gc-pmap.full { top: auto; bottom: 0; max-width: calc(100% - 56px); } .gc-bigmap.picked .gc-pmap.full, .gc-pmap-key { display: none; } }
`;

let styled = false;
const SVG = 'http://www.w3.org/2000/svg';
const EYE = 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', PUPIL = 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';
function eye(d: string) {
  const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', d); s.append(p);
  return s;
}
const fill = (e: HTMLElement, k: number) => { const t = `scaleX(${(Math.round(k * 200) / 200).toFixed(3)})`; if (e.style.transform !== t) e.style.transform = t; };

class Panel {
  readonly el: HTMLElement;
  private big: boolean;
  private title = h('div', 'gc-pmap-title');
  private secs = h('b');
  private pace = h('span', 'gc-pmap-pace');
  private head = h('div', 'gc-pmap-row gc-pmap-head', h('span', '', 'Cooldown '), this.secs, this.pace);
  private cool = h('i');
  private bar = h('div', 'gc-pmap-bar gc-pmap-cool', this.cool);
  private note = h('div', 'gc-pmap-note');
  private why = h('span');
  private hid = h('i');
  private cover = h('div', 'gc-pmap-row gc-pmap-cover', eye(`${EYE}M4 20L20 4`), this.why, h('div', 'gc-pmap-bar gc-pmap-meter', this.hid));
  private doubt = h('i');
  private wary = h('div', 'gc-pmap-row gc-pmap-wary', eye(EYE + PUPIL), h('span', '', 'Suspicion'), h('div', 'gc-pmap-bar gc-pmap-meter', this.doubt));
  private want = h('div', 'gc-pmap-want');
  private key = h('div', 'gc-pmap-key');
  private keySig = '';

  constructor(big: boolean) {
    if (!styled) { styled = true; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); }
    this.big = big;
    this.el = h('div', `gc-pmap ${big ? 'full' : 'mini'}`);
    if (big) this.el.append(this.title, this.head, this.bar, this.note, this.cover, this.wary, this.want, this.key);
    else this.el.append(this.head, this.bar, h('div', 'gc-pmap-pair', this.cover, this.wary));
    this.el.hidden = true;
  }

  hide() { show(this.el, false); }

  paint(ctx: Ctx) {
    const P = ctx.services.police, V = pursuitOf(P);
    if (!V || (!this.big && ctx.services.interiors?.inside)) { this.hide(); return; }
    const r: Reading = reading(P, V, ctx.time), c = r.cover;
    const kinds = this.big ? legend(P, V) : [];
    const on = r.searching || !!c.why || c.suspicion > 0 || (this.big && (!!c.wanted || kinds.length > 0));
    show(this.el, on);
    if (!on) return;
    if (this.el.dataset.pace !== r.pace) this.el.dataset.pace = r.pace;
    show(this.head, r.searching); show(this.bar, r.searching);
    if (r.searching) {
      set(this.secs, r.secs ? clock(r.secs) : '');
      set(this.pace, r.paceText); show(this.pace, !!r.paceText);
      fill(this.cool, r.fill);
    }
    show(this.cover, !!c.why);
    set(this.why, c.why);
    fill(this.hid, c.hidden || (c.roofed ? 0.6 : 0));
    show(this.wary, c.suspicion > 0);
    if (c.suspicion) {
      fill(this.doubt, c.suspicion);
      const col = alarm(Math.round(c.suspicion * 10) / 10);
      if (this.wary.dataset.c !== col) { this.wary.dataset.c = col; this.wary.style.color = col; }
    }
    if (!this.big) return;
    set(this.title, r.searching ? 'Police search' : 'Police pursuit');
    const help = P.status?.help ?? '';
    const note = !r.searching ? '' : r.pace === 'held' ? 'The search will not end yet' : help && help !== c.why ? help : c.why || r.pace !== 'plain' ? '' : 'Leave the search area or hide to speed this up';
    set(this.note, note); show(this.note, !!note);
    set(this.want, c.wanted ? `Police want: ${c.wanted}` : ''); show(this.want, !!c.wanted);
    const swept = (areaOf(P, V)?.swept?.length ?? 0) >= 4, sig = kinds.map((q) => q[0]).join() + swept;
    if (sig !== this.keySig) {
      this.keySig = sig;
      const rows: HTMLElement[] = kinds.map(([k, name]) => {
        const s = iconSprite(k, 8, 3), cv = h('canvas');
        cv.width = s.width; cv.height = s.height; cv.getContext('2d')!.drawImage(s, 0, 0);
        return h('div', '', cv, name);
      });
      if (swept) rows.push(h('div', '', h('u'), 'Searched'));
      this.key.replaceChildren(...rows);
    }
    show(this.key, kinds.length > 1 || swept);
  }
}

const panels = new WeakMap<object, Panel>();

export function miniPanel(ctx: Ctx, root: HTMLElement) {
  let p = panels.get(root);
  if (!p) {
    if (!pursuitOf(ctx.services.police)) return;
    const box = root.querySelector('.gc-mapbox');
    if (!box) return;
    panels.set(root, (p = new Panel(false)));
    box.before(p.el);
  }
  p.paint(ctx);
}

export function fullPanel(ctx: Ctx, canvas: HTMLCanvasElement | undefined) {
  const root = canvas?.parentElement;
  if (!root) return;
  let p = panels.get(root);
  if (!p) {
    if (!pursuitOf(ctx.services.police)) return;
    const stage = root.querySelector('.gc-stage');
    if (!stage) return;
    panels.set(root, (p = new Panel(true)));
    stage.prepend(p.el);
  }
  p.paint(ctx);
}

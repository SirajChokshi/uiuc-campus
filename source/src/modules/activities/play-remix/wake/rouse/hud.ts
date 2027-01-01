import type { Stage } from '../../../packs/story/stage.ts';

const FONT = 'font-family:var(--display,"GC Display","Arial Narrow",sans-serif);font-size:var(--hud-size,clamp(11px,1.3vmin + 4.5px,24px));color:#fff;text-shadow:0 1px 3px #000c;pointer-events:none;';

function box(parent: HTMLElement, css: string, text = '') {
  const e = document.createElement('div');
  e.style.cssText = css; e.textContent = text; parent.append(e);
  return e;
}
function root(st: Stage, css: string) {
  const ui = st.ctx.ui;
  if (!ui || typeof document === 'undefined') return null;
  const e = document.createElement('div');
  e.className = 'wake-rouse'; e.style.cssText = `position:absolute;${FONT}${css}`;
  ui.prepend(e);
  st.s.cleanupStep(() => e.remove());
  return e;
}

export interface Card { title: string; place: string; perk: string; color: string }

export class Choices {
  private el: HTMLElement | null;
  private rows: { row: HTMLElement; arrow: HTMLElement; far: HTMLElement; was: string }[] = [];
  constructor(st: Stage, cards: Card[]) {
    this.el = root(st, 'right:2.2%;top:34%;width:19em;display:flex;flex-direction:column;gap:.45em;');
    if (!this.el) return;
    box(this.el, 'font-weight:800;font-style:italic;text-transform:uppercase;font-size:1.15em;letter-spacing:.04em', 'Step into a ring');
    for (const c of cards) {
      const row = box(this.el, `display:flex;gap:.6em;align-items:center;padding:.45em .7em;background:#10131ccc;border-left:.3em solid ${c.color};border-radius:.2em;transition:transform .15s`);
      const arrow = box(row, `font-size:1.7em;width:1.1em;text-align:center;color:${c.color}`, '↑');
      const mid = box(row, 'flex:1;min-width:0');
      const top = box(mid, 'display:flex;justify-content:space-between;gap:.5em;font-weight:800;font-size:1.15em');
      box(top, `color:${c.color}`, c.title);
      const far = box(top, 'font-weight:600;opacity:.8;white-space:nowrap');
      box(mid, 'font-weight:600;opacity:.9', c.place);
      box(mid, 'font-size:.95em;color:#ffe9a8', `★ ${c.perk}`);
      this.rows.push({ row, arrow, far, was: '' });
    }
  }
  set(i: number, turn: number, metres: number, lit: boolean) {
    const r = this.rows[i];
    if (!r) return;
    const deg = Math.round((turn * 180) / Math.PI / 5) * 5, ft = Math.round((metres * 3.28) / 10) * 10, now = `${deg}|${ft}|${lit}`;
    if (now === r.was) return;
    r.was = now;
    r.arrow.style.transform = `rotate(${deg}deg)`;
    r.far.textContent = `${ft} ft`;
    r.row.style.transform = lit ? 'translateX(-.5em)' : '';
    r.row.style.background = lit ? '#2a2f40ee' : '#10131ccc';
  }
  remove() { this.el?.remove(); this.el = null; this.rows = []; }
}

export class BeatBar {
  private el: HTMLElement | null; private dot?: HTMLElement; private pips: HTMLElement[] = [];
  constructor(st: Stage, notes: number, band: number, color: string) {
    this.el = root(st, 'left:50%;top:64%;width:26em;transform:translateX(-50%);text-align:center');
    if (!this.el) return;
    const bar = box(this.el, 'position:relative;height:1.3em;background:#10131ccc;border-radius:.65em;overflow:hidden;box-shadow:0 0 0 2px #fff6');
    box(bar, `position:absolute;top:0;bottom:0;left:${(0.5 - band) * 100}%;width:${band * 200}%;background:${color}`);
    this.dot = box(bar, 'position:absolute;top:0;bottom:0;width:.6em;margin-left:-.3em;background:#fff;border-radius:.3em');
    const row = box(this.el, 'display:flex;justify-content:center;gap:.5em;margin-top:.5em');
    for (let i = 0; i < notes; i++) this.pips.push(box(row, 'width:.9em;height:.9em;border-radius:50%;background:#fff4;box-shadow:0 0 0 2px #0008'));
  }
  set(k: number) { if (this.dot) this.dot.style.left = `${(k * 100).toFixed(1)}%`; }
  mark(i: number, color: string) { const p = this.pips[i]; if (p) p.style.background = color; }
  remove() { this.el?.remove(); this.el = null; }
}

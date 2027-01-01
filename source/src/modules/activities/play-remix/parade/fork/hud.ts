import type { Ctx } from '../../../../../core/types.ts';
import { keyLabel } from '../../../../../core/keymap.ts';
import { BAD, GOOD } from '../../../packs/jobs/panel.ts';
import { GOLD } from '../api.ts';

const DISPLAY = 'var(--display,"GC Display","Arial Narrow",sans-serif)';
const SHADE = '0 1px 3px #000c';

function el(parent: HTMLElement, css: string, text = '') {
  const e = document.createElement('div');
  e.style.cssText = css; e.textContent = text; parent.append(e);
  return e;
}

function mount(ctx: Ctx, css: string) {
  const layer = ctx.ui?.querySelector<HTMLElement>('.jobs-layer') ?? ctx.ui;
  if (!layer || typeof document === 'undefined') return null;
  const e = el(layer, `position:absolute;left:50%;pointer-events:none;opacity:0;transition:opacity .25s,transform .25s;${css}`);
  e.className = 'parade-fork-hud';
  return e;
}

function drop(e: HTMLElement | null) {
  if (!e) return;
  e.className = ''; e.style.opacity = '0';
  setTimeout(() => e.remove(), 300);
}

export interface Card { arrow: string; way: string; title: string; where: string; color: string; facts: { text: string; good: boolean }[] }

export class Cards {
  private root: HTMLElement | null; private cells: HTMLElement[] = []; private far?: HTMLElement; private shown = '';
  constructor(ctx: Ctx, cards: Card[]) {
    this.root = mount(ctx, 'top:max(var(--pad,16px),1.2em);left:calc(50% + 5em);transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:.35em');
    if (!this.root) return;
    const row = el(this.root, 'display:flex;gap:.8em;align-items:stretch');
    for (const c of cards) {
      const cell = el(row, `width:min(21em,26vw);box-sizing:border-box;padding:.45em .8em .55em;background:rgba(11,15,23,.84);border-top:.3em solid ${c.color};border-radius:.3em;transition:transform .2s,box-shadow .2s;text-shadow:${SHADE}`);
      const head = el(cell, `display:flex;align-items:center;gap:.4em;color:${c.color};font:700 1.05em/1 ${DISPLAY};letter-spacing:.12em;text-transform:uppercase`);
      el(head, 'font:800 1.3em/1 system-ui,sans-serif;letter-spacing:0', c.arrow);
      el(head, '', c.way);
      el(cell, `margin-top:.15em;font:italic 800 1.6em/1.05 ${DISPLAY};text-transform:uppercase;color:#fff`, c.title);
      el(cell, 'margin-top:.15em;color:#cfd6e0;font-weight:500;font-size:.95em', c.where);
      const list = el(cell, 'display:flex;flex-wrap:wrap;gap:.25em;margin-top:.4em');
      for (const f of c.facts) el(list, `padding:.08em .45em;border-radius:.25em;font-size:.88em;background:${f.good ? 'rgba(95,201,138,.2)' : 'rgba(239,90,98,.22)'};color:${f.good ? '#b9f0cf' : '#ffc2c5'}`, f.text);
      this.cells.push(cell);
    }
    this.far = el(this.root, `padding:.25em .7em;border-radius:.25em;background:rgba(11,15,23,.7);font:700 1.1em/1 ${DISPLAY};letter-spacing:.1em;text-transform:uppercase;text-shadow:0 1px 4px #000,0 0 10px #000a`);
    this.colors = cards.map((c) => c.color);
  }
  private colors: string[] = [];
  get up() { return !!this.root; }
  show(text: string, lean: number) {
    if (!this.root) return;
    const key = `${text}|${lean}`;
    if (key === this.shown) return;
    this.shown = key; this.root.style.opacity = '1'; this.far!.textContent = text;
    this.cells.forEach((c, i) => {
      c.style.transform = i === lean ? 'scale(1.06)' : '';
      c.style.boxShadow = i === lean ? `0 0 0 .15em ${this.colors[i]},0 0 1.4em ${this.colors[i]}` : '';
    });
  }
  remove() { drop(this.root); this.root = null; }
}

export class Meter {
  private root: HTMLElement | null; private good!: HTMLElement; private best!: HTMLElement; private needle!: HTMLElement; private cap!: HTMLElement; private pips!: HTMLElement;
  private ctx: Ctx; private shown = ''; private on = false;
  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.root = mount(ctx, 'top:30%;width:28em;transform:translateX(-50%);text-align:center');
    if (!this.root) return;
    this.cap = el(this.root, `display:inline-block;padding:.3em .7em;border-radius:.3em;background:rgba(11,15,23,.75);margin-bottom:.6em;font:800 1.5em/1 ${DISPLAY};letter-spacing:.08em;text-transform:uppercase;text-shadow:0 2px 4px #000,0 0 12px #000a`);
    const track = el(this.root, 'position:relative;height:1.5em;border-radius:.4em;background:rgba(11,15,23,.85);box-shadow:0 0 0 .12em rgba(255,255,255,.35)');
    this.good = el(track, `position:absolute;top:0;bottom:0;background:${GOOD};opacity:.75`);
    this.best = el(track, `position:absolute;top:0;bottom:0;background:${GOLD}`);
    this.needle = el(track, 'position:absolute;top:-.35em;bottom:-.35em;width:.4em;margin-left:-.2em;border-radius:.2em;background:#fff;box-shadow:0 0 .5em #000');
    this.pips = el(this.root, 'display:flex;justify-content:center;gap:.45em;margin-top:.7em');
  }
  show(o: { x: number; mid: number; good: number; best: number; key: 'E' | 'H'; label: string; marks: (number | undefined)[] }) {
    if (!this.root) return;
    if (!this.on) { this.on = true; this.root.style.opacity = '1'; }
    this.needle.style.left = `${(o.x * 100).toFixed(1)}%`;
    const pad = this.ctx.input.usingPad, key = `${o.mid}|${o.good}|${o.key}|${o.label}|${o.marks.join()}|${pad}`;
    if (key === this.shown) return;
    this.shown = key;
    for (const [e, w] of [[this.good, o.good], [this.best, o.best]] as const) { e.style.left = `${(o.mid - w) * 100}%`; e.style.width = `${w * 200}%`; }
    const cap = document.createElement('kbd'), name = pad ? (o.key === 'E' ? 'X' : 'LS') : keyLabel(o.key);
    cap.textContent = name; cap.style.marginRight = '.4em';
    if (pad) { cap.className = 'gc-pad'; cap.dataset.b = name; }
    this.cap.replaceChildren(cap, o.label);
    this.pips.replaceChildren();
    for (const m of o.marks) el(this.pips, `width:.9em;height:.9em;border-radius:50%;box-shadow:0 0 .3em #000;background:${m === undefined ? 'rgba(255,255,255,.3)' : m >= 1 ? GOLD : m > 0.3 ? GOOD : BAD}`);
  }
  hide() { if (this.root && this.on) { this.on = false; this.root.style.opacity = '0'; } }
  remove() { drop(this.root); this.root = null; }
}

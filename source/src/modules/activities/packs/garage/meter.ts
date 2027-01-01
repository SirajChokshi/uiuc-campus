import { drawn, stamp } from '../../keys-story/words.ts';
import { fmt } from './score.ts';

export interface MeterView {
  tone: 'live' | 'banked' | 'lost';
  head: string;
  score: number;
  mult: number;
  lines: string[];
  bar: number;
  foot: string;
}

export class Meter {
  private root: HTMLElement;
  private head: HTMLElement;
  private num: HTMLElement;
  private mult: HTMLElement;
  private lines: HTMLElement;
  private track: HTMLElement;
  private fill: HTMLElement;
  private foot: HTMLElement;
  private shown = false;
  private key = '';
  private fade = 0;
  private pop = 0;
  private bar = -1;
  private score = '';
  private instant: boolean;

  constructor(ui: HTMLElement, instant: boolean) {
    this.instant = instant;
    const el = (css: string, to?: HTMLElement) => { const e = document.createElement('div'); e.style.cssText = css; to?.append(e); return e; };
    const face = '"GC Display","Arial Narrow",system-ui,sans-serif', shade = '0 1px 2px #000f,0 0 6px #000a,0 0 .7em #0007';
    this.root = el(`display:none;flex-direction:column;align-items:flex-end;gap:.15em;min-width:13em;padding:.6em .8em .5em 3em;margin-right:-.8em;background:radial-gradient(closest-side,#0a0d1361 40%,#0a0d1300);color:#f4f6f9;text-align:right;text-shadow:${shade};font-family:"GC Sans","Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums;pointer-events:none`);
    this.root.dataset.garage = 'meter';
    this.root.setAttribute('aria-live', 'off');
    const home = ui.querySelector('.gc-br');
    if (home) home.prepend(this.root);
    else {
      this.root.style.cssText += ';position:absolute;right:clamp(10px,2.6vmin,48px);bottom:calc(clamp(10px,2.6vmin,48px) + 9em);font-size:clamp(11px,calc(1.3vmin + 4.5px),28px)';
      ui.prepend(this.root);
    }
    this.lines = el('display:flex;flex-direction:column;align-items:flex-end;font-weight:600;font-size:1em;line-height:1.35;color:#e6eaf0', this.root);
    this.head = el(`font:700 1.1em/1.1 ${face};letter-spacing:.1em;text-transform:uppercase`, this.root);
    const row = el('display:flex;align-items:baseline;gap:.5em;transform-origin:100% 80%', this.root);
    this.num = el(`font:italic 700 2.6em/1 ${face}`, row);
    this.mult = el(`font:italic 800 1.8em/1 ${face};color:#f7bb45`, row);
    this.track = el('width:100%;height:.22em;margin-top:.15em;background:#080b10b0;border-radius:1px;overflow:hidden', this.root);
    this.fill = el('height:100%;background:#f7bb45;transform-origin:100% 50%', this.track);
    this.foot = el('min-height:1.3em;font-weight:600;font-size:.95em;color:#cfd6df', this.root);
  }

  kick(k = 1) { this.pop = Math.max(this.pop, k); }

  show(v: MeterView | null, dt: number) {
    if (!v) {
      if (!this.shown) return;
      this.fade = this.instant ? 0 : Math.max(0, this.fade - dt * 3);
      this.root.style.opacity = String(this.fade);
      if (!this.fade) { this.shown = false; this.root.style.display = 'none'; this.key = this.score = ''; this.bar = -1; }
      return;
    }
    if (!this.shown) { this.shown = true; this.root.style.display = 'flex'; }
    if (this.fade < 1) { this.fade = this.instant ? 1 : Math.min(1, this.fade + dt * 8); this.root.style.opacity = String(this.fade); }
    const s = fmt(v.score);
    if (s !== this.score) this.num.textContent = this.score = s;
    const key = `${v.tone}|${v.head}|${v.mult}|${v.lines.join('/')}|${v.foot}${stamp()}`;
    if (key !== this.key) {
      this.key = key;
      const c = v.tone === 'banked' ? '#86eba9' : v.tone === 'lost' ? '#ff7b82' : '#f7bb45';
      this.head.textContent = v.head; this.head.style.color = c;
      this.num.style.color = v.tone === 'live' ? '#f4f6f9' : c;
      this.mult.textContent = v.mult > 1 ? `×${v.mult}` : '';
      this.mult.style.display = v.mult > 1 ? '' : 'none';
      this.lines.replaceChildren(...v.lines.map((l) => { const e = document.createElement('div'); e.textContent = l; e.style.cssText = 'white-space:pre'; return e; }));
      this.foot.textContent = drawn(v.foot, 'drive');
      this.track.style.visibility = v.tone === 'live' ? 'visible' : 'hidden';
    }
    const b = Math.round(v.bar * 60);
    if (b !== this.bar) { this.bar = b; this.fill.style.transform = `scaleX(${b / 60})`; }
    if (this.pop > 0) { this.pop = Math.max(0, this.pop - dt * 5); this.num.parentElement!.style.transform = this.pop ? `scale(${1 + this.pop * 0.12})` : ''; }
  }
}

import { clamp, degText, turn, wrap360 } from './rules.ts';

const CSS = `
.ex-own{position:absolute;inset:0;pointer-events:none;color:#f4f6f9;font:500 13px/1.35 system-ui,sans-serif;--display:system-ui,sans-serif}
.ex,.ex *{box-sizing:border-box}
.ex.gm{--c:#d9a441;max-width:25em}
.ex .gm-eye span:last-child{white-space:nowrap}
.ex-title{margin-top:.3em;font:700 1.5em/1.1 var(--display);color:#fff}
.ex-body{margin-top:.35em;color:#eef1f5;line-height:1.38;font-size:1.08em}
.ex-body.quote{font-style:italic;color:#f6e7c8}
.ex-extra{margin-top:.45em;padding-left:.6em;border-left:2px solid #ffd38a99;color:#ffd38a;display:grid;gap:.25em}
.ex-stats{display:flex;gap:1.4em;margin-top:.55em}
.ex-stats div{display:flex;flex-direction:column}
.ex-stats small{color:#aab4c2;font:700 .8em/1.2 var(--display);letter-spacing:.1em;text-transform:uppercase}
.ex-stats b{font:700 1.5em/1.1 var(--display);color:#fff;font-variant-numeric:tabular-nums}
.ex-title:empty,.ex-body:empty,.ex-extra:empty,.ex-stats:empty,.ex .gm-meter:empty,.ex.ex-off{display:none}
.ex-compass{position:absolute;left:50%;top:var(--pad,12px);width:min(34em,38vw);transform:translateX(-50%);pointer-events:none;color:#fff}
.ex-compass canvas{display:block;width:100%;height:auto}
.ex-sheet{width:17em;border-radius:.3em;overflow:hidden;box-shadow:0 .4em 1.4em #0008;border:.15em solid #6d4c2a;pointer-events:none}
.ex-sheet canvas{display:block;width:100%;height:auto}
.gc-open .ex-compass,.gc-open .ex-sheet{visibility:hidden}
`;

function el(cls: string, ...kids: (Node | string)[]) { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; }
function tag<K extends keyof HTMLElementTagNameMap>(t: K, text = '') { const e = document.createElement(t); e.textContent = text; return e; }
const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
let styled = false;

export interface Card { eye?: string; aside?: string; title?: string; body?: string; quote?: boolean; extra?: string[]; stats?: [string, string][]; note?: string }

export class Panel {
  private card: HTMLElement; private own?: HTMLElement; private parts: HTMLElement[] = [];
  private eye = tag('span'); private aside = tag('span'); private title = el('ex-title'); private body = el('ex-body');
  private extra = el('ex-extra'); private stats = el('ex-stats'); private meter = el('gm-meter'); private note = el('gm-note');
  private bars: { i: HTMLElement; v: number; c: string }[] = [];
  private meterKey = ''; private extraKey = '';
  private comp?: { c: HTMLCanvasElement; g: CanvasRenderingContext2D; key: string; box: HTMLElement };
  private sheet?: { c: HTMLCanvasElement; g: CanvasRenderingContext2D; box: HTMLElement };
  private left: HTMLElement; private right: HTMLElement; private host: HTMLElement;
  color: string;

  constructor(ui: HTMLElement, color: string) {
    this.color = color;
    if (!styled) { const s = tag('style', CSS); ui.append(s); styled = true; }
    let left = ui.querySelector<HTMLElement>('.gc-hud .gc-tl'), right = ui.querySelector<HTMLElement>('.gc-hud .gc-br'), host = ui.querySelector<HTMLElement>('.gc-hud');
    if (!left || !right || !host) {
      host = this.own = el('ex-own'); ui.prepend(host);
      left = el(''); left.style.cssText = 'position:absolute;left:2em;top:2em;width:23em';
      right = el(''); right.style.cssText = 'position:absolute;right:2em;bottom:2em';
      host.append(left, right);
    }
    this.left = left; this.right = right; this.host = host;
    this.card = el('gm ex', el('gm-eye', this.eye, this.aside), this.title, this.body, this.extra, this.stats, this.meter, this.note);
    this.card.style.setProperty('--c', color);
    this.left.append(this.card); this.parts.push(this.card);
  }

  show(on: boolean) { this.card.classList.toggle('off', !on); }
  set(c: Card) {
    if (c.eye !== undefined) put(this.eye, c.eye);
    if (c.aside !== undefined) put(this.aside, c.aside);
    if (c.title !== undefined) put(this.title, c.title);
    if (c.body !== undefined) put(this.body, c.body);
    if (c.quote !== undefined) this.body.classList.toggle('quote', c.quote);
    if (c.note !== undefined) put(this.note, c.note);
    if (c.extra && c.extra.join('|') !== this.extraKey) { this.extraKey = c.extra.join('|'); this.extra.replaceChildren(...c.extra.map((t) => tag('div', t))); }
    if (c.stats) {
      if (this.stats.childElementCount !== c.stats.length) this.stats.replaceChildren(...c.stats.map(() => { const d = tag('div'); d.append(tag('small'), tag('b')); return d; }));
      c.stats.forEach(([k, v], i) => { const d = this.stats.children[i]; put(d.children[0] as HTMLElement, k); put(d.children[1] as HTMLElement, v); });
    }
  }
  gauges(list: [string, number, string?][]) {
    const key = list.map((g) => g[0]).join('|');
    if (key !== this.meterKey) {
      this.meterKey = key;
      this.bars = list.map(() => ({ i: tag('i'), v: -1, c: '' }));
      this.meter.replaceChildren(...list.flatMap((g, i) => [tag('span', g[0]), el('gm-bar', this.bars[i].i)]));
    }
    list.forEach(([, v, c], i) => {
      const b = this.bars[i], k = Math.round(clamp(v) * 150) / 150, col = c ?? (k > 0.6 ? '#5fc98a' : k > 0.3 ? '#f7bb45' : '#ef5a62');
      if (k !== b.v) { b.v = k; b.i.style.transform = `scaleX(${k})`; }
      if (col !== b.c) { b.c = col; b.i.style.background = col; }
    });
  }
  jolt() { const c = this.card.classList; c.remove('hit'); void this.card.offsetWidth; c.add('hit'); }

  compass(heading: number | null, mark?: number, caption = '') {
    if (heading === null) { this.comp?.box.classList.add('ex-off'); return; }
    if (!this.comp) {
      const c = tag('canvas'); c.width = 800; c.height = 110;
      const box = el('ex ex-compass', c); this.host.append(box); this.parts.push(box);
      this.comp = { c, g: c.getContext('2d')!, key: '', box };
    }
    const { c, g, box } = this.comp;
    box.classList.remove('ex-off');
    const key = `${heading.toFixed(1)}|${mark}|${caption}`;
    if (key === this.comp.key) return;
    this.comp.key = key;
    const W = c.width, span = 140, px = W / span, X = (d: number) => W / 2 + turn(heading, d) * px;
    g.clearRect(0, 0, W, c.height);
    const bg = g.createLinearGradient(0, 0, W, 0);
    bg.addColorStop(0, 'rgba(11,15,23,0)'); bg.addColorStop(0.18, 'rgba(11,15,23,.78)'); bg.addColorStop(0.82, 'rgba(11,15,23,.78)'); bg.addColorStop(1, 'rgba(11,15,23,0)');
    g.fillStyle = bg; g.fillRect(0, 8, W, 58);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let d = Math.ceil((heading - span / 2) / 5) * 5; d <= heading + span / 2; d += 5) {
      const x = X(d), w = wrap360(d), a = clamp(1.15 - Math.abs(x - W / 2) / (W / 2) * 1.1);
      g.globalAlpha = a; g.fillStyle = w === 0 ? '#ff7a5c' : '#fff';
      const big = w % 45 === 0, mid = w % 15 === 0;
      g.fillRect(x - 1, big ? 48 : mid ? 54 : 58, 2, big ? 14 : mid ? 8 : 4);
      if (big) { g.font = `800 ${w % 90 ? 20 : 28}px system-ui,sans-serif`; g.fillText(names[w / 45], x, 30); }
      else if (mid) { g.font = '600 16px system-ui,sans-serif'; g.globalAlpha = a * 0.75; g.fillText(String(w), x, 34); }
    }
    g.globalAlpha = 1;
    const off = mark === undefined ? 999 : turn(heading, mark), on = Math.abs(off) < 6;
    if (mark !== undefined) {
      const x = clamp(X(mark), 22, W - 22);
      g.fillStyle = on ? '#6dffae' : this.color; g.strokeStyle = '#000a'; g.lineWidth = 3;
      g.beginPath();
      if (Math.abs(off) > span / 2 - 3) { const s = Math.sign(off); g.moveTo(x + s * 14, 37); g.lineTo(x - s * 10, 20); g.lineTo(x - s * 10, 54); }
      else { g.moveTo(x, 50); g.lineTo(x - 13, 76); g.lineTo(x + 13, 76); }
      g.closePath(); g.stroke(); g.fill();
    }
    g.fillStyle = '#fff'; g.fillRect(W / 2 - 1.5, 4, 3, 10);
    const label = caption ? `${degText(heading)}  ·  ${caption}` : degText(heading);
    g.font = '700 22px system-ui,sans-serif';
    const w = g.measureText(label).width + 28;
    g.fillStyle = 'rgba(11,15,23,.85)'; g.beginPath(); g.roundRect(W / 2 - w / 2, 78, w, 30, 6); g.fill();
    g.fillStyle = on ? '#6dffae' : '#fff'; g.fillText(label, W / 2, 94);
  }

  map(on = true, big = false) {
    if (!this.sheet) {
      const c = tag('canvas'); c.width = c.height = 512;
      const box = el('ex ex-sheet', c); this.right.prepend(box); this.parts.push(box);
      this.sheet = { c, g: c.getContext('2d')!, box };
    }
    this.sheet.box.classList.toggle('ex-off', !on);
    const w = big ? 'min(25em,50vh)' : '17em';
    if (this.sheet.box.style.width !== w) this.sheet.box.style.width = w;
    return this.sheet.g;
  }
  remove() { for (const p of this.parts) p.remove(); this.own?.remove(); }
}

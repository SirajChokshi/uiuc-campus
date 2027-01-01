import { stamp, tripKeys, tripParts } from '../../keys-story/words.ts';
import { keymap } from '../../../../core/keymap.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dockTurns } from '../../../hud/move-guide/cues.ts';
import type { GaugePanel, Session } from '../../packs.ts';

export const GOOD = '#6fdc9a', WARN = '#f7c04a', BAD = '#ff6b6b';

const CSS = `
.rt,.rt-layer,.rt-side{pointer-events:none;font-variant-numeric:tabular-nums;color:#f4f6f9}
.rt-own{position:absolute;inset:0;overflow:hidden;pointer-events:none;font:500 clamp(11px,1.3vmin + 4.5px,26px)/1.3 "GC Sans",system-ui,sans-serif;--bg:rgba(11,15,23,.82);--display:"Arial Narrow",sans-serif;--muted:#a3adbb;--pad:2.6vmin;--shade:0 1px 3px #000}
.rt-own *{box-sizing:border-box}
.rt-own .rt{position:absolute;left:var(--pad);top:14em;width:22em}
.rt-own .rt-side{position:absolute;right:var(--pad);bottom:12em}
.rt-own kbd{padding:.1em .4em;border-radius:.25em;background:#f4f6f9;color:#111;font:700 .86em sans-serif}
.rt-layer{position:absolute;inset:0;overflow:hidden}
.rt{margin-top:.3em;padding:.55em 1em .6em;border-left:.25em solid var(--c);border-radius:.15em .25em .25em .15em;background:linear-gradient(90deg,rgba(11,15,23,.9),rgba(11,15,23,.78));display:grid;gap:.25em}
.rt:empty{display:none}
.rt div{display:flex;gap:.6em;align-items:center;color:#cfd6e0}
.rt i{flex:none;width:.65em;height:.65em;border-radius:50%;border:.14em solid var(--c)}
.rt span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rt em{font:700 1.1em/1.2 var(--display);font-style:normal;color:#d3d9e2;white-space:nowrap}
.rt .on{color:#fff;font-weight:700}.rt .on i{background:var(--c);box-shadow:0 0 .4em var(--c)}
.rt .done i{background:${GOOD};border-color:${GOOD}}.rt .done em{color:${GOOD}}
.rt .bad i{background:${BAD};border-color:${BAD}}.rt .bad em{color:${BAD}}
.gc-open .rt,.gc-open .rt-side{visibility:hidden}
.rt-call{position:absolute;left:22%;right:22%;top:22%;text-wrap:balance;text-align:center;opacity:0;text-shadow:var(--shade)}
.rt-call b{display:block;font:italic 800 2.5em/1.05 var(--display);text-transform:uppercase;letter-spacing:.02em}
.rt-call b.long{font-size:1.9em}
.rt-call span{display:block;margin-top:.3em;font-weight:600;font-size:1.15em}
.rt-side{display:none;flex-direction:column;align-items:flex-end;gap:.5em;position:relative;z-index:1}
.rt-side.on{display:flex}
.gc-br:has(.rt-side.on) .gc-hints{display:none!important}
.rt-card{display:flex;align-items:center;gap:.8em;width:20em;max-width:40vw;background:linear-gradient(270deg,rgba(11,15,23,.92),rgba(11,15,23,.8));border-right:.25em solid var(--c);border-radius:.25em .15em .15em .25em;padding:.6em .9em .6em .7em}
.rt-card>div{flex:1;min-width:0}
.rt-card canvas{flex:none;width:3.6em;height:3.6em}
.rt-big{font:700 1.7em/1.05 var(--display);text-transform:uppercase;letter-spacing:.03em}
.rt-card small{display:block;font-size:.95em;line-height:1.35;color:#dfe4eb;margin-top:.2em}
.rt-chips{display:flex;gap:.4em;align-items:center;font:700 1.05em/1.1 var(--display);letter-spacing:.05em;text-transform:uppercase}
.rt-chips:empty{display:none}
.rt-chips span{display:flex;align-items:center;gap:.4em;padding:.3em .65em;border-radius:.2em;background:rgba(11,15,23,.85);color:#cfd6e0}
.rt-chips span.lit{color:#0c1a12;background:#4be38a}
.rt-chips span.go{color:#0c1a24;background:#8fd0ff}
.rt-view{display:block;border-radius:.3em;background:rgba(11,15,23,.85);border-right:.25em solid var(--c);width:13em;height:15em}
.rt-flash{position:absolute;inset:0;background:#fff;opacity:0}
.rt-frame{position:absolute;inset:7% 9%;opacity:0;--f:rgba(255,255,255,.85)}
.rt-frame i{position:absolute;width:3.5em;height:3.5em;border:.18em solid var(--f);filter:drop-shadow(0 0 2px #0008)}
.rt-frame i:nth-child(1){left:0;top:0;border-right:0;border-bottom:0}.rt-frame i:nth-child(2){right:0;top:0;border-left:0;border-bottom:0}
.rt-frame i:nth-child(3){left:0;bottom:0;border-right:0;border-top:0}.rt-frame i:nth-child(4){right:0;bottom:0;border-left:0;border-top:0}
`;
const el = (cls: string, to: HTMLElement, tag = 'div') => { const e = document.createElement(tag); e.className = cls; to.append(e); return e; };
const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };

export interface Row { text: string; right?: string; state?: 'on' | 'done' | 'bad' | '' }
export type Sign = 'left' | 'right' | 'up' | 'stop' | 'red' | 'yellow' | 'green' | 'end' | 'done';
const PAD: Record<string, string> = { E: 'X', H: 'LS', R: 'LB', F: 'Y', S: 'LT', W: 'RT' };
export const keysFor = (t: string, pad: boolean) => t.replace(/\{(\w)\}/g, (_m, k: string) => (pad ? PAD[k] ?? k : k));

function metricUnits(ctx: Ctx) {
  const u = ctx.ui.querySelector('.gc-unit')?.textContent;
  if (u) return /km/i.test(u);
  if (ctx.config.capture) return false;
  try { return !!JSON.parse(localStorage.getItem('commons-campus.hud.v1') ?? '{}').metric; } catch { return false; }
}

export class Panel {
  private s: Session;
  private g: GaugePanel;
  readonly box: HTMLElement; readonly layer: HTMLElement; readonly side: HTMLElement;
  private own?: HTMLElement;
  private call: HTMLElement; private callT = 0; private callLen = 1;
  private white?: HTMLElement; private whiteT = 0;
  private frame?: HTMLElement; private frameT = 0; private framed = false;
  private listKey = ''; private chipKey = '';
  private chips: HTMLElement;
  private nav?: { card: HTMLElement; canvas: HTMLCanvasElement; big: HTMLElement; small: HTMLElement; key: string; sign: string; text: string; pop: number };
  private shown = true; private age = 0;
  readonly metric: boolean;

  constructor(s: Session, title: string, gauges: string[]) {
    this.s = s;
    const ctx = s.ctx;
    this.metric = metricUnits(ctx);
    s.gauges = this.g = { title, gauges: gauges.map((name) => ({ name, value: 1 })), aside: '', line: '', note: '' };
    const hud = ctx.ui.querySelector<HTMLElement>('.gc-hud'), corner = hud?.querySelector<HTMLElement>('.gc-tl'), low = hud?.querySelector<HTMLElement>('.gc-br');
    const root = hud && corner && low ? hud : (this.own = el('rt-own', ctx.ui));
    this.layer = el('rt-layer', root);
    if (!this.own) root.prepend(this.layer);
    el('', this.layer, 'style').textContent = CSS;
    this.box = el('rt', this.own ?? corner!);
    this.side = el('rt-side', this.own ?? low!);
    if (!this.own) low!.insertBefore(this.side, low!.querySelector('.gc-speedo'));
    this.chips = el('rt-chips', this.side);
    for (const e of [this.box, this.layer, this.side]) { e.style.setProperty('--c', s.color); e.style.opacity = '0'; }
    this.call = el('rt-call', this.layer); el('', this.call, 'b'); el('', this.call, 'span');
  }

  keys(t: string) { if (this.s.ctx.input.controls) return tripKeys(t, this.s.ctx.input.usingPad); return this.s.ctx.input.usingPad ? keysFor(t, true) : keymap.filled(t.replace(/\{(\w)\}/g, (_m, k: string) => keymap.label(k))); }
  far(m: number) {
    if (this.metric) return m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toFixed(1)} km`;
    return m < 160 ? `${Math.round((m * 3.28084) / 10) * 10} ft` : `${(m / 1609.344).toFixed(1)} mi`;
  }
  speed(v: number) { return `${Math.round(Math.abs(v) * (this.metric ? 3.6 : 2.23694))} ${this.metric ? 'km/h' : 'mph'}`; }
  limit(v: number) { return `${posted(v, this.metric)} ${this.metric ? 'km/h' : 'mph'}`; }

  title(t: string, aside = '') { this.g.title = t; this.g.aside = aside; }
  bar(i: number, value: number) { this.g.gauges[i].value = Math.min(1, Math.max(0, value)); }
  rows(list: Row[]) {
    const key = JSON.stringify(list);
    if (key === this.listKey) return;
    this.listKey = key; this.box.replaceChildren();
    for (const r of list) { const d = el(r.state ?? '', this.box); el('', d, 'i'); el('', d, 'span').textContent = r.text; if (r.right) el('', d, 'em').textContent = r.right; }
  }
  say(t: string, note = '') { this.g.line = this.keys(t); this.g.note = this.keys(note); }
  tags(list: [string, '' | 'lit' | 'go'][]) {
    const key = JSON.stringify(list);
    if (key === this.chipKey) return;
    this.chipKey = key; this.chips.replaceChildren();
    for (const [t, c] of list) el(c, this.chips, 'span').textContent = t;
  }
  shout(big: string, small = '', color = '#fff', len = 1.8) {
    const [b, t] = this.call.children as unknown as HTMLElement[];
    b.textContent = big; b.className = big.length > 20 ? 'long' : ''; t.textContent = this.keys(small); b.style.color = color;
    this.callT = this.callLen = len;
  }
  flash() { this.white ??= el('rt-flash', this.layer); this.whiteT = 0.5; }
  viewfinder(on: boolean) {
    this.framed = on;
    if (on && !this.frame) { this.frame = el('rt-frame', this.layer); for (let i = 0; i < 4; i++) el('', this.frame, 'i'); this.layer.prepend(this.frame); }
  }

  private rich(e: HTMLElement, t: string) {
    e.replaceChildren();
    if (this.s.ctx.input.controls) {
      tripParts(t, this.s.ctx.input.usingPad).forEach((part, i) => { if (i % 2) { const k = el(this.s.ctx.input.usingPad ? 'gc-pad' : '', e, 'kbd'); k.textContent = k.dataset.b = part; } else if (part) e.append(part); });
      return;
    }
    t.split(/\{(\w)\}/).forEach((part, i) => {
      if (i % 2 === 0) { if (part) e.append(part); return; }
      const k = el(this.s.ctx.input.usingPad ? 'gc-pad' : '', e, 'kbd');
      k.textContent = k.dataset.b = this.keys(`{${part}}`);
    });
  }

  navigate(sign: Sign, big: string, small = '', lit = false) {
    this.side.classList.add('on');
    if (!this.nav) {
      dockTurns(this.side);
      const c = el('rt-card', this.side), canvas = el('', c, 'canvas') as HTMLCanvasElement;
      canvas.width = canvas.height = 96;
      const t = el('', c); this.nav = { card: c, canvas, big: el('rt-big', t), small: el('', t, 'small'), key: '', sign, text: '', pop: 0 };
    }
    const n = this.nav, key = `${sign}${lit}`;
    if (sign !== n.sign) { n.sign = sign; n.pop = 1; }
    put(n.big, big);
    const text = `${this.s.ctx.input.usingPad}${stamp()}${small}`;
    if (text !== n.text) { n.text = text; this.rich(n.small, small); }
    if (key !== n.key) { n.key = key; drawSign(n.canvas.getContext('2d')!, sign, lit); }
  }
  canvas() { this.side.classList.add('on'); const c = el('rt-view', this.side, 'canvas') as HTMLCanvasElement; c.width = 260; c.height = 300; return c; }

  tick(dt: number) {
    const on = !this.s.ctx.input.blocked;
    if (on !== this.shown) { this.shown = on; this.box.style.visibility = this.layer.style.visibility = this.side.style.visibility = on ? 'visible' : 'hidden'; }
    if (this.age < 1) {
      this.age = Math.min(1, this.age + dt / 0.4);
      const k = 1 - (1 - this.age) ** 3;
      for (const e of [this.box, this.layer, this.side]) e.style.opacity = String(k);
      this.box.style.transform = `translateX(${(k - 1) * 0.8}em)`; this.side.style.transform = `translateX(${(1 - k) * 0.8}em)`;
    }
    if (this.nav?.pop) { this.nav.pop = Math.max(0, this.nav.pop - dt * 4); this.nav.canvas.style.transform = `scale(${(1 + this.nav.pop * 0.15).toFixed(3)})`; }
    if (this.callT > 0) {
      this.callT = Math.max(0, this.callT - dt);
      const inn = Math.min(1, (this.callLen - this.callT) / 0.18), k = 1 - (1 - inn) ** 3;
      this.call.style.opacity = String(Math.min(k, this.callT / 0.35));
      this.call.style.transform = `translateY(${((1 - k) * 0.5).toFixed(2)}em) scale(${(1.12 - k * 0.12).toFixed(3)})`;
    }
    const want = this.framed ? 1 : 0;
    if (this.frame && this.frameT !== want) {
      this.frameT = want ? Math.min(1, this.frameT + dt * 3) : Math.max(0, this.frameT - dt * 3);
      this.frame.style.opacity = String(this.frameT); this.frame.style.transform = `scale(${1.08 - this.frameT * 0.08})`;
    }
    if (this.whiteT > 0 && this.white) { this.whiteT = Math.max(0, this.whiteT - dt); const a = this.whiteT / 0.5; this.white.style.opacity = String(a * a * 0.7); }
  }
  remove() {
    const parts = [this.box, this.layer, this.side, ...(this.own ? [this.own] : [])];
    const drop = () => { for (const e of parts) e.remove(); };
    if (!this.box.animate || this.s.ctx.config.capture || !this.shown) { drop(); return; }
    for (const e of parts.slice(0, 3)) e.animate([{ opacity: getComputedStyle(e).opacity }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).onfinish = drop;
  }
}
export const posted = (v: number, metric: boolean) => Math.max(5, Math.round((v * (metric ? 3.6 : 2.23694)) / 5) * 5);

function drawSign(g: CanvasRenderingContext2D, s: Sign, blink: boolean) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 96, 96);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (s === 'stop') {
    g.beginPath(); for (let i = 0; i < 8; i++) g.lineTo(48 + 44 * Math.cos(((i + 0.5) * Math.PI) / 4), 48 + 44 * Math.sin(((i + 0.5) * Math.PI) / 4)); g.closePath();
    g.fillStyle = '#d3262e'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#fff'; g.font = '800 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', 48, 50);
    return;
  }
  if (s === 'red' || s === 'yellow' || s === 'green') {
    g.fillStyle = '#262a31'; g.beginPath(); g.roundRect(28, 4, 40, 88, 10); g.fill();
    (['red', 'yellow', 'green'] as const).forEach((k, i) => { g.beginPath(); g.arc(48, 20 + i * 28, 11, 0, 7); g.fillStyle = k === s ? ['#ff4a40', '#ffc23a', '#4be38a'][i] : '#3c414a'; g.fill(); });
    return;
  }
  if (s === 'done') {
    g.beginPath(); g.arc(48, 48, 42, 0, 7); g.fillStyle = '#3fbf78'; g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 11; g.beginPath(); g.moveTo(28, 50); g.lineTo(42, 64); g.lineTo(69, 35); g.stroke();
    return;
  }
  if (s === 'end') {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#222'; g.fillRect(16 + i * 16, 16 + j * 16, 16, 16); }
    return;
  }
  g.strokeStyle = g.fillStyle = blink ? '#4be38a' : '#fff'; g.lineWidth = 13;
  if (s === 'left') g.setTransform(-1, 0, 0, 1, 96, 0);
  g.beginPath();
  if (s === 'up') { g.moveTo(48, 82); g.lineTo(48, 36); g.stroke(); g.beginPath(); g.moveTo(48, 10); g.lineTo(72, 42); g.lineTo(24, 42); }
  else { g.moveTo(30, 82); g.lineTo(30, 50); g.quadraticCurveTo(30, 36, 44, 36); g.lineTo(60, 36); g.stroke(); g.beginPath(); g.moveTo(88, 36); g.lineTo(58, 12); g.lineTo(58, 60); }
  g.closePath(); g.fill();
}

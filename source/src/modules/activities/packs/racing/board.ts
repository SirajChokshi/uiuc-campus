import { drawn } from '../../keys-story/words.ts';
import type { Ctx } from '../../../../core/types.ts';

const CSS = `
.gcr{pointer-events:none;font-variant-numeric:tabular-nums}
.gcr-own{position:absolute;inset:0;pointer-events:none;color:#f4f6f9;font:500 clamp(11px,1.3vmin + 4.5px,28px)/1.35 system-ui,sans-serif;--bg:rgba(11,15,23,.82);--display:system-ui;--muted:#a3adbb;--pad:2.6vmin;--shade:0 1px 4px #000c;overflow:hidden}
.gcr-own .gcr-panel{position:absolute;left:var(--pad);top:11em}
.gcr-own .gcr{font-size:inherit}
.gcr-panel{margin-top:.5em;width:15.5em;max-width:100%;background:var(--bg);border-radius:.25em;padding:.4em 0 .5em;box-shadow:inset 0 .18em 0 var(--c)}
.gcr-head{display:flex;align-items:baseline;gap:.5em;padding:.2em .8em .3em}
.gcr-big{font:italic 800 3em/1 var(--display);letter-spacing:.01em}
.gcr-big small{font-size:.5em;color:var(--muted);margin-left:.08em}
.gcr-side{margin-left:auto;text-align:right;font:700 1.15em/1.15 var(--display);text-transform:uppercase;letter-spacing:.05em;color:#cfd6e0}
.gcr-side b{display:block;color:#8fe3ae;font-size:1.2em}
.gcr-side b.warn{color:#ff8a90}
.gcr-bar{position:relative;height:.3em;margin:.25em .9em .6em;background:rgba(255,255,255,.15);border-radius:1em}
.gcr-bar i{position:absolute;top:50%;width:.7em;height:.7em;margin:-.35em 0 0 -.35em;border-radius:50%;box-shadow:0 0 0 .12em #0a0c10}
.gcr-bar i.me{width:.95em;height:.95em;margin:-.475em 0 0 -.475em;z-index:1;box-shadow:0 0 0 .14em #fff,0 0 0 .26em #0a0c10}
.gcr-row{display:grid;grid-template-columns:1.3em .3em 1fr auto;align-items:center;gap:.55em;padding:.16em .8em;font:600 1.15em/1.25 var(--display);letter-spacing:.03em;color:#d6dce5}
.gcr-row i{height:1em;border-radius:1px}
.gcr-row span:last-child{color:var(--muted);font-size:.92em}
.gcr-row.me{background:rgba(255,255,255,.14);color:#fff;font-weight:700}
.gcr-tag{position:absolute;left:0;top:0;will-change:transform;font:700 1.05em/1 var(--display);letter-spacing:.04em;white-space:nowrap;text-transform:uppercase}
.gcr-tag div{position:absolute;bottom:.9em;translate:-50% 0;display:flex;gap:.35em;align-items:center;padding:.22em .5em .22em .25em;background:rgba(11,15,23,.78);border-radius:.2em}
.gcr-tag b{min-width:1.25em;padding:.12em .2em;text-align:center;border-radius:.12em;background:var(--c);color:#0b0f17}
.gcr-tag::after{content:'';position:absolute;left:-.35em;top:-.8em;border:.35em solid transparent;border-top-color:var(--c)}
.gcr-call{position:absolute;left:0;right:0;top:calc(11% + 3.2em);text-align:center;opacity:0;translate:0 .6em;transition:opacity .22s,translate .22s cubic-bezier(.2,.9,.3,1.2);text-shadow:var(--shade)}
.gcr-call.on{opacity:1;translate:0 0}
.gcr-split{position:absolute;left:0;right:0;top:11%;display:flex;justify-content:center;gap:.7em;align-items:baseline;font:700 1.35em/1 var(--display);letter-spacing:.05em;text-transform:uppercase;text-shadow:var(--shade);opacity:0;translate:0 -.5em;transition:opacity .2s,translate .2s}
.gcr-split.on{opacity:1;translate:0 0}
.gcr-split i{font-style:italic;font-weight:800}
.gcr-panel{animation:gcr-slide .35s ease-out}
.gcr-panel.final{box-shadow:inset 0 .25em 0 #ffc94a}
@keyframes gcr-slide{from{opacity:0;translate:-.8em 0}}
.gcr-call b{display:block;font:italic 800 2.4em/1 var(--display);text-transform:uppercase}
.gcr-call span{display:block;margin-top:.35em;font-weight:600;font-size:1.15em}
.gcr-meter{height:.4em;margin:.1em .9em .55em;background:rgba(255,255,255,.14);border-radius:1em;overflow:hidden}
.gcr-meter i{display:block;height:100%;background:var(--c);transform-origin:left}
`;

const el = (cls: string, to: HTMLElement, tag = 'div') => { const e = document.createElement(tag); e.className = cls; to.append(e); return e; };
const text = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };

export interface Row { name: string; color: string; gap: string; me?: boolean; at?: number }

export class Board {
  private ctx: Ctx;
  private root: HTMLElement;
  private panel: HTMLElement;
  private layer: HTMLElement;
  private big: HTMLElement; private small: HTMLElement; private bigText: Text;
  private side: HTMLElement; private money: HTMLElement; private sideText: Text;
  private bar: HTMLElement;
  private list: HTMLElement;
  private callEl: HTMLElement; private callA: HTMLElement; private callB: HTMLElement;
  private callT = 0;
  private splitEl: HTMLElement; private splitA: HTMLElement; private splitB: HTMLElement;
  private splitT = 0;
  private tags: { e: HTMLElement; n: HTMLElement; on: boolean; lift: number; a: string }[] = [];
  private placed: number[] = [];
  frame() {
    this.placed.length = 0;
    if (this.sized-- <= 0 || !this.w) { this.sized = 30; this.w = this.ctx.canvas.clientWidth; this.h = this.ctx.canvas.clientHeight; }
  }
  private w = 0; private h = 0; private sized = 0;
  private cells: HTMLElement[][] = [];
  private dots: HTMLElement[] = [];
  private owned: HTMLElement[] = [];
  readonly docked: boolean;

  constructor(ctx: Ctx, color: string) {
    this.ctx = ctx;
    const hud = ctx.ui.querySelector<HTMLElement>('.gc-hud'), corner = hud?.querySelector<HTMLElement>('.gc-tl'), pins = hud?.querySelector<HTMLElement>('.gc-pins');
    this.docked = !!(hud && corner && pins);
    if (this.docked) this.root = hud!;
    else { this.root = el('gcr gcr-own', ctx.ui); ctx.ui.prepend(this.root); this.owned.push(this.root); }
    const style = el('', this.root, 'style'); style.textContent = CSS;
    this.layer = el('gcr', this.docked ? pins! : this.root);
    this.owned.push(style, this.layer);
    this.callEl = el('gcr gcr-call', this.layer); this.callA = el('', this.callEl, 'b'); this.callB = el('', this.callEl, 'span');
    this.splitEl = el('gcr gcr-split', this.layer); this.splitA = el('', this.splitEl, 'span'); this.splitB = el('', this.splitEl, 'i');
    this.panel = el('gcr gcr-panel', this.docked ? corner! : this.root); this.panel.style.setProperty('--c', color); this.owned.push(this.panel);
    const head = el('gcr-head', this.panel);
    this.big = el('gcr-big', head); this.bigText = this.big.appendChild(document.createTextNode('')); this.small = el('', this.big, 'small');
    this.side = el('gcr-side', head); this.sideText = this.side.appendChild(document.createTextNode('')); this.money = el('', this.side, 'b');
    this.bar = el('gcr-bar', this.panel); this.bar.style.display = 'none';
    this.list = el('', this.panel);
  }

  private set(n: Text, t: string) { if (n.data !== t) n.data = t; }
  punch(color: string) { this.big.animate?.([{ scale: '1.35', color }, { scale: '1', color: '#f4f6f9' }], { duration: 380, easing: 'ease-out' }); }

  split(label: string, gap: string, color: string) {
    text(this.splitA, label); text(this.splitB, gap);
    this.splitB.style.color = color;
    this.splitEl.classList.add('on'); this.splitT = 2;
  }
  final() { this.panel.classList.add('final'); }

  head(big: string, small: string, side: string, money: string, warn = false) {
    this.money.classList.toggle('warn', warn); this.set(this.bigText, big); text(this.small, small); this.set(this.sideText, side); text(this.money, money); }

  rows(list: readonly Row[]) {
    while (this.cells.length < list.length) {
      const r = el('gcr-row', this.list), dot = el('', this.bar, 'i');
      this.cells.push([r, el('', r, 'span'), el('', r, 'i'), el('', r, 'span'), el('', r, 'span')]);
      this.dots.push(dot);
    }
    this.bar.style.display = list.some((r) => r.at !== undefined) ? '' : 'none';
    list.forEach((q, i) => {
      const [r, n, sw, name, gap] = this.cells[i], dot = this.dots[i];
      text(n, String(i + 1)); text(name, q.name); text(gap, q.gap);
      r.classList.toggle('me', !!q.me);
      if (sw.dataset.c !== q.color) { sw.dataset.c = q.color; sw.style.background = dot.style.background = q.color; }
      dot.classList.toggle('me', !!q.me);
      dot.style.left = `${(Math.min(1, Math.max(0, q.at ?? 0)) * 100).toFixed(1)}%`;
    });
  }

  tag(i: number, name: string, color: string) {
    const e = el('gcr-tag', this.layer, 'div'), d = el('', e);
    e.style.setProperty('--c', color); e.style.display = 'none';
    const n = el('', d, 'b'); d.append(name);
    this.tags[i] = { e, n, on: false, lift: 0, a: '' };
  }
  pin(i: number, place: number, x: number, y: number, z: number, alpha: number) {
    const t = this.tags[i];
    if (!t) return;
    let on = alpha > 0.02;
    if (on) {
      const m = this.ctx.camera.matrixWorldInverse.elements, p = this.ctx.camera.projectionMatrix.elements;
      const vx = m[0] * x + m[4] * y + m[8] * z + m[12], vy = m[1] * x + m[5] * y + m[9] * z + m[13], vz = m[2] * x + m[6] * y + m[10] * z + m[14];
      const nx = (p[0] * vx + p[8] * vz) / -vz, ny = (p[5] * vy + p[9] * vz) / -vz;
      on = vz < -1 && Math.abs(nx) < 1 && Math.abs(ny) < 1;
      if (on) {
        const px = (nx * 0.5 + 0.5) * this.w, py = (0.5 - ny * 0.5) * this.h, u = Math.max(11, this.h * 0.013 + 4.5), P = this.placed;
        let lift = 0;
        for (let k = 0, moved = true; moved && k < 4; k++) {
          moved = false;
          for (let j = 0; j < P.length; j += 2) if (Math.abs(P[j] - px) < 7.5 * u && Math.abs(P[j + 1] - (py - lift)) < 1.9 * u) { lift = py - P[j + 1] + 2 * u; moved = true; }
        }
        P.push(px, py - lift);
        t.lift = t.on ? t.lift + (lift - t.lift) * 0.25 : lift;
        t.e.style.transform = `translate3d(${px.toFixed(1)}px,${(py - t.lift).toFixed(1)}px,0)`;
        const a = alpha.toFixed(2);
        if (a !== t.a) t.e.style.opacity = t.a = a;
        text(t.n, String(place));
      }
    }
    if (on !== t.on) { t.on = on; t.e.style.display = on ? '' : 'none'; }
  }

  call(title: string, sub = '', color = '#fff', secs = 1.8) {
    text(this.callA, drawn(title)); text(this.callB, drawn(sub));
    this.callA.style.color = color;
    if (this.callT > 0.4 && this.said !== title) this.callEl.animate?.([{ scale: '1.18' }, { scale: '1' }], { duration: 220, easing: 'ease-out' });
    this.said = title;
    this.callEl.classList.add('on');
    this.callT = secs;
  }
  private said = '';
  tick(dt: number) {
    if (this.callT > 0 && (this.callT -= dt) <= 0) this.callEl.classList.remove('on');
    if (this.splitT > 0 && (this.splitT -= dt) <= 0) this.splitEl.classList.remove('on');
  }
  remove() { for (const e of this.owned) e.remove(); }
}

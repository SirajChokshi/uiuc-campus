import { drawn, stamp } from '../../keys-story/words.ts';
export const TEAL = '#22c7b4';

export interface Card {
  eyebrow: string;
  big: string;
  side?: string;
  rows?: [string, string][];
  foot: string;
  tone?: 'ok' | 'warn' | 'bad';
  turn?: number;
}
const TONES = { ok: '#7fe0a6', warn: '#f7c65c', bad: '#ff8086' };

export class Panel {
  private root: HTMLElement;
  private head: HTMLElement;
  private big: HTMLElement;
  private side: HTMLElement;
  private rows: HTMLElement;
  private foot: HTMLElement;
  private key = '';
  private rowKey = '-';
  private kind = '';
  private on = false;
  private arrow: HTMLElement;
  private aim = 0;
  private fade = 0;
  private pop = 0;

  constructor(ui: HTMLElement) {
    const el = (css: string, to?: HTMLElement) => { const e = document.createElement('div'); e.style.cssText = css; to?.append(e); return e; };
    const face = '"GC Display","Arial Narrow",system-ui,sans-serif';
    this.root = el('display:none;flex-direction:column;gap:.3em;width:18em;max-width:80vw;box-sizing:border-box;padding:.75em 1em .8em;border-radius:.3em;background:linear-gradient(160deg,rgba(16,24,40,.9),rgba(10,14,22,.86));box-shadow:0 .6em 2em rgba(0,0,0,.3);border-top:.2em solid;color:var(--fg,#f4f6f9);font-family:"GC Sans","Segoe UI",system-ui,sans-serif;font-variant-numeric:tabular-nums;pointer-events:none');
    this.root.dataset.veo = 'panel';
    const home = ui.querySelector('.gc-br');
    if (home) home.prepend(this.root);
    else { this.root.style.cssText += ';position:absolute;right:16px;bottom:9em;font-size:13px'; ui.prepend(this.root); }
    this.head = el(`font:700 1.05em/1.1 ${face};letter-spacing:.12em;text-transform:uppercase`, this.root);
    const line = el('display:flex;align-items:center;justify-content:space-between;gap:.8em', this.root);
    this.arrow = el(`display:none;align-self:center;width:1.4em;height:1.4em;background:${TEAL};clip-path:polygon(50% 0,100% 100%,50% 76%,0 100%)`, line);
    this.big = el(`font:700 2.3em/1 ${face};transform-origin:0 80%`, line);
    this.side = el('font-weight:600;font-size:1.1em;color:#dfe6ec;white-space:nowrap', line);
    this.rows = el('display:grid;grid-template-columns:auto 1fr;gap:.3em 1.2em;padding:.6em 0 .1em;margin-top:.3em;border-top:1px solid rgba(255,255,255,.14)', this.root);
    this.foot = el('font-weight:600;font-size:1em;line-height:1.3;margin-top:.15em', this.root);
  }

  show(c: Card | null, dt: number) {
    if (c) {
      this.fill(c);
      if (c.turn !== undefined) {
        const d = ((((c.turn - this.aim) % 360) + 540) % 360) - 180;
        this.aim = this.fade < 0.05 ? c.turn : this.aim + d * Math.min(1, dt * 10);
        this.arrow.style.transform = `rotate(${this.aim.toFixed(0)}deg)`;
      }
    }
    const to = c ? 1 : 0;
    if (!this.on && !to) return;
    if (!this.on) { this.on = true; this.root.style.display = 'flex'; }
    if (this.fade !== to) {
      this.fade = Math.max(0, Math.min(1, this.fade + (to ? 5 : -3.5) * dt));
      const e = 1 - (1 - this.fade) ** 3;
      this.root.style.opacity = e.toFixed(3);
      this.root.style.transform = e < 1 ? `translateX(${((1 - e) * 1.5).toFixed(3)}em)` : '';
      if (!this.fade) { this.on = false; this.kind = ''; this.root.style.display = 'none'; }
    }
    if (this.pop > 0) { this.pop = Math.max(0, this.pop - dt * 4); this.big.style.transform = this.pop ? `scale(${1 + this.pop * 0.14})` : ''; }
  }

  private fill(c: Card) {
    const key = `${c.eyebrow}|${c.big}|${c.side}|${c.foot}|${c.tone}|${c.rows?.join()}${stamp()}`;
    if (key === this.key && this.kind) return;
    this.key = key;
    if (c.eyebrow !== this.kind) { if (c.rows) this.fade = Math.min(this.fade, 0.2); }
    else if (this.big.textContent !== c.big) this.pop = 1;
    this.kind = c.eyebrow;
    const accent = c.tone === 'bad' || c.tone === 'warn' ? TONES[c.tone] : TEAL;
    this.root.style.borderTopColor = this.head.style.color = accent;
    this.arrow.style.display = c.turn === undefined ? 'none' : '';
    this.big.style.flex = this.arrow.style.display ? '' : '1';
    this.head.textContent = c.eyebrow;
    this.big.textContent = c.big;
    this.side.textContent = c.side ?? '';
    this.foot.textContent = drawn(c.foot);
    this.foot.style.display = c.foot ? '' : 'none';
    this.foot.style.color = c.tone ? TONES[c.tone] : '#c3ccd8';
    const rk = String(c.rows ?? '');
    if (rk === this.rowKey) return;
    this.rowKey = rk;
    this.rows.style.display = c.rows?.length ? 'grid' : 'none';
    this.rows.replaceChildren(...(c.rows ?? []).flatMap(([k, v]) => {
      const a = document.createElement('span'), b = document.createElement('span');
      a.textContent = k; a.style.color = '#a3adbb';
      b.textContent = v; b.style.cssText = 'text-align:right;font-weight:600';
      return [a, b];
    }));
  }
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const FACE = 'var(--display,"Arial Narrow",system-ui,sans-serif)';
const TONE = { live: 'var(--gold,#f7bb45)', banked: 'var(--good,#5fc98a)', lost: 'var(--bad,#ef5a62)', warn: 'var(--accent,#ff5f1f)' };
const BG = 'var(--bg,rgba(11,15,23,.82))';
import { fresh, nameCaps, stale } from './keys-skate/hints.ts';
const el = (css: string, to?: HTMLElement, text = '', cls = '') => {
  const e = document.createElement('div');
  e.style.cssText = css; e.textContent = text; if (cls) e.className = cls;
  to?.append(e);
  return e;
};

export interface View { tone: 'live' | 'banked' | 'lost'; warn?: boolean; head: string; score: number; mult: number; lines: string[]; bar: number; foot: string }
export type Hint = [string[], string[], string, string?];

export class Readout {
  private ui: HTMLElement | null = null;
  private root!: HTMLElement; private keys!: HTMLElement; private lines!: HTMLElement; private head!: HTMLElement;
  private row!: HTMLElement; private num!: HTMLElement; private mult!: HTMLElement; private fill!: HTMLElement; private track!: HTMLElement; private foot!: HTMLElement;
  private shown = ''; private lineKey = ''; private alpha = 0; private kick = 0; private rolled = 0; private bar = '';
  private list: Hint[] = []; private pad = false; private left = 0; private keysAlpha = 0; private active = false; private native = false;

  private host: HTMLElement;
  constructor(ui: HTMLElement) { this.host = ui; }

  private build() {
    if (this.ui !== null) return;
    const home = this.host.querySelector<HTMLElement>('.gc-br');
    let ui = home;
    this.native = !!home;
    if (!ui) ui = el('position:absolute;right:16px;bottom:16px;display:flex;flex-direction:column;align-items:flex-end;gap:1em;font:500 14px/1.35 system-ui,sans-serif;color:#f4f6f9;pointer-events:none', this.host);
    this.ui = ui;
    this.root = el(`display:none;flex-direction:column;align-items:flex-end;min-width:12em;padding:.55em 1em .65em 3em;background:linear-gradient(270deg,rgba(11,15,23,.88),rgba(11,15,23,.7) 75%,rgba(11,15,23,0));border-right:.25em solid;border-radius:.25em .15em .15em .25em;text-align:right;text-shadow:var(--shade,0 1px 3px #000);font-variant-numeric:tabular-nums;pointer-events:none;white-space:nowrap`);
    this.root.dataset.skate = 'score';
    this.lines = el('font-weight:600;font-size:.92em;line-height:1.3;color:#cfd6df', this.root);
    this.head = el(`font:700 1.3em/1.2 ${FACE};letter-spacing:.06em;text-transform:uppercase`, this.root);
    this.row = el('display:flex;align-items:baseline;gap:.45em;transform-origin:100% 80%', this.root);
    this.num = el(`font:italic 700 2.3em/1 ${FACE}`, this.row);
    this.mult = el(`font:italic 700 1.6em/1 ${FACE};color:${TONE.live}`, this.row);
    this.foot = el('font-weight:600;font-size:.95em;color:#dfe4ea', this.root);
    this.track = el('align-self:stretch;margin:.3em 0 0 1.5em;height:.22em;background:#ffffff26;overflow:hidden', this.root);
    this.fill = el('height:100%;transform-origin:100% 50%', this.track);
    this.keys = el(`display:none;gap:.4em 1.1em;padding:.6em .9em;border-radius:.25em;background:${BG};pointer-events:none`);
    this.keys.dataset.skate = 'keys';
    ui.prepend(this.root, this.keys);
  }

  bump() { this.kick = 1; }

  hint(list: Hint[], seconds: number, pad: boolean) {
    this.build();
    this.list = list; this.left = seconds; this.active = true;
    this.fillKeys(pad);
  }

  private fillKeys(pad: boolean) {
    this.pad = pad;
    this.keys.replaceChildren(...fresh(this.list).map(([k, p, t, note]) => {
      const r = el('display:flex;align-items:center;gap:.5em;font-weight:600;white-space:nowrap', undefined, '', 'gc-keyhint');
      const caps = el('display:inline-flex;gap:4px', r);
      for (const n of pad ? p : k) {
        const c = document.createElement('kbd');
        c.textContent = n;
        if (pad) { c.className = 'gc-pad'; c.dataset.b = n; }
        if (!this.native) c.style.cssText = 'padding:0 .4em;border-radius:4px;background:#f4f6f9;color:#11151c;font:700 .86em/1.6 system-ui';
        caps.append(c);
      }
      if (note) { const w = el('line-height:1.25', r, t); el('font-weight:500;font-size:.86em;color:#cfd6df', w, note); } else r.append(t);
      return r;
    }));
    this.keys.style.borderRight = this.list[0]?.[3] ? '.28em solid var(--accent,#ff5f1f)' : '';
    this.keys.style.gridTemplateColumns = this.list.length > 3 ? 'auto auto' : 'auto';
    nameCaps(this.keys, this.list, pad);
  }

  hideKeys() { this.left = 0; }
  get hinting() { return this.left > 0; }
  get busy() { return this.active; }
  get crowded() {
    const hints = this.host.querySelector<HTMLElement>('.gc-hints'), find = this.host.querySelector<HTMLElement>('.gc-find');
    return (!!hints && !hints.hidden && hints.childElementCount > 0) || (!!find && !find.hidden);
  }

  show(v: View | null, dt: number, pad = false) {
    if (!v && !this.active) return;
    this.build();
    if (this.left > 0 || this.keysAlpha > 0) {
      this.left = Math.max(0, this.left - dt);
      if (pad !== this.pad || stale(this.keys)) this.fillKeys(pad);
      const to = this.left > 0 ? 1 : 0;
      this.keysAlpha = to ? Math.min(1, this.keysAlpha + dt * 4) : Math.max(0, this.keysAlpha - dt * 2.5);
      this.keys.style.display = this.keysAlpha > 0 ? 'grid' : 'none';
      this.keys.style.opacity = this.keysAlpha.toFixed(2);
    }
    this.alpha = v ? Math.min(1, this.alpha + dt * 8) : Math.max(0, this.alpha - dt * 3);
    this.root.style.display = this.alpha > 0 ? 'flex' : 'none';
    this.root.style.opacity = this.alpha.toFixed(2);
    this.root.style.transform = this.alpha < 1 ? `translateX(${((1 - this.alpha) * 0.8).toFixed(2)}em)` : '';
    if (!this.alpha) { this.rolled = 0; this.active = this.left > 0 || this.keysAlpha > 0; }
    if (!v) return;
    this.active = true;
    this.rolled = v.tone === 'live' && v.score >= this.rolled ? this.rolled + (v.score - this.rolled) * (1 - Math.exp(-18 * dt)) : v.score;
    if (Math.abs(v.score - this.rolled) < 3) this.rolled = v.score;
    const lk = v.lines.join('|');
    if (lk !== this.lineKey) { this.lineKey = lk; this.lines.replaceChildren(...v.lines.map((l) => el('', undefined, l))); }
    const text = fmt(this.rolled), key = `${v.tone}|${!!v.warn}|${v.head}|${text}|${v.mult}|${v.foot}`;
    if (key !== this.shown) {
      this.shown = key;
      const c = v.warn ? TONE.warn : TONE[v.tone];
      this.root.style.borderRightColor = c;
      this.head.textContent = v.head; this.head.style.color = c;
      this.num.textContent = text; this.num.style.color = v.tone === 'live' ? '' : c;
      this.row.style.display = v.score > 0 ? 'flex' : 'none';
      this.mult.textContent = `×${v.mult}`; this.mult.style.display = v.mult > 1 && v.tone === 'live' ? '' : 'none';
      this.foot.textContent = v.foot; this.foot.style.display = v.foot ? '' : 'none';
      this.track.style.display = v.tone === 'live' ? '' : 'none';
      this.fill.style.background = c;
    }
    const b = (Math.max(0, Math.min(1, v.bar)) * 100).toFixed(0);
    if (b !== this.bar) { this.bar = b; this.fill.style.transform = `scaleX(${Number(b) / 100})`; }
    if (this.kick > 0) {
      this.kick = Math.max(0, this.kick - dt * 5);
      this.row.style.transform = this.kick ? `translateY(${(-this.kick * 0.12).toFixed(3)}em) scale(${(1 + this.kick * 0.08).toFixed(3)})` : '';
    }
  }
}

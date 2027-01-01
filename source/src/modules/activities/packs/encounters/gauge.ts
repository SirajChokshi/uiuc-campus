import { drawn } from '../../keys-story/words.ts';

export class Needle {
  pos = 0;
  private dir = 1;
  speed = 0.85;
  lo = 0.4;
  hi = 0.66;
  hits = 0;
  misses = 0;
  rest = 0;
  readonly need: number;
  private rng: () => number;
  private eased = 0;

  constructor(need: number, rng: () => number) { this.need = need; this.rng = rng; this.shift(); }

  get done() { return this.hits >= this.need; }
  get inside() { return this.pos >= this.lo && this.pos <= this.hi; }

  private shift() {
    const w = Math.min(0.4, 0.26 - this.hits * 0.03 + this.eased * 0.06);
    this.lo = 0.12 + this.rng() * (0.76 - w); this.hi = this.lo + w;
  }

  tick(dt: number) {
    if (this.rest > 0) { this.rest -= dt; return; }
    this.pos += this.dir * this.speed * dt;
    if (this.pos > 1) { this.pos = 2 - this.pos; this.dir = -1; } else if (this.pos < 0) { this.pos = -this.pos; this.dir = 1; }
  }

  press(): 'hit' | 'miss' | null {
    if (this.rest > 0 || this.done) return null;
    const ok = this.pos >= this.lo - 0.015 && this.pos <= this.hi + 0.015;
    this.rest = 0.45;
    if (ok) { this.hits++; this.eased = 0; this.speed += 0.15; } else { this.misses++; this.eased++; }
    if (!this.done) this.shift();
    return ok ? 'hit' : 'miss';
  }
}

export class GaugeView {
  private el: HTMLElement;
  private zone: HTMLElement;
  private pin: HTMLElement;
  private pips: HTMLElement;
  private title: HTMLElement;
  private shown = false;

  constructor(parent: HTMLElement) {
    const el = (css: string, to?: HTMLElement) => { const e = document.createElement('div'); e.style.cssText = css; to?.append(e); return e; };
    this.el = el('position:absolute;left:50%;top:14%;transform:translateX(-50%);width:min(20em,46vw);padding:10px 14px 12px;border-left:4px solid #ffb84d;border-radius:2px 4px 4px 2px;background:linear-gradient(90deg,rgba(11,15,23,.92),rgba(11,15,23,.8));color:#f4f6f9;font:600 clamp(12px,calc(1.3vmin + 5px),26px)/1.3 system-ui,sans-serif;pointer-events:none;display:none');
    this.el.dataset.encounter = 'gauge';
    const head = el('display:flex;justify-content:space-between;margin-bottom:8px', this.el);
    this.title = el('', head);
    this.pips = el('color:#6dffae;letter-spacing:3px', head);
    const bar = el('position:relative;height:14px;border-radius:3px;background:rgba(255,255,255,.15)', this.el);
    this.zone = el('position:absolute;top:0;bottom:0;border-radius:3px;background:#3fcf7f', bar);
    this.pin = el('position:absolute;top:-4px;bottom:-4px;width:4px;margin-left:-2px;border-radius:2px;background:#fff;box-shadow:0 0 6px #000', bar);
    parent.prepend(this.el);
  }

  show(n: Needle | null, title = '') {
    if (!!n !== this.shown) {
      this.shown = !!n;
      this.el.style.display = n ? 'block' : 'none';
      if (n) this.el.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: 'ease-out' });
    }
    if (!n) return;
    title = drawn(title);
    if (this.title.textContent !== title) this.title.textContent = title;
    const pips = '●'.repeat(n.hits) + '○'.repeat(n.need - n.hits);
    if (this.pips.textContent !== pips) this.pips.textContent = pips;
    this.zone.style.left = `${n.lo * 100}%`; this.zone.style.width = `${(n.hi - n.lo) * 100}%`;
    this.pin.style.left = `${n.pos * 100}%`;
  }
  flash(ok: boolean) { this.el.animate([{ boxShadow: `0 0 0 3px ${ok ? '#3fcf7f' : '#ff5a4f'}` }, { boxShadow: '0 0 0 3px transparent' }], { duration: 450 }); }
  remove() { this.el.remove(); }
}

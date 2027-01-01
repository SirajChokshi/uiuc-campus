
export interface Fit {   scale: number; wrap: boolean }

const ONE = 0.86;

export function fitFor(ratio: number, below = false): Fit {
  if (!(ratio > 1)) return { scale: 1, wrap: false };
  if (ratio * ONE <= 1) return { scale: Math.floor(98 / ratio) / 100, wrap: false };
  const most = below ? 0.74 : 0.82, least = 0.62;
  return { scale: Math.max(least, Math.min(most, Math.floor(175 / ratio) / 100)), wrap: true };
}

const WRAP = { whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip', overflowWrap: 'anywhere', textWrap: 'balance' } as const;
const PLAIN = { whiteSpace: '', overflow: '', textOverflow: '', overflowWrap: '', textWrap: '', fontSize: '', lineHeight: '' } as const;

function fit(e: HTMLElement, below: boolean, lead: string) {
  Object.assign(e.style, PLAIN);
  const room = e.clientWidth, need = e.scrollWidth;
  if (!room || need <= room) return;
  const c = getComputedStyle(e), pad = parseFloat(c.paddingLeft) + parseFloat(c.paddingRight), size = parseFloat(c.fontSize);
  const f = fitFor((need - pad) / Math.max(1, room - pad), below);
  e.style.fontSize = `${(size * f.scale).toFixed(2)}px`;
  if (f.wrap || e.scrollWidth > e.clientWidth) Object.assign(e.style, WRAP, { lineHeight: lead });
}

export class LabelFit {
  private box: HTMLElement;
  private was = '';
  private room = 0;
  private wait = 0;
  constructor(box: HTMLElement) {
    this.box = box;
    document.fonts?.addEventListener?.('loadingdone', () => { this.was = ''; });
  }
  update() {
    const [top, low] = this.box.children as unknown as HTMLElement[];
    if (!top || !low) return;
    const said = `${top.textContent}|${low.textContent}`;
    if (said === this.was && --this.wait > 0) return;
    this.wait = 4;
    const room = this.box.clientWidth;
    if (!room || (said === this.was && room === this.room)) return;
    this.room = room;
    this.was = said;
    fit(top, !!low.textContent, '1.04');
    fit(low, false, '1.15');
    this.box.style.marginBottom = '';
    const c = getComputedStyle(this.box), extra = this.box.offsetHeight - parseFloat(c.minHeight);
    const margin = parseFloat(getComputedStyle(this.box.parentElement!).bottom) || 0;
    if (extra > 0.5) this.box.style.marginBottom = `${-Math.min(extra, Math.max(0, margin - 8)).toFixed(1)}px`;
  }
}

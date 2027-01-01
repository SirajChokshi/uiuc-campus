import { quietHeld } from '../play-story/bridge.ts';

export interface Rect { left: number; top: number; right: number; bottom: number }

export const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function rectOf(e: HTMLElement | null | undefined): Rect | null {
  if (!e || e.hidden || !e.isConnected) return null;
  if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true })) return null;
  const r = e.getBoundingClientRect();
  return r.width > 1 && r.height > 1 ? r : null;
}

export class Yielding {
  private column: HTMLElement;
  private banner: HTMLElement | null;
  private wait = 0;
  private was = false;
  constructor(column: HTMLElement) {
    this.column = column;
    this.banner = column.parentElement?.querySelector<HTMLElement>(':scope > .gc-banner') ?? null;
  }
  get busy() { return !!this.banner && !this.banner.hidden; }

  tick(dt: number, now = false) {
    const b = this.banner;
    if (!b) return;
    const on = !b.hidden;
    if (on === this.was && (!on || (!now && (this.wait -= dt) > 0))) return;
    this.was = on; this.wait = 0.25;
    const r = on ? rectOf(b) : null;
    for (const c of this.column.querySelectorAll<HTMLElement>(':scope > .gm')) {
      const q = r && !c.classList.contains('off') ? c.getBoundingClientRect() : null;
      const hide = !!q && !!r && q.height > 0 && overlaps(q, r);
      if (c.classList.contains('aside') !== hide) c.classList.toggle('aside', hide);
    }
  }
}

export const COVERED = '.gc-br > .gm-covered{visibility:hidden}';

let standings: Standings | undefined;
export const standingsUp = () => !!standings?.up || quietHeld();

export class Standings {
  private e: HTMLElement;
  private corner: HTMLElement | null;
  private wait = 0;
  private by = 0;
  constructor(e: HTMLElement) {
    standings?.drop();
    this.e = e;
    this.corner = e.parentElement?.querySelector<HTMLElement>(':scope > .gc-br') ?? null;
    standings = this;
  }
  get up() { return this.e.isConnected; }

  tick(dt: number) {
    if (!this.corner || (this.wait -= dt) > 0) return;
    this.wait = 0.25;
    const r = this.e.getBoundingClientRect(), home = { left: r.left + this.by, right: r.right + this.by, top: r.top, bottom: r.bottom };
    const hints = this.corner.querySelector<HTMLElement>(':scope > .gc-hints'), card = rectOf(this.corner.querySelector<HTMLElement>(':scope > .gc-find'));
    const by = card && overlaps(home, card) && card.left - 12 - r.width > 0 ? Math.ceil(home.right - card.left + 12) : 0;
    if (by !== this.by) { this.by = by; this.e.style.marginRight = by ? `${by}px` : ''; }
    if (hints) {
      const at = { left: home.left - by, right: home.right - by, top: home.top, bottom: home.bottom };
      hints.classList.toggle('gm-covered', !hints.hidden && overlaps(at, hints.getBoundingClientRect()));
    }
  }
  drop() {
    this.corner?.querySelector(':scope > .gm-covered')?.classList.remove('gm-covered');
    if (standings === this) standings = undefined;
  }
}

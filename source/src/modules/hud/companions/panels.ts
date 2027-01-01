import { layoutOf } from '../move-layout/layout.ts';
import type { Box } from './layout.ts';

const COLUMNS = '.gc-tl, .gc-tr, .gc-bl, .gc-br, .gc-bc';
const EVERY = 0.25;

export class Panels {
  private cols: HTMLElement[];
  private boxes: Box[] = [];
  private n = 0;
  private wait = 0;
  private sig = 0;

  private hud: HTMLElement;

  constructor(hud: HTMLElement) {
    this.hud = hud;
    this.cols = Array.from(hud.children).filter((e) => e.matches(COLUMNS)) as HTMLElement[];
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => { this.wait = 0; });
      for (const c of this.cols) ro.observe(c);
    }
  }

  stale() { this.wait = 0; }

  look(dt: number) {
    let sig = 0;
    for (let i = 0; i < this.cols.length; i++) {
      const k = this.cols[i].children;
      for (let j = 0; j < k.length; j++) sig += (k[j] as HTMLElement).hidden ? 1 : 7 + (k[j].textContent?.length ?? 0);
    }
    if ((this.wait -= dt) > 0 && sig === this.sig) return;
    this.wait = EVERY; this.sig = sig; this.n = 0;
    for (const c of this.cols) for (const e of c.children) {
      if ((e as HTMLElement).hidden) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden' || s.opacity === '0') continue;
      const b = this.boxes[this.n] ?? (this.boxes[this.n] = { x: 0, y: 0, w: 0, h: 0 });
      b.x = r.left; b.y = r.top; b.w = r.width; b.h = r.height;
      this.n++;
    }
  }

  read(out: Box[], n: number) {
    for (let i = 0; i < this.n; i++) {
      const a = this.boxes[i], b = out[n] ?? (out[n] = { x: 0, y: 0, w: 0, h: 0 });
      b.x = a.x; b.y = a.y; b.w = a.w; b.h = a.h;
      n++;
    }
    const more = (layoutOf(this.hud) as unknown as { taken?: { l: number; t: number; r: number; b: number }[]; ox?: number; oy?: number } | undefined);
    if (more?.taken) for (const a of more.taken) {
      const b = out[n] ?? (out[n] = { x: 0, y: 0, w: 0, h: 0 });
      b.x = a.l + (more.ox ?? 0); b.y = a.t + (more.oy ?? 0); b.w = a.r - a.l; b.h = a.b - a.t;
      n++;
    }
    return n;
  }
}

import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { cueLayer, type Box, type CueLayer } from './layer.ts';

export const TALL = 5.7, HALF = 4.6;

export class Heads {
  readonly L: CueLayer;
  led = false;
  private at: V3 | null = null;
  private x = 0; private y = 0; private tall = 0;
  private done = false;
  private b: Box = { x: 0, y: 0, w: 0, h: 0 };
  dx = 0; dy = 0;
  constructor(L: CueLayer) { this.L = L; }

  hang(at: V3, x: number, y: number, h: number) { this.at = at; this.x = x; this.y = y; this.tall = h; this.done = false; }
  drop() { this.at = null; this.dx = this.dy = 0; }
  has(at: V3) { return this.at === at; }

  put(at: V3, key: string, p: { x: number; y: number }, half = HALF, tall = TALL) {
    const mine = this.at === at, em = this.L.em, b = this.b;
    const x = mine ? this.x : p.x, y = mine ? this.y : p.y;
    if (mine && this.done) { p.x = x + this.dx; p.y = y + this.dy; return p; }
    const hw = (mine ? Math.max(half, HALF) : half) * em, up = (mine ? Math.max(tall, TALL) : tall) * em;
    b.x = x - hw; b.y = y - up; b.w = hw * 2; b.h = up + (mine ? this.tall : 0);
    this.L.place(mine ? 'head' : key, b); this.L.claim(b);
    p.x = b.x + hw; p.y = b.y + up;
    if (mine) { this.dx = p.x - x; this.dy = p.y - y; this.done = true; }
    return p;
  }
  settle() { if (this.at && !this.done) this.put(this.at, 'head', { x: this.x, y: this.y }); }
}

const all = new WeakMap<object, Heads>();
export function headsOf(ctx: Ctx): Heads | null {
  let H = all.get(ctx);
  if (!H) { const L = cueLayer(ctx); if (!L) return null; all.set(ctx, (H = new Heads(L))); }
  return H;
}

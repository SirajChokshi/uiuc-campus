import type { Ctx } from '../../../core/types.ts';
import { over } from '../../activities/peaceful-missions/over.ts';
import { project, type Box } from './layout.ts';

type Icon = (this: unknown, name: string, x: number, y: number, z: number, size: number) => void;
type Begin = (this: unknown, ...a: unknown[]) => void;
const MOST = 48, FAR = 80, BOB = 0.1, DRAWN = 0.8;

export class Icons {
  private at = new Float32Array(MOST * 4);
  private n = 0;
  private ex = 0;
  private ez = 0;
  private fx: object | null = null;
  private p = { x: 0, y: 0, d: 0 };

  watch(ctx: Ctx) {
    const fx = (ctx.services.activities as { fx?: object } | undefined)?.fx;
    if (!fx || fx === this.fx) return;
    this.fx = fx; this.n = 0;
    over<Begin>(fx, 'begin', (f) => { const self = this; return function (this: unknown, ...a: unknown[]) {
      const e = (a[1] as { position?: { x: number; z: number } } | undefined)?.position;
      self.n = 0; self.ex = e?.x ?? NaN; self.ez = e?.z ?? NaN;
      f()?.apply(this, a);
    }; });
    over<Icon>(fx, 'icon', (f) => {
      const self = this;
      return function (this: unknown, name: string, x: number, y: number, z: number, size: number) {
        if (self.n < MOST && size > 0.02 && !((x - self.ex) ** 2 + (z - self.ez) ** 2 > FAR * FAR)) { const k = self.n++ * 4; self.at[k] = x; self.at[k + 1] = y; self.at[k + 2] = z; self.at[k + 3] = size; }
        f()?.call(this, name, x, y, z, size);
      };
    });
  }

  read(view: ArrayLike<number>, proj: ArrayLike<number>, W: number, H: number, out: Box[], n: number) {
    for (let i = 0; i < this.n; i++) {
      const k = i * 4;
      if (!project(view, proj, this.at[k], this.at[k + 1], this.at[k + 2], W, H, this.p) || this.p.d > FAR) continue;
      const m = Math.abs(proj[5] * H * 0.5 / this.p.d), r = this.at[k + 3] * m * DRAWN, v = r + BOB * m;
      const b = out[n] ?? (out[n] = { x: 0, y: 0, w: 0, h: 0 });
      b.x = this.p.x - r; b.y = this.p.y - v; b.w = r * 2; b.h = v * 2;
      n++;
    }
    return n;
  }
}

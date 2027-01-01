import { clamp } from '../util.ts';
import { sliceX, sliceY, vec, type Margins } from './spec.ts';
import type { Face, Fixture } from '../fixtures.ts';

export function parseBoard(x: Record<string, unknown>, w: number, h: number): Margins | undefined {
  const b = vec(x.border, 3) ? [clamp(x.border[0], 0, w * 0.45), clamp(x.border[1], 0, h * 0.45), clamp(x.border[2], 0, h * 0.45)] as [number, number, number] : undefined;
  const border = b?.some((v) => v > 0) ? b : undefined;
  const stretch: [number, number] | undefined = vec(x.stretch, 2) && x.stretch[0] > 0.2 && x.stretch[1] >= x.stretch[0] ? [x.stretch[0], x.stretch[1]] : undefined;
  return border || stretch ? { w, h, border, stretch } : undefined;
}

export function fitBoard(fx: Fixture, w: number, h: number): [number, number, number] | undefined {
  const b = fx.board!, sx = w / b.w, sy = h / b.h, [lo, hi] = b.stretch ?? [0.72, 1.38];
  return sx < lo || sx > hi || sy < lo || sy > hi ? undefined : [sx, sy, Math.min(sy, 1.2)];
}

export function boardFace(fx: Fixture, q: Face, s: number[]): Face {
  const b = fx.board;
  if (!b?.border || Math.abs(q.yaw) > 0.1) return q;
  const x0 = sliceX(b, q.center[0] - q.size[0] / 2, s[0]), x1 = sliceX(b, q.center[0] + q.size[0] / 2, s[0]);
  const y0 = sliceY(b, q.center[1] - q.size[1] / 2, s[1]), y1 = sliceY(b, q.center[1] + q.size[1] / 2, s[1]);
  return { ...q, center: [(x0 + x1) / 2 / s[0], (y0 + y1) / 2 / s[1], q.center[2]], size: [(x1 - x0) / s[0], (y1 - y0) / s[1]] };
}

export function bestBoard(list: Fixture[], w: number, h: number): Fixture | undefined {
  let best: Fixture | undefined, err = Infinity;
  for (const fx of list) {
    const s = fitBoard(fx, w, h), e = s && Math.abs(Math.log(s[0])) + Math.abs(Math.log(s[1]));
    if (e !== undefined && e < err - 1e-6) { err = e; best = fx; }
  }
  return best;
}

export function fitPost(fx: Fixture, w: number, h: number, foot?: number): [number, number, number] | undefined {
  const q = fx.faces[0];
  if (!q) return;
  const sx = w / q.size[0], sy = h / q.size[1], fits = (k: number) => k >= 0.75 && k <= 1.35;
  if (!fits(sx) || !fits(sy) || !fits(sx / sy) || (foot !== undefined && Math.abs((q.center[1] - q.size[1] / 2) * sy - foot) > 0.6)) return;
  const side = Math.abs(Math.sin(q.yaw)) > 0.7, thin = Math.min(sx, 1);
  return side ? [thin, sy, sx] : [sx, sy, thin];
}

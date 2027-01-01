import { shade } from '../../../interiors/mesher.ts';
import type { OtherKind } from './kinds.ts';

export interface FixtureShape {
  kind: OtherKind;
  width: number; length: number; height: number;
  keep: boolean;
}

const is = (a: number, b: number) => Math.abs(a - b) < 0.002;
const lit = (c: number, k = 0.75) => shade(c, k);
const candle = (rx: number, ry: number): FixtureShape => ({ kind: 'candle', width: Math.max(0.02, rx * 0.8), length: Math.max(0.02, rx * 0.8), height: ry * 2.8, keep: false });

export function ballFlame(c: number, rx: number, ry: number, rz: number): FixtureShape | null {
  if (c === 0xffc060 && ((is(rx, 0.025) && is(ry, 0.04)) || (is(rx, 0.01) && is(ry, 0.02)) || (is(rx, 0.012) && is(ry, 0.02)))) return candle(rx, ry);
  if (c === 0xffc070 && is(rx, 0.016) && is(ry, 0.032)) return candle(rx, ry);
  if (c === 0xffb060 && is(rx, 0.016) && is(ry, 0.028)) return candle(rx, ry);
  if (c === lit(0xffb050, 0.9) && is(rx, 0.015) && is(ry, 0.025)) return candle(rx, ry);
  if (c === 0xff9060 && is(rx, 0.06) && is(ry, 0.08)) return { ...candle(rx * 0.6, ry), kind: 'lantern' };
  return null;
}

export function cylFlame(c: number, r: number, h: number, r1: number): FixtureShape | null {
  if ((c === 0xe87a20 || c === 0xf0b040) && is(r, 0.09) && is(r1, 0.01)) return { kind: 'hearth', width: 0.18, length: 0.18, height: h, keep: false };
  if (c === 0xf07a20 && is(r, 0.17) && is(h, 0.04)) return { kind: 'wok', width: 0.32, length: 0.32, height: 0.16, keep: true };
  if (c === 0xf07a20 && is(r, 0.22) && is(h, 0.01)) return { kind: 'tandoor', width: 0.36, length: 0.36, height: 0.22, keep: true };
  return null;
}

export function faceFlame(c: number, w: number, h: number): FixtureShape | null {
  if (c === 0xff8a30 && is(h, 0.18)) return { kind: 'fireplace', width: w * 1.3, length: 0.1, height: 0.4, keep: false };
  if ((c === lit(0xff8a20) || c === lit(0xffb040)) && is(w, 0.1) && h > 0.19 && h < 0.51) return { kind: 'hearth', width: 0.14, length: 0.1, height: h, keep: false };
  if (c === lit(0xff7a20) && is(w, 0.16) && is(h, 0.12)) return { kind: 'stove', width: 0.15, length: 0.05, height: 0.11, keep: true };
  if (c === 0xe86a20 && is(w, 0.2) && is(h, 0.03)) return { kind: 'burner', width: 0.2, length: 0.03, height: 0.06, keep: true };
  if (c === 0xc85a1a && is(h, 0.18)) return { kind: 'oven', width: w * 0.9, length: 0.05, height: 0.16, keep: true };
  if (c === 0xe8602a && is(h, 0.65)) return { kind: 'spit', width: w * 0.9, length: 0.05, height: 0.6, keep: true };
  if (c === 0xf06a20 && is(w, 0.24) && is(h, 0.1)) return { kind: 'smoker', width: 0.22, length: 0.05, height: 0.09, keep: true };
  if ((c === 0xe06020 && ((is(w, 0.08) && is(h, 0.06)) || (is(w, 0.04) && is(h, 0.04)))) || (c === 0xf07020 && is(w, 0.1) && is(h, 0.08)) || (c === 0xa03020 && ((is(w, 0.1) && is(h, 0.04)) || (is(w, 0.12) && is(h, 0.05)))))
    return { kind: 'kiln', width: w * 0.9, length: 0.03, height: h * 0.9, keep: true };
  return null;
}

export function topFlame(c: number, w: number, l: number): FixtureShape | null {
  return c === 0xd8501a && is(w, 0.18) && is(l, 0.22) ? { kind: 'grill', width: 0.16, length: 0.2, height: 0.1, keep: true } : null;
}

export const WINDOW_FLAME = 0xd05018, WINDOW_CORNERS = 54;
export const windowFlame = (): FixtureShape => ({ kind: 'kiln', width: 0.12, length: 0.03, height: 0.1, keep: true });

export const TURNED_FLAME = 0xffd49a;
export const turnedFlame = (): FixtureShape => ({ kind: 'candle', width: 0.03, length: 0.03, height: 0.1, keep: false });

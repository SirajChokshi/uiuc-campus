import type { Win } from '../../../style.ts';

export type Kind = 'even' | 'hung' | 'slide' | 'high' | 'low' | 'uneven';

export interface TrueLayout {
  kind: Kind; cols: number; rows: number; group: number; seed: number;
  up: readonly [number, number]; down: readonly [number, number];
}

export interface TrueDress {
  mode: number; seed: number;
    bare: boolean;
    head: string;
    flat: boolean;
}

const PUNCHED = 1, ARCHED = 2, STORE = 6;
export const SEGMENT = 0.4;
export const FLAT = 16384;

export function dressOf(w: Win): TrueDress | undefined {
  const D = w.dressed;
  return D && D.mode === w.mode && D.seed === w.seed && w.frameW >= 0 ? D : undefined;
}

export const archRise = (w: Win, hw: number) => Math.min(w.dressed && dressOf(w)?.flat ? hw * SEGMENT : hw, w.h * 0.45);
export const LOW = { share: 0.25, most: 0.6 } as const;

export function layoutOf(w: Win): TrueLayout | undefined {
  const L = w.verified;
  if (!L || L.cols !== w.cols || L.rows !== w.rows || L.group !== w.group || L.seed !== w.seed || w.frameW < 0) return undefined;
  if (w.mode !== PUNCHED && !(w.mode === STORE && L.kind === 'high')) return undefined;
  return L;
}

const split = (L: TrueLayout | undefined): L is TrueLayout => !!L && (L.kind === 'low' || L.kind === 'uneven');

export function tableRows(w: Win): number {
  if (w.dressed && w.mode === ARCHED && dressOf(w)?.flat) return -(FLAT + w.rows);
  const L = w.verified && layoutOf(w);
  if (!split(L)) return w.rows;
  const code = ((((L.kind === 'low' ? 8 : 0) + L.up[0]) * 8 + L.up[1]) * 8 + L.down[0]) * 8 + L.down[1];
  return -code;
}

export function unpackRows(v: number) {
  const c = -v, d = (k: number) => Math.floor(c / 8 ** k) % 8;
  return { low: c >= 4096, up: [d(3), d(2)], down: [d(1), d(0)] };
}

export const railAt = (L: TrueLayout, h: number) => (L.kind === 'low' ? Math.min(h * LOW.share, LOW.most) : h / 2);

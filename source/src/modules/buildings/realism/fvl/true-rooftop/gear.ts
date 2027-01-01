import type { P3 } from '../../../mesh.ts';
import { FIN, Frame, S, UP } from '../../roofwork-kit.ts';

const disc = (f: Frame, h: number, r: number, n: number) => f.quad(Array.from({ length: n }, (_, i): P3 => [Math.cos((i / n) * 6.283) * r, h, Math.sin((i / n) * 6.283) * r]), UP);

export function condenser(f: Frame, k: number, body: number, sink: number, lite: boolean) {
  const r = k / 2, y = 0.12, top = y + k;
  if (f.hi) {
    f.paint(0x8d9092, FIN.zinc, S.metal).lathe(0, 0, [[r * 0.86, top], [r * 0.84, top + 0.06], [r * 0.76, top + 0.06], [r * 0.74, top + 0.01]], 14);
    f.paint(0x2c2c2c).tube([[r * 0.6, y + 0.15, r], [r * 0.6, y + 0.15, r + 0.12], [r * 0.6, 0.05, r + 0.18]], 0.03, 5);
    return;
  }
  f.paint(0x6b675f).box(-r - 0.06, -sink, -r * 0.85, r + 0.06, y, r * 0.85, sink > 0 ? 1 : 3);
  f.paint(0x62645f, FIN.coil).box(-r + 0.03, y, -r + 0.03, r - 0.03, top - 0.1, r - 0.03, 3, 0.75);
  f.paint(body).box(-r, top - 0.1, -r, r, top, r, lite ? 1 : 0);
  if (!lite) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) f.blk(i * (r - 0.03), y, j * (r - 0.03), 0.06, k - 0.1, 0.06, 3);
    f.box(r - 0.22, y, r - 0.04, r, top - 0.1, r - 0.005, 19);
  }
  f.paint(0x2a2c2e, FIN.hollow);
  disc(f, top + 0.015, r * 0.78, lite ? 6 : 8);
}

export function block(f: Frame, w: number, h: number, d: number, body: number, lift: number) {
  f.paint(body).box(-w / 2, lift, -d / 2, w / 2, lift + h, d / 2);
}

export function vent(f: Frame, sink: number) {
  if (f.hi) { f.paint(0x4b4d4e).lathe(0, 0, [[0.42, 0.01], [0.3, 0.08], [0.24, 0.2]], 10); return; }
  f.paint(0xa9adb0, FIN.zinc, S.metal).lathe(0, 0, [[0.36, -sink], [0.24, 0.18], [0.24, 0.6]], 8, 0.7);
  f.paint(0x34373a, FIN.hollow).lathe(0, 0, [[0.2, 0.6], [0.2, 0.72]], 8);
  f.paint(0xb2b5b6, FIN.zinc, S.metal).lathe(0, 0, [[0, 0.72], [0.4, 0.72], [0, 0.95]], 8);
}

export function duct(f: Frame, len: number) {
  if (f.hi) return;
  f.paint(0xa9adb0, FIN.zinc, S.metal).box(0, 0.2, -0.35, len, 0.75, 0.35, 0, 0.85);
  f.paint(0x6b675f);
  for (let t = 0.5; t < len; t += 3) f.blk(t, 0, 0, 0.15, 0.2, 0.9, 3);
}

export function round(f: Frame, r: number, h: number, sink: number) {
  if (f.hi) { f.paint(0x8c8f90, FIN.zinc, S.metal).lathe(0, 0, [[r + 0.08, 0], [r + 0.08, 0.05], [r, 0.07]], 14); return; }
  const n = r > 0.5 ? 12 : 8;
  f.paint(0x9a9d9e, FIN.zinc, S.metal).lathe(0, 0, [[r, -sink], [r, h]], n, 0.75);
  f.surf(0x8fa4b0, S.glass).lathe(0, 0, [[r, h], [r * 0.7, h + r * 0.35], [0, h + r * 0.5]], n);
}

export function skylight(f: Frame, len: number, wide: number, lite: boolean) {
  const A = len / 2, B = wide / 2, y = 0.5, rise = Math.min(1.4, B * 0.4), ridge = Math.max(0, A - B * 0.8);
  const c = (i: number, j: number): P3 => [i * A, y, j * B], r0: P3 = [-ridge, y + rise, 0], r1: P3 = [ridge, y + rise, 0];
  if (f.hi) {
    f.paint(0x4a4d50);
    for (const [i, j, k, l] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) f.bar(c(i, j), c(k, l), 0.1);
    return;
  }
  f.paint(0x8c8f90, FIN.zinc, S.metal).box(-A - 0.05, -0.3, -B - 0.05, A + 0.05, y, B + 0.05, 3, 0.7);
  f.surf(0x5a7080, S.glass);
  f.quad([c(-1, -1), c(1, -1), r1, r0], [0, 1, -1]);
  f.quad([c(1, 1), c(-1, 1), r0, r1], [0, 1, 1]);
  f.quad([c(1, -1), c(1, 1), r1], [1, 1, 0]);
  f.quad([c(-1, 1), c(-1, -1), r0], [-1, 1, 0]);
  if (lite) return;
  f.paint(0x4a4d50);
  f.bar(r0, r1, 0.1);
  f.bar(c(-1, -1), r0, 0.07); f.bar(c(-1, 1), r0, 0.07); f.bar(c(1, -1), r1, 0.07); f.bar(c(1, 1), r1, 0.07);
  const n = Math.max(1, Math.round((ridge * 2) / 1.2));
  for (let i = 0; i <= n; i++) { const a = -ridge + (2 * ridge * i) / n; for (const j of [-1, 1]) f.bar([a, y, j * B], [a, y + rise, 0], 0.06); }
}

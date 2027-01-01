import type { Builder, P3, Paint } from '../mesh.ts';
import { drawPoster, icon } from '../paint.ts';
import type { Style } from '../style.ts';
import { kftPoster, kftTransom } from './art-kung-fu-tea-window.ts';
import { CAPITAL, DOOR_GLASS, type ExactPoster } from './exact-bays.ts';

const flat = (c: string): Paint => ({ c, rough: 0.5, metal: 0.1 });
const STEEL: Paint = { c: '#d0d3d5', rough: 0.35, metal: 0.4 };

export function transomPanel(b: Builder, x0: number, x1: number, y0: number, y1: number, d: number, fill: string) {
  b.box(flat(fill), x0, y0, d, x1, y1, d + 0.01, 'bd');
}

export const transomFace = (c: CanvasRenderingContext2D, w: number, h: number, fill: string, mark: string, seed: number, suite?: string) => kftTransom(c, w, h, fill, mark, seed, suite);

export function exactLeaf(b: Builder, a: number, c: number, h: number, d: number, frame: Paint, handle: 'left' | 'right', rail: number): [number, number, number, number] {
  const s = 0.1, lo = DOOR_GLASS[0], hi = Math.min(DOOR_GLASS[1], h - 0.1);
  b.box(frame, a, h - 0.04, d, c, h + 0.04, d + 0.08, 'blr');
  for (const x of [a, c - s]) b.box(frame, x, 0, d, x + s, h, d + 0.07, 'btd');
  b.box(frame, a, hi, d, c, h - 0.04, d + 0.068, 'blrt');
  b.box(frame, a, 0, d, c, lo, d + 0.068, 'blrd');
  b.box(STEEL, a + s, rail - 0.02, d + 0.03, c - s, rail + 0.02, d + 0.07, '');
  const x = handle === 'left' ? a + 0.14 : c - 0.14;
  b.box(STEEL, x - 0.022, 0.8, d + 0.14, x + 0.022, 1.4, d + 0.18, '');
  for (const y of [0.85, 1.3]) b.box(STEEL, x - 0.015, y, d + 0.04, x + 0.015, y + 0.03, d + 0.15, 'b');
  return [a + s, lo, c - s, hi];
}

export function archAwning(b: Builder, a: number, c: number, y: number, d0: number, depth: number, rise: number, cloth: Paint, under: Paint, n: number, skirt?: number) {
  const d1 = d0 + depth, m = (a + c) / 2, w = (c - a) / 2, steps = n > 8 ? 8 : 4;
  const at = (i: number, k: number): P3 => {
    const u = a + ((c - a) * i) / n, q = Math.min(1, Math.abs(u - m) / w);
    const arch = Math.sqrt(Math.max(0, 1 - (skirt ? q * q : q * q * q * q)));
    const top = skirt ? rise - 0.2 * (1 - arch) : 0.4 + (rise - 0.4) * arch, hem = skirt ? Math.min(skirt, rise - 0.03) - 0.15 * (1 - arch) : 0.12;
    return [u, y + hem + (top - hem) * Math.sin((k * Math.PI) / 2), d1 - depth * (1 - Math.cos((k * Math.PI) / 2))];
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < steps; j++) b.face(cloth, at(i, j / steps), at(i + 1, j / steps), at(i + 1, (j + 1) / steps), at(i, (j + 1) / steps));
    const p = at(i, 0), q = at(i + 1, 0), p0: P3 = [p[0], y, d1], q0: P3 = [q[0], y, d1];
    b.face(cloth, p0, q0, q, p);
    b.face(under, [p[0], y, d0], [q[0], y, d0], q0, p0);
  }
  for (const [i, s] of [[0, 1], [n, -1]]) {
    const o: P3 = [at(i, 0)[0], y, d0], p = at(i, 0), p0: P3 = [p[0], y, d1];
    if (s > 0) b.tri(cloth, o, p0, p); else b.tri(cloth, o, p, p0);
    for (let j = 0; j < steps; j++) {
      const e = at(i, j / steps), g = at(i, (j + 1) / steps);
      if (s > 0) b.tri(cloth, o, e, g); else b.tri(cloth, o, g, e);
    }
  }
}

export function exactPoster(c: CanvasRenderingContext2D, w: number, h: number, st: Style, p: ExactPoster) {
  if (p.art) return kftPoster(c, w, h, p);
  const own: Style = { ...st, kind: 'boba', icon: 'boba', bg: p.bg, fg: p.ink, accent: p.accent, look: p.design ?? 0, specials: [p.text] };
  const cups = p.cups ?? [], split = cups.length ? Math.round(h * 0.62) : h;
  drawPoster(c, w, split, own, 0);
  if (!cups.length) return;
  c.fillStyle = p.bg; c.fillRect(0, split, w, h - split);
  const step = w / cups.length, size = Math.min(step * 1.1, (h - split) * 0.95);
  cups.forEach((col, i) => icon(c, 'boba', step * (i + 0.5), split + (h - split) / 2, size, col, p.bg));
}

export function capital(b: Builder, a: number, c: number, top: number, d: number, stone: Paint) {
  const y = top - CAPITAL;
  b.box(stone, a - 0.02, y, d - 0.1, c, y + 0.07, d + 0.03, 'b');
  b.box(stone, a, y + 0.07, d - 0.1, c, y + 0.12, d + 0.015, 'b');
  b.box(stone, a - 0.03, y + 0.12, d - 0.1, c, y + 0.28, d + 0.05, 'b');
  b.box(stone, a - 0.05, y + 0.28, d - 0.1, c, top, d + 0.09, 'b');
}

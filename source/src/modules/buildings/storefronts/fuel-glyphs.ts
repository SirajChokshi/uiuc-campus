import type { XZ } from '../../../core/data.ts';

export interface Glyph { outer: XZ[]; holes?: XZ[][] }

const rad = (d: number) => (d * Math.PI) / 180;
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): XZ[] {
  return Array.from({ length: n + 1 }, (_, i): XZ => { const a = rad(a0 + ((a1 - a0) * i) / n); return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
}

const STEM = 0.25, BAR = 0.21;

const CAPITALS: Record<string, { w: number; draw: (n: number) => Glyph }> = {
  C: { w: 0.86, draw: (n) => {
    const k = 2 * Math.max(2, Math.round(n * 0.8));
    return { outer: [...arc(0.5, 0.5, 0.5, 0.515, 38, 322, k), ...arc(0.5, 0.5, 0.245, 0.295, 326, 34, k)] };
  } },
  I: { w: STEM, draw: () => ({ outer: [[0, 0], [STEM, 0], [STEM, 1], [0, 1]] }) },
  R: { w: 0.8, draw: (n) => ({
    outer: [[0, 0], [STEM, 0], [STEM, 0.38], [0.31, 0.38], [0.52, 0], [0.8, 0], [0.56, 0.42], ...arc(0.45, 0.695, 0.31, 0.305, -52, 90, n), [0, 1]],
    holes: [[[STEM, 0.57], ...arc(0.4, 0.69, 0.12, 0.12, -90, 90, Math.max(2, n >> 1)), [STEM, 0.81]]],
  }) },
  L: { w: 0.6, draw: () => ({ outer: [[0, 0], [0.6, 0], [0.6, 0.22], [STEM, 0.22], [STEM, 1], [0, 1]] }) },
  E: { w: 0.64, draw: () => ({ outer: [[0, 0], [0.64, 0], [0.64, BAR], [STEM, BAR], [STEM, 0.405], [0.6, 0.405], [0.6, 0.6], [STEM, 0.6], [STEM, 1 - BAR], [0.63, 1 - BAR], [0.63, 1], [0, 1]] }) },
};

export function word(text: string, width: number, n: number): Glyph[] {
  const caps = [...text].map((c) => CAPITALS[c]), ink = caps.reduce((s, c) => s + c.w, 0), gap = 0.1, k = (width - gap * (caps.length - 1)) / ink;
  let x = 0;
  return caps.map((c) => {
    const g = c.draw(n), x0 = x, move = (r: XZ[]) => r.map(([u, v]): XZ => [u * k + x0, v]);
    x += c.w * k + gap;
    return { outer: move(g.outer), holes: g.holes?.map(move) };
  });
}

function rim(p: XZ, q: XZ): number {
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
  const b = p[0] * ux + p[1] * uy, t = -b + Math.sqrt(b * b - (p[0] * p[0] + p[1] * p[1] - 1));
  return (Math.atan2(p[1] + uy * t, p[0] + ux * t) * 180) / Math.PI;
}

export function kDisc(n: number): { k: Glyph; face: Glyph; rim: XZ[] } {
  const L = -0.45, R = -0.11, T = 0.55, B = -0.55;
  const crotch: XZ = [0.24, 0.03], heel: XZ = [R, -0.07];
  const a0 = rim(heel, [0.3, -0.62]), a1 = rim(crotch, [0.62, -0.48]);
  const turn = (from: number, to: number) => arc(0, 0, 1, 1, from, to, Math.max(1, Math.ceil(((to - from) / 180) * n)));
  const foot = turn(a0, a1), rest = turn(a1, a0 + 360), arm: XZ[] = [[R, 0.12], [0.25, T], [0.66, T], crotch];
  const stem: XZ[] = [[R, B], [L, B], [L, T], [R, T]];
  return {
    k: { outer: [heel, ...foot, ...[...arm].reverse(), ...[...stem].reverse()] },
    face: { outer: [...rest, heel, ...stem, ...arm] },
    rim: [...foot, ...rest.slice(1, -1)],
  };
}

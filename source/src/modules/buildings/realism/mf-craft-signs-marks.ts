import { setLine, shapeOf, type Face, type Shape } from './mf-craft-signs-type.ts';

export type MarkKind = 'blockI' | 'disc' | 'ring' | 'oval' | 'square' | 'diamond' | 'shield' | 'house' | 'towers' | 'bars' | 'arrow' | 'arrowLeft' | 'star' | 'monogram';
export interface Layer { pts: [number, number][]; holes?: [number, number][][]; tone?: 0 | 1 | 2 }
export type Mark = MarkKind | { kind?: MarkKind; text?: string; face?: Face; layers?: Layer[];   aspect?: number; color?: number | string; color2?: number | string; color3?: number | string; size?: number };

export interface Emblem { aspect: number; layers: { sh: Shape; tone: number; x: number; y: number; k: number }[] }

const flat = (p: [number, number][]) => p.flat();
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];
const oval = (rx: number, ry: number, n = 28, cx = 0, cy = 0) => { const r: number[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; r.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); } return r; };
const blockI = (d: number) => {
  const a = 0.3 + d, b = 0.15 + d, h = 0.46 + d, t = 0.27 - d;
  return [-a, -h, a, -h, a, -t, b, -t, b, t, a, t, a, h, -a, h, -a, t, -b, t, -b, -t, -a, -t];
};
const shield = (k: number) => {
  const r: number[] = [-0.4 * k, 0.5 * k];
  for (let i = 0; i <= 12; i++) { const t = i / 12, a = Math.abs(t - 0.5) * 2; r.push((t - 0.5) * 0.8 * k, (-0.5 + 0.55 * a ** 1.8) * k); }
  return [...r, 0.4 * k, 0.5 * k];
};
const arrow = (d: number) => [-0.5, -0.09, 0.1, -0.09, 0.1, -0.32, 0.5, 0, 0.1, 0.32, 0.1, 0.09, -0.5, 0.09].map((v, i) => (i % 2 ? v : v * d));

function build(kind: MarkKind, text: string | undefined, face: Face, n: number): Emblem {
  const E: Emblem = { aspect: 1, layers: [] };
  const add = (tone: number, ...r: number[][]) => { const sh = shapeOf(r); if (sh) E.layers.push({ sh, tone, x: 0, y: 0, k: 1 }); };
  const word = (tone: number, w: number, h: number, y = 0) => {
    if (!text) return;
    const run = setLine(face, text, 0.02, n < 20 ? 1 : 0), k = Math.min(h, w / Math.max(0.1, run.x1 - run.x0));
    for (const { g, x } of run.glyphs) for (const sh of g.shapes) E.layers.push({ sh, tone, x: (x - (run.x0 + run.x1) / 2) * k, y: y - k / 2, k });
  };
  switch (kind) {
    case 'blockI': E.aspect = 0.7; add(1, blockI(0.04)); add(0, blockI(0)); break;
    case 'disc': add(0, oval(0.5, 0.5, n)); word(1, 0.68, 0.46); break;
    case 'ring': add(0, oval(0.5, 0.5, n), oval(0.4, 0.4, n)); word(0, 0.6, 0.4); break;
    case 'oval': E.aspect = 1.5; add(0, oval(0.75, 0.5, n)); add(1, oval(0.68, 0.43, n)); word(2, 1.05, 0.42); break;
    case 'square': add(0, rect(-0.5, -0.5, 0.5, 0.5)); word(1, 0.76, 0.56); break;
    case 'diamond': add(0, [0, -0.5, 0.5, 0, 0, 0.5, -0.5, 0]); if (text) word(1, 0.5, 0.32); else add(1, [0, -0.26, 0.26, 0, 0, 0.26, -0.26, 0]); break;
    case 'shield': E.aspect = 0.8; add(0, shield(1)); add(1, shield(0.84)); word(2, 0.5, 0.32, 0.06); break;
    case 'house':
      add(0, [-0.5, 0.02, 0, 0.5, 0.5, 0.02, 0.36, 0.02, 0.36, -0.5, -0.36, -0.5, -0.36, 0.02]);
      if (text) word(1, 0.56, 0.34, -0.2); else add(1, rect(-0.11, -0.5, 0.11, -0.12));
      break;
    case 'towers':
      E.aspect = 0.9;
      [[-0.45, -0.2, 0.1], [-0.13, 0.13, 0.5], [0.2, 0.45, 0.28]].forEach(([a, b, t], i) => {
        add(i === 1 ? 0 : 1, rect(a, -0.5, b, t));
        if (n >= 20) for (let y = t - 0.16; y > -0.42; y -= 0.16) add(2, rect(a + 0.06, y, b - 0.06, y + 0.07));
      });
      break;
    case 'bars': E.aspect = 1.2; for (let i = 0; i < 3; i++) add(i === 1 ? 1 : 0, rect(-0.6, -0.5 + i * 0.38, 0.6, -0.26 + i * 0.38)); break;
    case 'arrow': add(0, arrow(1)); break;
    case 'arrowLeft': add(0, arrow(-1)); break;
    case 'star': { const r: number[] = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 0.21 : 0.52; r.push(Math.cos(a) * q, Math.sin(a) * q - 0.04); } add(0, r); break; }
    case 'monogram': { const run = setLine(face, text ?? 'A', 0.02); E.aspect = Math.max(0.5, run.x1 - run.x0); word(0, E.aspect, 1); break; }
    default: { const never: never = kind; return never; }
  }
  return E;
}

const cache = new Map<string, Emblem>();
export function emblem(m: Mark, fine = true): Emblem {
  const o = typeof m === 'string' ? { kind: m } : m, n = fine ? 28 : 14;
  if (o.layers) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const l of o.layers) for (const [x, y] of l.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const k = 1 / Math.max(1e-6, y1 - y0), E: Emblem = { aspect: o.aspect ?? (x1 - x0) * k, layers: [] };
    for (const l of o.layers) { const sh = shapeOf([flat(l.pts), ...(l.holes ?? []).map(flat)]); if (sh) E.layers.push({ sh, tone: l.tone ?? 0, x: (-(x0 + x1) / 2) * k, y: (-(y0 + y1) / 2) * k, k }); }
    return E;
  }
  const kind = o.kind ?? 'disc', face = o.face ?? 'bold', key = `${kind}|${o.text ?? ''}|${face}|${n}`;
  let E = cache.get(key);
  if (!E) { if (cache.size > 200) cache.clear(); cache.set(key, (E = build(kind, o.text, face, n))); }
  return E;
}

import type { Surf } from './_api.ts';
import { curve, dims, oval, piece, shrink, type Chisel, type P2, type Target } from '../realism/mf-craft-ornament-core.ts';
import { volute } from '../realism/mf-craft-ornament-relief.ts';

const UP = Math.PI / 2;
const mirror = (half: P2[]): P2[] => [...half, ...half.slice().reverse().map(([x, y]): P2 => [-x, y])];

export function pendant(w: Target, s: number, top: number) {
  return piece(w, 'g604pendant', s, top, [-0.28, 0.28, -0.86, 0, 0.07], undefined, w.trim, (g) => {
    const out = mirror([[0.11, -0.86], [0.11, -0.5], [0.22, -0.5], [0.22, -0.27], [0.27, -0.27], [0.27, 0]]);
    g.cut(out, 0, 0.04, 0);
    if (g.lv > 1) return;
    g.cut(mirror([[0.06, -0.8], [0.06, -0.45], [0.12, -0.45], [0.12, -0.06]]), 0.04, 0.062, 0);
    if (g.lv === 0) for (const k of [-1, 1]) g.tone(0.9).rect(k * 0.19 - 0.015, k * 0.19 + 0.015, -0.22, -0.06, 0.04, 0.046, 0);
  });
}

export function keys(w: Target, s: number, y: number, hw: number, rise: number) {
  return piece(w, `g604keys${dims(hw, rise)}`, s, y, [-hw - 0.3, hw + 0.3, 0, rise + 0.5, 0.07], undefined, w.trim, (g) => {
    const R = (hw * hw + rise * rise) / (2 * rise), cy = rise - R;
    const key = (x: number, lean: number, w0: number, w1: number, len: number, z: number) => {
      const y0 = cy + Math.sqrt(R * R - x * x) - 0.01, c = Math.cos(lean), n = Math.sin(lean);
      g.cut(([[-w0, 0], [w0, 0], [w1, len], [-w1, len]] as P2[]).map(([u, v]): P2 => [x + u * c + v * n, y0 - u * n + v * c]), 0, z, 0.007);
    };
    key(0, 0, 0.11, 0.17, 0.42, 0.06);
    for (const k of [-1, 1]) key(k * (hw - 0.1), k * 0.42, 0.09, 0.13, 0.4, 0.045);
  });
}

export function archRing(w: Target, s: number, y: number, hw: number, rise: number, brick: Surf) {
  return piece(w, `g604ring${dims(hw, rise)}`, s, y, [-hw, hw, 0, rise + 0.3, 0.015], undefined, brick, (g) => {
    if (g.lv > 0) return;
    const R = (hw * hw + rise * rise) / (2 * rise), cy = rise - R, half = Math.asin(hw / R), ring = 0.3;
    const at = (a: number, r: number): P2 => [Math.sin(a) * r, cy + Math.cos(a) * r];
    const A = curve(10, (t) => at(half - 2 * half * t, R)), B = curve(10, (t) => at(half - 2 * half * t, R + ring));
    g.tone(0.8).band(B, 0.006, A, 0.006, 1, 1, false, false);
    const n = Math.round((2 * half * R) / 0.085), gap = 0.005 / R;
    for (let i = 0; i < n; i++) {
      const a0 = -half + (2 * half * i) / n + gap, a1 = -half + (2 * half * (i + 1)) / n - gap;
      g.tone(0.93 + 0.12 * (((i * 7) % 5) / 4)).fill([at(a0, R), at(a1, R), at(a1, R + ring), at(a0, R + ring)], 0.012);
    }
  });
}

export function block(w: Target, s: number, y: number, width: number, h: number, d: number, o = 0) {
  return piece(w, `g604block${dims(width, h, d)}`, s, y, [-width / 2, width / 2, -h, 0, d], { o }, w.trim, (g) => {
    const hw = width / 2;
    if (g.lv > 1) { g.rect(-hw, hw, -h, 0, 0, Math.min(d, 0.06)); return; }
    g.side([[0, -h], [d, -h * 0.72], [d, 0], [0, 0]], -hw, hw);
  });
}

export function stud(w: Target, s: number, y: number, o: number) {
  return piece(w, 'g604stud', s, y, [-0.04, 0.04, -0.04, 0.04, 0.03], { o }, w.trim, (g) => {
    if (g.lv === 0) g.tone(0.92).boss(0, 0, 0.04, 0.04, [[1, 0], [0, 0.03]], 6, true);
  });
}

export function crestPiece(w: Target, s: number, y: number, o: number, width: number) {
  const k = width / 0.8, X = (v: number) => v * k;
  const outline = (half: P2[]) => mirror(half.map(([x, h]): P2 => [X(x), h]));
  return piece(w, `g604crest${dims(width)}`, s, y, [-X(0.41), X(0.41), 0, 1.36, 0.22], { o }, w.trim, (g) => {
    const body = outline([[0.17, 0], [0.17, 0.28], [0.27, 0.28], [0.27, 0.5], [0.39, 0.5], [0.39, 1.0], [0.2, 1.0]]);
    const cy = 1.02, rx = X(0.25), ry = 0.29, n = g.pick(16, 10, 8), O = oval(0, cy, rx, ry, n);
    if (g.lv > 1) {
      g.fill(body, 0.08);
      g.fill(O, 0.12);
      g.tone(0.55).fill(oval(0, cy, rx * 0.74, ry * 0.78, n), 0.13);
      return;
    }
    g.tone(0.9).cut(body, -0.12, 0.05, 0.012, false, 0.9);
    g.tone(1);
    g.rect(-X(0.2), X(0.2), 0, 0.07, -0.1, 0.1, 0.012);
    g.rect(-X(0.41), X(0.41), 0.97, 1.03, -0.1, 0.09, 0.01);
    const r = 0.075 * Math.min(1, k + 0.1);
    for (const side of [1, -1]) g.within(0, 0, 0, side, () => {
      volute(g, X(0.29), 0.87, 0.05, r, UP, -1, 0.07, [[X(0.14), 0.96]]);
      if (g.lv === 0) volute(g, X(0.29), 0.62, 0.05, r * 0.9, -UP, 1, 0.065, [[X(0.15), 0.72]]);
      else g.boss(X(0.29), 0.62, r, r, [[1, 0.05], [0.7, 0.1], [0, 0.12]], 6);
      g.leaf(X(0.1), 0.5, 0.05, -1.0, 0.24, 0.13, 0.065, 0.15, 0.01, g.lv === 0);
      if (g.lv === 0) {
        g.leaf(X(0.14), 0.8, 0.05, -1.1, 0.24, 0.11, 0.06, 0.1, 0.01, true);
        g.leaf(X(0.09), 0.3, 0.05, -1.35, 0.21, 0.08, 0.05);
      }
    });
    drop(g, 0.05);
    const sec: P2[] = g.lv ? [[0, -0.12], [0, 0.15], [0.05, 0.17], [0.065, 0.09]] : [[0, -0.12], [0, 0.13], [0.018, 0.175], [0.045, 0.175], [0.058, 0.14], [0.065, 0.09]];
    const I = g.mould(O, sec);
    g.tone(0.5).fill(I, 0.09, 0.7);
    g.tone(0.64).dome(shrink(O, 0.085), 0, cy, 0.09, 0.04);
    g.tone(1);
    g.cut([[-0.07, cy + ry - 0.06], [0.07, cy + ry - 0.06], [0.04, cy + ry + 0.02], [0, cy + ry + 0.05], [-0.04, cy + ry + 0.02]], -0.1, 0.19, 0.01);
  });
}

function drop(g: Chisel, z: number) {
  if (g.lv) {
    g.cut([[0, 0.1], [0.08, 0.28], [0.12, 0.74], [-0.12, 0.74], [-0.08, 0.28]], z, z + 0.06);
    g.boss(0, 0.72, 0.13, 0.06, [[1, z], [0, z + 0.1]], 6);
    return;
  }
  g.strap([[0, 0.76], [0, 0.45], [0, 0.12]], z, (t) => 0.1 - 0.05 * t, () => 0.04, true);
  for (let i = 3; i >= 0; i--) {
    const y = 0.74 - i * 0.15, wdt = 0.24 - i * 0.03;
    g.leaf(0, y, z + 0.015 + (3 - i) * 0.008, -UP, 0.22, wdt, 0.065, 0, 0.015, true);
  }
  g.boss(0, 0.72, 0.13, 0.055, [[1, z], [0.8, z + 0.08], [0, z + 0.11]], 8);
}

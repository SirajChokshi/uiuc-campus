import type { Creek, Levelled } from './build.ts';
import type { XZ } from './types.ts';

export interface Crossing {
  at(u: number, v: number): XZ;
  half: number; face: number;
  reach: number;
}

const SHOULDER = 2.2, FALL = 0.6;

export interface Carried { lift(u: number): number; fill(u: number, v: number, ground: number): number; track: Levelled }

export function carryTrack(c: Creek, X: Crossing): Carried | undefined {
  const track = c.levelTrack(...X.at(0, 0), { reach: X.reach, span: { half: X.half, wide: X.face - 0.4 } });
  if (!track) return undefined;
  const lift = (u: number) => track.lift(...X.at(u, 0));
  const fill = (u: number, v: number, ground: number) => {
    const up = lift(u);
    if (up < 0.02) return ground;
    const top = track.base(...X.at(u, 0)) - 0.05 - Math.max(0, Math.abs(v) - SHOULDER) * FALL;
    return Math.max(ground, top);
  };
  return { lift, fill, track };
}

export function fillApproaches(c: Creek, X: Crossing, T: Carried) {
  for (const s of [-1, 1]) {
    const pos: number[] = [], idx: number[] = [], rows: number[][][] = [];
    for (let d = X.half - 0.2; d <= X.reach; d += 1.5) {
      const u = s * d, up = T.lift(u);
      if (up < 0.03 && d > X.half + 2) break;
      const top = T.track.base(...X.at(u, 0)) - 0.05, row: number[][] = [];
      for (const g of [-1, 1]) {
        const side: number[][] = [];
        let v = SHOULDER, y = top;
        side.push([v, y]);
        for (let k = 0; k < 3; k++) {
          v += 0.6 + up * 0.6;
          const [x, z] = X.at(u, g * v), gr = c.ground(x, z);
          y = k === 2 ? gr - 0.08 : Math.max(gr - 0.05, top - (v - SHOULDER) * FALL);
          side.push([v, y]);
        }
        const pts = side.map(([w, h]) => { const [x, z] = X.at(u, g * w); return [x, h, z]; });
        if (g < 0) row.push(...pts.reverse()); else row.push(...pts);
      }
      rows.push(row);
    }
    if (rows.length < 2) continue;
    const W = rows[0].length;
    rows.forEach((r, i) => {
      for (const p of r) pos.push(p[0], p[1], p[2]);
      if (i) for (let j = 0; j + 1 < W; j++) { const a = (i - 1) * W + j, b = a + W; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    });
    c.mesh(pos, idx);
    const [mx, mz] = X.at(s * (X.half + 6), 0);
    c.clearGrass([...rows.map((r): XZ => [r[1][0], r[1][2]]), ...rows.slice().reverse().map((r): XZ => [r[W - 2][0], r[W - 2][2]])]);
    c.draw(mx, mz, (o) => {
      const k = o.flat.paint('ballast', 0xe0d6cc, 0.85, 0.1), step = o.lod ? 3 : 1;
      for (let i = 0; i + 1 < rows.length; i += step) {
        const A = rows[i], B = rows[Math.min(rows.length - 1, i + step)];
        for (let j = 0; j + 1 < W; j++) k.faceTo(A[j], B[j], B[j + 1], A[j + 1], 0, 1, 0);
      }
      const E = rows[0], [ex, ez] = X.at(-s, 0), [ox, oz] = X.at(0, 0);
      for (let j = 0; j + 1 < W; j++) {
        const a = E[j], b = E[j + 1];
        k.faceTo(a, b, [b[0], Math.min(b[1], c.grade(b[0], b[2])) - 0.3, b[2]], [a[0], Math.min(a[1], c.grade(a[0], a[2])) - 0.3, a[2]], ex - ox, 0, ez - oz);
      }
    });
  }
}

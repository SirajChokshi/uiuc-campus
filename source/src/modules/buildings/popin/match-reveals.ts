
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { MEMBER, PANE } from '../realism/facades.ts';

const T: N = TSL;
const { If, float, vec2, smoothstep, dot } = T;

const MARK = -20000;
const ROW = 32, DEPTH = 5, BITS = 11, FLARE = 19;
const TURN = Math.PI * 2;

const paneDepth = (rows: Float32Array, id: number) => {
  const o = Math.floor(id) * ROW;
  if (!(id > 0) || o + ROW > rows.length) return 0;
  const bits = Math.round(rows[o + BITS]);
  return bits & PANE && !(bits & MEMBER) ? rows[o + DEPTH] : 0;
};

export function markReveals(f: Float32Array, rows: Float32Array) {
  const n = f.length / 10;
  const plain = (v: number) => f[v * 10 + 8] === 0 && f[v * 10 + 9] === 0;
  for (let v = 0; v < n;) {
    const id = f[v * 10 + 9], depth = paneDepth(rows, id);
    if (depth <= 0) { v++; continue; }
    const a = v * 10, l = Math.hypot(f[a + 3], f[a + 5]);
    if (l < 0.4 || Math.abs(f[a + 4]) > 0.05) { v++; continue; }
    const nx = f[a + 3] / l, nz = f[a + 5] / l, ox = f[a], oz = f[a + 2];
    let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity, e = v;
    for (; e < n && f[e * 10 + 9] === id; e++) {
      const i = e * 10, dx = f[i] - ox, dz = f[i + 2] - oz;
      if (Math.abs(dx * nx + dz * nz) > 0.01) break;
      const s = dx * nz - dz * nx;
      if (s < s0) s0 = s; if (s > s1) s1 = s;
      if (f[i + 1] < y0) y0 = f[i + 1]; if (f[i + 1] > y1) y1 = f[i + 1];
    }
    const mark = MARK + ((Math.atan2(nz, nx) + TURN) % TURN), flare = rows[Math.floor(id) * ROW + FLARE] + 0.02;
    const inside = (k: number) => {
      const i = k * 10, dx = f[i] - ox, dz = f[i + 2] - oz, out = dx * nx + dz * nz, s = dx * nz - dz * nx, y = f[i + 1];
      return out > -0.02 && out < depth + 0.02 && s > s0 - flare && s < s1 + flare && y > y0 - flare && y < y1 + flare;
    };
    for (let k = v - 1; k >= 0 && plain(k) && inside(k); k--) f[k * 10 + 8] = mark;
    for (let k = e; k < n && inside(k); k++) {
      if (plain(k)) f[k * 10 + 8] = mark;
      else if (!(Math.round(rows[Math.floor(f[k * 10 + 9]) * ROW + BITS] ?? 0) & MEMBER)) break;
    }
    v = e;
  }
}

export function shadeReveals(bay: N, style: N, sun: N, lit: N) {
  If(bay.lessThan(MARK + 10).and(style.equal(0)), () => {
    const t = bay.sub(MARK);
    lit.mulAssign(smoothstep(-0.02, 0.06, dot(vec2(T.cos(t), T.sin(t)), sun.xz)));
  });
}

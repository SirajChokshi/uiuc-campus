
import type { XZ } from '../../../core/data.ts';
import type { Barrier } from '../props.ts';
import { dist } from '../util.ts';
import { F, W, type Kit, type V3 } from './trails-mesh.ts';
import type { FenceLook } from './trails-plan.ts';

export const SECURITY = 'security_bars';
const BLACK = 0x141517, BAY = 2.44, FOOT = 0.1, RAILS = [0.2, -0.32, -0.12];
const PITCH = 0.17, BAR = 0.032, WEIGHT = 1.7;

function rail(k: Kit, a: V3, b: V3, n: XZ, r: number) {
  const c = [[-r, -r], [r, -r], [0, r]], at = (p: V3, i: number): V3 => [p[0] + n[0] * c[i][0], p[1] + c[i][1], p[2] + n[1] * c[i][0]];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3, o = [(c[i][0] + c[j][0]) / 2, (c[i][1] + c[j][1]) / 2 + r / 3];
    k.face(at(a, i), at(b, i), at(b, j), at(a, j), [n[0] * o[0], o[1], n[1] * o[0]]);
  }
}

export const securityLook = (b: Barrier): FenceLook | null => (b.tags?.fence_type === SECURITY ? { style: 'security', color: BLACK, h: b.h, side: 1 } : null);

export function securityFence(k: Kit, pts: XZ[], h: number, ground: (x: number, z: number) => number) {
  const up = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]];
  const r = k.near ? 0.028 : 0.04;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = dist(a, b), n = Math.max(1, Math.round(l / BAY));
    if (l < 0.3) continue;
    const at = Array.from({ length: n + 1 }, (_, j): V3 => { const x = a[0] + ((b[0] - a[0]) * j) / n, z = a[1] + ((b[1] - a[1]) * j) / n; return [x, ground(x, z), z]; });
    const straight = (j0: number, j1: number) => {
      for (let j = j0 + 1; j < j1; j++) if (Math.abs(at[j][1] - (at[j0][1] + ((at[j1][1] - at[j0][1]) * (j - j0)) / (j1 - j0))) > 0.03) return false;
      return true;
    };
    k.fin(F.paint, BLACK, 0.2);
    for (let j = i === 1 ? 0 : 1; j <= n; j++) { k.frame(at[j][0], at[j][1], at[j][2], 0); k.box(0, h / 2 - 0.1, 0, 0.09, h + 0.3, 0.09, 0); }
    k.frame(0, 0, 0, 0); k.s.floor = NaN; k.s.a0 = 1;
    const across: XZ = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    for (let j0 = 0, j1 = 1; j0 < n; j0 = j1++) {
      while (j1 < n && j1 - j0 < 8 && straight(j0, j1 + 1)) j1++;
      for (const y of RAILS) rail(k, up(at[j0], y < 0 ? h + y : y), up(at[j1], y < 0 ? h + y : y), across, r);
    }
    const pitch = l / n / Math.max(1, Math.round(l / n / PITCH));
    for (let j = 0; j < n; j++) k.panel(W.bars, 0x08080a, pitch, BAR, up(at[j], FOOT), up(at[j + 1], FOOT), up(at[j + 1], h), up(at[j], h), WEIGHT);
  }
}

import type { XZ } from '../../../../../core/data.ts';
import { inPolygon, yawFromDir } from '../../../../../core/geo.ts';
import type { BuildingsService, Frontage } from '../../../../buildings/api.ts';
import type { Facade } from '../api.ts';
import { isPorch, massesOf, type Mass } from '../scout/walls.ts';

interface Pane { u: number; o: number; w: number; y0: number; y1: number }

export function raisedPanes(B: BuildingsService, f: Facade, fronts: Frontage[], hi: number): Pane[] {
  const ms = massesOf(f.building).filter((m) => !isPorch(m) && m.area >= 8);
  if (!B.signWall || !ms.some((m) => m.lo >= 0.5 && f.base + m.lo < hi)) return [];
  const P = (u: number, o: number): XZ => [f.at[0] + f.along[0] * u + f.out[0] * o, f.at[1] + f.along[1] * u + f.out[1] * o];
  const yaw = yawFromDir(f.out[0], f.out[1]), k = f.out[1] * f.along[0] - f.out[0] * f.along[1] > 0 ? 1 : -1;
  const done = new Set<Mass>(), out: Pane[] = [];
  for (const m of ms) {
    if (m.lo < 0.5 || f.base + m.lo > hi - 1 || m.hi - m.lo < 2.4 || done.has(m)) continue;
    const y = m.lo + Math.min(1.5, (m.hi - m.lo) / 2);
    for (const u of [0, -f.width / 3, f.width / 3, -f.width / 6, f.width / 6]) {
      const inside = (o: number) => { const [x, z] = P(u, o); return inPolygon(m.poly, x, z); };
      if (inside(1.6) || !inside(-1.2)) continue;
      let a = 1.6, b = -1.2;
      for (let i = 0; i < 7; i++) { const c = (a + b) / 2; if (inside(c)) b = c; else a = c; }
      const mid = f.base + y, top = Math.max(hi, mid + 1);
      const w = B.signWall(f.building.id, { center: P(u, b), yaw, width: f.width + 6 }, fronts, mid - (top - mid), top);
      if (!w) continue;
      done.add(m);
      for (const p of w.panes) {
        const c = (p.s0 + p.s1) / 2;
        if (c >= w.s0 - 0.2 && c <= w.s1 + 0.2) out.push({ u: u + k * c, o: b, w: p.s1 - p.s0, y0: p.y0 + 0.08, y1: p.y1 - 0.06 });
      }
      break;
    }
  }
  return out;
}

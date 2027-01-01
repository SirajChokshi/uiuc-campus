import { pt2 } from '../mesh.ts';
import type { Model } from '../model.ts';
import { groundAt, open, type Bump } from './flanks.ts';

const COVERED = new Set(['vestibule', 'porch', 'portico', 'canopy']);
const LEAST = 0.25;

export function engaged(m: Model, bumps: Bump[]) {
  for (const k of m.columns ?? []) {
    if (k.path || k.under || k.door || k.arc || k.out >= 0.3 || m.detail![k.mass].style.arch === 'canopy') continue;
    const w = k.wall, e = w.e, round = k.order !== 'square' && k.kind !== 'piers';
    if (w.fit?.balconies.some((b) => b.access)) continue;
    const d = round || k.out ? Math.max(k.out, 0.02) + k.r : Math.min(0.35, k.r * 0.6);
    if (d < LEAST - 1e-6) continue;
    const doors = m.doors!.filter((o) => o.wall === w), top = k.y0 + k.h;
    for (const s of k.at) {
      if (doors.some((o) => Math.abs(o.s - s) < o.w / 2 + k.r + 0.1 || (COVERED.has(o.kind) && Math.abs(o.s - s) < o.span / 2 + 0.2))) continue;
      if (w.fit?.panels.some((q) => q.depth < -0.01 && s > q.s0 && s < q.s1 && q.y0 < k.y0 + 1 && q.y1 > k.y0 + 1.5)) continue;
      if (w.taken.some(([a, b]) => s + k.r > a - 0.3 && s - k.r < b + 0.3)) continue;
      const p = pt2(e, s, d / 2), g = groundAt(m, p);
      if (k.y0 > g + 1.2 || top < g + 1.2 || !open(m, p, Math.max(k.r, d / 2))) continue;
      const y0 = Math.min(k.y0, g - 0.3), y1 = Math.min(top, g + 3);
      const hw = round ? k.r * 0.5 : k.r;
      bumps.push({ e, s0: s - hw, s1: s + hw, d, y0, y1, firm: true });
    }
  }
}

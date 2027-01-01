import { clamp } from '../geom.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { headroom } from './heights-bays.ts';
import type { Site } from './pass.ts';

export function raiseCeiling(s: Site, p: Plan, r: PRoom, want: number) {
  if (r.h > want - 0.4 || r.faces || r.src.space || r.look?.height || p.links.some((l) => l.room === r.i)) return;
  const y = p.floor.y || 0;
  let h = Math.min(want, headroom(s, p, r));
  for (const g of s.L.floors.slice(p.index + 1)) if (!g.basement && g.y > y && g.rooms.length) h = Math.min(h, g.y - y - 0.3);
  h = Math.floor(h * 20) / 20;
  if (h >= r.h + 0.4) r.h = h;
}

export function lowerCeiling(p: Plan, r: PRoom, grand: boolean) {
  const h = Math.round(clamp((grand ? 3.4 : 2.8) + Math.sqrt(r.area) * 0.1, 3.2, grand ? 6.5 : 5) * 10) / 10;
  if (r.h < h + 0.8 || r.faces || r.src.space || r.look?.height || r.doors.some((d) => d.kind === 'open') || p.links.some((l) => l.room === r.i)) return;
  r.h = h;
  const gone = new Set<Door>();
  for (const w of new Set(r.walls)) for (const c of w.cuts.slice()) {
    const top = Math.min(c.y1, c.kind === 'window' ? h - 0.3 : Math.max(2.2, Math.min(2.5, h - 0.3)));
    if (top >= c.y1 - 1e-3) continue;
    const mid = (c.t0 + c.t1) / 2, x = w.a[0] + w.dx * mid, z = w.a[1] + w.dz * mid;
    const d = (c.kind === 'window' ? r.windows : r.doors).find((q) => q.wall === w && Math.hypot(q.at[0] - x, q.at[1] - z) < 0.1);
    if (c.kind === 'window' && top - c.y0 < 0.6) { w.cuts.splice(w.cuts.indexOf(c), 1); if (d) gone.add(d); continue; }
    c.y1 = top;
    if (d) d.h = c.y1 - c.y0;
  }
  if (gone.size) { p.windows = p.windows.filter((d) => !gone.has(d)); r.windows = r.windows.filter((d) => !gone.has(d)); }
}


import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Cut, Door, Plan } from '../plan.ts';

const LOST = 10;
const SHUT = new Set<Kind>(['storage', 'mechanical', 'restroom', 'bathroom', 'stairs', 'elevator', 'reserved']);
const lowered = new Map<string, XZ[]>();
const key = (id: string | undefined, f: InteriorFloor) => `${id}|${f.level}`;

function beside(f: InteriorFloor, [x, z]: XZ) {
  let r: InteriorRoom | undefined, d = Infinity;
  for (const q of f.rooms) {
    if (q.kind === 'void' || !q.polygon?.[0]) continue;
    const p: Polygon = q.polygon, g = inPoly(p, x, z) ? 0 : edgeDist(p, x, z);
    if (g < d) { d = g; r = q; }
  }
  return { r, d };
}

export function lowerExits(L: InteriorLayout, g: InteriorFloor) {
  const low = L.floors[L.floors.indexOf(g) - 1];
  if (!low || L.provenance?.status === 'fixture' || L.provenance?.status === 'verified') return;
  const moved = (g.openings ?? []).filter((o: InteriorOpening) => {
    if (o?.kind !== 'exit' || !o.at || beside(g, o.at).d < LOST) return false;
    const { r, d } = beside(low, o.at);
    return !!r && d < 2 && !r.unit && !r.home && isCirculation(normKind(r.kind, L.kind));
  });
  if (L.buildingId) lowered.delete(key(L.buildingId, low));
  if (!moved.length || !L.buildingId) return;
  low.openings = [...(low.openings ?? []), ...moved];
  g.openings = g.openings.filter((o) => !moved.includes(o));
  lowered.set(key(L.buildingId, low), moved.map((o) => o.at));
}

export function glazeLowered(p: Plan, id: string, open: (x: number, z: number) => boolean) {
  const at = lowered.get(key(id, p.floor))?.map((q) => p.frame.toLocal(q[0], q[1]));
  if (!at) return;
  for (const r of p.rooms) {
    if (r.area > 150 || SHUT.has(r.kind) || r.src.unit || r.windows.length || !at.some((q) => inPoly(r.poly, q[0], q[1]) || edgeDist(r.poly, q[0], q[1]) < 8)) continue;
    for (const w of p.walls) {
      if ((w.left < 0) === (w.right < 0) || Math.max(w.left, w.right) !== r.i || w.len < 2 || w.gap) continue;
      const sg = w.left >= 0 ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg];
      const pt = (t: number, d = 0): XZ => [w.a[0] + w.dx * t + n[0] * d, w.a[1] + w.dz * t + n[1] * d];
      if (![0.5, w.len / 2, w.len - 0.5].every((t) => [1.5, 4].every((d) => { const q = pt(t, -d); return p.roomAt(q[0], q[1]) < 0 && open(...p.frame.toWorld(q[0], q[1])); }))) continue;
      const y0 = isCirculation(r.kind) ? 0.3 : 0.6, y1 = Math.min(r.h, p.height) - 0.25;
      let from = 0.35;
      for (const to of [...w.cuts.slice().sort((m, q) => m.t0 - q.t0), { t0: w.len + 0.1, t1: w.len }]) {
        const len = to.t0 - 0.45 - from, bays = Math.max(1, Math.round(len / 4));
        if (len >= 1) for (let i = 0; i < bays; i++) {
          const t0 = from + (i * len) / bays + (i ? 0.1 : 0), t1 = from + ((i + 1) * len) / bays - (i < bays - 1 ? 0.1 : 0);
          const cut: Cut = { t0, t1, y0, y1, kind: 'window' };
          const d: Door = { at: pt((t0 + t1) / 2), n, w: t1 - t0, h: y1 - y0, kind: 'window', a: r.i, b: -1, wall: w, gap: 0 };
          w.cuts.push(cut); p.windows.push(d); r.windows.push(d);
        }
        from = Math.max(from, to.t1 + 0.45);
      }
    }
  }
}

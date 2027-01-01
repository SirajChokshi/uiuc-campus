import { levelOf } from './climb/sidegrade-well.ts';
import type { AssetEntry } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import type { FloorSurvey, InteriorLayout, SurveyItem } from './api.ts';
import { stopsOf } from './fix/cores-lifts.ts';
import type { Item, Npc } from './furnish.ts';
import { builtSeats } from './gameplay/booth-seats.ts';
import { normKind } from './kinds.ts';
import { floorLabel, type Plan } from './plan.ts';

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function seatsIn(it: Item, assets: ReadonlyMap<string, AssetEntry>): SurveyItem['seats'] {
  const [id, t, r] = it.model!.split('|'), e = assets.get(id), size = e?.scale?.size_m;
  const marks = Object.entries((e?.extra?.anchors ?? {}) as Record<string, { position?: number[]; yaw?: number }>).filter(([k, a]) => /seat/.test(k) && a?.position?.length === 3);
  if (!size || !marks.length) return undefined;
  const turn = Number(t) || 0, n = parseInt(r) || 1, c = Math.cos(turn), s = Math.sin(turn), side = Math.abs(s) > 0.5;
  const kx = it.w / (side ? size[2] : size[0] * n), ky = it.h / size[1], kz = it.d / (side ? size[0] * n : size[2]), out: NonNullable<SurveyItem['seats']> = [];
  for (let i = 0; i < n; i++) for (const [, a] of marks) {
    const x = a.position![0] + (i - (n - 1) / 2) * size[0], z = a.position![2];
    out.push([(x * c + z * s) * kx, a.position![1] * ky, (z * c - x * s) * kz, (Number(a.yaw) || 0) + turn]);
  }
  return out;
}

export function surveyOf(plan: Plan, L: InteriorLayout, npcs: Npc[], doors: XZ[], crowd: (() => void)[], assets?: ReadonlyMap<string, AssetEntry>): FloorSurvey {
  const fr = plan.frame, g = plan.grid, W = (p: XZ) => fr.toWorld(p[0], p[1]), origin = W([g.x0, g.z0]);
  let left = crowd.slice();
  return {
    get grid() { return { origin, yaw: fr.angle, cell: g.cell, w: g.w, h: g.h, room: plan.cellRoom, block: plan.block, reach: plan.reach }; },
    items: () => plan.items.map((it) => ({ kind: it.kind, src: it.src, at: W([it.x, it.z]), y: it.y, yaw: it.yaw + fr.angle, size: [it.w, it.h, it.d], room: it.room, seat: !!it.seat, solid: it.solid, seats: it.model && assets ? seatsIn(it, assets) : builtSeats(it), ...(it.parts && { parts: it.parts }) })),
    walls: () => plan.walls.flatMap((w) => { const at = (t: number) => W([w.a[0] + w.dx * t, w.a[1] + w.dz * t]); return plan.solids(w).map(([t0, t1]): [XZ, XZ] => [at(t0), at(t1)]); }),
    people: npcs.filter((n) => plan.rooms[n.room]).map((n) => ({ at: W([n.x, n.z]), yaw: n.yaw + fr.angle, role: n.role, room: n.room })),
    ways: [
      ...plan.exits.map((e) => {
        const d = Math.min(1, dist(e.spot, e.door.at)), at: XZ = [e.door.at[0] + e.door.n[0] * d, e.door.at[1] + e.door.n[1] * d];
        return { kind: 'exit' as const, at: W(at), radius: Math.max(2.3, dist(e.spot, at) + 0.5, dist(e.spot, e.door.at)), land: W(e.land ?? e.spot) };
      }),
      ...plan.links.filter((k) => k.up || k.down).map((k) => {
        const off = k.spot;
        return { kind: k.kind, at: W([(k.spot[0] + off[0]) / 2, (k.spot[1] + off[1]) / 2]), radius: (k.kind === 'elevator' ? 2 : 1.9) + dist(k.spot, off) / 2, land: W(off), up: k.up, down: k.down, ...stopsOf(L, plan, k) };
      }),
      ...doors.map((p) => ({ kind: 'door' as const, at: W(p), radius: 2.5, land: W(p) })),
    ],
    reached: (i) => !!plan.rooms[i]?.reached && plan.rooms[i].kind !== 'reserved',
    ...levelOf(plan, () => ({ origin, yaw: fr.angle, cell: g.cell, w: g.w, h: g.h, room: plan.cellRoom, block: plan.block, reach: plan.reach })),
    kindOf: (r) => normKind(r.kind, L.kind),
    floorName: (level) => { const f = L.floors.find((q) => q.level === level); return f ? floorLabel(f) : `Floor ${level + 1}`; },
    dismissCrowd: () => { for (const off of left) off(); left = []; },
  };
}

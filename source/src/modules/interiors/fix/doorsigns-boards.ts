import type { XZ } from '../../../core/data.ts';
import type { Direction, Wayfinding } from '../gen/wayfinding.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, Plan } from '../plan.ts';

const BEFORE = 1.2;

const ends = (d: { at: XZ; n: XZ; w: number }, k: number): XZ => [d.at[0] - d.n[1] * d.w * k, d.at[1] + d.n[0] * d.w * k];

export function doorwayBehind(plan: Plan, b: { at: XZ; n: XZ; w: number; y: number }): Door | undefined {
  for (const d of plan.doors) {
    if (d.kind === 'window' || Math.abs(d.at[0] - b.at[0]) > d.w + b.w + BEFORE || Math.abs(d.at[1] - b.at[1]) > d.w + b.w + BEFORE) continue;
    if (d.b >= 0 && isCirculation(plan.rooms[d.a].kind) && isCirculation(plan.rooms[d.b].kind)) continue;
    if (Math.abs(d.n[0] * b.n[0] + d.n[1] * b.n[1]) < 0.7 || b.y > d.h + 0.6) continue;
    let lo = Infinity, hi = -Infinity, near = Infinity;
    for (const k of [-0.5, 0.5]) {
      const p = ends(b, k), dx = p[0] - d.at[0], dz = p[1] - d.at[1], u = -dx * d.n[1] + dz * d.n[0];
      lo = Math.min(lo, u); hi = Math.max(hi, u); near = Math.min(near, Math.abs(dx * d.n[0] + dz * d.n[1]));
    }
    if (near > BEFORE || Math.min(hi, d.w / 2) - Math.max(lo, -d.w / 2) < Math.min(0.6, d.w / 3)) continue;
    const s = (b.at[0] - d.at[0]) * d.n[0] + (b.at[1] - d.at[1]) * d.n[1] >= 0 ? 1 : -1, side = s > 0 ? d.a : d.b;
    if (side < 0) continue;
    const mid: XZ = [d.at[0] + d.n[0] * s * near * 0.5, d.at[1] + d.n[1] * s * near * 0.5], r = plan.rooms[plan.roomAt(mid[0], mid[1])];
    if (r && (r.i === side || isCirculation(r.kind))) return d;
  }
  return undefined;
}

export function clearBoards(wf: Wayfinding | null): Wayfinding | null {
  if (!wf) return wf;
  const { plan, net } = wf, kept: Direction[] = [];
  const hall = (p: XZ) => { const r = plan.rooms[plan.roomAt(p[0], p[1])]; return r && isCirculation(r.kind) ? r : undefined; };
  wf.directions.forEach((d, i) => {
    if (d.ceil === undefined || !doorwayBehind(plan, d)) { kept.push(d); return; }
    const others = [...kept, ...wf.directions.slice(i + 1)], lead = (d.at[0] - d.hub[0]) * d.n[0] + (d.at[1] - d.hub[1]) * d.n[1];
    for (const k of [1, 0.8]) for (const side of [0, 0.5, -0.5, 1, -1]) for (const o of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4]) {
      if (lead + o < -1) continue;
      const at: XZ = [d.at[0] + d.n[0] * o - d.n[1] * side, d.at[1] + d.n[1] * o + d.n[0] * side], r = hall(at), q = { ...d, at, w: Math.max(Math.min(d.w, 1.3), d.w * k) };
      if (!r || r.h < d.ceil! - 0.01 || doorwayBehind(plan, q)) continue;
      if ([-0.6, 0.6].some((e) => (hall(ends(q, e))?.h ?? 0) < d.y + d.h + 0.05)) continue;
      if (!net.sees(d.at, at) || net.view(at, d.n, 6) < 2.5) continue;
      if (others.some((e) => Math.hypot(e.at[0] - at[0], e.at[1] - at[1]) < 2)) continue;
      if (wf.marks.some((m) => (m.blade || m.ceil !== undefined) && Math.hypot(m.at[0] - at[0], m.at[1] - at[1]) < q.w / 2 + 0.5)) continue;
      kept.push({ ...q, room: r.i });
      return;
    }
  });
  wf.directions = kept;
  return wf;
}

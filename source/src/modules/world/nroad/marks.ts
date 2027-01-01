import type { RoadMark, RoadMarkKind } from '../api.ts';
import type { Street } from '../layout.ts';
import type { Model } from '../model.ts';
import { ASPHALT, GRATE, HATCH, SPALL, VALVE, type WearPlan } from '../realism/roadwear-plan.ts';

const mark = (kind: RoadMarkKind, x: number, y: number, z: number, dx: number, dz: number, hw: number, hl: number): RoadMark => ({ kind, x, y, z, dx, dz, hw, hl });

export class WearMarks {
  private kept = new Map<string, RoadMark[]>();
  private now: RoadMark[] = [];
  private M: Model; private plan: WearPlan;
  constructor(M: Model, plan: WearPlan) { this.M = M; this.plan = plan; }

  begin() { this.now = []; }
  end(key: string) {
    this.kept.delete(key); this.kept.set(key, this.now);
    if (this.kept.size > 900) this.kept.delete(this.kept.keys().next().value!);
  }
  patch(x: number, z: number, dx: number, dz: number, hw: number, hl: number, kind: number) {
    if (kind === ASPHALT) this.now.push(mark('patch', x, this.M.t.at(x, z), z, dx, dz, hw, hl));
  }
  item(slot: number, x: number, z: number, dx: number, dz: number, w: number, l: number) {
    if (slot === VALVE) return;
    const kind: RoadMarkKind = slot >= SPALL ? 'hole' : slot >= GRATE && slot < HATCH ? 'grate' : 'cover';
    this.now.push(mark(kind, x, this.M.t.at(x, z), z, dx, dz, w / 2, l / 2));
  }
  near(x: number, z: number, r: number, out: RoadMark[]) {
    for (const [key] of this.plan.near(x, z, r)) {
      const list = this.kept.get(key);
      if (list) for (const m of list) if (Math.hypot(m.x - x, m.z - z) < r + Math.max(m.hw, m.hl)) out.push(m);
    }
  }
}

export function roadMarks(M: Model, wearPlan: () => WearPlan | null) {
  const across = (kind: RoadMarkKind, st: Street, s: number, hw: number, hl: number, off = 0) => {
    const [x, z, dx, dz] = st.e.line.at(s), px = x - dz * off, pz = z + dx * off;
    return mark(kind, px, M.L.y(st, s, px, pz), pz, dx, dz, hw, hl);
  };
  return (x: number, z: number, r: number): RoadMark[] => {
    const out: RoadMark[] = [], plan = wearPlan();
    plan?.marks.near(x, z, r, out);
    for (const c of M.L.railX) {
      if (Math.abs(c.x - x) > r + 14 || Math.abs(c.z - z) > r + 14) continue;
      const [, , dx, dz] = c.st.e.line.at(c.s), q = c.road.e.line.at(c.road.e.line.probeAll(c.x, c.z).s);
      const half = Math.min(14, c.road.e.hw / Math.max(0.4, Math.abs(dx * q[3] - dz * q[2])));
      for (const d of [-0.75, 0.75]) {
        const px = c.x - dz * d, pz = c.z + dx * d;
        out.push(mark('rail', px, M.t.at(px, pz), pz, dx, dz, 0.08, half));
      }
    }
    for (const h of M.g.near(x, z, r + 10, (e) => e.cls === 'drive' && !e.hidden)) {
      const st = M.L.streets[h.e.i], len = st.e.line.len, lo = st.end[0].trim, hi = len - st.end[1].trim;
      if (st.e.bridge) for (const s of [Math.max(lo, 0.5), Math.min(hi, len - 0.5)]) if (Math.abs(s - h.s) < r) out.push(across('deck', st, s, st.e.hw, 0.15));
      if (!M.kerbs) for (const c of st.cuts) {
        if (c.depth < 1) continue;
        const s = (c.s0 + c.s1) / 2;
        if (Math.abs(s - h.s) < r) out.push(across('apron', st, s, 0.8, (c.s1 - c.s0) / 2, (c.side ? 1 : -1) * (st.e.hw + 0.8)));
      }
    }
    if (M.kerbs) {
      const seen = new Set<object>();
      for (const ox of [-r, r]) for (const oz of [-r, r]) for (const o of M.kerbs.around(x + ox, z + oz)) {
        if (o.kind !== 'drive' || seen.has(o) || Math.hypot(o.x - x, o.z - z) > r + o.half) continue;
        seen.add(o);
        const d = Math.max(0.8, o.depth / 2), px = o.x + o.nx * d, pz = o.z + o.nz * d;
        out.push(mark('apron', px, M.t.at(px, pz), pz, o.nx, o.nz, o.half, d));
      }
    }
    return out;
  };
}

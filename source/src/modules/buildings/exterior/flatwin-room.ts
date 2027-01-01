
import { union } from '../carve.ts';
import { slitsOf } from '../fixes/fv3-joint-slits.ts';
import { gaveWay } from '../fixes/shared-walls.ts';
import { pt2 } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Model } from '../model.ts';
import type { Edge } from '../poly.ts';

interface Block { s0: number; s1: number; y0: number; y1: number; d0: number; d1: number;   through?: [number, number] }

export const LEAST = 0.1;
const GAP = 0.03;
const SLACK = 0.05, FRONT = -0.05, BACK = 1.6;

export class Room {
  private others: { q: Mass; d: Detail; i: number }[];
  private model: Model;
  private on: Edge | null = null;
  private list: Block[] = [];

  constructor(model: Model, q: Mass) {
    this.model = model;
    this.others = model.masses.flatMap((o, i) => {
      const d = model.detail![i];
      if (o === q || d.style.arch === 'canopy' || o.y1 + 2 < q.y0 || o.y0 > q.y1 || o.box.minX > q.box.maxX + 1 || o.box.maxX < q.box.minX - 1 || o.box.minZ > q.box.maxZ + 1 || o.box.maxZ < q.box.minZ - 1) return [];
      return [{ q: o, d, i }];
    });
  }

  private behind(e: Edge) {
    if (this.on === e) return this.list;
    this.on = e;
    const list: Block[] = (this.list = []);
    const at = (f: Edge, s: number) => { const x = f.a[0] + f.tx * s - e.a[0], z = f.a[1] + f.tz * s - e.a[1]; return [x * e.tx + z * e.tz, -(x * e.nx + z * e.nz)]; };
    const add = (f: Edge, a: number, b: number, y0: number, y1: number, through?: [number, number]) => {
      if (y1 - y0 < 0.01) return;
      let p = at(f, a), q = at(f, b);
      if (p[0] > q[0]) [p, q] = [q, p];
      const len = q[0] - p[0], rise = q[1] - p[1];
      if (len < 0.02 || Math.max(p[1], q[1]) < FRONT || Math.min(p[1], q[1]) > BACK) return;
      let t0 = 0, t1 = 1;
      if (Math.abs(rise) > 1e-6) {
        const u = (FRONT - p[1]) / rise, v = (BACK - p[1]) / rise;
        t0 = Math.max(0, Math.min(u, v)); t1 = Math.min(1, Math.max(u, v));
      }
      if (t1 > t0) list.push({ s0: p[0] + t0 * len, s1: p[0] + t1 * len, y0, y1, d0: p[1] + t0 * rise, d1: p[1] + t1 * rise, through });
    };
    for (const { q, d, i } of this.others) {
      const par = d.roof.shape === 'flat' ? Math.max(0, d.style.parapet) : 0;
      for (const w of d.walls) {
        const f = w.e, p = at(f, 0), r1 = at(f, f.len);
        if (Math.max(p[1], r1[1]) < FRONT || Math.min(p[1], r1[1]) > BACK || Math.max(p[0], r1[0]) < -1 || Math.min(p[0], r1[0]) > e.len + 1) continue;
        for (const r of w.runs) {
          let y0 = q.y0;
          if (r.own && r.hide > q.y0) y0 = r.hide - 0.05 >= q.y1 - 0.05 ? Infinity : r.hide - 0.05;
          if (par > 0 && !gaveWay(r)) y0 = Math.min(y0, q.y1);
          if (y0 === Infinity) continue;
          const bare = !w.arc && !d.hollows?.length && !w.taken.length && f.nx * e.nx + f.nz * e.nz > 0.999 && Math.min(p[1], r1[1]) > 0.02 && Math.abs(p[1] - r1[1]) < 0.03
            && !w.fit?.cuts.some((k) => (!k.coat || k.blank) && k.s0 < r.s1 && k.s1 > r.s0) && !w.fit?.bands.length && !w.fit?.bows.length
            && !this.model.doors?.some((o) => o.wall === w && o.s > r.s0 - 1 && o.s < r.s1 + 1);
          add(f, r.s0, r.s1, y0, q.y1 + par, bare ? [Math.max(q.y0, y0) + 0.05 + (d.style.plinthH > 0.15 ? d.style.plinthH : 0), q.y1 - 0.1 - d.style.cornice * 1.5] : undefined);
        }
      }
      for (const s of slitsOf(this.model, i)) add(s.e, s.s0, s.s1, s.y0, s.y1);
    }
    return list;
  }

  at(e: Edge, s0: number, s1: number, y0: number, y1: number, depth: number) {
    for (const b of this.behind(e)) {
      const a = Math.max(s0 + SLACK, b.s0), c = Math.min(s1 - SLACK, b.s1);
      if (c <= a || b.y0 >= y1 - SLACK || b.y1 <= y0 + SLACK) continue;
      const k = (b.d1 - b.d0) / (b.s1 - b.s0);
      depth = Math.min(depth, Math.max(0, Math.min(b.d0 + (a - b.s0) * k, b.d0 + (c - b.s0) * k)) - GAP);
    }
    return depth;
  }

  blocked(e: Edge, s0: number, s1: number, y0: number, y1: number): [number, number][] {
    const out: [number, number][] = [], lim = LEAST + GAP;
    for (const b of this.behind(e)) {
      if (b.s1 <= s0 + SLACK || b.s0 >= s1 - SLACK || b.y0 >= y1 - SLACK || b.y1 <= y0 + SLACK || Math.min(b.d0, b.d1) >= lim) continue;
      let a = b.s0, c = b.s1;
      if (Math.max(b.d0, b.d1) >= lim) { const x = b.s0 + ((lim - b.d0) / (b.d1 - b.d0)) * (b.s1 - b.s0); if (b.d0 < lim) c = x; else a = x; }
      if (c > s0 + SLACK && a < s1 - SLACK) out.push([a, c]);
    }
    return union(out);
  }

  pierces(e: Edge, s0: number, s1: number, y0: number, y1: number, depth: number) {
    let any = false;
    for (const b of this.behind(e)) {
      if (b.s1 <= s0 + SLACK || b.s0 >= s1 - SLACK || b.y0 >= y1 - SLACK || b.y1 <= y0 + SLACK || Math.min(b.d0, b.d1) - GAP >= depth) continue;
      if (!b.through || y0 < b.through[0] || y1 > b.through[1] || b.s0 > s0 - 0.1 || b.s1 < s1 + 0.1) return false;
      any = true;
    }
    return any;
  }

  buried(e: Edge, s0: number, s1: number, y0: number, y1: number) {
    const y = (y0 + y1) / 2;
    return [0.15, 0.5, 0.85].every((t) => {
      const [x, z] = pt2(e, s0 + (s1 - s0) * t, 0.3);
      return this.others.some(({ q, d }) => y > q.y0 && y < q.y1 && !d.hollows?.length && inMass(q, x, z));
    });
  }
}

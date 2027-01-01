import type { GNode } from '../../graph.ts';
import type { Street } from '../../layout.ts';
import { clamp, lerp } from '../../util.ts';
import type { Sweep } from '../../terrainfix/rail/swept-fill.ts';
import { swept } from '../../terrainfix/rail/swept-wings.ts';
import { raised } from '../bridges/furnish.ts';
import { planned } from '../bridges/index.ts';
import type { Wing } from '../bridges/survey.ts';
import { concreteOf } from '../bridges/parts.ts';
import type { InfraPlan } from '../plan.ts';
import { knownTags } from '../rail/facts.ts';
import { lookOf } from '../rail/net.ts';
import { STYLE } from '../rail/track.ts';

export interface Bed {
  laid: boolean;
  lesser: boolean;
  toe: number;
  tint: [number, number, number];
}

export function bedOf(p: InfraPlan, st: Street): Bed {
  const e = st.e, laid = (!p.input.only || p.input.only.includes('rail')) && e.line.len > 0.5;
  if (!laid) return { laid, lesser: false, toe: 2, tint: [1, 1, 1] };
  const grade = lookOf({ ...knownTags(e.road.id, e.road.name), ...e.tags }, e.road.name ?? '').grade, S = STYLE[grade];
  const soil = (grade === 'main' ? 0.27 : 0.55) + 0.09, dim = (1 - soil * 0.35) * 0.99;
  return { laid, lesser: grade !== 'main', toe: S.toe, tint: [S.bed[0] * dim, S.bed[1] * dim * (1 - soil * 0.1), S.bed[2] * dim * (1 - soil * 0.25)] };
}

export interface Abut {
  winged: boolean;
  o0: number; o1: number;
  top(o: number): number;
  back(o: number): number;
  concrete: { id: string; tint: number; k: number };
  sweep?: Sweep;
  wing?: Wing;
}

export function abutments(p: InfraPlan) {
  const out = new Map<Street, Map<GNode, (nx: number, nz: number) => Abut>>();
  const put = (st: Street, n: GNode, f: (nx: number, nz: number) => Abut) => { let m = out.get(st); if (!m) out.set(st, (m = new Map())); m.set(n, f); };
  for (const b of planned.get(p)?.all ?? []) {
    if (b.cls !== 'rail' || b.ramp) continue;
    for (const en of b.ends) {
      if (!raised(b, en)) continue;
      const [ax, az, dx, dz] = b.A.at(en.s), top = b.deck(en.s);
      const concrete = concreteOf(b);
      for (const st of [b.st, ...b.mates.map((m) => m.st)]) {
        const e = st.e, n = Math.hypot(e.a.x - ax, e.a.z - az) < Math.hypot(e.b.x - ax, e.b.z - az) ? e.a : e.b;
        for (const q of n.edges) {
          const f = p.M.L.streets[q.i];
          if (q.bridge || !f.prof) continue;
          const [, , fx, fz] = q.line.at(q.a === n ? 0 : q.line.len), away = q.a === n ? 1 : -1, bx = fx * away, bz = fz * away;
          const along = (x: number, z: number, nx: number, nz: number) => (x - n.x) * nx + (z - n.z) * nz;
          const behind = (x: number, z: number) => (x - n.x) * bx + (z - n.z) * bz;
          put(f, n, (nx, nz) => {
            const d = -dz * nx + dx * nz > 0 ? 1 : -1, edge = b.A.xz(en.s, d * (b.sides[d > 0 ? 1 : 0].out + 0.35));
            const o0 = along(edge[0], edge[1], nx, nz), face = behind(ax, az);
            const w = o0 > 0 ? b.wings.find((w) => w.end === en && w.d === d) : undefined;
            if (!w) return { winged: false, o0, o1: o0, top: () => top, back: () => Math.max(face, 0) + 0.5, concrete };
            const o1 = along(w.b[0], w.b[1], nx, nz), len = Math.max(0.1, o1 - o0), sh = Math.min(1.2, len * 0.25);
            const ba = behind(w.a[0], w.a[1]), bb = behind(w.b[0], w.b[1]);
            return {
              winged: true, o0, o1, concrete, wing: w, sweep: swept.has(w) ? { f0: ba, f1: bb } : undefined,
              top: (o) => (o - o0 <= sh ? w.top0 : lerp(w.top0, w.top1, clamp((o - o0 - sh) / (len - sh), 0, 1))),
              back: (o) => (o < o0 ? Math.max(face, 0) + 0.5 : lerp(ba, bb, clamp((o - o0) / len, 0, 1)) + 0.45),
            };
          });
        }
      }
    }
  }
  return out;
}

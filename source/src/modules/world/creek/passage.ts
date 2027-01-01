import type { Body } from '../infra/types.ts';
import type { Bridge, Creek, Run } from './build.ts';
import { RIM, SHORE } from './course.ts';
import type { Field } from './field.ts';

export const HEADROOM = 2;

export interface Passage { b: Bridge; run: Run; s0: number; s1: number; o: number | null }

export function passages(c: Creek, F: Field, bodies: Body[]): Passage[] {
  const out: Passage[] = [];
  for (const b of c.bridges) {
    if (b.removed) continue;
    const t = (b.over[0] + b.over[1]) / 2, [x, y, z] = b.at(t), run = c.nearest(x, z), s = run.locate(x, z).s, d = run.centre(s), e = b.at(t + 1);
    const along = Math.abs((e[0] - x) * d.dx + (e[2] - z) * d.dz), across = Math.max(0.4, Math.sqrt(Math.max(0, 1 - along * along)));
    const half = (b.outer[0] + b.outer[1]) / 2 / across, s0 = s - half, s1 = s + half, under = y - Math.max(0.5, b.depth);
    const near = bodies.filter((q) => q.type === 'box' && Math.hypot(q.x - x, q.z - z) < half + Math.max(q.w, q.d) + 12) as Extract<Body, { type: 'box' }>[];
    const solid = (px: number, py: number, pz: number) => near.some((q) => {
      if (q.y > py + HEADROOM || q.y + q.h < py + 0.4) return false;
      const cs = Math.cos(q.yaw), sn = Math.sin(q.yaw), dx = px - q.x, dz = pz - q.z;
      return Math.abs(dx * cs - dz * sn) < q.w / 2 + 0.45 && Math.abs(dx * sn + dz * cs) < q.d / 2 + 0.45;
    });
    let o: number | null = null;
    if (!b.carried) {
      const q = run.section(s), W = Math.min(q.halves[0].o[SHORE], q.halves[1].o[SHORE], 6);
      search: for (let k = 0; k * 0.25 <= Math.max(0, W - 0.6); k++) for (const off of k ? [k * 0.25, -k * 0.25] : [0]) {
        let ok = true;
        for (let u = s0 - 0.6; ok && u <= s1 + 0.6; u += 0.3) {
          const [px, , pz] = run.at(u, off, 0), f = F.floor(px, pz);
          ok = !Number.isNaN(f) && under - f >= HEADROOM && !solid(px, f, pz);
        }
        if (ok) { o = off; break search; }
      }
    }
    out.push({ b, run, s0, s1, o });
  }
  return out;
}

export function bar(P: Passage) {
  const m = (P.s0 + P.s1) / 2, q = P.run.section(m), l = q.halves[0].o[RIM], r = q.halves[1].o[RIM], [x, , z] = P.run.at(m, (r - l) / 2), d = P.run.centre(m);
  const y = q.level - 1, top = P.b.deck((P.b.over[0] + P.b.over[1]) / 2) - 0.3;
  return { x, y, z, w: l + r, h: Math.max(0.5, top - y), d: Math.max(0.5, P.s1 - P.s0), yaw: Math.atan2(d.dx, d.dz) };
}

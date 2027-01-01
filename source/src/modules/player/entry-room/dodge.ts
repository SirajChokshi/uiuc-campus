import type { V3 } from '../../../core/physics.ts';
import { crowding } from '../entry-feel/escape.ts';
import { around } from '../entry-feel/steer.ts';
import type { Dodge, Field } from '../fray/api.ts';
import { clamp } from '../melee/rules.ts';
import type { FloorMap } from './map.ts';
import type { Probe } from './probe.ts';

type Way = Dodge['way'];
const BENDS = [0, 0.45, -0.45, 0.8, -0.8];

function air(P: Probe, M: FloorMap, p: V3) {
  const k = M.near(p);
  if (k >= 0) return M.air(k) * 0.7 + M.room(k) * 0.3;
  let s = 0;
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s += P.free(p, x, z, 2, 0.7);
  return s / 4;
}

export function dodge(F: Field, P: Probe, M: FloorMap, D: Dodge): Dodge {
  const me = F.player.position, o = D.f.position, d = Math.hypot(me.x - o.x, me.z - o.z) || 1;
  const tx = (me.x - o.x) / d, tz = (me.z - o.z) / d;
  const vec = (w: Way): [number, number] => (w === 'back' ? [tx, tz] : w === 'right' ? [tz, -tx] : [-tz, tx]);
  const usual = (w: Way) => clamp(F.pose?.info(`dodge_${w}`).travel ?? (w === 'back' ? 0.95 : 1.15), 0.8, 1.3);
  const [wx, wz, ws] = F.wish(), steered = ws > 0;
  const crowd = around(F) >= 2;

  const rate = (w: Way, dx: number, dz: number, bend: number, own: boolean) => {
    const want = usual(w), free = P.walk(me, dx, dz, want + 0.3), len = free >= want + 0.29 ? want : Math.max(0, free - 0.3);
    const end = { x: me.x + dx * len, y: me.y, z: me.z + dz * len };
    let score = len * 2 + air(P, M, end) * 2.5 - Math.abs(bend) * 0.3;
    if (Math.hypot(end.x - o.x, end.z - o.z) < Math.min(d, 0.9) - 0.05) score -= 3;
    if (crowd) {
      score -= 0.8 * (crowding(F, D.f, end.x, end.z) + 0.5 * crowding(F, D.f, me.x + dx * len * 0.5, me.z + dz * len * 0.5));
      if (own) score += 1.5;
    } else for (const f of F.foes) if (f !== D.f && f.up && Math.hypot(end.x - f.position.x, end.z - f.position.z) < 0.9) score -= 1.5;
    if (w === D.way) score += steered ? 1.6 : 0.2;
    else if (steered) score += (wx * dx + wz * dz) * 0.5;
    return { w, dx, dz, len, want, score };
  };
  const judge = (w: Way, bend: number) => {
    const [vx, vz] = vec(w), c = Math.cos(bend), s = Math.sin(bend);
    return rate(w, vx * c - vz * s, vx * s + vz * c, bend, false);
  };

  const first = rate(D.way, D.dx, D.dz, 0, true);
  if (first.len >= first.want && air(P, M, me) >= 2 && air(P, M, { x: me.x + first.dx * first.len, y: me.y, z: me.z + first.dz * first.len }) >= 1.9) return D;
  let best = first;
  for (const w of ['left', 'right', 'back'] as const) for (const b of BENDS) {
    if (w === D.way && !b && !crowd && D.len < 0) continue;
    const c = judge(w, b);
    if (c.score > best.score + 0.05) best = c;
  }
  if (best === first && (first.len >= first.want || (D.len >= 0 && D.len <= first.len))) return D;
  D.way = best.w; D.dx = best.dx; D.dz = best.dz; D.len = best.len;
  return D;
}

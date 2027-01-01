import type { XZ } from '../../../../../../core/data.ts';
import { dist, type Path } from '../../../../graph.ts';
import type { Place, Scene, Suspect } from '../../contract.ts';
import { scaleOf } from '../kit.ts';

export interface Lair { place: Place; path: Path }

const unit = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const yawOf = (q: { dx: number; dz: number }) => Math.atan2(-q.dx, -q.dz);

export function headOn(path: Path, from: XZ, me: XZ) {
  const gap = dist(from, me);
  if (gap < 10) return false;
  const s0 = path.project(from).s, hit = path.project(me, s0, s0 + Math.max(60, gap + 40));
  if (hit.d < 18 && hit.s - s0 > gap * 0.6) return true;
  return dot(unit(from, path.sample(s0 + Math.min(gap, 100)).at), unit(from, me)) > 0.7;
}

export function lairAway(sc: Scene, b: Suspect, planned: Lair | null, avoid: Place[]): Lair | null {
  const from = b.at, me = sc.me, yaw = b.v.yaw;
  if (planned && !headOn(planned.path, from, me)) return planned;
  const k = scaleOf(sc), home = sc.sh.c.start.center, skip = [...avoid, ...(planned ? [planned.place] : [])];
  const reversed = (path: Path) => { const q = path.sample(path.project(from, 0, 300).s + 8); return dot([q.dx, q.dz], [-Math.sin(yaw), -Math.cos(yaw)]) < -0.3; };
  const tryAt = (place: Place | null, leave: number): Lair | null => {
    if (!place || skip.includes(place)) return null;
    skip.push(place);
    let path = sc.routes.way(from, place.stop.center, 'direct', leave);
    if (!path || path.length < 350 * k || path.length > 1600 * k || headOn(path, from, me)) return null;
    if (reversed(path)) {
      const ahead = sc.routes.way(from, place.stop.center, 'direct', yaw);
      if (ahead && ahead.length < path.length * 1.6 + 250) path = ahead;
      if (headOn(path, from, me)) return null;
    }
    return { place, path };
  };
  let clear = false;
  for (const y of [yaw, yaw + Math.PI]) {
    const out = sc.routes.escape(from, y, me, 'direct', 1100 * k, sc.rng, { toward: home });
    if (!out || headOn(out, from, me)) continue;
    clear = true;
    const leave = yawOf(out.sample(10));
    for (const [i, f] of [0.9, 0.75, 1].entries()) {
      const got = tryAt(sc.atlas.pick(i === 1 ? 'finale' : 'hideout', out.sample(out.length * f).at, [0, 350], sc.rng, skip, home), leave);
      if (got) return got;
    }
    const beside = sc.atlas.places.filter((p) => !skip.includes(p) && dist(p.stop.center, from) > 300 * k)
      .map((p) => ({ p, hit: out.project(p.stop.center, Math.min(450 * k, out.length * 0.6), out.length) }))
      .filter((x) => x.hit.d < 400 * k).sort((x, z) => x.hit.d - z.hit.d);
    for (const { p } of beside.slice(0, 4)) { const got = tryAt(p, leave); if (got) return got; }
  }
  return clear ? null : planned;
}

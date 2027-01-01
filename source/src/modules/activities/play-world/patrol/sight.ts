import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dist, type Path } from '../../graph.ts';
import { at, local } from '../../packs/jobs/roads.ts';
import type { Atlas, Chain, Place, Routes } from '../../play-popin/pursuit/contract.ts';
import { bandOf, suits } from '../../play-popin/pursuit/chain/places.ts';
import type { QuestWorld } from '../api.ts';
import { reachOf } from '../sight.ts';
import { FAR } from '../world.ts';

export const CLOSE = 70;

interface Ground { clearLine(a: XZ, b: XZ): boolean }
interface Eye { position: { x: number; z: number }; yaw: number }

export function noticed(ctx: Ctx, w: QuestWorld, sites: Ground, me: XZ, p: XZ, r = 3, fresh?: Eye | null) {
  const d = dist(p, me), reach = reachOf(ctx).far;
  if (d < CLOSE) return true;
  let eye = me;
  if (fresh) {
    if (d - r > reach) return false;
    const [fx, fz] = local([0, 0], fresh.yaw, 1), along = ((p[0] - me[0]) * fx + (p[1] - me[1]) * fz) / d;
    if (along < 0.35) return false;
  } else {
    eye = at(ctx.camera.position);
    const far = dist(p, eye), k = far > reach && far - r < reach + 25 ? (reach - 1) / far : 1;
    if (!w.seen(k < 1 ? [eye[0] + (p[0] - eye[0]) * k, eye[1] + (p[1] - eye[1]) * k] : p, r)) return false;
  }
  if (sites.clearLine(eye, p)) return true;
  const sx = ((p[1] - eye[1]) / d) * r, sz = (-(p[0] - eye[0]) / d) * r;
  return sites.clearLine(eye, [p[0] + sx, p[1] + sz]) || sites.clearLine(eye, [p[0] - sx, p[1] - sz]);
}

export function unsettled(ctx: Ctx, ride: Eye) {
  const c = ctx.camera;
  if (!c?.position) return false;
  const [x, z] = [ride.position.x - c.position.x, ride.position.z - c.position.z], d = Math.hypot(x, z);
  if (d > 25) return true;
  const e = c.matrixWorldInverse?.elements;
  if (!e) return false;
  const lx = -e[2], lz = -e[10], l = Math.hypot(lx, lz) || 1, [fx, fz] = local([0, 0], ride.yaw, 1);
  return (lx * fx + lz * fz) / l < 0.5;
}

export function hiddenAlong(routes: Routes, path: Path, s: number, seen: (p: XZ) => boolean, most = 140, step = 20) {
  for (let k = 0; k <= most && s + k <= path.length; k += step) if (!seen(routes.laneOn(path, s + k).at)) return s + k;
  return null;
}

export function inSight(atlas: Atlas, from: XZ, seen: (p: XZ) => boolean): Place[] {
  return atlas.places.filter((p) => dist(p.stop.center, from) < FAR + 40 && seen(p.stop.center));
}

export function chooseUnseen(chain: Chain, atlas: Atlas, seen: (p: XZ) => boolean): Chain {
  const next = chain.next.bind(chain);
  chain.next = (i, from, l) => {
    const shown = atlas.big ? inSight(atlas, from, seen) : [];
    if (!shown.length) return next(i, from, l);
    const own = atlas.pick, had = Object.prototype.hasOwnProperty.call(atlas, 'pick');
    atlas.pick = (what, a, reach, rng, avoid = [], home) => {
      const first = own.call(atlas, what, a, reach, rng, avoid, home);
      if (!first || !seen(first.stop.center)) return first;
      const skip = [...avoid, ...shown, first], [lo, hi] = bandOf(atlas, reach);
      const fits = (p: Place | null) => !!p && !seen(p.stop.center) && (suits(atlas, p, what) || !suits(atlas, first, what));
      const other = own.call(atlas, what, a, reach, rng, skip, home);
      if (fits(other)) return other;
      const further = own.call(atlas, what, a, [Math.max(lo, FAR), Math.max(hi, FAR + 220)], rng, skip, home);
      return fits(further) ? further : other && !seen(other.stop.center) ? other : first;
    };
    try { return next(i, from, l); } finally { if (had) atlas.pick = own; else delete (atlas as Partial<Atlas>).pick; }
  };
  return chain;
}

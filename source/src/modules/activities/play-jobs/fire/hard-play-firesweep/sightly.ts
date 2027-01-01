import type { XZ } from '../../../../../core/data.ts';
import type { Sites } from '../../../sites.ts';
import type { Call, PlanCtx, SpotSpec, V3 } from '../api.ts';
import { liveOf, safely } from '../scout/ground.ts';
import { depth, foliage, veiled, type Foliage } from './crowns.ts';

const TURNS = [0, 0.5, -0.5, 1, -1], FARS = [18, 14, 22], UPS = [6.5, 4.5, 9, 12];

export function seeable(trees: readonly Foliage[], t: V3, out: XZ, ground: number, wall: (x: number, y: number, z: number) => boolean) {
  if (!trees.length) return true;
  for (const a of TURNS) {
    const c = Math.cos(a), s = Math.sin(a), dx = out[0] * c - out[1] * s, dz = out[0] * s + out[1] * c;
    for (const far of FARS) for (const up of UPS) {
      const e = { x: t.x + dx * far, y: ground + up, z: t.z + dz * far };
      if (trees.some((k) => depth(k, e.x, e.y, e.z) > 0 || depth(k, e.x, e.y + 1, e.z) > 0) || wall(e.x, e.y, e.z)) continue;
      if (veiled(trees, e, t) > 0.2) continue;
      if (wall((e.x + t.x) / 2, (e.y + t.y) / 2, (e.z + t.z) / 2)) continue;
      return true;
    }
  }
  return false;
}

export function buried(sites: Sites, call: Call): number {
  const live = liveOf(sites), nature = live?.nature;
  if (!nature?.treesNear || (call.kind !== 'building' && call.kind !== 'finale')) return 0;
  const spots = call.recipe.spots.filter((q) => !q.hazard && (q.lit || q.wave));
  if (!spots.length) return 0;
  const G = (x: number, z: number) => sites.geo.height(x, z);
  const [cx, cz] = call.place.center;
  const trees = safely(() => nature.treesNear(cx, cz, 50), []).map(foliage);
  if (!trees.length) return 0;
  const wall = (x: number, y: number, z: number) => { const b = sites.solidAt(x, z); return !!b && y < (b.baseY ?? G(x, z)) + (b.height ?? 8); };
  const ground = G(call.stop.center[0], call.stop.center[1]);
  let n = 0;
  for (const q of spots) if (!seeable(trees, at(q, G), facing(q, call), ground, wall)) n++;
  return n;
}

const at = (q: SpotSpec, G: (x: number, z: number) => number): V3 => ({ x: q.at[0], y: (q.base ?? G(q.at[0], q.at[1])) + q.up + 0.6, z: q.at[1] });
function facing(q: SpotSpec, call: Call): XZ {
  const f = q.facade ?? call.place.facade;
  if (f) return f.out;
  const dx = call.stop.center[0] - q.at[0], dz = call.stop.center[1] - q.at[1], l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

export function sightly(call: Call | null, c: PlanCtx, again: (c: PlanCtx, was: Call) => Call | null, tries = 4): Call | null {
  if (!call || c.rough) return call;
  const sites = c.roads.sites;
  let best = call, low = buried(sites, call);
  const avoid: XZ[] = [...c.avoid];
  let last = call;
  for (let i = 0; i < tries && low > 0; i++) {
    avoid.push(last.stop.center, last.place.center);
    const next = again({ ...c, avoid: [...avoid], far: c.far + 150 * (i + 1) }, best);
    if (!next) break;
    last = next;
    const n = buried(sites, next);
    if (n < low) { low = n; best = next; }
  }
  return best;
}

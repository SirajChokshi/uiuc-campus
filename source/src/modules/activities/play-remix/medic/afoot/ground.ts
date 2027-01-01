import { yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import type { PlanCtx, Rng, Roads, Stop, Venue, XZ } from '../api.ts';
import { curbSide, offRoad, stroll, walkable } from '../places.ts';
import type { Fit } from './tales.ts';

export const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
export const toward = (a: XZ, b: XZ, d: number): XZ => { const l = dist(a, b) || 1; return [a[0] + ((b[0] - a[0]) / l) * d, a[1] + ((b[1] - a[1]) / l) * d]; };

export const free = (roads: Roads, p: XZ, m = 1) => roads.sites.inBounds(p, 20) && !roads.sites.blocked(p, m) && !roads.sites.onRoadway(p);

export function strollable(roads: Roads, a: XZ, b: XZ) {
  if (!walkable(roads, a, b)) return false;
  const n = Math.ceil(dist(a, b) / 5);
  for (let i = 1; i < n; i++) if (roads.sites.onRoadway([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
  return true;
}

export const lengthOf = (pts: readonly XZ[]) => pts.reduce((l, p, i) => (i ? l + dist(pts[i - 1], p) : 0), 0);

export function locate<T extends Fit, L>(c: PlanCtx, tales: readonly T[], lay: (v: Venue, loose: boolean) => L | null): { venue: Venue; tale: T; lay: L } | null {
  const asked = tales.find((t) => t.id === c.variant);
  const order = tales.filter((t) => !c.before.some((b) => b.variant === t.id)).map((t) => ({ t, k: c.rng() })).sort((a, b) => a.k - b.k).map((q) => q.t);
  const want = asked ?? order[0] ?? tales[0];
  const found = new Map<string, L>(), key = (v: Venue) => `${v.name}@${v.stop.lane}`;
  const seek = (settings: T['at'], loose: boolean, fallback: boolean, prefer?: RegExp) => {
    let budget = c.rough ? 3 : loose ? 14 : 8;
    const far = Math.min(c.far, 420);
    return c.venue({ settings, prefer, fallback, accept: (v) => {
      if (!loose && !c.rough && (v.stop.leg > far + 60 || c.drive(v.stop.center, c.care[0].stop.center) > 480)) return false;
      if (budget-- <= 0) return false;
      const l = lay(v, loose);
      if (l) found.set(key(v), l);
      return !!l;
    } });
  };
  const all = [...new Set([...want.at, ...order.flatMap((t) => t.at)])];
  const venue = seek(want.at, false, false, want.prefer) ?? (c.rough ? null : seek(all, false, false) ?? seek(want.at, true, false, want.prefer)) ?? seek(all, true, true);
  const l = venue && found.get(key(venue));
  if (!venue || !l) return null;
  const fits = (t: T) => t.at.includes(venue.setting);
  const tale = asked ?? (fits(want) || venue.setting === 'street' ? want : order.find(fits) ?? tales.find(fits) ?? want);
  return { venue, tale, lay: l };
}

export function meadow(roads: Roads, v: Venue, rng: Rng, loose: boolean, rough: boolean): XZ | null {
  const s = v.stop;
  if (!loose && !rough) {
    const base = dist(v.at, s.curb) > 8 ? yawTo(s.curb, v.at) : s.yaw - curbSide(s) * Math.PI / 2, k = rng();
    for (let i = 0; i < 18; i++) {
      const p = local(s.curb, base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3, 25 + 13 * ((i * 0.37 + k) % 1));
      if (free(roads, p, 7) && strollable(roads, s.curb, p) && [0.3, 0.5, 0.7].every((t) => !roads.sites.blocked(toward(s.curb, p, t * dist(s.curb, p)), 3))) return p;
    }
    return null;
  }
  const p = offRoad(roads, s, loose ? 16 : 25, loose ? 32 : 38, rng, v.at);
  return p && strollable(roads, s.curb, p) ? p : null;
}

export function beside(roads: Roads, a: XZ, yaw: number, d: number, from: XZ[] = [a], avoid: XZ[] = [], gap = 6, also?: (p: XZ) => boolean): XZ | null {
  for (let i = 0; i < 16; i++) {
    const p = local(a, yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4, d);
    if (free(roads, p, 1.2) && avoid.every((q) => dist(p, q) >= gap) && from.every((q) => strollable(roads, q, p)) && (!also || also(p))) return p;
  }
  return null;
}

export const ROAM = 30;

export function roam(roads: Roads, v: Venue, rng: Rng, loose: boolean, rough: boolean): XZ[] | null {
  const s: Stop = v.stop, side = curbSide(s);
  const ok = (p: XZ) => dist(p, s.lane) < ROAM && dist(p, s.lane) > 7 && free(roads, p, loose ? 0.8 : 2.5) && walkable(roads, s.lane, p);
  let a: XZ | null = null;
  for (const [f, r] of [[-8, 9], [8, 9], [0, 12], [-6, 5], [6, 5], [0, 4], [-14, 3], [14, 3], [0, 16]]) {
    const p = local(s.curb, s.yaw, f, side * r);
    if (ok(p) && strollable(roads, s.curb, p)) { a = p; break; }
  }
  if (!a) return null;
  if (!rough) for (let i = 0; i < 2; i++) {
    const pts = stroll(roads, a, 26, rng), out: XZ[] = [a];
    for (const p of pts.slice(1)) {
      if (dist(out[out.length - 1], p) < 1) continue;
      if (!ok(p) || !strollable(roads, out[out.length - 1], p) || lengthOf(out) + dist(out[out.length - 1], p) > 40) break;
      out.push(p);
    }
    if (lengthOf(out) >= 16) return out;
  }
  for (const dir of rng() < 0.5 ? [1, -1] : [-1, 1]) {
    const out: XZ[] = [a];
    for (let k = 1; k <= 4; k++) {
      const last = out[out.length - 1], p = [local(last, s.yaw, dir * 7, side * (k % 2 ? 4 : -3)), local(last, s.yaw, dir * 7), local(last, s.yaw, dir * 5, -side * 3)].find((q) => ok(q) && strollable(roads, last, q));
      if (!p) break;
      out.push(p);
    }
    if (lengthOf(out) >= (loose ? 7 : 14)) return out;
  }
  return null;
}

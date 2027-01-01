import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { dist, Path } from '../../graph.ts';
import { isCarRoad } from '../../sites.ts';
import { patchGap } from '../../njobs/haulrules.ts';
import { local, type Stop } from '../../packs/jobs/roads.ts';
import type { Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import { layer, spotKey } from './cast.ts';

export interface Works { at: XZ; yaw: number; o: THREE.Object3D; hit: boolean; hurt?: boolean }
interface Shift { s: Session; L: { legs: { from?: Stop; to: Stop }[] }; level: number; low: boolean; i: number }

const HALF_W = 1.7;
export const WARN_AT = 100;

interface Lane { at: XZ; width: number; oneway?: boolean }

export function worksAlong(route: Path, gap: number, road: (p: XZ, width: number) => Lane | null = (at, width) => ({ at, width })): { at: XZ; yaw: number }[] {
  const out: { at: XZ; yaw: number }[] = [];
  const end = route.length - 60;
  let s = Math.min(gap * 0.5, Math.max(80, route.length * 0.3));
  while (s < end) {
    let found = false;
    for (let u = s; u < Math.min(end, s + gap); u += 10) {
      if (kit.bendAt(route, u, 25) > 0.03 || kit.bendAt(route, u - 30, 20) > 0.2) continue;
      const q = route.sample(u), r = road(q.at, q.width);
      if (!r || r.width < 7) continue;
      const yaw = yawFromDir(q.dx, q.dz), off = r.oneway ? 0 : Math.min(r.width / 4, r.width / 2 - HALF_W);
      out.push({ at: local(r.at, yaw, 0, off), yaw });
      s = u + Math.min(gap, Math.max(120, route.length * 0.35)); found = true;
      break;
    }
    if (!found) s += gap;
  }
  return out;
}

export class Roadworks {
  private sh: Shift;
  private legs: { at: XZ; yaw: number; o: THREE.Object3D; done: boolean }[][] = [];

  static of(sh: object, make: (shadows: boolean) => THREE.Object3D) {
    const h = sh as Shift;
    return layer(h.s?.ctx) && h.L?.legs?.[0]?.to ? new Roadworks(h, make) : undefined;
  }

  private constructor(sh: Shift, make: (shadows: boolean) => THREE.Object3D) {
    this.sh = sh;
    const { s } = sh, legs = sh.L.legs, w = layer(s.ctx)!;
    const ends = legs.flatMap((l) => (l.from ? [l.from.lane, l.to.lane] : [l.to.lane]));
    const set = w.take({ key: 'gigs:roadworks', area: { path: ends, r: 20 }, layout: `${sh.level}:${ends.map(spotKey).join(' ')}` });
    const taken: XZ[] = [];
    legs.forEach((l, i) => {
      const from = (l.from ?? legs[i - 1]?.to)?.lane, list: (typeof this.legs)[number] = [];
      this.legs.push(list);
      if (!from) return;
      let pts: XZ[] = [];
      try { pts = s.ctx.services.world?.route(from, l.to.lane, 'drive') ?? []; } catch { pts = []; }
      const shown = pts.length > 1, route = shown ? new Path(pts.map((at) => ({ at, width: 8 }))) : s.sites.graph('car').route(from, l.to.lane);
      if (!route) return;
      const road = (p: XZ, width: number): Lane | null => {
        const h = s.ctx.geo?.nearestRoad?.(p[0], p[1], 8, isCarRoad);
        if (!h) return shown ? null : { at: p, width };
        return { at: shown ? [h.x, h.z] : p, width: shown ? h.road.width : width, oneway: !!h.road.oneway };
      };
      worksAlong(route, patchGap(sh.level), road).forEach(({ at, yaw }, k) => {
        if (taken.some((q) => dist(q, at) < 60)) return;
        taken.push(at);
        const o = set.keep(`patch${i}.${k}`, {
          at, size: 4, after: 'stay', blocks: false,
          build: () => {
            const m = make(!sh.low), g = s.ground(at);
            m.position.set(g.x, g.y, g.z); m.rotation.y = yaw; set.root.add(m);
            return m;
          },
          drop: (m) => m.removeFromParent(),
        });
        list.push({ at, yaw, o, done: false });
      });
    });
  }

  next(here: XZ, yaw: number): Works | null {
    for (const q of this.legs[this.sh.i] ?? []) {
      if (q.done) continue;
      const d = dist(q.at, here);
      if (d > WARN_AT || d < 12) continue;
      const turn = Math.cos(q.yaw - yaw);
      if (Math.abs(turn) < 0.8) continue;
      const way = turn < 0 ? q.yaw + Math.PI : q.yaw, s = Math.sin(way), c = Math.cos(way), x = here[0] - q.at[0], z = here[1] - q.at[1];
      const right = x * c - z * s, fwd = -(x * s + z * c);
      if (fwd > -10 || Math.abs(right) > 9) continue;
      q.done = true;
      return { at: q.at, yaw: way, o: q.o, hit: false };
    }
    return null;
  }
}

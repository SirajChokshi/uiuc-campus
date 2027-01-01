import type { Building, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { TreeInfo } from '../../nature/api.ts';
import { within } from '../fire-scout/quick.ts';
import { dist } from '../graph.ts';
import type { Step } from '../plan.ts';
import type { Site, Sites } from '../sites.ts';

type Tree = Pick<TreeInfo, 'x' | 'y' | 'z' | 'height' | 'radius' | 'trunk' | 'evergreen'>;
export interface Scenery { treesNear(x: number, z: number, r: number): readonly Tree[] }

function leaves(t: Tree, ex: number, ey: number, ez: number, dx: number, dy: number, dz: number, len: number) {
  const ox = t.x - ex, oz = t.z - ez, m = ox * dx + oz * dz;
  if (m < -t.radius || m > len) return 0;
  const side = Math.abs(ox * dz - oz * dx);
  if (m > 0 && side < Math.max(0.3, t.trunk)) return 0.8;
  const r = t.radius * 0.95;
  if (side >= r) return 0;
  const low = t.y + t.height * (t.evergreen ? 0.1 : 0.3), half = (t.y + t.height - low) / 2;
  const k = Math.max(0, m), up = (ey + dy * k - (low + half)) / (half || 1), across = side / r;
  const q = 1 - up ** 4 - across ** 4;
  return q <= 0 ? 0 : Math.min(0.92, 0.5 + q);
}

export class Sightline {
  private sites: Sites;
  private site: Site;
  private b?: Building;
  private trees: readonly Tree[];
  private base: number;
  private high: number;

  constructor(sites: Sites, site: Site, scenery: Scenery | undefined, reach: number) {
    this.sites = sites; this.site = site;
    this.b = site.buildingId ? sites.geo.buildings.get(site.buildingId) : undefined;
    this.base = this.b?.baseY ?? sites.geo.height(site.center[0], site.center[1]);
    this.high = Math.min(this.b?.height || 5, 40);
    this.trees = scenery?.treesNear(site.center[0], site.center[1], reach + site.size) ?? [];
  }

  seen(x: number, y: number, z: number) {
    const [cx, cz] = this.site.center, d = Math.hypot(cx - x, cz - z) || 1, ux = (cx - x) / d, uz = (cz - z) / d;
    const wide = this.b ? Math.min(this.site.size * 0.6, 22) : Math.min(this.site.size * 0.3, 2);
    const near = this.trees.filter((t) => {
      const m = (t.x - x) * ux + (t.z - z) * uz;
      return m > -t.radius && m < d && Math.abs((t.x - x) * uz - (t.z - z) * ux) < wide + t.radius;
    });
    let sum = 0, n = 0;
    for (const s of [-1, -0.5, 0, 0.5, 1]) {
      const tx = cx - uz * wide * s, tz = cz + ux * wide * s, len = Math.hypot(tx - x, tz - z) || 1, dx = (tx - x) / len, dz = (tz - z) / len;
      let end = len, wall = Infinity, top = 0;
      if (this.b) for (let m = 1.5; m < len; m += 2.5) {
        const px = x + dx * m, pz = z + dz * m;
        if (within(this.b.polygon, px, pz)) { end = m; break; }
        const w = this.sites.solidAt(px, pz);
        if (w && w !== this.b) { const h = (w.baseY ?? this.base) + (w.height || 5); if (h > top) { top = h; wall = m; } }
      }
      for (const f of this.b ? [0.3, 0.7] : [0.5]) {
        const dy = (this.base + this.high * f - y) / end;
        let v = wall < end && y + dy * wall < top ? 0 : 1;
        if (v) for (const t of near) { v *= 1 - leaves(t, x, y, z, dx, dy, dz, end); if (v < 0.05) break; }
        const w = s === 0 ? 3 : Math.abs(s) < 1 ? 2 : 1;
        sum += v * w; n += w;
      }
    }
    return sum / n;
  }

  from(p: XZ) { return this.seen(p[0], this.sites.geo.height(p[0], p[1]) + 2, p[1]); }
}

export const ENOUGH = 0.45, FINE = 0.65;
const SPOT = 6;

export class PhotoView {
  private step?: Step;
  private line?: Sightline;
  private best = 1;
  private at = -Infinity;
  private told = -Infinity;
  private eye: XZ = [0, 0];
  seen = 1;

  allows(ctx: Ctx, sites: Sites, s: Step, p: XZ, aimed: boolean) {
    const site = s.site!, cam = ctx.camera.position, now = ctx.time;
    if (s !== this.step) {
      this.step = s; this.at = this.told = -Infinity;
      this.line = new Sightline(sites, site, ctx.services.nature, s.radius);
      this.best = this.line.from(s.at);
    }
    if (now - this.at > 0.3 || dist(p, this.eye) > 3) { this.at = now; this.eye = [p[0], p[1]]; this.seen = this.line!.seen(cam.x, cam.y, cam.z); }
    if (dist(p, s.at) < SPOT) return true;
    const far = dist(p, site.center) > dist(s.at, site.center) * 1.25 + 10;
    if (!far && this.seen >= Math.min(ENOUGH, this.best * 0.8)) return true;
    if (aimed && now - this.told > 20) {
      this.told = now;
      ctx.services.hud?.toast(far ? `Get closer to ${site.name} for a photo` : `The view of ${site.name} is blocked. Find a clearer spot`, 3);
    }
    return false;
  }

  grade(centered: number, s: Step, p: XZ) {
    const far = dist(p, s.site!.center) > dist(s.at, s.site!.center) * 1.1 + 5;
    return this.seen >= Math.min(FINE, this.best * 0.9) && !far ? centered : Math.min(centered, 0.4);
  }
}

export function clearerView(sites: Sites, s: Site, was: XZ, front: readonly [number, number] | undefined, trees: readonly { x: number; z: number; radius: number }[], scenic: (q: XZ) => boolean, cluttered?: (q: XZ) => boolean): XZ {
  const b = s.buildingId ? sites.geo.buildings.get(s.buildingId) : undefined;
  if (!b || !trees.length || (trees[0] as Partial<Tree>).height === undefined) return was;
  const c = s.center, [fx, fz] = front ?? [s.at[0] - c[0], s.at[1] - c[1]], base = Math.atan2(fz, fx);
  const turnOf = (q: XZ) => { const a = Math.atan2(q[1] - c[1], q[0] - c[0]) - base; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };
  const high = Math.min(b.height || 8, 30), want = Math.max(20, Math.min(50, 10 + Math.min(s.size, 40) * 0.4 + high * 1.1));
  const line = new Sightline(sites, s, { treesNear: () => trees as readonly Tree[] }, 0);
  const inside = (x: number, z: number) => within(b.polygon, x, z);
  const view = (q: XZ) => {
    const d = dist(q, c) || 1, ux = (q[0] - c[0]) / d, uz = (q[1] - c[1]) / d;
    const v = line.from(q);
    return v < ENOUGH ? v : Math.min(v, line.seen(q[0] + ux * 4, sites.geo.height(q[0], q[1]) + 2.4, q[1] + uz * 4));
  };
  const had = view(was);
  const sided = !!front && s.size > 10 && s.size < 90;
  if (had >= 0.55 && (!sided || turnOf(was) < 0.8)) return was;
  const worth = (q: XZ, v: number) => {
    const d = dist(q, c) || 1, ux = (c[0] - q[0]) / d, uz = (c[1] - q[1]) / d;
    let back = 0, cost = 0, road = false;
    if (sites.fenced(q, [q[0] + ux * 15, q[1] + uz * 15])) cost += 2;
    for (; back < d && !inside(q[0] + ux * back, q[1] + uz * back); back += 3) {
      const m: XZ = [q[0] + ux * back, q[1] + uz * back];
      if (!road && back > 0 && sites.onRoadway(m)) { road = true; cost += 0.4; }
      if (back > 0 && back < 20 && cluttered?.(m)) cost += 0.5;
    }
    for (const t of trees) {
      const m = (t.x - q[0]) * ux + (t.z - q[1]) * uz, off = Math.abs((t.x - q[0]) * uz - (t.z - q[1]) * ux) - t.radius;
      if (m > -2 && m < 16 && off < 1 + m * 0.2) cost += 0.8;
    }
    return Math.min(v, 0.92) * 12 - turnOf(q) * 3.5 - (back < want ? (want - back) / 16 : (back - want) / 20) - cost;
  };
  let best = was, top = worth(was, had) + 1;
  for (let i = 0; i < 13; i++) {
    const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.14, ux = Math.cos(a), uz = Math.sin(a);
    let edge = s.size * 1.8;
    while (edge > 0 && !inside(c[0] + ux * edge, c[1] + uz * edge)) edge -= 2;
    for (const k of [0.55, 0.7, 0.85, 1, 1.2, 1.45]) {
      const m = edge + want * k, q: XZ = [c[0] + ux * m, c[1] + uz * m];
      if (0.92 * 12 - turnOf(q) * 3.5 <= top) continue;
      if (!scenic(q) || sites.blocked([q[0] + ux * 4, q[1] + uz * 4], 1) || sites.fenceNear(q, 3) < 3) continue;
      const v = view(q);
      if (v < ENOUGH) continue;
      const w = worth(q, v);
      if (w > top) { top = w; best = q; }
    }
  }
  return best;
}

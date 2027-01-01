
import type { Bounds, Road } from '../../../core/data.ts';
import { boundsOf, inPolygon, SpatialHash, yawFromDir, type RoadHit } from '../../../core/geo.ts';
import type { GroundPatch } from '../../world/api.ts';
import type { DecalGroup, DecalKind } from '../api.ts';
import { hash, rng } from '../library.ts';

const PER = 16;

type R = () => number;
type Lay = (g: DecalGroup, r: R, kind: DecalKind, x: number, z: number, size: number, opacity: number, o?: { yaw?: number; long?: number; on?: RegExp }) => boolean;
export interface Scatter { busy(x: number, z: number): number; patchy(x: number, z: number): number; roadsNear(x: number, z: number, r: number): RoadHit[]; smooth: RegExp; lay: Lay }
interface Strip { p: GroundPatch; b: Bounds; seed: number }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const dressed = (r: Road) => r.kind === 'footway' && !r.bridge && !r.tunnel && !/crossing|island/.test(r.tags?.footway ?? '');

export class FrontWear {
  private strips = new SpatialHash<Strip>(32);
  private any = false;
  private density: number;
  constructor(patches: readonly GroundPatch[], density: number) {
    this.density = density;
    patches.forEach((p, i) => {
      if (!p.clear || !p.id.startsWith('front:') || !(p.polygon?.[0]?.length > 2)) return;
      const b = boundsOf(p.polygon[0]);
      this.strips.insert({ p, b, seed: i }, b); this.any = true;
    });
  }

  *tile(g: DecalGroup, ti: number, tj: number, size: number, S: Scatter): Generator<void> {
    if (!this.any) return;
    const x0 = ti * size, z0 = tj * size, busy = S.busy(x0 + size / 2, z0 + size / 2);
    for (const { p, b, seed } of this.strips.query(x0 + size / 2, z0 + size / 2, size / 2)) {
      const ax = Math.max(x0, b.minX), az = Math.max(z0, b.minZ), w = Math.min(x0 + size, b.maxX) - ax, h = Math.min(z0 + size, b.maxZ) - az;
      if (w <= 0 || h <= 0) continue;
      const r = rng(hash(ti, tj, 0x51ab + seed));
      for (let i = Math.floor(((w * h) / PER) * this.density * (0.5 + busy) + r()); i > 0; i--) {
        const x = ax + r() * w, z = az + r() * h, u = r(), k = r(), keep = r(), turn = r();
        if (keep > 0.35 + 1.3 * S.patchy(x, z) || !inPolygon(p.polygon, x, z)) continue;
        const near = S.roadsNear(x, z, 12);
        if (near.some((q) => dressed(q.road) && q.dist < (q.road.width || 1.8) / 2)) continue;
        if (u < 0.08 + 0.2 * busy) S.lay(g, r, 'gum', x, z, lerp(1, 1.4, k), 1, { on: S.smooth });
        else if (u < 0.55) S.lay(g, r, 'stain', x, z, lerp(0.5, 1.1, k), lerp(0.4, 0.7, r()));
        else {
          const q = near[0], yaw = q ? yawFromDir(q.dx, q.dz) + (turn - 0.5) * 0.4 : turn * Math.PI * 2;
          S.lay(g, r, 'stain_dirt', x, z, lerp(1.5, 2.2, k), lerp(0.5, 0.85, r()), { yaw, long: 1.5 });
        }
        yield;
      }
    }
  }
}

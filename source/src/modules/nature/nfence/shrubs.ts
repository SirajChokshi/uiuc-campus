import { RAPIER, type Physics } from '../../../core/physics.ts';
import type { Layout, Plant } from '../layout.ts';
import { arrange, type Copy } from '../realism/planting-beds.ts';
import { SIZE } from '../realism/planting-grow.ts';
import type { Site } from '../site.ts';
import { bedShrub } from '../exterior/planting-beds.ts';
import { forget, standAt } from '../exterior/planting-pack.ts';

const TALL = 1.05, WIDE = 1.1;
const CORE = 0.6;
const REACH = 45;

interface Core { r: number; h: number; x?: number; z?: number }

export function coreOf(p: Plant, site: Pick<Site, 'roadGap' | 'keepGap'>, L?: object): Core | null {
  if (p.kind !== 'shrub' || !p.bed || p.sy < TALL * 0.9) return null;
  const front = L && bedShrub(p, L), out: Copy[] = [];
  if (front === undefined) arrange(p, () => p.y, out);
  const q = front === undefined ? out[0] : front;
  if (!q) return null;
  const w = Math.min(q.sx * SIZE[q.kind][0], p.sx), h = Math.min(q.sy * SIZE[q.kind][1], p.sy);
  if (h < TALL || w < WIDE) return null;
  const r = (w / 2) * CORE, at = front ?? p;
  if (site.roadGap(at.x, at.z) < r || site.keepGap(at.x, at.z) < r) return null;
  return front ? { r, h: h * 0.9, x: at.x, z: at.z } : { r, h: h * 0.9 };
}

export class Shrubs {
  private physics: Physics;
  private layout: Pick<Layout, 'plantsNear'> & { site: Pick<Site, 'roadGap' | 'keepGap'> };
  private cols = new Map<Plant, RAPIER.Collider>();
  private known = new WeakMap<Plant, Core | null>();

  constructor(physics: Physics, layout: Shrubs['layout']) { this.physics = physics; this.layout = layout; }

  get size() { return this.cols.size; }

  update(x: number, z: number, gone: (p: Plant) => boolean = () => false) {
    const want = new Set<Plant>();
    for (const p of this.layout.plantsNear(x, z, REACH)) {
      if (p.kind !== 'shrub' || !p.bed) continue;
      let k = this.known.get(p);
      if (k === undefined) this.known.set(p, (k = coreOf(p, this.layout.site, this.layout)));
      if (!k || gone(p)) continue;
      want.add(p);
      if (!this.cols.has(p) && k.x !== undefined) standAt(p, k.x, k.z!);
      if (!this.cols.has(p)) this.cols.set(p, this.physics.addStatic(RAPIER.ColliderDesc.cylinder(k.h / 2 + 0.15, k.r).setTranslation(k.x ?? p.x, p.y + k.h / 2 - 0.15, k.z ?? p.z), { kind: 'hedge' }));
    }
    for (const [p, c] of this.cols) if (!want.has(p)) { forget(p); this.physics.remove(c); this.cols.delete(p); }
  }
}

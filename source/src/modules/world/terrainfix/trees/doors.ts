import type { Building, Entrance } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { place, type Hull, type Pose } from '../../../nature/canopy.ts';
import { reshape } from '../../../nature/fit.ts';
import { Grid } from '../../../nature/site.ts';

export interface Door { x: number; z: number; fx: number; fz: number; half: number; reach: number;   view: number; flare: number }

const HALF = 1.25;
const HEAD = 2.4;

const MINOR = /garage|loading|gate|service|exit/;

export function doorOf(b: Pick<Building, 'kind'>, e: Entrance): Door | null {
  if (!e?.at || e.door === 'overhead' || MINOR.test(e.kind ?? '')) return null;
  const [fx, fz] = yawForward(e.yaw ?? 0), main = !!e.main, house = b.kind === 'house';
  const half = Math.min(2.5, Math.max(HALF, (e.width ?? 1.2) / 2 + 0.3));
  const shop = e.kind === 'storefront';
  return { x: e.at[0], z: e.at[1], fx, fz, half, reach: house ? 4 : main ? 6 : 5, view: shop ? 3 : house ? 3.5 : 6, flare: shop || house ? 0.3 : 1.2 };
}

const shopDoor = (s: { door: readonly [number, number]; yaw: number }): Door => {
  const [fx, fz] = yawForward(s.yaw);
  return { x: s.door[0] - fx, z: s.door[1] - fz, fx, fz, half: HALF, reach: 5, view: 3, flare: 0.3 };
};

const O = new Float64Array(4);

export class Doors {
  private grid = new Grid<Door>(16);

  add(d: Door | null) {
    if (!d) return;
    const far = Math.max(d.reach, d.view), ex = d.x + d.fx * far, ez = d.z + d.fz * far, p = d.half + d.flare + 1.5;
    this.grid.add(d, Math.min(d.x, ex) - p, Math.min(d.z, ez) - p, Math.max(d.x, ex) + p, Math.max(d.z, ez) + p);
  }
  static of(buildings: readonly Building[], entrances: (b: Building) => readonly Entrance[] | undefined, shops: readonly { mode: string; door: readonly [number, number]; yaw: number }[] = []) {
    const D = new Doors();
    for (const b of buildings) {
      let list: readonly Entrance[] | undefined;
      try { list = entrances(b); } catch { list = b.entrances; }
      for (const e of list ?? []) D.add(doorOf(b, e));
    }
    for (const s of shops) {
      if ((s.mode !== 'full' && s.mode !== 'office') || !s.door) continue;
      const d = shopDoor(s);
      if (!D.grid.at(d.x, d.z).some((o) => Math.hypot(o.x - d.x, o.z - d.z) < 1.5)) D.add(d);
    }
    return D;
  }

  blocks(x: number, z: number, r: number, spare = 0): Door | null {
    for (const d of this.grid.at(x, z)) {
      const dx = x - d.x, dz = z - d.z, f = dx * d.fx + dz * d.fz;
      if (f > -0.5 && f < d.reach + spare && Math.abs(dx * d.fz - dz * d.fx) < d.half + Math.min(0.5, r) + spare) return d;
    }
    return null;
  }

  near(x: number, z: number, r: number): Door[] {
    const out = new Set<Door>();
    this.grid.each(x, z, r, (d) => { if (Math.hypot(d.x + d.fx * 2 - x, d.z + d.fz * 2 - z) < r + d.view) out.add(d); });
    return [...out];
  }

  hides(doors: readonly Door[], h: Hull, p: Pose, fit: ArrayLike<number>, spare = 0): { n: number; door: Door | null } {
    let n = 0, door: Door | null = null, most = 0;
    for (const d of doors) {
      const dx = p.x - d.x, dz = p.z - d.z;
      let k = 0;
      for (let i = 0; i < h.pts.length; i += 3) {
        if (h.pts[i * 3 + 1] * p.tall > HEAD + 1.5) continue;
        place(h, p, h.pts[i * 3], h.pts[i * 3 + 1], h.pts[i * 3 + 2], O);
        if (O[1] > HEAD) continue;
        const [a, b] = reshape(fit, 0, O[0], O[3], O[2]), X = dx + a, Z = dz + b, f = X * d.fx + Z * d.fz;
        if (f > 0 && f < d.view + spare && Math.abs(X * d.fz - Z * d.fx) < d.half + d.flare * Math.min(1, 0.4 + f / 4) + spare) k++;
      }
      n += k;
      if (k > most) { most = k; door = d; }
    }
    return { n, door };
  }
}

export function stepsFrom(d: Door, x: number, z: number, far: number, along: boolean): [number, number][] {
  const out: [number, number, number][] = [], sx = d.fz, sz = -d.fx, side = (x - d.x) * sx + (z - d.z) * sz >= 0 ? 1 : -1;
  for (let k = 1; k <= far + 1e-6; k += 0.75) for (const s of [side, -side]) for (const f of along ? [0, 0.5] : [0, 1, 2]) {
    if (Math.hypot(k, f) <= far + 0.3) out.push([x + sx * s * k + d.fx * f, z + sz * s * k + d.fz * f, Math.hypot(k, f) + f * 0.5 + (s < 0 ? 0.2 : 0)]);
  }
  if (!along) for (let k = 1.5; k <= far + 1e-6; k += 1.5) for (let q = 0; q < 12; q++) {
    const a = (q * Math.PI) / 6, X = x + Math.cos(a) * k, Z = z + Math.sin(a) * k;
    if (Math.abs((X - d.x) * sx + (Z - d.z) * sz) < d.half + 0.8) continue;
    out.push([X, Z, k + 1]);
  }
  return out.sort((a, b) => a[2] - b[2]).map(([a, b]) => [a, b]);
}

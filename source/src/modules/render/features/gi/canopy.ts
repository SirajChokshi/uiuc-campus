import type { Prop } from '../../../../core/data.ts';
import { SpatialHash } from '../../../../core/geo.ts';
import type { NatureService, Season } from '../../../nature/api.ts';
import { NONE, type City } from './city.ts';
import { CELL, WIDE } from './grid.ts';

export interface Crown { x: number; z: number; height: number; radius: number; dense: number }

const LEAFY: Record<Season, number> = { spring: 0.6, summer: 0.75, autumn: 0.7, winter: 0.2 };

export class Trees {
  private hash: SpatialHash<Crown> | null = null;
  private props: Prop[];
  constructor(props: Prop[]) { this.props = props; }

  near(nature: NatureService | undefined, x: number, z: number, r: number): Crown[] {
    if (nature?.treesNear) {
      const leaf = LEAFY[nature.season] ?? 0.7;
      return nature.treesNear(x, z, r).map((t) => ({ x: t.x, z: t.z, height: t.height, radius: t.radius, dense: t.evergreen ? 0.8 : t.species === 'locust' ? leaf * 0.7 : leaf }));
    }
    if (!this.hash) {
      this.hash = new SpatialHash<Crown>(64);
      for (const p of this.props) {
        if (p?.kind !== 'tree' || !p.at || p.landmark) continue;
        const height = Math.min(40, p.height || 10), [px, pz] = p.at;
        this.hash.insert({ x: px, z: pz, height, radius: Math.min(14, p.radius || height * 0.38), dense: 0.7 }, { minX: px, maxX: px, minZ: pz, maxZ: pz });
      }
    }
    return this.hash.query(x, z, r);
  }
}

export class Canopy {
  readonly dense = new Float32Array(WIDE * WIDE);
  readonly shade = new Float32Array(WIDE * WIDE);
  readonly end = new Float32Array(WIDE * WIDE);
  private weight = new Float32Array(WIDE * WIDE);

  *plant(city: City, crowns: Crown[]) {
    const { dense, shade, end, weight } = this, g = city.g, solid = city.solid;
    dense.fill(0); shade.fill(0); end.fill(0); weight.fill(0);
    yield;
    for (let n = 0; n < crowns.length; n++) {
      stamp(crowns[n], g.x0, g.z0, solid, dense, shade, end, weight);
      if ((n & 15) === 14) yield;
    }
    for (let j = 0; j < WIDE; j += 128) {
      settle(city, j * WIDE, Math.min(WIDE, j + 128) * WIDE, dense, shade, end, weight);
      if (j + 128 <= WIDE) yield;
    }
    yield;
  }
}


function stamp(c: Crown, x0: number, z0: number, solid: Uint8Array, dense: Float32Array, shade: Float32Array, end: Float32Array, weight: Float32Array) {
  const r = Math.max(c.radius, 1), h = Math.max(c.height, 2), thick = c.dense;
  const reach = r + Math.min(8, 1.5 + h * 0.3);
  const peak = thick * Math.min(1, (1.4 * r * r) / (r * r + (h * 0.3) ** 2));
  const cx = (c.x - x0) / CELL - 0.5, cz = (c.z - z0) / CELL - 0.5, R = Math.ceil(reach / CELL);
  const i0 = Math.max(0, Math.floor(cx - R)), i1 = Math.min(WIDE - 1, Math.ceil(cx + R)), j1 = Math.min(WIDE - 1, Math.ceil(cz + R));
  const rim = r * 0.4, fall = reach - rim, top = h * 0.6;
  for (let j = Math.max(0, Math.floor(cz - R)); j <= j1; j++) {
    const dz = (j - cz) * CELL, dz2 = dz * dz;
    if (dz2 >= reach * reach) continue;
    const half = Math.sqrt(reach * reach - dz2) / CELL;
    const a0 = Math.max(i0, Math.floor(cx - half)), a1 = Math.min(i1, Math.ceil(cx + half));
    for (let i = a0, k = j * WIDE + a0; i <= a1; i++, k++) {
      if (solid[k]) continue;
      const dx = (i - cx) * CELL, d = Math.sqrt(dx * dx + dz2);
      if (d >= reach) continue;
      if (d < r) dense[k] = 1 - (1 - dense[k]) * (1 - thick * Math.min(1, (r - d) / rim + 0.3));
      const u = Math.min(1, Math.max(0, (d - rim) / fall));
      const a = peak * (1 - u * u * (3 - 2 * u)), a2 = a * a;
      shade[k] = 1 - (1 - shade[k]) * (1 - a);
      end[k] += a2 * top; weight[k] += a2;
    }
  }
}

function settle(city: City, from: number, to: number, dense: Float32Array, shade: Float32Array, end: Float32Array, weight: Float32Array) {
  const { cover, ground, solid } = city;
  for (let k = from; k < to; k++) {
    if (solid[k]) { end[k] = 10; continue; }
    shade[k] *= 0.85;
    if (cover[k] !== NONE && cover[k] < ground[k] + 25) {
      dense[k] = 1;
      shade[k] = 1 - (1 - shade[k]) * (1 - 0.65);
      end[k] += 0.65 * 0.65 * (cover[k] - ground[k] + 1.2); weight[k] += 0.65 * 0.65;
    }
    end[k] = weight[k] > 1e-5 ? end[k] / weight[k] : 10;
  }
}

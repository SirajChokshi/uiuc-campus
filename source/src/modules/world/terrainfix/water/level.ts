
import type { XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import type { Terrain } from '../../terrain.ts';
import { dist, inPoly, lerp } from '../../util.ts';

export interface Seat {
  owner: Zone;
  reach: number;
}

const FLOWING = /river|stream|canal|ditch|drain/;
const MOST_DROP = 0.35;
const COPING = 0.1;
const MOST_SPREAD = 2.6;
const MOST_SINK = 0.4;
const MOST_SIZE = 10000;

const inside = (z: Zone, x: number, y: number) => x >= z.b.minX && x <= z.b.maxX && y >= z.b.minZ && y <= z.b.maxZ && (z.index ? z.index.has(x, y) : inPoly(z.poly, x, y));
const mapped = (z: Zone) => (z.a.tags?.inferred === 'outline' ? 0 : 2) + (z.a.tags?.water || z.a.tags?.waterway ? 1 : 0);
const touch = (a: Zone, b: Zone) => a.b.minX < b.b.maxX && a.b.maxX > b.b.minX && a.b.minZ < b.b.maxZ && a.b.maxZ > b.b.minZ;

function around(r: XZ[], step: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], c = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(dist(a, c) / step));
    for (let k = 0; k < n; k++) out.push([lerp(a[0], c[0], k / n), lerp(a[1], c[1], k / n)]);
  }
  return out;
}

export function seatWater(list: Zone[], t: Terrain) {
  if (t.flat) return;
  const wet = list.filter((z) => z.water);
  const still: Zone[] = [];
  for (const z of wet) {
    const tags = z.a.tags ?? {};
    if (FLOWING.test(tags.water ?? tags.waterway ?? '')) { z.level = NaN; continue; }
    if (/boneyard/i.test(z.a.name ?? '')) continue;
    if (!Number.isFinite(z.level) && (z.basin || z.size > MOST_SIZE || tags.inferred === 'outline' || wet.some((o) => /boneyard/i.test(o.a.name ?? '') && touch(o, z)))) continue;
    still.push(z);
  }
  still.sort((a, b) => mapped(b) - mapped(a) || b.size - a.size || (a.a.id < b.a.id ? -1 : 1));
  const seated: Zone[] = [];
  for (const z of still) {
    const rim = around(z.poly[0], 3);
    const near = wet.filter((o) => o !== z && touch(o, z));
    if (near.length) {
      const twin = seated.find((o) => touch(o, z) && !!o.basin === !!z.basin && Math.abs(o.size - z.size) < o.size * 0.02 && rim.every(([x, y]) => x > o.b.minX - 0.5 && x < o.b.maxX + 0.5 && y > o.b.minZ - 0.5 && y < o.b.maxZ + 0.5));
      if (twin) { z.level = twin.level; z.seat = { ...twin.seat! }; continue; }
      const shared = (o: Zone) => {
        const n = rim.filter(([x, y]) => inside(o, x, y)).length + o.poly[0].filter(([x, y]) => inside(z, x, y)).length;
        return still.includes(o) ? n > 0 && !(Math.abs(o.size - z.size) < z.size * 0.02 && !o.seat) : n > 4;
      };
      if (near.some(shared)) continue;
    }
    const hs = rim.map(([x, y]) => t.at(x, y)).sort((a, b) => a - b);
    const at = (q: number) => hs[Math.min(hs.length - 1, Math.floor(hs.length * q))];
    let reach = 3.2;
    if (!Number.isFinite(z.level)) {
      if (at(0.9) - at(0.1) > MOST_SPREAD) continue;
      const step = Math.max(2, Math.sqrt(z.size / 300)), bed: number[] = [];
      for (let x = z.b.minX + step / 2; x < z.b.maxX; x += step) for (let y = z.b.minZ + step / 2; y < z.b.maxZ; y += step) if (inside(z, x, y)) bed.push(t.at(x, y));
      if (!bed.length) continue;
      bed.sort((a, b) => a - b);
      const mid = bed[bed.length >> 1];
      const shore = rim.filter(([x, y]) => x > t.x0 + 1 && x < t.x1 - 1 && y > t.z0 + 1 && y < t.z1 - 1).map(([x, y]) => t.at(x, y)).sort((a, b) => a - b);
      const low = shore.length ? shore[Math.floor(shore.length * 0.05)] : at(0.05);
      z.level = Math.min(mid + 0.25, Math.max(low + 0.1, mid - MOST_SINK));
      reach = 6;
    } else if (z.basin) {
      const top = z.basin === 'pool' ? COPING : 0.4;
      z.level = Math.max(z.level, Math.min(hs[hs.length - 1] - top + 0.04, z.level + 0.4));
    } else {
      const mid = at(0.5);
      z.level = Math.min(z.level, Math.max(at(0.12) + 0.1, mid - MOST_DROP));
    }
    z.seat = { owner: z, reach };
    seated.push(z);
  }
}

import type { Building, XZ } from '../../core/data.ts';
import type { Geo } from '../../core/geo.ts';
import { City, isOpen, type Detail, type Model } from '../buildings/model.ts';
import { siteOf } from '../buildings/sites/_registry.ts';
import { solidAt } from '../buildings/volume.ts';
import { rCenter, rd, rectOf, rw } from './geom.ts';

const ROOM = 0.3;
const HEADROOM = 1.8;
const MOUTH = 0.1;

interface Recess { x: number; z: number; tx: number; tz: number; nx: number; nz: number; s0: number; s1: number; depth: number }
interface Laid { city: City; list: Recess[]; others: Set<string> }

const known = new WeakMap<Building, Laid | null>();

const asks = (b: Building) => Array.isArray(b.panels) && b.panels.some((p) => p?.doors === true && typeof p.depth === 'number' && p.depth < -ROOM);

function plain(city: City, m: Model): Detail[] {
  const bound = siteOf(city, m);
  if (!bound) return city.detail(m);
  const { site, groundY } = bound;
  bound.site = { id: site.id, keepCorrections: site.keepCorrections };
  try { return city.detail(m); } finally { bound.site = site; bound.groundY = groundY; }
}

function lay(b: Building, geo: Geo): Laid | null {
  if (!asks(b)) return null;
  try {
    const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box);
    const city = new City([b, ...geo.buildingsNear(cx, cz, Math.hypot(rw(box), rd(box)) / 2 + 5).filter((o) => o.id !== b.id)], [], geo);
    const m = city.models.get(b.id);
    if (!m) return null;
    const list: Recess[] = [];
    plain(city, m).forEach((d, i) => {
      const q = m.masses[i];
      if (!q.grounded || isOpen(q)) return;
      for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
        if (!p.entered || p.depth > -ROOM || p.y0 > q.y0 + 0.01 || p.y1 < q.y0 + HEADROOM) continue;
        const { a, tx, tz, nx, nz } = w.e;
        list.push({ x: a[0], z: a[1], tx, tz, nx, nz, s0: p.s0, s1: p.s1, depth: p.depth });
      }
    });
    return list.length ? { city, list, others: new Set([...city.models.keys()].filter((id) => id !== b.id)) } : null;
  } catch { return null; }
}

export function inRecess(geo: Geo, b: Building, [x, z]: XZ) {
  let laid = known.get(b);
  if (laid === undefined) known.set(b, (laid = lay(b, geo)));
  if (!laid) return false;
  const held = laid.list.some((r) => {
    const dx = x - r.x, dz = z - r.z, s = dx * r.tx + dz * r.tz, out = dx * r.nx + dz * r.nz;
    return s >= r.s0 + ROOM && s <= r.s1 - ROOM && out >= r.depth + ROOM && out <= MOUTH;
  });
  return held && !solidAt(laid.city, laid.others, x, geo.height(x, z), z);
}

import type { Building, Polygon, WorldData, XZ } from '../../../core/data.ts';
import { Geo } from '../../../core/geo.ts';
import { City, isOpen, type Detail, type Model } from '../../buildings/model.ts';
import { roofShape, skirtOf } from '../../buildings/roof.ts';
import { siteOf } from '../../buildings/sites/_registry.ts';
import { edgeDist, inPoly, inRect, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';

export interface Body {
  poly: Polygon; box: Rect;
  eave: number; peak: number;
  roof(x: number, z: number): number;
}

const SLIM = /chimney|smokestack|spire|steeple/;

function plain(city: City, m: Model): Detail[] {
  const bound = siteOf(city, m);
  if (!bound) return city.shell(m);
  const { site, groundY } = bound;
  bound.site = { id: site.id, keepCorrections: site.keepCorrections };
  try { return city.detail(m); } finally { bound.site = site; bound.groundY = groundY; }
}

function level(b: Building, y: number) {
  return new Geo({ buildings: [b], roads: [], terrain: { minX: 0, minZ: 0, cell: 1, cols: 2, rows: 2, heights: [y, y, y, y] } } as unknown as WorldData);
}

const known = new WeakMap<Building, Body[]>();

export function shellOf(b: Building, world?: Geo): Body[] {
  let s = known.get(b);
  if (!s) known.set(b, (s = read(b, world)));
  return s;
}

function read(b: Building, world?: Geo): Body[] {
  if (!(b.polygon?.[0]?.length > 2)) return [];
  const base = Number.isFinite(b.baseY) ? b.baseY : 0;
  const geo = world ?? level(b, base), list = [b, ...(world ? wings(b, world) : [])];
  const city = new City(list, [], geo), out: Body[] = [];
  for (const o of list) {
    const m = city.models.get(o.id);
    if (!m || m.arch === 'canopy') { if (o === b) return []; continue; }
    const masses = m.masses.map((q, i) => ({ q, i })).filter(({ q }) => !isOpen(q) && !SLIM.test(q.kind));
    const sloped = masses.some(({ q }) => roofShape(q.roofIn.shape) !== 'flat' || q.roofIn.variant || skirtOf(q.roofIn));
    let D: Detail[] | undefined;
    if (sloped) try { D = plain(city, m); } catch { D = undefined; }
    for (const { q, i } of masses) {
      const eave = q.y1 - base, r = D?.[i]?.roof, poly = q.poly.map((g) => g.map((p): XZ => [p[0], p[1]]));
      if (!r || r.shape === 'flat') {
        const y = Math.max(eave, (r?.flatY ?? q.y1) - base);
        out.push({ poly, box: rectOf(poly[0]), eave: y, peak: y, roof: () => y });
        continue;
      }
      const low = Math.min(q.y1, r.eave ?? q.y1);
      out.push({ poly, box: rectOf(poly[0]), eave, peak: Math.max(eave, r.top - base), roof: (x, z) => { const y = r.heightAt(x, z); return (Number.isFinite(y) ? Math.max(y, low) : q.y1) - base; } });
    }
  }
  return out;
}

export function roofAt(shell: Body[], x: number, z: number) {
  let y = -Infinity;
  for (const m of shell) if (m.peak > y && inRect(m.box, x, z) && inPoly(m.poly, x, z)) y = Math.max(y, m.roof(x, z));
  return y;
}

const complex = (s: string | undefined) => String(s ?? '').toLowerCase().replace(/\b(north|south|east|west|wing|annex|addition|building)\b/g, '').replace(/\s+/g, ' ').trim();
const touches = (a: Polygon, b: Polygon) => a[0].some(([x, z]) => inPoly(b, x, z) || edgeDist(b, x, z) < 3) || b[0].some(([x, z]) => inPoly(a, x, z) || edgeDist(a, x, z) < 3);

export function wings(b: Building, geo: Geo): Building[] {
  const key = complex(b.name);
  if (!key) return [];
  const box = rectOf(b.polygon[0]), [x, z] = rCenter(box);
  return geo.buildingsNear(x, z, Math.hypot(rw(box), rd(box)) / 2 + 5).filter((o) => o.id !== b.id && complex(o.name) === key && o.polygon?.[0]?.length > 2 && touches(b.polygon, o.polygon));
}

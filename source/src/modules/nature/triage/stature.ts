
import type { Building, Polygon, Prop, WorldData } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import type { Layout, Tree } from '../layout.ts';
import { Grid, ringDist } from '../site.ts';
import { SPECIES, speciesIndex } from '../species.ts';
import { buildingSolids, type Solid } from '../volumes.ts';

const STATURE: [RegExp, number][] = [
  [/magnolia acuminata|cucumber|prunus serotina|black cherry|prunus avium/, Infinity],
  [/pyrus|\bpear\b/, 15],
  [/halesia|silverbell|koelreuteria|golden ?rain/, 14],
  [/magnolia (stellata|liliiflora)|star magnolia|soulang/, 10],
  [/magnolia|prunus|cherry|sorbus/, 12],
  [/acer (palmatum|japonicum|griseum|triflorum|tataricum|ginnala|buergerianum)|japanese maple|paperbark|amur maple/, 12],
];
const ORNAMENTAL = 9;

const TALL = 20, SLIM = 0.25, REACH = 7, SLACK = 2.5;
const STAND = 30, BROAD = 0.28;
const STOUT = 0.25;

const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) && n > 0 ? n : 0; };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function statureOf(taxon: string, sp: number) {
  for (const [re, h] of STATURE) if (re.test(taxon)) return h;
  return SPECIES[sp].id === 'redbud' ? ORNAMENTAL : Infinity;
}

interface Measured { x: number; z: number; h: number; r: number; trunk: number }

function measure(t: Tree, p: Prop | undefined): Measured {
  if (!p?.at || p.points) return { x: t.x, z: t.z, h: t.height, r: t.radius, trunk: 0 };
  const g = p.tags ?? {}, h = num(p.height) || num(g.height);
  let r = num(p.radius) || num(g.diameter_crown) / 2 || num(g.crown_diameter) / 2 || num(g.crown_radius);
  let trunk = num(g.circumference) / (2 * Math.PI) || num(g.trunk_radius) || num(g.dbh) / 2;
  if (trunk > 2) trunk /= 100;
  if (r && r < 1.2 && (!h || r < h * 0.1)) { trunk ||= r; r = 0; }
  return { x: p.at[0], z: p.at[1], h: h || t.height, r, trunk };
}

function masses(buildings: Building[]) {
  const grid = new Grid<Solid>(64);
  for (const b of buildings) {
    let top = num(b?.height) || num(b?.levels) * 3.5;
    if (Array.isArray(b?.parts)) for (const q of b.parts) top = Math.max(top, num(q?.height));
    if (top + num(b?.roof?.height) + 4 < TALL - SLACK) continue;
    for (const s of buildingSolids({ ...b, baseY: 0 })) if (s.hi >= TALL - SLACK) grid.add(s, s.b.minX - REACH, s.b.minZ - REACH, s.b.maxX + REACH, s.b.maxZ + REACH);
  }
  return grid;
}

const gap = (poly: Polygon, x: number, z: number) => {
  if (inPolygon(poly, x, z)) return 0;
  let d = REACH;
  for (const ring of poly) d = ringDist(ring, x, z, d);
  return d;
};

function resize(t: Tree, h: number, m: Measured) {
  const s = SPECIES[t.sp], r = h * s.spread;
  t.height = h;
  t.radius = clamp(m.r || r, r * 0.8, r * 1.2);
  t.trunk = clamp(m.trunk ? Math.min(m.trunk, h * s.girth * 1.5) : h * s.girth, 0.08, 1.1);
}

export function rightsize(L: Layout, data: WorldData) {
  let props: Map<string, Prop> | undefined, walls: Grid<Solid> | undefined;
  const of = (t: Tree) => {
    if (t.source !== 'data') return measure(t, undefined);
    props ??= new Map(data.props.map((p) => [p.id, p]));
    return measure(t, props.get(t.id));
  };
  const echoed = (t: Tree, m: Measured) => {
    if (!(m.r > 0 && m.r < m.h * SLIM) || m.trunk >= STOUT) return false;
    walls ??= masses(data.buildings);
    if (!walls.at(m.x, m.z).some((s) => s.hi >= m.h - SLACK && gap(s.poly, m.x, m.z) < REACH)) return false;
    return !L.near(t.x, t.z, STAND).some((o) => {
      if (o === t || o.source === 'inferred' || o.height < t.height * 0.85) return false;
      const n = of(o);
      return n.r >= n.h * BROAD;
    });
  };
  const found: [Tree, number, Measured][] = [];
  for (const t of L.trees) {
    if (t.source === 'inferred' || t.height <= ORNAMENTAL) continue;
    let m: Measured | undefined, h = t.height;
    if (h > TALL) {
      m = of(t);
      if (echoed(t, m)) h = clamp(m.r / Math.max(0.35, SPECIES[t.sp].spread), 9, 14) + (t.seed - 0.5) * 2;
    }
    if (t.taxon) {
      const most = statureOf(t.taxon, t.sp);
      if (h > most) h = most * (0.82 + 0.18 * t.seed);
      else if (most === Infinity && h > 12 && SPECIES[t.sp].id === 'redbud') {
        t.sp = speciesIndex('maple');
        t.radius = Math.max(t.radius, h * SPECIES[t.sp].spread * 0.85);
      }
    }
    if (h < t.height) found.push([t, h, m ?? of(t)]);
  }
  for (const [t, h, m] of found) resize(t, h, m);
}

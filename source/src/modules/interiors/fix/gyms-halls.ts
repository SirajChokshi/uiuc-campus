import type { Building, BuildingPart, Roof, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { clamp, inPoly, overlaps, rd, rectOf, rw } from '../geom.ts';
import { normKind, type Kind } from '../kinds.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';
import { sportOf, type Sport } from '../sport.ts';

const SLAB = 0.3;
const GAIN = 0.8;
const THIN = /porch|canopy|chimney|spire|antenna|cupola|penthouse/;
const OUTSIDE = /outdoor|open[ -]air|courtyard|terrace|patio|rooftop|roof deck/i;
const AIRY = /open (to|above|over)|volume|atrium|(double|two)[ -](height|stor)/i;
const said = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`;
const GALLERY = /track|balcony|gallery|mezzanine|viewing|overlook/i;
const FILLER = new Set<Kind>(['storage', 'mechanical', 'stairs', 'elevator']);

type Want = [lo: number, hi: number, small: number, large: number];
const GYM: Want = [6.5, 9.5, 200, 1800], FIELD: Want = [8, 14, 600, 5000], POOL: Want = [4.5, 8, 200, 1200];

const walkway = (r: PRoom, sport: Sport | undefined) => sport === 'track' && (Math.min(rw(r.inner), rd(r.inner)) < 12 || r.poly.length > 1 || /raised|elevated|suspended|balcony/i.test(r.src.name ?? ''));

function wanted(r: PRoom, sport: Sport | undefined): number {
  if (r.src.unit || r.src.home || OUTSIDE.test(said(r.src)) || r.src.space?.ceilingShape === 'open_air') return 0;
  let w: Want | undefined;
  if (sport === 'pool') w = POOL;
  else if (sport === 'climbing') w = [6, 10, 60, 300];
  else if (sport === 'racquetball' || sport === 'squash') return 6.1;
  else if (r.kind === 'gym' && sport !== 'therapy' && sport !== 'strength') {
    if (walkway(r, sport)) return 0;
    w = r.src.kind === 'indoor_field' || r.src.kind === 'arena_floor' ? FIELD : GYM;
  }
  if (!w || r.area < w[2]) return 0;
  const [lo, hi, a, b] = w;
  return lo + (hi - lo) * clamp((Math.sqrt(r.area) - Math.sqrt(a)) / (Math.sqrt(b) - Math.sqrt(a)), 0, 1);
}

function samples(r: InteriorRoom): XZ[] {
  const box = rectOf(r.polygon[0]), out: XZ[] = [], N = 10;
  for (let u = 0; u < N; u++) for (let v = 0; v < N; v++) {
    const x = box.x0 + ((u + 0.5) / N) * rw(box), z = box.z0 + ((v + 0.5) / N) * rd(box);
    if (inPoly(r.polygon, x, z)) out.push([x, z]);
  }
  return out;
}

const crown = (roof: Roof | undefined) => (roof && roof.shape !== 'flat' && roof.height ? Math.min(roof.height * 0.3, 2) : 0);

function roofAt(b: Building, parts: BuildingPart[], x: number, z: number, y: number) {
  if (!parts.length) return b.height + crown(b.roof);
  let top = -Infinity, rise = 0;
  for (const q of parts.filter((p) => inPoly(p.polygon, x, z)).sort((m, n) => (m.minHeight || 0) - (n.minHeight || 0))) {
    if ((q.minHeight || 0) > (top > -Infinity ? top + 1 : y + 2) || q.height < top) continue;
    top = q.height; rise = crown(q.roof ?? b.roof);
  }
  return top + rise;
}

const kindIn = (L: InteriorLayout, r: InteriorRoom) => normKind(r.kind, L.kind);
const spare = (L: InteriorLayout, b: Building, f: InteriorFloor) =>
  (b.levels ?? 1) <= 1 && f.rooms.every((q) => q.kind === 'void' || FILLER.has(kindIn(L, q)));

export function hallRoom(L: InteriorLayout, b: Building, i: number, r: InteriorRoom): number {
  const f = L.floors[i], y = f.y || 0, box = rectOf(r.polygon[0]), pts = samples(r);
  if (!pts.length || !(b.height > 0)) return 0;
  const parts = (b.parts ?? []).filter((q) => q.polygon?.[0] && q.height > 0 && !THIN.test(q.kind ?? ''));
  const tops = pts.map(([x, z]) => roofAt(b, parts, x, z, y)).filter((t) => t > -Infinity).sort((m, n) => m - n);
  if (tops.length < pts.length / 2) return 0;
  let h = tops[Math.floor(tops.length * 0.3)] - SLAB - y;
  for (const g of L.floors.slice(i + 1)) {
    const under = g.y - y - SLAB;
    if (g.basement || !(g.y > y) || under >= h) continue;
    if (spare(L, b, g)) continue;
    const over = g.rooms.filter((q) => q?.polygon?.[0] && overlaps(rectOf(q.polygon[0]), box));
    const voids = over.filter((q) => q.kind === 'void' && AIRY.test(said(q)) && !OUTSIDE.test(said(q)));
    const hung = (q: InteriorRoom) => { const k = kindIn(L, q); return k === 'stands' || q.kind === 'indoor_track' || GALLERY.test(q.name ?? ''); };
    const shut = over.filter((q) => q.kind !== 'void');
    const share = (list: InteriorRoom[]) => (list.length ? pts.filter(([x, z]) => list.some((q) => inPoly(q.polygon, x, z))).length / pts.length : 0);
    if (share(voids) >= 0.35 && share(shut.filter((q) => !hung(q))) <= 0.35) continue;
    if (share(shut) > 0.12) { h = under; break; }
  }
  return Math.min(h, 16);
}

const along = (d: Door) => (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
const cutOf = (d: Door): Cut | undefined => d.wall.cuts.find((c) => c.kind === d.kind && Math.abs((c.t0 + c.t1) / 2 - along(d)) < 0.05);
const outer = (w: Wall) => w.left < 0 || w.right < 0;

export function glazing(h: number, walk: boolean, tall: boolean): [number, number] {
  if (walk) return [0.9, Math.min(h - 0.35, 3.4)];
  const head = h - (h > 5 ? clamp(h * 0.1, 0.35, 1.4) + 0.35 : 0.4);
  if (tall) return [Math.max(1.2, head - 6), head];
  return [Math.max(Math.min(2.8, head - 1.1), head - clamp(h * 0.4, 1.4, 3.6)), head];
}

export function fitHalls(plan: Plan, L: InteriorLayout, b: Building) {
  const f = plan.floor;
  if (f.basement || f.level < 0 || f.under?.length || /stadium/.test(`${b.kind} ${L.kind ?? ''}`)) return;
  for (const r of plan.rooms) {
    if (r.kind !== 'gym' && r.kind !== 'fitness') continue;
    const sport = sportOf(r.src, r.kind);
    const want = wanted(r, sport);
    if (want >= r.h + GAIN && !(r.look?.height && r.src.space && !r.src.space.derived)) {
      const h = Math.floor(Math.min(want, hallRoom(L, b, plan.index, r.src)) * 20) / 20;
      if (h >= r.h + GAIN) r.h = h;
    }
    if (r.kind !== 'gym' || r.look?.bays || r.look?.tall) continue;
    const walk = walkway(r, sport);
    const tall = !walk && r.h >= 6 && (/arch|pointed|vertical/.test(b.facade?.windowStyle ?? '') || !!r.src.space?.features?.some((q) => q.feature === 'windows_tall'));
    const [y0, y1] = glazing(r.h, walk, tall);
    for (const d of r.windows) {
      const c = cutOf(d);
      if (!c || !outer(d.wall)) continue;
      if (c.y1 - c.y0 >= 1 && (r.h <= plan.height + 0.5 || c.y1 >= y1 - 0.5)) continue;
      c.y0 = y0; c.y1 = y1; d.h = y1 - y0;
    }
  }
}

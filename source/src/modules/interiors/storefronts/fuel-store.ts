import type { Building, Polygon, XZ } from '../../../core/data.ts';
import { inWing, type LeanTo } from '../../world/storefronts/fuel-leanto.ts';
import { storeOf } from '../../world/storefronts/fuel-store.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { Frame2, cleanPoly, edgeDist, inPoly, inRect, overlaps, polyArea, rectOf, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

const SNAP = 0.6, PAST = 1.5;
const LEAST = 4;

const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));

function outside(p: Polygon, cut: Rect): Polygon[] | null {
  if (!overlaps(rectOf(p[0]), cut)) return null;
  const P = new Partition(p, [cut.x0, cut.x1], [cut.z0, cut.z1]);
  let lost = 0;
  const label = P.pieces.map((c) => { if (!inRect(cut, c.cx, c.cz)) return 0; lost += c.area; return -1; });
  if (lost < 0.05) return null;
  return (P.merge(label).get(0) ?? []).map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q);
}

function trimFloor(f: InteriorFloor, w: LeanTo) {
  const F = new Frame2(w.a[0], w.a[1], Math.atan2(-w.tz, w.tx));
  const rooms = f.rooms.map((r) => ({ r, p: F.polyToLocal(r.polygon) }));
  const along = w.ring.map((q) => inWing(w, q)[0]), s0 = Math.min(...along), s1 = Math.max(...along);
  let line = 0, best = 1.5;
  for (const { p } of rooms) p[0].forEach((a, i) => {
    const b = p[0][(i + 1) % p[0].length], len = Math.abs(a[0] - b[0]);
    if (Math.abs(a[1] - b[1]) < 0.05 && a[1] <= 0.02 && a[1] > -SNAP && len > best) { best = len; line = Math.min(0, a[1]); }
  });
  const cut: Rect = { x0: s0 - (w.runsOn[0] ? SNAP : PAST), x1: s1 + (w.runsOn[1] ? SNAP : PAST), z0: line, z1: w.depth + PAST };
  const gone = new Set<string>(), kept: InteriorRoom[] = [], orphans: InteriorRoom[] = [];
  let changed = false;
  for (const { r, p } of rooms) {
    const left = outside(p, cut);
    if (!left) { kept.push(r); continue; }
    changed = true;
    if (!left.length || polyArea(left[0]) < LEAST) { gone.add(r.id); orphans.push(r); continue; }
    r.polygon = F.polyToWorld(left[0]);
    if (r.furniture) r.furniture = r.furniture.filter((t) => t?.at && inPoly(r.polygon, t.at[0], t.at[1]));
    kept.push(r);
  }
  const rim = f.outline && outside(F.polyToLocal(f.outline), cut);
  if (rim?.length) f.outline = F.polyToWorld(rim[0]);
  if (!changed || !kept.length) return;
  for (const r of orphans) {
    if (!r.tenant || kept.some((q) => q.tenant === r.tenant)) continue;
    const to = kept.filter((q) => !q.tenant && q.kind !== 'void').sort((m, n) => polyArea(n.polygon) - polyArea(m.polygon))[0];
    if (to) kept[kept.indexOf(to)] = { ...r, id: to.id, polygon: to.polygon, furniture: undefined };
  }
  f.rooms = kept;
  const byId = new Map(kept.map((r) => [r.id, r]));
  f.openings = (f.openings ?? []).filter((o) => {
    if (o.kind === 'exit') return true;
    if (o.between?.some((id) => gone.has(id))) return false;
    const [s, d] = F.toLocal(o.at[0], o.at[1]);
    if (!inRect(cut, s, d) || d < line + 0.05) return true;
    const pair = o.between?.map((id) => byId.get(id));
    return o.kind !== 'window' && pair?.length === 2 && pair.every((r) => r && off(r.polygon, o.at) < 0.6);
  });
  if (f.links) f.links = f.links.filter((l) => !inRect(cut, ...F.toLocal(l.at[0], l.at[1])));
}

export function underRoof(b: Building, L: InteriorLayout) {
  const st = storeOf(b);
  if (!st) return;
  for (const f of L.floors) {
    f.height = Math.max(2.8, Math.min(f.height, b.height - f.y - 0.3));
    if (f.rooms?.length && !f.basement) for (const w of st.leanTos ?? []) trimFloor(f, w);
  }
}

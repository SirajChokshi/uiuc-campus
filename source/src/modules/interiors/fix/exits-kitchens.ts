
import type { Business } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { edgeDist, polyArea, rectOf, type Rect } from '../geom.ts';
import { normKind, tenantKind, type Kind } from '../kinds.ts';

const FOOD = new Set<Kind | null>(['restaurant', 'cafe', 'bar']);
const LIVING = new Set<Kind>(['living', 'bedroom', 'apartment']);
const TRADE = /commercial|catering|commissary|production|hospital|serving kitchen|back[- ]of[- ]house|dish ?wash|\bdeli\b|bakery|banquet|institutional/;
const FOOD_NAME = /eatery|cuisine|catering|bistro|tavern|brewpub|bbq|taco bell|restaurant|caf[eé]\b/;
const HOMELY = /kitchenette|community|communal|resident|crew|teaching|demonstration|simulation|seating|pantry|break ?room|staff|life.skills|preschool/;
const FEEDS = /hospital|stadium|arena|school/;
const BLOCKS = /mixed_use|retail|office|grocery|convenience/;

const low = (...s: (string | undefined)[]) => s.filter(Boolean).join(' ').toLowerCase();
const listed = (r: InteriorRoom) => (Array.isArray(r.furnishings) ? r.furnishings.map((q) => low(q?.item)) : []);

function feeds(name: string | undefined, t: Business | undefined) {
  if (t) return FOOD.has(tenantKind(t)) || /cuisine|catering/.test(low(t.name, t.subcategory));
  return !!name && (FOOD.has(tenantKind({ category: '', name } as Business)) || FOOD_NAME.test(low(name)));
}

function beside(a: InteriorRoom, A: Rect, b: InteriorRoom, B: Rect) {
  if (A.x0 > B.x1 + 0.5 || B.x0 > A.x1 + 0.5 || A.z0 > B.z1 + 0.5 || B.z0 > A.z1 + 0.5) return false;
  const ring = a.polygon[0];
  return ring.some((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return [0.25, 0.5, 0.75].some((s) => edgeDist(b.polygon, p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s) < 0.5);
  });
}

export function sortKitchens(L: InteriorLayout, tenant: (id: string) => Business | undefined) {
  if (L.provenance?.status === 'fixture') return;
  const host = low(L.kind), now = normKind('kitchen', L.kind), kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
  const firm = (r: InteriorRoom) => (r.tenant ? tenant(r.tenant) : undefined);
  const venue = (r: InteriorRoom) => {
    const raw = low(r.kind), k = kind(r);
    if (FOOD.has(k) || /^(servery|order_counter|concession|dining_hall|food_court)$/.test(raw)) return true;
    return k === 'dining' && !!r.tenant && (!firm(r) || feeds(r.tenant, firm(r)));
  };
  const named = L.name ? tenant(L.name) : undefined, eatery = !!named && feeds(named.name, named);
  for (const f of L.floors) {
    const vague = f.rooms.filter((r) => low(r.kind).trim() === 'kitchen' && !r.home && !r.space && !r.furnishingSet && !Array.isArray(r.furniture));
    if (!vague.length) continue;
    if (now === 'kitchen_pro') {
      for (const r of vague) if (inFlat(f, r, kind)) r.kind = 'home_kitchen';
      continue;
    }
    let boxes: Map<InteriorRoom, Rect> | undefined;
    const near = (r: InteriorRoom) => {
      boxes ??= new Map(f.rooms.filter((q) => q.kind !== 'void' && q.polygon?.[0]?.length > 2).map((q) => [q, rectOf(q.polygon[0])]));
      const A = boxes.get(r);
      return A ? [...boxes].filter(([q, B]) => q !== r && beside(r, A, q, B)).map(([q]) => q) : [];
    };
    const later: InteriorRoom[] = [];
    for (const r of vague) {
      if (r.unit) continue;
      const text = low(r.name, r.use), items = listed(r), area = polyArea(r.polygon);
      if (items.some((i) => /^(register|cash_register|display_case|kitchenette|communal_table)$/.test(i))) continue;
      const owned = feeds(r.tenant, firm(r)) || (!r.tenant && (FOOD_NAME.test(text) || (eatery && f.level === Math.round(Number(named!.level) || 0))));
      if (!owned && HOMELY.test(text)) continue;
      if (owned || TRADE.test(text)) r.kind = 'kitchen_pro';
      else if (r.tenant) continue;
      else if (FEEDS.test(host) && area >= 25) r.kind = 'kitchen_pro';
      else if (area >= 100 && !/house|residential/.test(host)) r.kind = 'kitchen_pro';
      else if (area >= 12 && (BLOCKS.test(host) || /community/.test(host))) later.push(r);
    }
    for (const r of later) {
      const next = near(r);
      const serves = next.some((q) => venue(q) && (BLOCKS.test(host) || /^(servery|dining_hall)$/.test(low(q.kind)) || FOOD.has(kind(q))));
      if (serves && !next.some((q) => LIVING.has(kind(q)))) r.kind = 'kitchen_pro';
    }
  }
}

function inFlat(f: InteriorFloor, r: InteriorRoom, kind: (r: InteriorRoom) => Kind) {
  if (!r.unit || r.tenant || /(^|:)house$/.test(r.unit)) return false;
  return f.rooms.some((q) => q !== r && q.unit === r.unit && LIVING.has(kind(q)));
}

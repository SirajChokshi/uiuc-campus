import type { Building, Business, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { shopKind, SNACKS, type ShopKind } from '../goods.ts';
import type { Shop, Sites } from '../sites.ts';

export interface CounterMark { kind: string; target: string; label?: string; at: XZ; level: number; room?: string; roomKind?: string }

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const title = (s: string) => words(s).replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function guessShop(m: CounterMark, known: readonly Business[], host = ''): { name: string; brand?: string; kind: ShopKind } | null {
  const said = words(`${m.target} ${m.label ?? ''}`), id = words(m.target);
  let kin: Business | undefined, kinKind: ShopKind | null = null;
  for (const b of known) {
    const n = words(b.brand || b.name || '');
    if (n.length < 6 || !n.includes(' ') || !(id === n || id.startsWith(`${n} `))) continue;
    const k = shopKind(b);
    if (k && (!kin || n.length > words(kin.brand || kin.name).length)) { kin = b; kinKind = k; }
  }
  if (kin && kinKind) return { name: kin.brand || kin.name, brand: kin.brand || kin.name, kind: kinKind };
  const own = shopKind({ name: said, category: '' }) ?? (/coffee|espresso|caf[eé]/.test(said) ? 'coffee' : null);
  const room = words(`${m.roomKind ?? ''} ${m.room ?? ''}`);
  const kind = own ?? (/coffee|cafe|espresso/.test(room) ? 'coffee' : /dining|cafeteria|canteen|food court/.test(room) ? 'dining' : /restaurant|eatery/.test(room) ? 'restaurant' : null);
  if (!kind || !SNACKS.has(kind)) return null;
  const name = m.label?.trim() || (own ? title(m.target) : `${host || m.room || 'Campus'} ${kind === 'coffee' ? 'Café' : 'Kitchen'}`);
  return { name, kind };
}

const made = new Map<string, Shop>();

export function withCounters(list: Shop[], ctx: Ctx, sites: Sites, buildingId: string): Shop[] {
  const A = ctx.services.interiors?.authoredSurvey;
  if (!A?.marks?.length) return list;
  const known = sites.data.businesses ?? [], have = new Set(list.map((s) => s.business.id));
  let out = list;
  for (const m of A.marks) {
    if (m.kind !== 'counter' || !m.target || have.has(m.target)) continue;
    have.add(m.target);
    if (known.some((b) => b.id === m.target)) continue;
    let shop = made.get(m.target);
    if (!shop) {
      const r = A.rooms.find((q) => q.room.id === m.roomId && q.level === m.level), b: Building | undefined = sites.geo.buildings.get(buildingId);
      const g = guessShop({ kind: m.kind, target: m.target, label: m.label, at: m.at, level: m.level, room: r?.room.name, roomKind: r?.kind }, known, b?.name);
      if (!g) continue;
      shop = { kind: g.kind, at: m.at, building: b, host: b?.name, business: { id: m.target, name: g.name, brand: g.brand, category: g.kind === 'coffee' ? 'cafe' : g.kind, buildingId, at: m.at, level: m.level, provenance: { status: 'inferred', sources: [] } } };
      made.set(m.target, shop);
    }
    out = [...out, shop];
  }
  return out;
}

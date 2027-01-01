import type { AssetEntry } from '../../core/assets.ts';
import type { Business } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import { vocab } from './catalog.ts';
import type { Look } from './character.ts';
import { exactKind, type Kind } from './kinds.ts';
import { siteOf, type Site } from './match.ts';
import type { PRoom } from './plan.ts';
import type { Need, Role } from './venue.ts';

const list = (v: unknown) => [v].flat().filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim().toLowerCase());
const ids = (v: unknown) => new Set(list(v));

const BACK = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'workshop', 'garage', 'stairs', 'elevator', 'reserved', 'restroom', 'bathroom']);

export interface TenantSurface {
  id: string;
  role: Role;
  of: Set<string>;
  rooms: Set<string>;
  buildings: Set<string>;
  businesses: Set<string>;
  tint: boolean;
  rank: number;
}

interface Authored { look?: Look; surfaces?: Partial<Record<Role, { asset?: string; color?: number }>> }
const authored = (r: PRoom) => (r.src as { space?: Authored }).space;


export class TenantSurfaces {
  private byBusiness = new Map<string, TenantSurface[]>();
  private tenants: Map<string, Business[]> | undefined;

  constructor(entries: Iterable<AssetEntry>) {
    for (const e of entries) {
      const x = e?.extra;
      if (e?.category !== 'materials' || !x?.businesses) continue;
      const businesses = ids(x.businesses), tags = e.tags ?? [];
      const said = [x.placement, e.subcategory, ...tags];
      const role = (['floor', 'wall', 'ceiling'] as const).find((r) => said.includes(r)) ?? (['floor', 'wall', 'ceiling'] as const).find((r) => e.id.split('_').includes(r));
      if (!businesses.size || !role) continue;
      const s: TenantSurface = {
        id: e.id, role, businesses, buildings: ids(x.buildings), of: ids(x.variant_of), rooms: new Set(list(x.rooms).map(vocab)),
        tint: x.tintable === true, rank: Number.isFinite(x.variant) ? (x.variant as number) : 1000,
      };
      for (const b of businesses) this.byBusiness.set(b, [...(this.byBusiness.get(b) ?? []), s]);
    }
  }

  get size() { return this.byBusiness.size; }

  private tenantsIn(ctx: Ctx, id: string): Business[] {
    if (!this.tenants) {
      this.tenants = new Map();
      for (const t of ctx.data?.businesses ?? []) {
        const at = t.buildingId || (t.at ? ctx.geo?.buildingAt(t.at[0], t.at[1])?.id : undefined);
        if (at) (this.tenants.get(at) ?? this.tenants.set(at, []).get(at)!).push(t);
      }
    }
    return this.tenants.get(id) ?? [];
  }

  sites(ctx: Ctx, building: string, rooms: readonly PRoom[], tenant: (id: string) => Business | undefined): Site[] {
    const here = this.tenantsIn(ctx, building);
    return rooms.map((r) => siteOf(building, r.src, r.kind, here, (r.src.tenant && tenant(r.src.tenant)) || undefined));
  }

  pick(site: Site | undefined, r: PRoom, n: Need): TenantSurface | undefined {
    if (!site?.tenants.length) return undefined;
    const building = site.building.toLowerCase();
    const mine = new Set(site.tenants.flatMap((t) => this.byBusiness.get(t.trim().toLowerCase()) ?? []));
    const fits = [...mine].filter((s) => s.role === n.role && (!s.buildings.size || s.buildings.has(building))).sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
    if (!fits.length) return undefined;

    const asked = (r.look?.[n.role] ?? '').toLowerCase(), named = fits.find((s) => s.id.toLowerCase() === (asked || n.given)) ?? fits.find((s) => s.id.toLowerCase() === n.given);
    if (named) return named;

    const space = authored(r);
    const colour = space?.surfaces?.[n.role]?.color ?? (n.role === 'floor' ? space?.look?.fc : n.role === 'wall' ? space?.look?.wc : space?.look?.cc);
    if (space?.surfaces?.[n.role]?.asset || space?.look?.[n.role] || (n.role === 'floor' && space?.look?.weave) || /glass/.test(n.given)) return undefined;

    const text = n.given || n.usual, kinds = site.rooms.map(vocab), self = (site.own ?? []).map(vocab);
    const inRoom = (q: string) => kinds.includes(q) || self.includes(q) || exactKind(q, n.kind) === n.kind;
    const score = (s: TenantSurface) => (s.rooms.size ? 4 : 0) + (s.of.size ? 2 : 0) + (s.buildings.size ? 1 : 0);
    let best: TenantSurface | undefined;
    for (const s of fits) {
      if (colour !== undefined && !s.tint) continue;
      if (s.rooms.size ? ![...s.rooms].some(inRoom) : BACK.has(n.kind) || r.look?.classic) continue;
      if (s.of.size && !s.of.has(text) && !s.of.has(asked)) continue;
      if (!best || score(s) > score(best)) best = s;
    }
    return best;
  }
}

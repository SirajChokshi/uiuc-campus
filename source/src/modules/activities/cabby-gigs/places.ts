import type { XZ } from '../../../core/data.ts';
import type { GigCategory } from '../cabby-core/api.ts';
import { FOOD, SNACKS } from '../goods.ts';
import { dist } from '../graph.ts';
import type { Shop, Site, Sites } from '../sites.ts';

export interface Spot { name: string; at: XZ; d: number }

const ODD = /unnamed|^building \d|^near |parking|garage|utilit|substation|shed\b|cemeter|memorial garden|church|chapel|ministr|hospital|clinic|nursery|daycare|elementary|middle school|high school/i;
const HOMES = /dorm|residen|apartment|fraternity|sorority|greek|house/;
const ANY = /./;
const GOODS = new Set<string>([...SNACKS, 'pharmacy', 'books', 'apparel', 'sports', 'electronics', 'general']);
const STAND_IN = new Set(['dining', 'coffee', 'tea', 'dessert']);

export const brief = (name: string) => name.replace(/^(?:[A-Z][\w.]* ){1,2}(?=\w+ Quadrangle$)/, '').replace(/ Quadrangle$/, ' Quad').replace(/ Center for the Performing Arts$/, ' Center');

export const usable = (name: string | undefined): name is string => !!name && name.length > 2 && !/^(unnamed building|campus|near the start)$/i.test(name);

const safe = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };

export class Places {
  private sites: Sites | undefined;
  private memo = new Map<string, string | null>();
  private shops: readonly Shop[];

  constructor(sites: Sites | undefined) { this.sites = sites; this.shops = sites?.shops ?? []; }

  private once(what: string, p: XZ, f: () => string | undefined) {
    const key = `${what}:${Math.round(p[0] / 10)},${Math.round(p[1] / 10)}`;
    let v = this.memo.get(key);
    if (v === undefined) {
      if (this.memo.size > 400) this.memo.clear();
      this.memo.set(key, (v = safe(f, undefined) ?? null));
    }
    return v ?? undefined;
  }

  shop(p: XZ, max: number, ok: (s: Shop) => boolean = () => true): Spot | undefined {
    let best: Shop | undefined, d = max;
    for (const s of this.shops) {
      if (Math.abs(s.at[0] - p[0]) > d || Math.abs(s.at[1] - p[1]) > d || !ok(s) || !usable(s.business?.name)) continue;
      const e = dist(s.at, p);
      if (e <= d) { d = e; best = s; }
    }
    return best && { name: best.business.name, at: best.at, d };
  }

  kitchen(p: XZ): Spot | undefined {
    const food = this.shop(p, Infinity, (s) => FOOD.has(s.kind));
    if (food && food.d <= 280) return food;
    const near = this.shop(p, Math.min(280, (food?.d ?? Infinity) * 0.6), (s) => STAND_IN.has(s.kind) && !ODD.test(`${s.business.name} ${s.building?.name ?? ''}`));
    return near ?? food ?? this.shop(p, Infinity, (s) => SNACKS.has(s.kind));
  }

  private building(p: XZ, max: number, kinds: RegExp): Spot | undefined {
    const found = safe(() => this.sites?.buildingsAround?.(p, 0, max, kinds, 8, (b) => !!b.name && !ODD.test(b.name)) ?? [], [] as Site[]);
    let best: Spot | undefined;
    for (const s of found) {
      const d = Math.min(dist(s.at, p), Math.max(0, dist(s.center ?? s.at, p) - (s.size ?? 0)));
      if (usable(s.name) && (!best || d < best.d)) best = { name: s.name, at: s.at, d };
    }
    return best;
  }

  private landmark(p: XZ, max: number): Spot | undefined {
    let best: Spot | undefined;
    for (const l of safe(() => this.sites?.landmarks ?? [], [] as Site[])) {
      const d = Math.min(dist(l.at, p), Math.max(0, dist(l.center ?? l.at, p) - Math.min(l.size ?? 0, 80)));
      if (d <= max && usable(l.name) && (!best || d < best.d)) best = { name: l.name, at: l.at, d };
    }
    return best;
  }

  buildingName(id: string | undefined) {
    return id ? safe(() => this.sites?.geo?.buildings.get(id)?.name || undefined, undefined) : undefined;
  }

  named(p: XZ, text: string): string | undefined {
    if (!text) return undefined;
    return this.once(`n${text.length}:${text.slice(0, 40)}`, p, () => {
      const lower = text.toLowerCase();
      let best = '';
      const see = (n: string | undefined) => { if (n && n.length > 5 && n.length > best.length && usable(n) && lower.includes(n.toLowerCase())) best = n; };
      for (const l of this.sites?.landmarks ?? []) if (dist(l.at, p) < 250) see(l.name);
      for (const s of this.shops) if (dist(s.at, p) < 150) see(s.business?.name);
      for (const b of this.sites?.geo?.buildingsNear?.(p[0], p[1], 150) ?? []) see(b.name);
      return best || undefined;
    });
  }

  where(p: XZ): string {
    return this.once('w', p, () => {
      const mark = this.landmark(p, 70), shop = this.shop(p, 25);
      if (mark && mark.d < 40) return mark.name;
      if (shop) return shop.name;
      const b = this.building(p, 90, ANY);
      if (mark && (!b || mark.d < b.d + 25)) return mark.name;
      return b?.name ?? this.landmark(p, 200)?.name ?? this.sites?.streetAt?.(p) ?? this.building(p, 250, ANY)?.name;
    }) ?? 'Around campus';
  }

  hirer(p: XZ, c: GigCategory): string | undefined {
    return this.once(`h${c}`, p, () => {
      switch (c) {
        case 'delivery': return this.shop(p, 150, (s) => GOODS.has(s.kind))?.name;
        case 'moving': { const b = this.building(p, 200, HOMES); return b ? `Residents of ${b.name}` : undefined; }
        case 'errand': case 'other': case 'service': {
          const s = this.shop(p, 50, (q) => q.kind !== 'clinic'), b = this.building(p, 120, ANY);
          return s?.name ?? (b ? (c === 'service' ? `${b.name} staff` : `Someone at ${b.name}`) : undefined);
        }
        case 'driving': return undefined;
        default: { const never: never = c; return never; }
      }
    });
  }
}

export const FALLBACK_CLIENT: Record<GigCategory, string> = {
  delivery: 'Campus Courier Desk', moving: 'Student Movers', errand: 'A classmate', driving: 'Campus Motor Pool', service: 'Campus Services', other: 'Campus Job Board',
};

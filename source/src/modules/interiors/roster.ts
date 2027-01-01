
import type { AssetEntry } from '../../core/assets.ts';
import type { Entrance, XZ } from '../../core/data.ts';
import { edgeDist, inPoly } from './geom.ts';
import { isInner, namesLinks, tie } from './hero-inner.ts';
import { admits, fittingOf, sameDoor } from './hero-site.ts';
import { gap, roomIn, type HeroHop, type HeroLevel, type HeroSpec, type InnerWay } from './hero-spec.ts';
import { stepsOf } from './hero-stacked.ts';

interface Hosted { spec: HeroSpec; broken: boolean; here: unknown; release(): void }
type Ask = { level?: number; at?: XZ };

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const tenant = (h: Hosted) => !!fittingOf(h.spec)?.only;
const asks = (e: AssetEntry) => (e?.extra?.interior as { doors?: unknown } | undefined)?.doors === 'own';
export function tenantsFirst<E extends AssetEntry>(list: E[]): E[] {
  const inner = list.filter(isInner);
  if (inner.length) return [...tenantsFirst(list.filter((e) => !isInner(e))), ...inner.filter(namesLinks), ...inner.filter((e) => !namesLinks(e))];
  return list.some(asks) ? [...list.filter(asks), ...list.filter((e) => !asks(e))] : list;
}

function holding(spec: HeroSpec, l: HeroLevel, at: XZ) {
  const r = roomIn(l, ...at);
  if (r) return r.area;
  if (l.floor.outline && inPoly(l.floor.outline, ...at)) return 1e6;
  const near = [...spec.hops.map((k) => k.at), ...[...spec.stairs, ...stepsOf(spec)].flatMap((s) => [s.at, s.to]), ...spec.exits.map((x) => x.inside), spec.spawn];
  return l.rooms.some((q) => edgeDist(q.room.polygon, ...at) < 1) || near.some((p) => p.level === l.level && gap(p.at, at) < 2) ? 1e7 : Infinity;
}

export class Roster<H extends Hosted> extends Map<string, H> {
  private groups = new Map<string, H[]>();
  private named = new Map<string, H>();
  private inner = new Set<H>();
  private ways = new Map<HeroHop, { h: H; w: InnerWay }>();

  override get(id: string): H | undefined {
    const g = this.groups.get(id);
    if (!g) return this.named.get(id);
    return g.length > 1 ? g.find((h) => h.here) ?? g.find((h) => !h.broken) ?? g[0] : g[0];
  }
  override has(id: string) { return super.has(id) || this.named.has(id); }
  override set(id: string, h: H) {
    if (h.spec.behind) return this.tuck(id, h);
    const g = this.groups.get(id) ?? [];
    if (!g.includes(h)) g.push(h);
    g.sort((a, b) => +tenant(a) - +tenant(b));
    this.groups.set(id, g); this.named.set(h.spec.id, h);
    return super.set(id, g[0]);
  }
  override delete(id: string) {
    for (const h of this.groups.get(id) ?? []) if (h.spec.b.id === id) this.named.delete(h.spec.id);
    for (const h of this.inner) if (h.spec.b.id === id || !this.named.has(h.spec.behind!.host!.id)) this.untuck(h);
    this.groups.delete(id);
    return super.delete(id);
  }
  override clear() { this.groups.clear(); this.named.clear(); this.inner.clear(); this.ways.clear(); super.clear(); }
  override values() { return this.named.values(); }
  override entries(): MapIterator<[string, H]> { return [...this.groups].flatMap(([id, g]) => g.map((h): [string, H] => [id, h])).concat([...this.inner].map((h): [string, H] => [h.spec.b.id, h])).values(); }
  override [Symbol.iterator]() { return this.entries(); }
  override forEach(fn: (h: H, id: string, m: Map<string, H>) => void, self?: unknown) { for (const [id, h] of this) fn.call(self, h, id, this); }

  of(id: string): readonly H[] { return this.groups.get(id) ?? []; }
  empty(id: string) { for (const h of this.of(id)) h.release(); for (const h of this.inner) if (h.spec.b.id === id) h.release(); this.delete(id); }
  full(id: string, e: AssetEntry) { return this.named.has(e.id) || (!asks(e) && !isInner(e) && this.of(id).some((h) => !tenant(h))); }
  unclaimed(id: string, doors: Entrance[]) {
    const gone = this.of(id).flatMap((h) => fittingOf(h.spec)?.taken ?? []);
    return gone.length ? doors.filter((d) => !gone.some((q) => sameDoor(q, d))) : doors;
  }

  home(id: string) { return super.has(id) ? id : this.named.get(id)?.spec.b.id ?? id; }

  private tuck(id: string, h: H) {
    if (!tie(h.spec, this.of(id), (k) => this.ways.has(k))) return this;
    this.inner.add(h); this.named.set(h.spec.id, h);
    for (const w of h.spec.behind!.ways) this.ways.set(w.hop, { h, w });
    return this;
  }
  private untuck(h: H) {
    this.inner.delete(h); this.named.delete(h.spec.id);
    for (const w of h.spec.behind!.ways) this.ways.delete(w.hop);
  }
  inward(k: HeroHop) { const q = this.ways.get(k); return q && !q.h.broken ? q : null; }
  before(h: H): H | undefined { const s = h.spec.behind?.host; return s && this.named.get(s.id); }
  saved(id: string, asset: string) { return this.of(id).find((q) => q.spec.id === asset) ?? [...this.inner].find((q) => q.spec.id === asset && q.spec.b.id === id); }

  private chief(id: string) { const h = this.of(id)[0]; return h && !tenant(h) && !h.broken ? h : null; }
  private only(id: string) { const h = this.of(id)[0]; return h && !h.broken ? h : null; }
  private behind(id: string, d: Entrance) { return this.of(id).find((h) => !h.broken && tenant(h) && admits(h.spec, {}, d)) ?? this.chief(id); }

  at(id: string, d: Entrance): H | null { return this.of(id).length > 1 ? this.behind(id, d) : this.only(id); }
  host(id: string, k?: HeroHop): H | null {
    const g = this.of(id), h = g.length > 1 && k ? g.find((q) => q.spec.hops.includes(k)) : undefined;
    if (h) return h.broken ? null : h;
    return g.length > 1 ? this.chief(id) : this.only(id);
  }

  pick(id: string, o: Ask, door: Entrance | undefined, near: (spec: HeroSpec) => Entrance | undefined): H | null {
    const g = this.of(id);
    if (!g.length) { const h = this.named.get(id); return h && !h.broken && !this.before(h)?.broken ? h : null; }
    if (g.length === 1 && !tenant(g[0])) return this.only(id);
    const tenants = g.filter((h) => tenant(h) && !h.broken), chief = this.chief(id);
    const lv = fin(o.level) ? o.level : undefined, at = o.at && fin(o.at[0] + o.at[1]) ? o.at : undefined;
    if (at) {
      let best: H | null = null, size = Infinity;
      for (const h of tenants) for (const l of h.spec.levels) {
        const s = lv === undefined || l.level === lv ? holding(h.spec, l, at) : Infinity;
        if (s < size) { best = h; size = s; }
      }
      return best ?? chief;
    }
    if (lv !== undefined) return chief ?? tenants.find((h) => h.spec.levels.some((l) => l.level === lv)) ?? null;
    const d = door ?? near(g[0].spec);
    return d ? this.behind(id, d) : chief ?? tenants[0] ?? null;
  }
}

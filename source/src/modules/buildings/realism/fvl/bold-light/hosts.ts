
import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../../../core/assets.ts';
import type { Business, Prop, XZ } from '../../../../../core/data.ts';
import { inPolygon } from '../../../../../core/geo.ts';
import type { Clipped, InsetCut } from '../../../../../core/insets.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { City, Model } from '../../../model.ts';
import { distToRing, edgesOf, obb, type OBB } from '../../../poly.ts';
import type { Packed } from '../../../scene.ts';
import { STRIDE } from '../../weathering-fit.ts';
import { WORD, hasHost, withHost } from './flag-bits.ts';
import { ALL, WHOLE, frontSides, frontTop, heldTo, insetSides, insetTop, partsOf, type Laid, type Region, type Seat, type Touch } from './reach.ts';
import { PAIRS, pairOf, runsOn, type Pair } from './reach-matched.ts';
import { BEHIND, MARGIN, fillTable, regionAt } from './reach-table.ts';

export const HOST = WORD.host;
const FLAGS = 6;

const FRONTS = new Set([
  'storefront', 'shopfront', 'full_storefront', 'whole_storefront', 'front',
  'entrance', 'entry', 'portico', 'portal', 'entrance_surround',
  'blank_bay', 'wall_panel', 'blank_wall', 'infill',
]);
const REACH = 3;

interface Placement extends Seat { business_id?: unknown; building_id?: unknown; prop_id?: unknown; at?: unknown }
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const point = (v: unknown): XZ | undefined => (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) ? [v[0], v[1]] : undefined);

function placementsOf(e: AssetEntry): Placement[] {
  const list = e?.extra?.placements;
  if (!Array.isArray(list) || !list.length || !e.path) return [];
  const spec = e.extra!.storefront as { type?: unknown } | undefined;
  const type = spec && typeof spec === 'object' ? spec.type ?? (e.category === 'storefronts' ? e.subcategory : undefined) : e.category === 'storefronts' ? e.subcategory : undefined;
  if (!FRONTS.has(String(type ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_'))) return [];
  return list.filter((p): p is Placement => !!p && typeof p === 'object');
}

export interface HostSource {
  city: Pick<City, 'models' | 'near'> & Partial<Pick<City, 'shell' | 'groundY'>>;
  insets: readonly (Pick<InsetCut, 'building'> & Partial<Pick<InsetCut, 'id' | 'box' | 'has' | 'volumes'>>)[];
  entries?: Iterable<AssetEntry>;
  businesses?: readonly Pick<Business, 'id' | 'buildingId' | 'at'>[];
  props?: readonly (Pick<Prop, 'id' | 'at'> & Partial<Pick<Prop, 'yaw'>>)[];
  frontOf?: (business: string) => string | undefined;
  laidOf?: (business: string) => Laid | undefined;
  hidden?: (asset: string) => boolean;
  entryOf?: (asset: string) => AssetEntry | undefined;
  pairs?: readonly Pair[];
}

function wallAt(city: HostSource['city'], [x, z]: XZ): Model | undefined {
  let best: Model | undefined, d = REACH;
  for (const m of city.near(x, z, REACH)) {
    const g = inPolygon(m.poly, x, z) ? 0 : distToRing(m.poly[0], x, z);
    if (g < d) { d = g; best = m; }
  }
  return best;
}

export const findHosts = (s: HostSource): Set<string> => new Set(hostTouches(s).keys());

export function hostTouches(s: HostSource): Map<string, Touch & { box: OBB }> {
  const out = new Map<string, Touch & { box: OBB }>();
  const pairs = s.pairs ?? PAIRS;
  const paired = (m: Model, e: AssetEntry | undefined) => {
    if (!e || !pairs.some((p) => p.model === e.id)) return undefined;
    if (!m.detail) s.city.shell?.(m);
    return m.site && !m.site.failed ? pairOf(m.site.key, e, pairs) : undefined;
  };
  const add = (id: string | undefined, e: AssetEntry | undefined, top: (m: Model) => number, sides: (m: Model, o: OBB) => number) => {
    const m = id ? s.city.models.get(id) : undefined;
    if (!m) return false;
    let t = out.get(id!);
    if (!t) out.set(id!, (t = { top: -Infinity, sides: 0, box: obb(m.poly[0]) }));
    const pair = paired(m, e);
    if (t.plain && !pair) return true;
    if (pair && !t.plain) Object.assign(t, { plain: true, top: -Infinity, sides: 0 });
    const y = pair ? (pair.beside ? top(m) : WHOLE) : top(m);
    t.top = Math.max(t.top, y);
    if (t.top < WHOLE) t.sides |= sides(m, t.box);
    return true;
  };
  const whole = (m: Model, e: AssetEntry | undefined, id: string | undefined) => !!id && !paired(m, e) && runsOn(id, e?.extra?.storefront);
  for (const c of s.insets) {
    const e = c.id ? s.entryOf?.(c.id) : undefined;
    add(c.building, e, (m) => (whole(m, e, c.id) ? WHOLE : insetTop(c)), (m, o) => insetSides(o, m.poly[0], c));
  }
  let shops: Map<string, Pick<Business, 'id' | 'buildingId' | 'at'>> | undefined;
  for (const e of s.entries ?? []) {
    const list = placementsOf(e);
    if (!list.length || s.hidden?.(e.id)) continue;
    shops ??= new Map((s.businesses ?? []).map((b) => [b.id, b]));
    for (const p of list) {
      const id = text(p.business_id), shop = id ? shops.get(id) : undefined, laid = id ? s.laidOf?.(id) : undefined;
      const prop = text(p.prop_id), q = prop ? s.props?.find((r) => r?.id === prop) : undefined, pinned = point(p.at) ?? point(q?.at);
      const at = pinned ?? point(shop?.at), laidAt = point(laid?.center), stand = pinned ?? laidAt ?? at;
      const top = (m: Model) => whole(m, e, e.id) ? WHOLE : frontTop(e, p, stand && s.city.groundY ? s.city.groundY(stand[0], stand[1]) : m.base, laid);
      const sides = (m: Model, o: OBB) => {
        let k = 0;
        for (const c of laid?.cover ?? []) if (c.modelled && c.center) k |= frontSides(o, m.poly[0], c.center, c.yaw);
        const yaw = p.yaw ?? q?.yaw;
        if (k && !(pinned && typeof yaw === 'number')) return k;
        if (pinned) return k | frontSides(o, m.poly[0], pinned, yaw ?? laid?.yaw);
        return frontSides(o, m.poly[0], stand, laid?.yaw ?? yaw);
      };
      const on = add(id && s.frontOf?.(id), e, top, sides), named = add(shop?.buildingId, e, top, sides), said = add(text(p.building_id), e, top, sides);
      if (!on && !named && !said && at) add(wallAt(s.city, at)?.id, e, top, sides);
    }
  }
  return out;
}

export function limitHosts(city: HostSource['city'], touches: ReturnType<typeof hostTouches>): Map<string, Region> {
  const held = new Map<string, Region>();
  for (const [id, t] of touches) {
    const m = city.models.get(id)!;
    if (t.top < WHOLE && !m.detail) city.shell?.(m);
    const top = heldTo(m, t.top);
    held.set(id, { ...t.box, top, sides: top < WHOLE ? t.sides : ALL, ...(t.plain && { plain: true }) });
  }
  const list = [...held.values()], whole = (r: Region) => { r.top = WHOLE; r.sides = ALL; };
  if (!list.some((r) => r.top < WHOLE || r.plain)) { fillTable([]); return held; }
  const near = (r: Region, t: Region) => r !== t && Math.hypot(r.cx - t.cx, r.cz - t.cz) < Math.hypot(r.hl, r.hw) + Math.hypot(t.hl, t.hw) + MARGIN;
  const parts = new Map([...held].map(([id, r]) => [id, list.some((t) => near(r, t)) ? partsOf(r, city.models.get(id)!.poly) : [r]]));
  const lay = () => fillTable([...held].flatMap(([id, r]) => parts.get(id)!.map((t) => Object.assign(t, { top: r.top, sides: r.sides }))));
  if (!lay()) { for (const r of list) { whole(r); delete r.plain; } return held; }
  const owner = new Map([...parts].flatMap(([id, l]) => l.map((t) => [t, held.get(id)!] as const)));
  let moved = false;
  for (const [id, r] of held) {
    if (r.top < WHOLE || !list.some((t) => (t.top < WHOLE || !!t.plain !== !!r.plain) && near(r, t))) continue;
    for (const e of edgesOf(city.models.get(id)!.poly[0])) for (let t = 0.5; t < e.len; t += 1) {
      const hit = regionAt(e.a[0] + e.tx * t - e.nx * BEHIND, e.a[1] + e.tz * t - e.nz * BEHIND), o = hit && owner.get(hit);
      if (o && o.top < WHOLE) { whole(o); moved = true; }
      if (o && !!o.plain !== !!r.plain) { delete o.plain; delete r.plain; moved = true; }
    }
  }
  if (moved) lay();
  return held;
}

let hosts: ReadonlySet<string> | undefined, pending: (() => ReadonlySet<string>) | undefined;

export function setHosts(h: ReadonlySet<string> | (() => ReadonlySet<string>) | undefined) {
  fillTable([]);
  if (typeof h === 'function') { hosts = undefined; pending = h; } else { hosts = h; pending = undefined; }
}

function current(): ReadonlySet<string> | undefined {
  if (pending) { const ask = pending; pending = undefined; hosts = ask(); }
  return hosts?.size ? hosts : undefined;
}

export function holdShade(ctx: Ctx, city: HostSource['city'], insets: HostSource['insets'], on: boolean) {
  setHosts(on ? () => {
    const { signage, heroes } = ctx.services as Partial<Ctx['services']>;
    const fronts = !ctx.config.params?.get('skip')?.split(',').includes('signage');
    const touches = hostTouches({
      city, insets, entries: fronts ? ctx.assets?.entries?.values() : undefined, businesses: ctx.data.businesses, props: ctx.data.props,
      frontOf: (id) => signage?.get?.(id)?.buildingId, laidOf: (id) => signage?.get?.(id), hidden: (id) => !!heroes?.clearance?.hides(id),
      entryOf: (id) => ctx.assets?.entries?.get(id),
    });
    limitHosts(city, touches);
    return new Set(touches.keys());
  } : undefined);
}

export function markHost(id: string, wear: Int16Array | undefined) {
  if (!wear || !current()?.has(id)) return;
  for (let i = FLAGS; i < wear.length; i += STRIDE) wear[i] = withHost(wear[i]);
}

export function holdsHost(spans: Packed['spans']) {
  const set = current();
  return !!set && spans.some(([id, a, b]) => b > a && set.has(id));
}

export function markHosts(g: THREE.BufferGeometry, idx: ArrayLike<number>, spans: Packed['spans'], cut?: Clipped) {
  const set = current();
  if (!set) return;
  const wear = (g.attributes.aWear as THREE.InterleavedBufferAttribute | undefined)?.data.array as Int16Array | undefined;
  if (!wear?.length) return;
  let any = false;
  for (const [id, a, b] of spans) {
    if (!set.has(id)) continue;
    any = true;
    for (let i = a; i < b; i++) { const q = idx[i] * STRIDE + FLAGS; wear[q] = withHost(wear[q]); }
  }
  if (any && cut) for (let i = 0; i * 5 < cut.adds.length; i++) if (hasHost(wear[cut.adds[i * 5] * STRIDE + FLAGS])) { const q = (cut.base + i) * STRIDE + FLAGS; wear[q] = withHost(wear[q]); }
}

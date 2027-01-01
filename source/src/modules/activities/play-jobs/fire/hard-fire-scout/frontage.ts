import type { Building, Business, XZ } from '../../../../../core/data.ts';
import { boundsOf, yawForward } from '../../../../../core/geo.ts';
import type { Sites } from '../../../sites.ts';
import type { Ask, Facade, Place } from '../api.ts';
import { liveOf, safely } from '../scout/ground.ts';

export interface Front { id: string; at: XZ; out?: XZ; w: number;   glass: boolean }

export interface Holding { id: string; whole: boolean; fronts: Front[] }

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const INSIDE = /interior|upper|basement|mobile|kiosk/;
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const COMPASS: Record<string, XZ> = { N: [0, -1], NE: [0.707, -0.707], E: [1, 0], SE: [0.707, 0.707], S: [0, 1], SW: [-0.707, 0.707], W: [-1, 0], NW: [-0.707, -0.707] };

interface Index { byId: Map<string, Business>; byHost: Map<string, Business[]> }
const indexes = new WeakMap<Sites, Index>();
function index(sites: Sites): Index {
  let ix = indexes.get(sites);
  if (ix) return ix;
  indexes.set(sites, (ix = { byId: new Map(), byHost: new Map() }));
  for (const s of sites.data.businesses ?? []) {
    if (!s?.name || !s.at) continue;
    ix.byId.set(s.id, s);
    if (!s.buildingId) continue;
    const l = ix.byHost.get(s.buildingId);
    if (l) l.push(s); else ix.byHost.set(s.buildingId, [s]);
  }
  return ix;
}

const trades = (s: Business) => s.category !== 'apartments' && !INSIDE.test(s.storefront ?? '');
const mapped = (s: Business): Front => ({ id: s.id, at: s.at, out: Number.isFinite(s.yaw) ? yawForward(s.yaw!) : undefined, w: s.frontageWidth ?? 8, glass: true });

export function signsOn(sites: Sites, b: Building): Front[] {
  const live = liveOf(sites)?.signage, out: Front[] = [];
  if (live?.forBuilding) {
    const bb = boundsOf(b.polygon[0]), cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
    const own = safely(() => live.forBuilding(b.id), []);
    const near = live.near ? safely(() => live.near(cx, cz, Math.hypot(bb.maxX - cx, bb.maxZ - cz) + 6), []) : [];
    for (const s of new Set([...own, ...near])) {
      if (!s?.center || s.mode === 'kiosk' || !s.business) continue;
      const home = s.business.category === 'apartments';
      if (s.mode !== 'wall') out.push({ id: s.business.id, at: s.center, out: yawForward(s.yaw), w: s.width || 4, glass: true });
      else if (!home && !INSIDE.test(s.business.storefront ?? '')) out.push({ id: s.business.id, at: s.center, out: yawForward(s.yaw), w: Math.min(s.width || 4, 12), glass: false });
      if (home) continue;
      for (const c of safely(() => s.cover, undefined) ?? []) if (c?.center && c.top !== c.bottom && (c.text || c.width > 2)) out.push({ id: s.business.id, at: c.center, out: yawForward(c.yaw), w: Math.max(c.width || 0, 1.5), glass: false });
    }
  } else for (const s of index(sites).byHost.get(b.id) ?? []) if (trades(s)) out.push(mapped(s));
  if (/commercial|retail|restaurant|mixed/.test(b.kind ?? '') || out.length) for (const s of b.signs ?? []) {
    if (!s?.at || (s.mountHeight ?? 0) > 8 || /pole|monument/.test(s.style ?? '')) continue;
    const o = s.yaw !== undefined ? yawForward(s.yaw) : s.side ? COMPASS[s.side] : undefined;
    if (o) out.push({ id: '', at: s.at, out: o, w: Math.max(s.width ?? 3, 1.5), glass: false });
  }
  return out;
}

export function signed(signs: readonly Front[], w: { a: XZ; along: XZ; out: XZ }, s: number, half: number): boolean {
  for (const q of signs) {
    if (q.out && dot(q.out, w.out) < 0.6) continue;
    const d: XZ = [q.at[0] - w.a[0], q.at[1] - w.a[1]];
    if (Math.abs(dot(d, w.out)) < (q.out ? 4.5 : 12) && Math.abs(dot(d, w.along) - s) < half + q.w / 2 + 1) return true;
  }
  return false;
}

export function holdingOf(sites: Sites, b: Building, id: string): Holding | undefined {
  if (sites.data.manifest.fixture) return undefined;
  const live = liveOf(sites)?.signage, ix = index(sites);
  const fr = live?.get ? safely(() => live.get(id), undefined) : undefined;
  const biz = fr?.business ?? ix.byId.get(id);
  if (!biz) return undefined;
  if (INSIDE.test(biz.storefront ?? '') || biz.category === 'campus_dining') return { id, whole: true, fronts: [] };
  const fronts: Front[] = [];
  let shared: boolean;
  if (live?.get) {
    shared = safely(() => live.forBuilding(b.id), []).some((o) => o.business.id !== id && o.mode !== 'kiosk' && trades(o.business));
    if (fr?.center && (fr.mode === 'full' || fr.mode === 'office') && !fr.listed) {
      fronts.push({ id, at: fr.center, out: yawForward(fr.yaw), w: fr.width, glass: true });
      if (shared && fr.width < 14) for (const c of safely(() => fr.cover, undefined) ?? []) {
        const o = yawForward(c.yaw);
        if (c.text && c.width >= 5 && fronts.every((f) => dot(f.out!, o) < 0.7)) fronts.push({ id, at: c.center, out: o, w: c.width, glass: true });
      }
    }
  } else {
    shared = (ix.byHost.get(b.id) ?? []).some((o) => o.id !== id && trades(o));
    fronts.push(mapped(biz));
  }
  const own = key(b.name ?? ''), name = key(biz.name);
  const namesake = !!own && (own === name || own.includes(name) || (name.startsWith(own) && own.length > name.length / 2));
  return { id, whole: !shared && (biz.storefront === 'whole_building' || namesake), fronts };
}

export function spanOn(h: Holding, w: { a: XZ; along: XZ; out: XZ; len: number }, others: readonly Front[] = []): [number, number] | null {
  for (const f of h.fronts) {
    if (f.out && dot(f.out, w.out) < 0.8) continue;
    const d: XZ = [f.at[0] - w.a[0], f.at[1] - w.a[1]], u = dot(d, w.along);
    if (Math.abs(dot(d, w.out)) > (f.out ? 3.5 : 12) || u < -1 || u > w.len + 1) continue;
    let lo = Math.max(0, u - f.w / 2), hi = Math.min(w.len, u + f.w / 2);
    for (const o of others) {
      if (o.id === h.id || !o.glass || (o.out && dot(o.out, w.out) < 0.8)) continue;
      const e: XZ = [o.at[0] - w.a[0], o.at[1] - w.a[1]], v = dot(e, w.along);
      if (Math.abs(dot(e, w.out)) > (o.out ? 3.5 : 12) || Math.abs(v - u) < 0.5) continue;
      if (v < u) lo = Math.max(lo, Math.min(v + o.w / 2, (u + v) / 2)); else hi = Math.min(hi, Math.max(v - o.w / 2, (u + v) / 2));
    }
    if (hi > lo) return [lo, hi];
  }
  return null;
}


export type OwnAsk = Ask & { own?: boolean };
export const ownFront = (more: Partial<Ask> = {}): Partial<Ask> => ({ ...more, own: true } as OwnAsk);

export interface Frontage {
  width: number;
  lo: number; hi: number;
  shop?: string;
}

const SHOP = Symbol('front');
type Held = Facade & { [SHOP]?: string };
export function holdFront(f: Facade, id: string) { (f as Held)[SHOP] = id; }
export const frontShop = (f: Facade): string | undefined => (f as Held)[SHOP];

export function frontageOf(f: Facade): Frontage {
  const shop = frontShop(f);
  return { width: f.width, lo: -f.width / 2, hi: f.width / 2, ...(shop ? { shop } : {}) };
}

export const frontageWidth = (p: Place): number => p.facade?.width ?? 0;

export function beforeSigns(sites: Sites, f: Facade): boolean {
  return signed(signsOn(sites, f.building), { a: f.at, along: f.along, out: f.out }, 0, f.width / 2);
}

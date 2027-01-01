import type { AssetEntry } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import type { HeroPlace } from './api.ts';
import { edgeDist, inPoly, inRect, nearestEdge } from './geom.ts';
import { siteName } from './hero-site.ts';
import { gap, home, levelOf, roomIn, type Behind, type HeroHop, type HeroLevel, type HeroRoom, type HeroSpec, type InnerWay, type Place } from './hero-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);

export interface HeroBehind {
  interior: string;
  links?: (Partial<HeroPlace> & { id: string;   label?: string })[];
}

const SHARED = 1;
const BESIDE = 2;
type Footing = (x: number, y: number, z: number) => number | undefined;

export const isInner = (e: AssetEntry) => obj(e?.extra?.interior).doors === 'inner';
export const namesLinks = (e: AssetEntry) => obj(obj(e?.extra?.interior).behind).links != null;

function arrival(spec: HeroSpec, k: Obj): Place {
  const [ox, oy, oz] = spec.origin, S = spec.spawn, yaw = fin(k.yaw) ? k.yaw : undefined;
  const named = fin(k.level) ? levelOf(spec, k.level) : undefined;
  if (fin(k.level) && !named) return { ...S };
  const three = pts(k.at, 3), p = three || pts(k.at, 2) ? (k.at as number[]) : null;
  if (!p) { const q = !named || named.level === S.level ? S : home(spec, named); return { ...q, yaw: yaw ?? q.yaw }; }
  const at: XZ = [p[0] + ox, p[p.length - 1] + oz], y = three ? p[1] + oy : fin(k.y) ? k.y + oy : undefined;
  const front = levelOf(spec, S.level)!;
  const l: HeroLevel = named ?? (y !== undefined ? spec.levels.findLast((q) => q.y <= y + 0.6) ?? spec.levels[0]
    : roomIn(front, ...at) ? front : spec.levels.find((q) => roomIn(q, ...at)) ?? front);
  const r = roomIn(l, ...at, y) ?? l.rooms.find((q) => edgeDist(q.room.polygon, ...at) < 1.5);
  return { at, y: y ?? r?.y ?? l.y, yaw: yaw ?? 0, level: l.level };
}

const off = (r: HeroRoom, at: XZ) => (!inRect(r.box, ...at, BESIDE) ? Infinity : inPoly(r.room.polygon, ...at) ? 0 : edgeDist(r.room.polygon, ...at));
const roomsBy = (l: HeroLevel, at: XZ) => l.rooms.map((r) => ({ r, d: off(r, at) })).filter((q) => q.d <= BESIDE).sort((m, n) => m.d - n.d).map((q) => q.r);

export function settleWay(spec: HeroSpec, w: InnerWay, footing: Footing): Place {
  if (!w.loose) return w.at;
  const at = w.hop.to.at, { yaw, level } = w.at, l = levelOf(spec, level)!, rooms = roomsBy(l, at);
  const stand = (x: number, z: number): Place | null => {
    const r = roomIn(l, x, z, w.at.y);
    if (!r || !rooms.includes(r)) return null;
    const y = footing(x, r.y, z) ?? (r.spot.y !== r.y ? footing(x, r.spot.y, z) : undefined);
    return y === undefined ? null : { at: [x, z], y, yaw, level };
  };
  let p = stand(...at);
  const e = nearestEdge(rooms[0].room.polygon, ...at), a0 = Math.atan2(e.z - at[1], e.x - at[0]);
  for (let d = 0.25; !p && d <= 6; d += d < 3 ? 0.25 : 0.5) {
    const n = Math.ceil((2 * Math.PI * d) / (d < 3 ? 0.35 : 0.6));
    for (let i = 0; !p && i < n; i++) { const a = a0 + (i / n) * 2 * Math.PI; p = stand(at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d); }
  }
  w.loose = !p;
  return Object.assign(w.at, p ?? { ...rooms[0].spot, yaw });
}

export function tie(spec: HeroSpec, others: readonly { spec: HeroSpec; broken: boolean }[], taken: (k: HeroHop) => boolean): boolean {
  const B = spec.behind!, ask = obj(B.ask), id = str(ask.interior);
  const skip = (why: string) => { console.warn(`[interiors] skipping ${spec.id}: ${why}`); return false; };
  if (!id) return skip('behind.interior names no interior');
  const h = others.find((q) => q.spec.id === id);
  if (!h) return skip(`${id} is not an interior of ${spec.b.id}`);
  if (h.broken) return skip(`${id} is broken`);
  if (ask.links != null && !Array.isArray(ask.links)) return skip('behind.links is not a list');
  const hops = h.spec.hops.filter((k) => k.leave), ways: InnerWay[] = [], lost: string[] = [];
  const free = (k: HeroHop) => !taken(k) && !ways.some((w) => w.hop === k);
  if (Array.isArray(ask.links)) for (const v of ask.links) {
    const o = obj(v), k = hops.find((q) => q.id === str(o.id));
    if (!k || !free(k)) { lost.push(str(o.id) || '?'); continue; }
    ways.push({ hop: k, at: arrival(spec, o), label: str(o.label) });
  } else for (const k of hops) {
    const l = levelOf(spec, k.to.level);
    if (!l || !free(k)) continue;
    const r = roomsBy(l, k.to.at)[0];
    ways.push(r ? { hop: k, at: { at: k.to.at, y: r.y, yaw: k.to.yaw, level: l.level }, label: '', loose: true } : { hop: k, at: { ...spec.spawn }, label: '' });
  }
  if (!ways.length) return skip(`no free leave link of ${id} leads here${lost.length ? ` (${lost.join(', ')})` : ''}`);
  if (lost.length) console.warn(`[interiors] ${spec.id}: ${id} has no free leave link ${lost.join(', ')}`);
  B.host = h.spec; B.ways = ways;
  return true;
}

export function arrivals(B: Behind): InnerWay[][] {
  const out: InnerWay[][] = [];
  for (const w of B.ways) {
    const g = out.find(([q]) => q.at.level === w.at.level && gap(q.at.at, w.at.at) < SHARED);
    if (g) g.push(w); else out.push([w]);
  }
  return out;
}

export const wayBack = (B: Behind, g: InnerWay[]) => (B.came && g.includes(B.came) ? B.came : g[0]);
export const backLabel = (B: Behind, w: InnerWay) => w.label || `Back to ${siteName(B.host!) || B.host!.layout.name || B.host!.b.name || 'the main hall'}`;

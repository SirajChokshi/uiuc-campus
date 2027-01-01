import type { AssetEntry } from '../../../core/assets.ts';
import type { BodyInfo, Vehicle, VehicleKind, VehiclesService } from '../../vehicles/api.ts';
import type { BookingTier } from '../cabby-core/api.ts';

const KINDS: readonly VehicleKind[] = ['sedan', 'hatchback', 'suv', 'van'];
const WEIGHT: Partial<Record<VehicleKind, number>> = { sedan: 5, suv: 3, hatchback: 2, van: 1 };
const NOUN: Partial<Record<VehicleKind, string>> = { sedan: 'sedan', hatchback: 'hatchback', suv: 'SUV', van: 'minivan' };
const UNFIT = new Set(['work', 'utility', 'cargo', 'commercial', 'maintenance', 'facilities', 'security', 'delivery', 'contractor', 'police', 'patrol', 'livery',
  'beater', 'junk', 'rusty', 'dented', 'classic', 'vintage', 'offroad', 'convertible', 'roadster']);
const FINE = ['luxury', 'premium', 'executive', 'upscale'];
const ROOMY = ['fullsize', 'large', 'midsize', 'electric'];
const PLAIN = ['economy', 'cheap', 'subcompact', 'small', 'compact', 'budget'];

const PAINTS: Record<BookingTier, readonly string[]> = {
  standard: ['#d9dadb', '#e4e2dc', '#1b1c1f', '#5c6066', '#6e7278', '#9a9da1', '#a7aaad', '#1d3a6e', '#234f8f', '#8c1515', '#a3201c', '#2f4a3a', '#8a7a62', '#4f7a8c'],
  comfort: ['#141518', '#1b1c1f', '#141518', '#e8e8e4', '#4a4e54', '#b9bcc0', '#16243f', '#5a1418'],
};
const HEX = /^#[0-9a-f]{6}$/i;

export function paintName(hex: string) {
  const n = parseInt(hex.slice(1), 16) || 0, r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo, s = hi ? c / hi : 0;
  if (hi < 0.2) return 'Black';
  if (s < 0.13 || c < 0.05) return hi > 0.8 ? 'White' : hi > 0.55 ? 'Silver' : 'Gray';
  const h = 60 * (hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4);
  if (h < 12 || h >= 335) return hi < 0.42 ? 'Maroon' : s < 0.45 ? 'Pink' : 'Red';
  if (h < 50) return s < 0.4 ? (hi > 0.5 ? 'Tan' : 'Brown') : hi < 0.55 ? 'Brown' : h < 38 ? 'Orange' : 'Gold';
  if (h < 68) return 'Yellow';
  if (h < 170) return 'Green';
  if (h < 192) return 'Teal';
  if (h < 255) return 'Blue';
  return h < 300 ? 'Purple' : 'Pink';
}

export const inSentence = (car: string) => car.charAt(0).toLowerCase() + car.slice(1);
export const aCar = (car: string) => `${/^[aeio]/i.test(car) ? 'an' : 'a'} ${inSentence(car)}`;

export function paintOf(v: Vehicle) {
  const p: unknown = v.object.userData.paint;
  return typeof p === 'string' && HEX.test(p) ? p.toLowerCase() : '';
}

export function hasBackSeat(v: Vehicle) {
  const c = v.cabin;
  if (!c || c.partner) return false;
  const s = c.pick('fare'), front = c.pick('companion');
  if (!s?.rear || s.yaw || s.door.own === false || front?.index !== c.seats[1]?.index) return false;
  return !v.object.children.some((o) => o.userData.actor);
}

interface Body { kind: VehicleKind; id: string;   grade: number; doors: boolean; noun: string }

const has = (tags: readonly string[], any: readonly string[]) => any.some((t) => tags.includes(t));

function bodyOf(kind: VehicleKind, b: BodyInfo, e: AssetEntry | undefined): Body | null {
  const t = b.tags ?? [], x = e?.extra ?? {};
  if (t.some((w) => UNFIT.has(w)) || (t.includes('two') && t[t.indexOf('two') + 1] === 'door') || t.includes('twodoor')) return null;
  if (kind === 'van' && !t.includes('minivan') && !t.includes('mpv') && !/minivan/.test(b.id)) return null;
  if (typeof x.seats === 'number' && x.seats < 4) return null;
  const doors = x.doors && typeof x.doors === 'object' ? Object.keys(x.doors) : [];
  const grade = has(t, FINE) ? 2 : has(t, ROOMY) && !has(t, PLAIN) && (kind === 'sedan' || kind === 'suv') ? 1 : 0;
  return { kind, id: b.id, grade, doors: doors.some((d) => /r[lr]$|rear/.test(d)), noun: t.includes('wagon') ? 'wagon' : NOUN[kind]! };
}

export class Cars {
  private V: VehiclesService;
  private entries?: ReadonlyMap<string, AssetEntry>;
  private rng: () => number;
  private bodies?: Map<string, Body>;
  private pools = new Map<BookingTier, Body[]>();
  private next = new Map<BookingTier, Body>();

  constructor(V: VehiclesService, entries: ReadonlyMap<string, AssetEntry> | undefined, rng: () => number) { this.V = V; this.entries = entries; this.rng = rng; }

  private get all() {
    if (this.bodies) return this.bodies;
    const out = new Map<string, Body>();
    for (const kind of KINDS) for (const b of this.V.models?.(kind) ?? []) {
      const body = bodyOf(kind, b, this.entries?.get(b.id));
      if (body) out.set(b.id, body);
    }
    const list = [...out.values()], top = Math.max(0, ...list.map((b) => b.grade));
    const fine = top ? list.filter((b) => b.grade === top) : list.filter((b) => b.kind === 'suv' || b.kind === 'sedan');
    const rest = list.filter((b) => b.grade < 2);
    this.pools.set('comfort', fine.length ? fine : list);
    this.pools.set('standard', rest.length ? rest : list);
    return (this.bodies = out);
  }

  private pool(t: BookingTier) { void this.all; return this.pools.get(t)!; }

  suits(v: Vehicle, t: BookingTier) {
    if (!KINDS.includes(v.kind) || !paintOf(v)) return false;
    if (this.all.size ? !this.pool(t).some((b) => b.id === v.modelId) : v.kind === 'van') return false;
    return hasBackSeat(v);
  }

  describe(v: Vehicle, paint: string) { return `${paintName(paint)} ${(v.modelId && this.all.get(v.modelId)?.noun) || NOUN[v.kind] || 'car'}`; }

  private choose(t: BookingTier): Body | undefined {
    const pool = this.pool(t);
    if (!pool.length) return undefined;
    const about = new Set<string>();
    for (const v of this.V.all) if (v.modelId) about.add(v.modelId);
    const kinds = KINDS.filter((k) => pool.some((b) => b.kind === k));
    let roll = this.rng() * kinds.reduce((s, k) => s + WEIGHT[k]!, 0);
    const kind = kinds.find((k) => (roll -= WEIGHT[k]!) < 0) ?? kinds[0];
    const list = pool.filter((b) => b.kind === kind), near = list.filter((b) => about.has(b.id));
    const from = (near.length ? near : list).flatMap((b) => (b.doors ? [b, b] : [b]));
    return from[Math.floor(this.rng() * from.length)];
  }

  ready(t: BookingTier) {
    if (this.next.has(t)) return;
    const b = this.choose(t);
    if (!b) return;
    this.next.set(t, b);
    if (b.id !== b.kind) void this.V.loadModel?.(b.kind, b.id)?.catch(() => false);
  }

  order(t: BookingTier) {
    const b = this.next.get(t) ?? this.choose(t), paints = PAINTS[t];
    this.next.delete(t);
    return { kind: b?.kind ?? (t === 'comfort' ? 'suv' as const : 'sedan' as const), modelId: b && b.id !== b.kind ? b.id : undefined, color: paints[Math.floor(this.rng() * paints.length)] };
  }
}

import type { P3 } from '../mesh.ts';
import type { Model } from '../model.ts';
import { parseColor } from '../style.ts';

export interface CastLight {
  color?: number | string;
  intensity?: number;
  range?: number;
}

export interface SiteLight { p: P3; color: number; intensity: number; range: number }
interface Held { p: P3; off?: () => void }
interface Env { addLamp(at: { x: number; y: number; z: number }, color: number, intensity: number, range: number): () => void }

export const MOST_SITE_LIGHTS = 2;
const STRAY = 30;

const clamp = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

const placed = new WeakMap<object, SiteLight[]>();
const held = new WeakMap<Held, SiteLight[]>();
const warned = new WeakSet<object>();
const none = () => {};

export function lightCaster(signs: object, site: { key: string }, model: Model, on: boolean): (p: P3, o?: CastLight) => void {
  if (!on) return none;
  return (p, o = {}) => {
    const b = model.box, list = placed.get(signs) ?? [];
    const why = !Array.isArray(p) || ![p[0], p[1], p[2]].every(Number.isFinite) ? 'has no valid position'
      : p[0] < b.minX - STRAY || p[0] > b.maxX + STRAY || p[2] < b.minZ - STRAY || p[2] > b.maxZ + STRAY ? `stands over ${STRAY} m from its building`
      : list.length >= MOST_SITE_LIGHTS ? `is one too many; a building casts at most ${MOST_SITE_LIGHTS}` : '';
    if (why) {
      if (!warned.has(site)) { warned.add(site); console.warn(`buildings: a light of site ${site.key} ${why} and is left out`); }
      return;
    }
    const color = typeof o.color === 'number' ? (Number.isFinite(o.color) ? o.color : undefined) : parseColor(o.color);
    list.push({ p: [p[0], p[1], p[2]], color: color ?? 0xffc890, intensity: clamp(o.intensity, 0.5, 20, 2), range: clamp(o.range, 3, 20, 10) });
    placed.set(signs, list);
  };
}

export const siteLights = (signs: object): readonly SiteLight[] => placed.get(signs) ?? [];

export const dropSiteLights = (signs: object) => { placed.delete(signs); };

export function holdSiteLights(id: string, signs: object, lamps: Map<string, Held>, pending: Set<string>) {
  const list = placed.get(signs);
  if (!list?.length || lamps.has(id)) return;
  const h: Held = { p: list[0].p };
  held.set(h, list);
  lamps.set(id, h);
  pending.add(id);
}

export function shineSiteLights(h: Held, env: Env): (() => void) | undefined {
  const list = held.get(h);
  if (!list) return undefined;
  const offs = list.map((l) => env.addLamp({ x: l.p[0], y: l.p[1], z: l.p[2] }, l.color, l.intensity, l.range));
  return () => { for (const off of offs) off(); };
}

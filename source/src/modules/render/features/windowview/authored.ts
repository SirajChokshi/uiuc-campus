import type { Polygon, XZ } from '../../../../core/data.ts';
import { inPolygon, ringArea } from '../../../../core/geo.ts';
import type { AuthoredSurvey } from '../../../interiors/api.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const HALL = {
  key: -1.5,
  room: -2.7,
  follow: 0.5,
  sway: [-1, 0.35] as [number, number],
  wide: 0.4,
  sky: 0.6,
  prior: -3.6,
  range: [-2, 2.6] as [number, number],
  adapt: 0.85,
  broad: 0.7,
  fine: 1,
  most: 3.2,
  vivid: 0.25,
  boost: 1,
  glass: 0.35,
};

const AIRY = /\b(roof ?top|roof (deck|garden|terrace)|open[- ]air|beer garden|patio|sun deck|pool deck|courtyard|terrace)\b/i;
const INDOORS = /(entrance|caf[eé]|lobby|vestibule|hall|corridor|gallery|stair)/i;
const DECK = /\b(roof|deck|terrace|patio|beer garden)/i;

export type Survey = Pick<AuthoredSurvey, 'levels' | 'rooms' | 'ways' | 'layout'>;
export interface Band { rooms: Polygon[]; bottom: number; top: number }
export interface HallView { bands: Band[]; strength: number }

const sound = (p: Polygon | undefined): p is Polygon => !!p?.[0] && p[0].length > 2 && p.every((r) => r.every((q) => fin(q[0]) && fin(q[1])));

export function islands(p: Polygon): Polygon[] {
  if (p.length === 1) return [p];
  const outer: Polygon = [p[0]], rest: Polygon[] = [];
  for (const r of p.slice(1)) if (inPolygon([p[0]], r[0][0], r[0][1])) outer.push(r); else rest.push([r]);
  return [outer, ...rest];
}

const area = (ps: Polygon[]) => ps.reduce((a, p) => a + Math.abs(ringArea(p[0])) - p.slice(1).reduce((b, r) => b + Math.abs(ringArea(r)), 0), 0);

function strip(a: XZ, b: XZ, w: number): Polygon | null {
  const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz);
  if (d < 0.1) return null;
  const ux = (dx / d) * w, uz = (dz / d) * w;
  return [[[a[0] - ux - uz, a[1] - uz + ux], [b[0] + ux - uz, b[1] + uz + ux], [b[0] + ux + uz, b[1] + uz - ux], [a[0] - ux + uz, a[1] - uz - ux]]];
}

export function hallView(s: Survey, extra: unknown, level: number): HallView | null {
  const x = obj(extra), raw = list(x.levels), levels = [...s.levels].sort((a, b) => a.y - b.y), rooms = s.rooms;
  const i = levels.findIndex((l) => l.level === level);
  if (i < 0) return null;
  const told = (n: number) => raw.find((l) => l.level === n) ?? {};
  const open = new Set(list(obj(x.fit).allow).filter((a) => a.kind === 'open').flatMap((a) => (Array.isArray(a.rooms) ? a.rooms.map(String) : [])));
  const airy = (n: number) => {
    const l = told(n);
    return l.openAir === true || l.outdoor === true || l.open_air === true || DECK.test(String(l.name ?? ''))
      || rooms.some((r) => r.level === n && (open.has(r.room.id) || (AIRY.test(`${r.room.name ?? ''} ${r.room.kind.replace(/_/g, ' ')}`) && !INDOORS.test(r.room.name ?? ''))));
  };
  const asked = [obj(told(level).look).windowView, obj(x.look).windowView].find(fin);
  const strength = Math.min(2, Math.max(0, asked ?? (airy(level) ? 0 : 1)));
  if (strength <= 0) return null;

  const band = (from: number, to: number): Band | null => {
    const out: Band = { rooms: [], bottom: Infinity, top: -Infinity };
    for (const l of levels.slice(from, to)) {
      const f = s.layout.floors.find((q) => q.level === l.level), own: Polygon[] = [];
      out.bottom = Math.min(out.bottom, l.low); out.top = Math.max(out.top, l.y + l.height);
      for (const r of rooms) if (r.level === l.level && sound(r.room.polygon)) {
        own.push(...islands(r.room.polygon));
        out.bottom = Math.min(out.bottom, r.y, r.spot.y); out.top = Math.max(out.top, r.y + r.height);
      }
      out.rooms.push(...own);
      const whole = sound(f?.outline) ? islands(f.outline) : [];
      if (whole.length && (!own.length || area(whole) < area(own) * 1.5)) out.rooms.push(...whole);
    }
    return out.rooms.length ? out : null;
  };
  const here = band(i, i + 1);
  if (!here) return null;
  for (const w of s.ways) {
    if (!w.walk || !w.to || w.level !== level) continue;
    const p = strip(w.at, w.to.at, 1.5);
    if (!p) continue;
    here.rooms.push(p);
    here.bottom = Math.min(here.bottom, w.y, w.to.y); here.top = Math.max(here.top, Math.max(w.y, w.to.y) + 3);
  }
  here.bottom -= 1; here.top += 2;
  return { bands: [here, band(0, i), band(i + 1, levels.length)].filter((b): b is Band => !!b), strength };
}

export const plainGlass = (m: { name: string; transparent: boolean; opacity: number; map?: unknown; alphaMap?: unknown }) =>
  m.transparent && m.opacity > 0 && m.opacity <= 0.3 && !m.map && !m.alphaMap && /^glass(_?(clear|window|outer|out|ext|exterior|shell|end|door|pane|storefront))?\d*$/i.test(m.name);

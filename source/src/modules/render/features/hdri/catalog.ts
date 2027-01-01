import type { AssetEntry } from '../../../../core/assets.ts';

export type V3 = [number, number, number];

export interface Level { width: number; sky: string; light: string | null }

export interface Entry {
  id: string;
  indoor: boolean;
  levels: Level[];
  dir: V3 | null;
  light: 'sun' | 'glow' | 'moon' | 'none';
  elev: number;
  side: number;
  loose: number;
  cover: number;
  slot: number;
  horizon: V3 | null;
  words: string[];
  rooms: string[];
  buildings: string[];
}

export const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export function dirOf(u: number, v: number): V3 {
  const a = (u - 0.5) * Math.PI * 2, e = (v - 0.5) * Math.PI, c = Math.cos(e);
  return [c * Math.cos(a), Math.sin(e), c * Math.sin(a)];
}
export const uOf = (x: number, z: number) => Math.atan2(z, x) / (Math.PI * 2) + 0.5;

const HDR = /\.(exr|hdr)$/i;
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : '');
const list = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string').map((s) => s.toLowerCase()) : []);
const vec = (v: unknown): V3 | null => (Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number' && Number.isFinite(c)) ? [v[0], v[1], v[2]] : null);
const widthOf = (v: unknown) => num(Array.isArray(v) ? v[0] : v, 0);
function named(p: string) {
  const f = p.slice(p.lastIndexOf('/') + 1), k = /(?:^|\D)(\d{1,2})k(?:\D|$)/i.exec(f);
  if (k) return Number(k[1]) * 1024;
  const m = /(?:^|\D)(256|512|1024|2048|4096|8192)(?:\D|$)/.exec(f);
  return m ? Number(m[1]) : 0;
}

const BY_TIME: Record<string, [number, number, number]> = {
  any: [30, 0, 0.7], either: [30, 0, 0.7], both: [30, 0, 0.7],
  dawn: [-3, -1, 0], predawn: [-6, -1, 0], sunrise: [3, -1, 0], morning: [22, -1, 0], noon: [45, 0, 0.3], midday: [45, 0, 0.3], day: [30, 0, 0.7],
  afternoon: [28, 1, 0.2], golden: [7, 1, 0], sunset: [3, 1, 0], dusk: [-5, 1, 0], twilight: [-5, 0, 0], night: [-35, 0, 0.6], midnight: [-40, 0, 0.6],
};
const BY_WEATHER: Record<string, number> = { clear: 0.05, sunny: 0.05, partly_cloudy: 0.4, cloudy: 0.5, overcast: 1, rain: 1, storm: 1, fog: 1, snow: 1 };

const slotOf = (c: number) => (c <= 0.1 ? 0.18 + c * 0.4 : Math.min(1, 0.22 + (c - 0.1) * 0.95));

export function entryOf(a: AssetEntry): Entry | null {
  const x = (a.extra ?? {}) as Record<string, any>;
  const tags = list(a.tags), sub = str(a.subcategory), time = str(x.time_of_day), weather = str(x.weather);
  const top = widthOf(x.resolution);
  const main = typeof a.maps?.lighting === 'string' && HDR.test(a.maps.lighting) ? a.maps.lighting : null;
  const levels: Level[] = [];
  for (const l of Array.isArray(a.lods) ? a.lods : []) {
    if (typeof l?.path !== 'string' || !HDR.test(l.path) || levels.some((o) => o.sky === l.path)) continue;
    const light = l.maps?.lighting;
    levels.push({ width: widthOf(l.resolution) || named(l.path) || 1024, sky: l.path, light: typeof light === 'string' && HDR.test(light) ? light : main });
  }
  if (typeof a.path === 'string' && HDR.test(a.path) && !levels.some((o) => o.sky === a.path)) levels.push({ width: top || named(a.path) || 2048, sky: a.path, light: main });
  if (!levels.length) return null;
  levels.sort((p, q) => q.width - p.width);

  const s = x.sun ?? {}, src = str(s.source), known = ['sun', 'moon', 'glow', 'overcast', 'key'].includes(src);
  const indoor = typeof x.indoor === 'boolean' ? x.indoor : src === 'key' || /indoor|interior/.test(`${sub} ${time}`) || tags.includes('indoor') || tags.includes('interior');
  const cover = Math.min(1, Math.max(0, num(x.cloud_cover, Object.hasOwn(BY_WEATHER, weather) ? BY_WEATHER[weather] : 0.1)));
  const label = Object.hasOwn(BY_TIME, time) ? BY_TIME[time] : null, stated = num(x.solar_elevation_deg, NaN);
  const t = label ?? [30, 0, x.sun ? 0.2 : 0.7];
  let dir = vec(s.direction);
  if (!dir && Array.isArray(s.uv) && s.uv.length === 2 && s.uv.every((v: unknown) => Number.isFinite(v))) dir = dirOf(s.uv[0], s.uv[1]);
  if (dir) { const n = Math.hypot(...dir); dir = n > 1e-6 ? (dir.map((c) => c / n) as V3) : null; }
  const seen = dir ? (Math.asin(dir[1]) * 180) / Math.PI : num(s.elevation_deg, NaN);
  const power = num(s.luminance, num(s.intensity, 0));
  const overcast = known ? src === 'overcast' : cover >= 0.9 && !(power > 0);
  const night = src === 'moon' || /night/.test(time);
  const placed = overcast && Number.isFinite(stated) && !(Math.abs(stated - seen) < 1.5);
  const timed = overcast && !placed && !!label && label[2] < 0.5;
  const elev = overcast ? (placed ? stated : t[0])
    : num(stated, night ? (label?.[0] ?? -35) : Number.isFinite(seen) && !(seen < 0.01 && label) ? seen : t[0]);
  const light: Entry['light'] = indoor || overcast || src === 'key' ? 'none' : known ? (src as 'sun' | 'glow' | 'moon')
    : night ? 'moon' : (x.sun && num(s.intensity, 1) <= 0) || elev < 0 ? 'glow' : 'sun';

  const neutral = ['noon', 'midday', 'day', 'any', 'either', 'both'].includes(time);
  let side = t[1];
  const hour = num(x.hour, NaN);
  if (night || neutral || (overcast && !placed && !timed)) side = 0;
  else if (side === 0 && Number.isFinite(hour)) side = hour < 11.5 ? -1 : hour > 14 ? 1 : 0;
  const measured = Number.isFinite(stated) || known;
  const loose = overcast ? (placed || timed ? 0.5 : 1) : Math.min(0.9, Math.max(measured ? 0 : t[2], elev > 30 ? 0.5 : 0));

  const meanC = vec(x.sky_color), unit = num(x.sky_avg_luminance, meanC ? luminance(...meanC) : 0), rim = vec(x.horizon_color);
  const horizon = rim && unit > 1e-6 && rim.every((k) => k >= 0) && luminance(...rim) > 1e-6 ? (rim.map((k) => Math.min(k / unit, 8)) as V3) : null;

  const roomType = str(x.room_type);
  return {
    id: a.id, indoor, levels, dir, light, elev, side, loose, horizon,
    cover, slot: slotOf(cover),
    words: [...new Set([roomType, sub, ...tags].filter((w) => w && !/^(hdr|hdri|environment|lighting|reflection|indoor|interior|sky)$/.test(w)))],
    rooms: [...new Set([roomType, ...list(x.room_kinds)].filter(Boolean))],
    buildings: list(x.building_kinds),
  };
}

export const levelFor = (levels: Level[], width: number) => levels.find((l) => l.width <= width) ?? levels[levels.length - 1];

export function lightFor(levels: Level[], width: number): string | null {
  const sizes = new Map<string, number>();
  for (const l of levels) if (l.light) sizes.set(l.light, named(l.light) || Math.min(sizes.get(l.light) ?? Infinity, l.width));
  const files = [...sizes].sort((p, q) => q[1] - p[1]);
  return (files.find((f) => f[1] <= width) ?? files[files.length - 1])?.[0] ?? null;
}

export interface Conditions {
  sunY: number;
  side: number;
  cover: number;
}

const warp = (e: number) => Math.sign(e) * (Math.sqrt(Math.abs(e) + 2) - Math.SQRT2);

const GENERAL = 0.7;

export function mismatch(e: Entry, c: Conditions): number {
  const now = (Math.asin(Math.max(-1, Math.min(1, c.sunY))) * 180) / Math.PI;
  let de = Math.abs(warp(e.elev) - warp(now));
  if (e.light === 'none' && !e.indoor) {

    const dc = Math.max(0, e.slot - c.cover - 0.05) * 6, late = Math.max(0, -6 - now) * 0.04;
    if (e.loose >= 1) return Math.hypot(GENERAL + late, dc);
    const off = Math.min(1.1, Math.abs(warp(e.elev) - warp(Math.max(now, -6))) * 0.5) + late + (e.side * c.side < 0 ? 0.5 * Math.abs(c.side) : 0);
    return Math.hypot(off, dc);
  }
  if (e.light === 'moon' || e.elev < -12) de = Math.max(0, warp(now) - warp(-14)) * 1.3;
  else de *= 1 - e.loose;
  const wrong = e.side * c.side < 0 ? Math.abs(c.side) : 0;
  const side = wrong * (2.2 - 1.7 * Math.min(1, Math.max(0, (e.elev - 12) / 25)));
  const dc = Math.abs(e.slot - c.cover);
  return Math.hypot(de * 0.9, dc * (e.cover < 0.15 ? 4.5 : 6)) + side;
}

export interface Pick { entry: Entry; miss: number }

export function rank(entries: Entry[], c: Conditions, held: Entry | null = null): Pick[] {
  const all = entries.filter((e) => !e.indoor).map((entry) => ({ entry, miss: mismatch(entry, c) }));
  const key = (p: Pick) => p.miss - (p.entry === held ? 0.15 : 0);
  return all.sort((a, b) => key(a) - key(b));
}

export const confidence = (miss: number) => { const t = Math.min(1, Math.max(0, (miss - 1.8) / 1.4)); return 1 - t * t * (3 - 2 * t); };

export function fadeFor(hours: number, cover: number, longest = 6): number {
  return Math.max(0.35, Math.min(longest, 0.2 / Math.max(hours, 1e-4), 0.3 / Math.max(cover, 1e-4)));
}

const KIN = ['residential', 'apartments', 'apartment', 'dorm', 'house', 'home', 'hotel', 'motel'];
const PUBLIC = ['lobby', 'hall', 'corridor', 'atrium', 'entrance', 'hallway'];

export function chooseIndoor(entries: Entry[], kind: string, fallback = ''): Entry | null {
  const norm = (s: string) => s.toLowerCase().trim().replace(/[\s-]+/g, '_');
  const score = (e: Entry, k: string) => {
    if (!k) return 0;
    if (e.id.toLowerCase() === k) return 100;
    if (e.rooms[0] === k) return 10;
    if (e.rooms.includes(k)) return 8;
    if (e.words.includes(k)) return 6;
    if (e.buildings.includes(k)) return 5;
    const parts = k.split('_').filter((p) => p.length > 3 && p !== 'room');
    const vocab = [...e.rooms, ...e.words, ...e.buildings];
    const own = new Set(vocab.flatMap((v) => v.split('_')));
    const hit = parts.filter((p) => own.has(p) || own.has(p.replace(/s$/, '')) || own.has(`${p}s`)).length;
    if (hit) return 2 + hit;
    return KIN.includes(k) && vocab.some((v) => KIN.includes(v)) ? 2 : 0;
  };
  let best: Entry | null = null, top = -1;
  for (const e of entries) {
    if (!e.indoor) continue;
    const pub = [...e.rooms, ...e.words].filter((w) => PUBLIC.includes(w)).length;
    const s = score(e, norm(kind)) * 1000 + score(e, norm(fallback)) * 8 + Math.min(pub, 7);
    if (s > top) { top = s; best = e; }
  }
  return best;
}

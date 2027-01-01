import { clamp, lerp } from './dsp.ts';
import type { EngineSpec } from './library.ts';
import { shaftOr } from './nsound/stairwells.ts';

export interface Drive { rpm: number; gear: number; load: number; shift: number }

export function revEngine(e: EngineSpec, d: Drive, speed: number, throttle: number, dt: number) {
  const v = Math.abs(speed), g = e.gears;
  let up = false;
  const load = clamp(throttle);
  d.load += (load - d.load) * Math.min(1, dt * (load > d.load ? 8 : 4));
  const top = (i: number) => g[i] * lerp(0.62, 1, d.load);
  d.shift -= dt;
  if (d.shift <= 0) {
    if (d.gear < g.length - 1 && v > top(d.gear) * 0.95) { d.gear++; up = true; d.shift = 0.35; }
    else if (d.gear > 0 && v < top(d.gear - 1) * 0.6) { d.gear--; d.shift = 0.3; }
  }
  const span = e.redline - e.idle;
  let target = e.idle + span * clamp(v / g[d.gear]) * 0.95 + span * 0.12 * d.load;
  if (e.cvt) target = e.idle + span * (0.05 + 0.4 * clamp(v / g[0])) * Math.min(1, v / 3) + span * 0.5 * d.load;
  else if (v < 2) target = Math.max(target, e.idle + span * 0.35 * d.load);
  target = clamp(target, e.idle, e.redline);
  d.rpm = d.rpm <= 0 ? target : d.rpm + (target - d.rpm) * Math.min(1, dt * (target > d.rpm ? 7 : 5));
  return up;
}

export function layerWeights(rpms: number[], rpm: number): number[] {
  const w = rpms.map(() => 0);
  if (!rpms.length) return w;
  if (rpm <= rpms[0]) { w[0] = 1; return w; }
  for (let i = 1; i < rpms.length; i++) if (rpm <= rpms[i]) {
    const t = Math.log(rpm / rpms[i - 1]) / Math.log(rpms[i] / rpms[i - 1] || 2);
    w[i - 1] = Math.cos((t * Math.PI) / 2); w[i] = Math.sin((t * Math.PI) / 2);
    return w;
  }
  w[w.length - 1] = 1;
  return w;
}

export const doppler = (closing: number) => clamp(343 / (343 - clamp(closing, -80, 80)), 0.8, 1.25);

export const crashSeverity = (dv: number) => clamp(((Math.abs(dv) || 0) - 1.5) / 16);

export interface Surroundings {
  night: number; hour: number; weather: string;
  crowd: number; traffic: number; green: number; urban: number; water: number; works: number;
  indoor: IndoorProfile | null;
  rain?: number; wind?: number; cicadas?: boolean;
}
export interface IndoorProfile { bed: string; crowd: number; reverb: number; muffle: number }

const WIND: Record<string, number> = { clear: 0.18, cloudy: 0.35, overcast: 0.35, rain: 0.5, storm: 1, fog: 0.08, snow: 0.5 };
const RAIN: Record<string, number> = { rain: 0.7, storm: 1 };
export const rainOf = (w: string) => RAIN[w] ?? 0;
export const windOf = (w: string) => WIND[w] ?? 0.25;

export const OUTDOOR_BEDS = ['amb_day', 'amb_night', 'amb_traffic', 'amb_crowd', 'amb_wind', 'amb_winter_wind', 'amb_street', 'amb_cicadas', 'amb_leaves', 'amb_rain', 'amb_rain_heavy', 'amb_water', 'amb_construction'];

export function outdoorMix(s: Surroundings): Record<string, number> {
  const rain = s.rain ?? rainOf(s.weather), wind = s.wind ?? windOf(s.weather), day = 1 - s.night, calm = 1 - rain * 0.8, snow = s.weather === 'snow' ? 0.5 : 1;
  return {
    amb_day: day * calm * snow * (0.5 + 0.4 * s.green),
    amb_night: s.night * calm * (0.5 + 0.6 * s.green) * (s.weather === 'snow' ? 0.2 : 1),
    amb_traffic: (0.2 + 0.6 * clamp(s.traffic)) * (0.55 + 0.45 * day) * snow,
    amb_crowd: clamp(s.crowd) * (1 - rain * 0.5),
    amb_wind: s.weather === 'snow' ? 0 : wind * (0.55 + 0.25 * (1 - s.urban)),
    amb_winter_wind: s.weather === 'snow' ? 0.9 : 0,
    amb_street: s.urban * clamp(s.crowd * 1.5) * (1 - rain * 0.5),
    amb_cicadas: s.cicadas && s.weather === 'clear' && s.hour > 12 && s.hour < 19 ? s.green * 0.4 : 0,
    amb_leaves: s.green * (0.3 + wind) * (1 - rain),
    amb_rain: rain > 0.8 ? 0.6 : 0.8 * clamp(rain / 0.6),
    amb_rain_heavy: rain > 0.8 ? 0.75 : 0,
    amb_water: clamp(s.water),
    amb_construction: day * clamp(s.works) * (s.hour > 7 && s.hour < 18 ? 1 : 0),
  };
}

export function indoorProfile(room: string, interior: string, building: string, name: string, area: number): IndoorProfile {
  const norm = (t: string) => String(t ?? '').toLowerCase().replace(/[_-]/g, ' ');
  const r = norm(room), all = norm(`${interior} ${building} ${name}`);
  const size = clamp(Math.sqrt(Math.max(area, 10)) / 30);
  const p = (bed: string, crowd = 0, reverb = 0.2 + size * 0.5, muffle = 0.9): IndoorProfile => ({ bed, crowd, reverb, muffle });
  const test = (s: string): IndoorProfile | null => {
    if (!s.trim()) return null;
    if (/garage|parking|mechanic|utility|server|boiler|machine|plant|laundry|loading|warehouse|data ?cent|workshop/.test(s)) return p('amb_machine', 0, 0.7, 0.6);
    if (/arena|stadium|field ?house|seating bowl|^stands$/.test(s)) return p('amb_stadium', 0, 0.8);
    if (/gym|\bcourt\b|pool|natator|fitness|recreation|athlet|ice rink|weight room/.test(s)) return p('amb_gym', 0, 0.8);
    if (/\bbar\b|\bpub\b|tavern|night ?club|brew/.test(s)) return p('amb_bar');
    if (/cafe|café|coffee|dining|restaurant|cafeteria|food|canteen|kitchen|^counter$|eatery|pizza|bakery|diner/.test(s)) return p('amb_cafe');
    if (/library|reading|stack|study|archive|museum|gallery|chapel|worship|church|religious|quiet/.test(s)) return p('amb_library', 0, 0.3 + size * 0.4);
    if (/atrium|lobby|ballroom|game room|student cent|event venue|^transit|concourse|commons|union|lounge|auditorium|theat|performing|lecture/.test(s)) return /auditorium|theat|performing|lecture|lounge/.test(s) ? p('amb_classroom', 0, 0.5) : p('amb_hallway', 0.4, 0.7);
    if (/shop|store|salon|retail|commercial|market|mall|pharmacy|bank/.test(s)) return p('amb_shop', 0.1);
    if (/class|seminar|school/.test(s)) return p('amb_classroom');
    if (/office|admin|nurse|\blab|class|seminar|academic|conference|meeting|civic|computer|studio/.test(s)) return p('amb_office');
    if (/bed|hotel|hospital|clinic|patient|exam|treatment|living|apartment|residen|dorm|home|house|bath|suite|closet/.test(s)) return p('amb_room', 0, 0.12);
    return null;
  };
  if (/kitchen|dining|storage|lounge/.test(r) && /apartment|residen|house|home/.test(all)) return p('amb_room', 0, 0.15);
  const own = /^(hall|hallway|corridor|main|room|stairs?|stairwell|elevator|restroom|toilet|storage)$/.test(r) ? null : test(r);
  if (own) return own;
  if (/^(hall|hallway|corridor)$/.test(r) && /academic|dorm|residen|office/.test(all)) return p('amb_hallway', 0, 0.5);
  return shaftOr(r, test(all) ?? p('amb_room'));
}


const WOOD = /^(gym|shop|cafe|restaurant|bar|living|hall|worship|gallery|apartment|dining_room|music|reserved)$/;
const CARPET = /^(lecture|computer_lab|office|open_office|meeting|civic|library|lounge|bedroom|theater|ballroom|game_room)$/;
const CONCRETE = /^(stairs|studio|storage|workshop|garage|concourse|mechanical|stands)$/;

export function defaultFloor(kind: string, room = '') {
  if (room === 'fitness') return 'floor_carpet';
  if (WOOD.test(room)) return 'floor_wood';
  if (CARPET.test(room)) return 'floor_carpet';
  if (CONCRETE.test(room)) return 'concrete';
  if (/^(dorm|lobby|corridor|kitchen|corridor)$/.test(room)) return 'floor_tile';
  const k = kind.toLowerCase();
  if (/bed|apartment|resi|dorm|home|house|hotel/.test(k)) return 'floor_carpet';
  if (/office|library|study|auditorium|lounge|conference/.test(k)) return 'floor_carpet';
  if (/gym|court|stage/.test(k)) return 'floor_wood';
  if (/garage|parking|machine|utility/.test(k)) return 'concrete';
  return 'floor_tile';
}

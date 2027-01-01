import type { Gender } from '../../characters/api.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { UNDERPASS, droneOf } from '../nsound/porches.ts';
import { outdoorMix, rainOf, windOf, type Surroundings } from '../model.ts';
import { openAir, type Enclosure } from './geometry.ts';
import { noZones, type Surround, type ZoneMix } from './zones.ts';

export interface Cabin { kind: string; speed: number;   inside: boolean;   doors: boolean }

export interface Scene {
  at: Surround;
  room: Enclosure;
  crowd: { level: number; moving: number; alarm: number; rush?: boolean } | null;
  season: string;
  cabin: Cabin | null;
  doorway: number;
  since: number;
  exposure: number;
  recorded: (name: string) => boolean;
}

export const emptySurround = (zones: Partial<ZoneMix> = {}): Surround => ({ zones: { ...noZones(), ...zones }, creek: null, pond: null, still: 0, venue: null, bar: null, patio: null, food: null, pitch: null, flag: null, vent: null, window: null, works: null, road: null, rail: null, shops: 0 });
export const blankScene = (o: Partial<Scene> = {}): Scene => ({ at: emptySurround(), room: openAir(), crowd: null, season: 'summer', cabin: null, doorway: 0, since: 99, exposure: 1, recorded: () => false, ...o });

export const DISTRICT_BEDS = ['amb_quad', 'amb_downtown', 'amb_highstreet', 'amb_dorms', 'amb_suburb', 'amb_throng', 'amb_footfall', 'amb_overpass', 'amb_bowl', 'amb_stadium'];

export function hours(h: number, from: number, to: number, fade = 1) {
  const len = (to - from + 24) % 24, t = (h - from + 24) % 24;
  if (t < len) return 1;
  return 1 - smoothstep(0, fade, Math.min(t - len, 24 - t));
}

export const gameOn = (s: Surroundings) => hours(s.hour, 12, 21, 1.5) * (1 - (s.rain ?? rainOf(s.weather)) * 0.6);
export const nightlife = (h: number) => hours(h, 20.5, 1.5, 1.5);
const daytime = (s: Surroundings) => 1 - s.night;

export function goodWeather(s: Surroundings, season: string) {
  return (1 - clamp((s.rain ?? rainOf(s.weather)) * 2)) * (s.weather === 'snow' || season === 'winter' ? 0.15 : 1);
}

export function capBeds(mix: Record<string, number>, ceiling = 1.5) {
  let e = 0;
  for (const k in mix) e += mix[k] * mix[k];
  const total = Math.sqrt(e);
  if (total > ceiling) for (const k in mix) mix[k] *= ceiling / total;
  return mix;
}

export function districtMix(s: Surroundings, sc: Scene): Record<string, number> {
  const m = outdoorMix(s), z = sc.at.zones, { at, room } = sc;
  const rain = s.rain ?? rainOf(s.weather), wind = s.wind ?? windOf(s.weather), day = daytime(s);
  const city = Math.max(z.downtown, z.street), awake = hours(s.hour, 8.5, 22, 1.5), winter = sc.season === 'winter' || s.weather === 'snow';
  const crowd = sc.crowd ? sc.crowd.level : s.crowd;

  m.amb_day *= 1 - 0.8 * city - 0.55 * z.stadium - 0.6 * z.quad * (sc.recorded('amb_day') ? 0.3 : 1) - 0.4 * z.dorm;
  m.amb_day = Math.max(0, m.amb_day) * (1 - 0.4 * z.homes);
  m.amb_night *= (1 - 0.6 * city) * (winter ? 0.25 : 1) * (1 - 0.5 * z.stadium);
  const shield = sc.exposure * (1 - 0.65 * z.quad) * (1 - 0.5 * z.park) * (1 - 0.45 * z.dorm) * (1 - 0.5 * z.homes) * (1 - 0.5 * z.stadium) * (1 - 0.3 * z.creek) * (1 - 0.4 * z.downtown);
  m.amb_traffic = Math.max(0.06, m.amb_traffic * shield);
  m.amb_leaves *= 0.75 * (1 - 0.6 * city) * (winter ? 0.2 : sc.season === 'autumn' ? 1.1 : 1) * (1 - 0.3 * z.quad);
  m.amb_wind *= (1 - 0.35 * room.closed) * (1 + 0.5 * z.stadium * (1 - gameOn(s))) + 0.3 * room.canyon * wind;

  m.amb_crowd = 0;
  const rush = sc.crowd?.rush ? 1.35 : 1;
  m.amb_throng = sc.crowd ? smoothstep(0.25, 1, crowd) * 0.75 * rush * (1 - sc.crowd.alarm * 0.8) : crowd * 0.8 * (1 - rain * 0.5);
  if (sc.recorded('amb_throng')) m.amb_throng *= 1 + 0.4 * city;
  m.amb_footfall = sc.crowd ? smoothstep(0.2, 1, sc.crowd.moving) * 0.55 * rush * (1 - 0.5 * Math.max(z.quad, z.park, z.homes)) * (rain > 0.3 ? 0.6 : 1) : 0;

  const recordedStreet = sc.recorded('amb_street');
  const bustle = clamp(Math.max(crowd, 0.35 * awake));
  m.amb_street = z.street * bustle * (recordedStreet ? 1.15 : 0) * (1 - rain * 0.5) + z.downtown * bustle * (recordedStreet ? 0.35 : 0);
  m.amb_highstreet = z.street * bustle * (recordedStreet ? 0.35 : 1.2) * (1 - rain * 0.6);
  m.amb_highstreet = Math.max(m.amb_highstreet, z.street * nightlife(s.hour) * 0.55);

  m.amb_quad = z.quad * day * (1 - rain * 0.8) * (winter ? 0.5 : 1) * (sc.recorded('amb_day') ? 0.5 : 0.85);
  m.amb_downtown = z.downtown * (0.7 + 0.5 * day) * (1 - rain * 0.3);
  m.amb_dorms = z.dorm * (0.3 + 0.7 * hours(s.hour, 10, 0.5, 2)) * (1 - rain * 0.6) * (1 - 0.5 * z.street);
  m.amb_suburb = Math.max(z.homes, z.park * 0.6 * (1 - z.quad)) * (0.4 + 0.6 * day) * (winter ? 0.5 : 1) * (1 - rain * 0.6);

  m.amb_water = 0;
  m.amb_construction *= 0.35;

  const v = at.venue;
  const bowl = v && v.inside && !v.indoor ? gameOn(s) * v.size : 0;
  m.amb_bowl = sc.recorded('amb_stadium') ? 0 : bowl;
  m.amb_stadium = sc.recorded('amb_stadium') ? bowl * 0.9 : 0;

  m.amb_overpass = droneOf(room.cover);
  const lid = 1 - 0.35 * room.cover;
  for (const k of ['amb_rain', 'amb_rain_heavy', 'amb_leaves', 'amb_day']) m[k] *= lid;
  for (const k in m) m[k] = clamp(m[k], 0, 1.3);
  return capBeds(m);
}

export interface Placed { key: string; name: string; at: { x: number; y: number; z: number }; level: number; range?: number; cutoff?: number; gender?: Gender }

export function placedMix(s: Surroundings, sc: Scene, listener: { x: number; y: number; z: number }): Placed[] {
  const out: Placed[] = [], a = sc.at, rain = s.rain ?? rainOf(s.weather), wind = s.wind ?? windOf(s.weather);
  const fair = goodWeather(s, sc.season), late = nightlife(s.hour), frozen = sc.season === 'winter' || s.weather === 'snow' ? 0.4 : 1;
  const fade = (d: number, near: number, far: number) => 1 - smoothstep(near, far, d);
  const put = (key: string, name: string, at: Placed['at'], level: number, o: Partial<Placed> = {}) => { if (level > 0.04) out.push({ key, name, at, level, ...o }); };

  if (a.creek) put('creek', 'amb_brook', a.creek.at, fade(a.creek.dist, 25, 42) * frozen * (1 + rain * 0.3), { range: 8 });
  if (a.pond) put('pond', sc.recorded('amb_water') ? 'amb_water' : 'amb_pond', a.pond.at, fade(a.pond.dist, 22, 42) * frozen, { range: 7 });

  const v = a.venue, game = gameOn(s);
  if (v) {
    const dx = v.at.x - listener.x, dz = v.at.z - listener.z, d = Math.hypot(dx, dz) || 1, far = Math.max(0, v.dist);
    const k = clamp(far + 15, 10, 120) / d, at = { x: listener.x + dx * k, y: listener.y + Math.min(25, Math.max(5, v.at.y - listener.y)), z: listener.z + dz * k };
    const cutoff = lerp(9000, 1600, smoothstep(0, 300, far));
    if (v.indoor) put('venue', sc.recorded('amb_stadium') ? 'amb_stadium' : 'amb_bowl', at, hours(s.hour, 18, 22, 1) * 0.6 * fade(far, 20, 120), { range: 60, cutoff: 500 });
    else {
      if (!v.inside) put('venue', sc.recorded('amb_stadium') ? 'amb_stadium' : 'amb_bowl', at, game * (0.5 + 0.9 * v.size) * fade(far, 60, 120 + 260 * v.size), { range: 90, cutoff });
      if (v.size > 0.7) {
        const spell = smoothstep(0.35, 0.6, 0.5 + 0.5 * Math.sin((s.hour * Math.PI * 2) / 1.5));
        put('drumline', 'amb_drumline', at, game * spell * 0.8 * fade(far, 80, 320), { range: 60, cutoff: cutoff * 0.8 });
      }
    }
  }
  if (a.bar) put(`bar:${a.bar.id}`, 'amb_nightlife', a.bar.at, fade(a.bar.dist, 30, 60) * Math.max(late, 0.5 * hours(s.hour, 17, 20.5)) * 1.1, { range: 7, cutoff: 1400 });
  if (a.patio) put(`patio:${a.patio.id}`, 'amb_crowd_group', a.patio.at, fade(a.patio.dist, 25, 40) * hours(s.hour, 11.5, 22.5) * fair * 0.8, { range: 6 });
  if (a.food) put(`food:${a.food.id}`, 'amb_sizzle_vent', a.food.at, fade(a.food.dist, 15, 30) * hours(s.hour, 10.5, 23) * 0.8);
  if (a.vent) put(`vent:${a.vent.id}`, 'amb_exhaust', a.vent.at, fade(a.vent.dist, 14, 24) * 0.8);
  if (a.flag) put(`flag:${a.flag.id}`, 'amb_flag', a.flag.at, fade(a.flag.dist, 25, 40) * clamp(0.3 + wind * 2.5));
  if (a.window) put(`window:${a.window.id}`, 'amb_neighbour', a.window.at, fade(a.window.dist, 45, 80) * hours(s.hour, 15, 1, 1.5) * a.zones.dorm * 0.7, { range: 10 });
  if (a.works) put(`works:${a.works.id}`, 'amb_construction', a.works.at, s.hour > 7 && s.hour < 18 ? fade(a.works.dist, 50, 90) * daytime(s) * 0.8 : 0, { range: 30 });
  return out;
}

export interface Seal { amb: number; sfx: number; tau: number }

const CABIN: Record<string, [number, number]> = { bus: [0.5, 0.3], truck: [0.5, 0.3], firetruck: [0.45, 0.25], van: [0.55, 0.35], sports: [0.5, 0.3], ambulance: [0.5, 0.3] };

export function sealOf(s: Surroundings, sc: Scene): Seal {
  if (s.indoor) {
    const swing = 0.45 * (1 - smoothstep(0.2, 1.4, sc.since));
    const leak = Math.max(swing, sc.doorway * 0.25);
    const m = clamp(s.indoor.muffle - leak);
    return { amb: m, sfx: m, tau: sc.since < 2 ? 0.45 : 0.6 };
  }
  if (sc.cabin) {
    const c = sc.cabin, [amb, sfx] = CABIN[c.kind] ?? [0.62, 0.4];
    if (sc.since < 0.5) return { amb: 0.1, sfx: 0.05, tau: 0.15 };
    if (c.doors) return { amb: 0.2, sfx: 0.1, tau: 0.3 };
    const k = c.inside ? 1.2 : 1;
    return { amb: clamp(amb * k + 0.1 * smoothstep(10, 30, c.speed)), sfx: clamp(sfx * k), tau: 0.12 };
  }
  return { amb: 0, sfx: 0, tau: sc.since < 2 ? 0.3 : 0.25 };
}

export type Room = 'room' | 'hall' | 'street' | 'underpass';
export interface Reverb { kind: Room; wet: number;   taps: { delay: number; gain: number; dx: number; dz: number }[]; feedback: number; tone: number }

export function reverbOf(s: Surroundings, sc: Scene): Reverb {
  if (s.indoor) {
    const r = s.indoor.reverb, big = r >= 0.6;
    const d = big ? 0.03 : 0.009;
    return { kind: big ? 'hall' : 'room', wet: r, feedback: 0, tone: 5000, taps: [{ delay: d + 0.004, gain: 0.22, dx: -1, dz: 0.3 }, { delay: d * 1.6 + 0.006, gain: 0.18, dx: 1, dz: 0.2 }, { delay: d * 2.4 + 0.008, gain: 0.12, dx: 0.2, dz: -1 }] };
  }
  const e = sc.room, v = sc.at.venue, z = sc.at.zones;
  const inBowl = v?.inside && !v.indoor ? 1 : e.bowl;
  const soft = 1 - 0.4 * Math.max(z.quad, z.park, z.homes) - (s.weather === 'snow' ? 0.4 : 0);
  const muff = sc.cabin ? 0.6 : 1;
  if (e.cover > UNDERPASS) {
    const d = (2 * e.clearance) / 343, g = e.cover * muff;
    const side = e.walls.slice(0, 2);
    return {
      kind: 'underpass', wet: g, feedback: 0.45 * g, tone: 3800,
      taps: [
        { delay: clamp(d, 0.012, 0.08), gain: 0.4 * g, dx: -0.5, dz: 1 },
        ...[0, 1].map((i) => ({ delay: clamp((2 * (side[i]?.dist ?? 5 + i * 2)) / 343, 0.018, 0.12), gain: 0.35 * g, dx: side[i]?.dx ?? 1, dz: side[i]?.dz ?? -0.4 })),
      ],
    };
  }
  const taps = e.walls.filter((w) => w.dist > 2).map((w) => ({
    delay: (2 * w.dist) / 343, dx: w.dx, dz: w.dz,
    gain: 0.42 * clamp(0.35 + w.height / Math.max(8, w.dist)) * (1 / (1 + w.dist / 25)) * (0.7 + 0.6 * e.canyon) * soft * muff,
  }));
  if (inBowl > 0.5 && v) return { kind: 'hall', wet: 0.5 * v.size * muff, taps, feedback: 0.15, tone: 2500 };
  return { kind: 'street', wet: (clamp(0.06 + e.closed * 0.4 + e.canyon * 0.45) * soft + e.cover) * muff, taps, feedback: 0.1 + 0.35 * e.canyon, tone: 3200 };
}

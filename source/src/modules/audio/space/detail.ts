import type { V3 } from '../../../core/physics.ts';
import { clamp, pick, smoothstep, type Rng } from '../dsp.ts';
import { rainOf, windOf, type Surroundings } from '../model.ts';
import { placeGender, roleGender, type Gender } from '../../characters/api.ts';
import { knownVoice, personGender, seedOf, sharedGender } from '../../player/voice/gender.ts';
import type { Register } from '../mixer.ts';
import { standIn } from '../recorded/tuning.ts';
import { speaker, unseenSpeaker } from '../voice/speakers.ts';
import { isWalking, type CrowdState, type Person } from './crowd.ts';
import { gameOn, goodWeather, hours, nightlife, type Scene } from './scene.ts';
import type { Source } from './zones.ts';

export interface Cue { name: string; at: V3; volume: number; range?: number; pitch?: number; voice?: Register; gender?: Gender; carry?: number; cutoff?: number }
interface Option { w: number; make: () => Cue }

export interface DetailWorld { l: V3; tree?: () => V3 | null; last: Map<string, number>; now: number;   real?: (name: string) => boolean; gender?: (p: Person) => Gender }

const SPORT: [RegExp, string][] = [[/basketball/, 'sport_dribble'], [/tennis|pickleball/, 'sport_rally'], [/baseball|softball/, 'sport_bat'], [/soccer|football|hockey|volleyball|multi/, 'sport_calls'], [/running|athletics/, 'sport_calls']];

const VARIED: Record<string, string> = { talk: 'life_talk', laugh: 'life_laugh', whoop: 'life_whoop', bird: 'bird', crow: 'crow', sparrows: 'campus_sparrows', geese: 'campus_geese', owl: 'owl', waterfowl: 'duck', frogs: 'frog', bar: 'life_laugh', window: 'life_laugh', dog: 'dog_bark', roar: 'bowl_roar' };

const nearer = <P extends { position: V3 }>(l: V3, a: P, b: P): P => (Math.hypot(a.position.x - l.x, a.position.z - l.z) <= Math.hypot(b.position.x - l.x, b.position.z - l.z) ? a : b);

const teamVoice = (s: Source) => { const g = placeGender(s.name, s.kind) ?? roleGender(s.kind); return g ? { gender: g } : {}; };
function barVoice(s: Source, rng: Rng) {
  const g = placeGender(s.name);
  if (rng() < 0.5) return { name: 'life_whoop', ...(g && { gender: g }) };
  return { name: 'life_laugh', ...unseenSpeaker(s.id, g) };
}

export function chooseDetail(s: Surroundings, sc: Scene, crowd: CrowdState | null, rng: Rng, w: DetailWorld): Cue | null {
  const real = w.real ?? (() => false);
  const sung = w.real && sc.recorded('amb_day') ? 0.8 : 1;
  const { l } = w, a = sc.at, z = a.zones, rain = s.rain ?? rainOf(s.weather), wind = s.wind ?? windOf(s.weather);
  const day = 1 - s.night, fair = goodWeather(s, sc.season), cold = sc.season === 'winter' || s.weather === 'snow';
  const city = Math.max(z.street, z.downtown), awake = hours(s.hour, 9, 21.5, 1.5), evening = Math.max(hours(s.hour, 18, 24), nightlife(s.hour));
  const r = (lo: number, hi: number) => lo + rng() * (hi - lo);
  const around = (lo: number, hi: number, up = 0): V3 => { const t = rng() * Math.PI * 2, d = r(lo, hi); return { x: l.x + Math.cos(t) * d, y: l.y + up, z: l.z + Math.sin(t) * d }; };
  const toward = (p: V3, max: number, up = 0): V3 => { const dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, max / d); return { x: l.x + dx * k, y: l.y + up, z: l.z + dz * k }; };
  const jitter = (src: Source, m: number, up = 0): V3 => ({ x: src.at.x + r(-m, m), y: src.at.y + up, z: src.at.z + r(-m, m) });
  const perch = () => w.tree?.() ?? (w.real ? around(10, 28, 7) : around(12, 40, 7));
  const offered = (n: string) => !w.real || !standIn(n, real);

  const opts: Option[] = [];
  const opt = (weight: number, key: string, make: () => Cue, rest = 0) => {
    const kind = w.real && VARIED[key];
    if (w.now - (w.last.get(key) ?? -1e9) >= rest) opts.push({ w: weight, make: () => { w.last.set(key, w.now + (kind ? rng() * rest * 0.8 : 0)); return make(); } });
  };

  if (wind > 0.45) opt(0.4 * wind, 'gust', () => ({ name: 'gust', at: around(8, 20, 3), volume: 0.8 }));
  opt(0.8 * sc.room.cover * (rain > 0.05 ? 1.5 : 0.5), 'drip', () => ({ name: 'passage_drip', at: around(2, 7, -1), volume: 0.8 }));

  const talkers = crowd ? crowd.groups.flatMap((g) => g.talkers) : [];
  if (talkers.length && crowd!.alarm < 0.4) {
    const of = w.gender ?? ((p: Person) => personGender(p));
    const who = () => { const p = w.real ? nearer(l, pick(rng, talkers), pick(rng, talkers)) : pick(rng, talkers); return { at: { x: p.position.x, y: p.position.y + 1.6, z: p.position.z }, ...speaker(seedOf(p) ?? p.id, of(p), knownVoice(p, of(p))) }; };
    const group = () => {
      const p = pick(rng, talkers), g = crowd!.groups.find((k) => k.talkers.includes(p)), all = sharedGender((g?.members ?? [p]).map(of));
      return { at: { x: p.position.x, y: p.position.y + 1.6, z: p.position.z }, ...(all && { gender: all }) };
    };
    const busy = clamp(0.4 + talkers.length / 12), lively = 0.3 + 0.7 * Math.max(z.quad, z.dorm, z.street, z.stadium * day);
    const talk = real('life_talk'), laugh = real('life_laugh');
    opt((w.real ? 0.9 : 1.6) * busy, 'talk', () => ({ name: 'life_talk', ...who(), volume: talk ? r(0.85, 1.1) : 0.75, range: talk ? 7 : 5 }), w.real ? 6 : 1.5);
    opt((w.real ? 0.3 : 0.55) * busy * lively * (0.6 + 0.6 * evening), 'laugh', () => ({ ...who(), name: 'life_laugh', volume: laugh ? r(0.7, 0.9) : 0.7, range: laugh ? 9 : undefined }), w.real ? 30 : 10);
    if (offered('life_call')) opt(0.25 * lively * awake, 'call', () => ({ name: 'life_call', ...who(), volume: 0.6 }), 20);
    opt(0.3 * evening * Math.max(z.street, z.dorm), 'whoop', () => ({ name: 'life_whoop', ...group(), volume: w.real ? 0.55 : 0.6 }), w.real ? 35 : 30);
  }
  const walker = crowd?.near.filter(isWalking)[0];
  if (walker && z.quad < 0.5) opt(w.real ? 0.3 : 0.5, 'passer', () => ({ name: 'life_passer', at: { x: walker.position.x, y: walker.position.y + 0.2, z: walker.position.z }, volume: 0.7 }), w.real ? 10 : 6);

  const dawn = hours(s.hour, 6, 10, 1.5);
  const birds = day * fair * clamp(0.15 + s.green * 0.5 + z.quad * 0.5 + z.park * 0.5 + z.homes * 0.3 - city * 0.5 - z.stadium * 0.5) * (0.7 + 0.6 * dawn) * sung;
  const extra = (n: string, or: string) => (offered(n) ? n : or);
  const flock = ['campus_robin', 'campus_robin', 'campus_song', 'campus_song', extra('campus_chickadee', 'bird'), extra('bird_cardinal', 'bird'), dawn > 0.5 ? 'dove' : 'bird'];
  opt(birds * (w.real ? 0.8 : 1), 'bird', () => {
    let name = pick(rng, flock);
    for (let i = 0; w.real && i < 3 && w.now - (w.last.get(name) ?? -1e9) < 14; i++) name = pick(rng, flock);
    if (w.real) w.last.set(name, w.now);
    return { name, at: perch(), volume: real(name) ? r(0.75, 1.1) : r(0.5, 0.9) };
  }, w.real ? 4 : 2.5);
  opt(0.08 * birds * (cold ? 3 : 1), 'crow', () => ({ name: 'crow', at: perch(), volume: 0.6 }), 25);
  if (offered('squirrel')) opt(0.06 * birds, 'squirrel', () => ({ name: 'squirrel', at: perch(), volume: 0.7 }), 30);
  opt(0.35 * day * fair * Math.max(city, z.dorm * 0.4), 'sparrows', () => ({ name: city > 0.4 && rng() < 0.4 ? 'campus_pigeon' : 'campus_sparrows', at: around(8, 18, 4), volume: 0.7 }), 10);
  opt(0.1 * day * (sc.season === 'summer' ? 0.2 : 1) * (1 - rain) * (1 - city), 'geese', () => ({ name: 'campus_geese', at: around(40, 70, 40), volume: 0.7, carry: 0.8 }), real('campus_geese') ? 120 : 60);
  opt(0.08 * s.night * fair * Math.max(z.park, z.homes, s.green * 0.5) * (1 - city), 'owl', () => ({ name: 'owl', at: around(50, 90, 10), volume: 0.8, carry: 0.6 }), 40);

  const water = a.pond ?? a.creek;
  if (water) {
    const k = Math.max(z.creek, a.still);
    opt(0.5 * k * day * fair, 'waterfowl', () => ({ name: a.pond && rng() < 0.6 ? 'duck' : rng() < 0.25 ? 'duck' : 'campus_blackbird', at: jitter(water, 12, 1), volume: 0.7 }), 10);
    if (sc.season !== 'autumn' || a.pond) opt(0.8 * Math.max(k, 0.3) * s.night * fair, 'frogs', () => ({ name: rng() < 0.7 ? 'campus_peepers' : 'frog', at: jitter(water, 10), volume: 0.7 }), 8);
  }

  if (a.patio) opt(0.6 * awake * fair * (1 - a.patio.dist / 45), 'clatter', () => ({ name: 'city_clatter', at: jitter(a.patio!, 3), volume: 0.7, carry: 1 }), 8);
  if (a.bar) opt(0.6 * nightlife(s.hour), 'bar', () => ({ ...barVoice(a.bar!, rng), at: jitter(a.bar!, 2), volume: w.real ? 0.7 : 0.8, range: 12, carry: 1, cutoff: 3000 }), w.real ? 18 : 12);
  opt(0.1 * Math.max(z.street, city * 0.5) * awake * fair, 'roll', () => ({ name: 'city_rolling', at: around(15, 25, -1), volume: 0.6 }), 40);
  if (a.road) {
    const rd = a.road, along = () => { const o = r(-60, 60); return { x: rd.at.x + rd.dx * o, y: rd.at.y, z: rd.at.z + rd.dz * o }; };
    opt(0.35 * rd.weight * (0.5 + day * 0.5) * smoothstep(15, 50, rd.dist) * (1 - z.quad * 0.5), 'pass', () => ({ name: 'city_pass', at: along(), volume: 0.8 }), 10);
    opt(0.12 * rd.weight * day * Math.max(0.3, city), 'clunk', () => ({ name: 'city_manhole', at: along(), volume: 0.6 }), 30);
    opt(0.12 * (0.3 + city) * rd.weight, 'horn', () => ({ name: rng() < 0.8 ? 'distant_horn' : 'distant_siren', at: toward(along(), 150), volume: 0.8 }), 35);
  }
  opt(0.08 * z.downtown * hours(s.hour, 7, 17), 'beeper', () => ({ name: 'city_back_beeper', at: around(50, 80), volume: 0.7, carry: 0.5 }), 60);
  if (a.rail) opt(0.06, 'train', () => ({ name: rng() < 0.4 ? 'train_horn_crossing' : 'train_horn', at: toward(a.rail!.at, clamp(a.rail!.dist, 250, 800), 5), volume: clamp(1.1 - a.rail!.dist / 2500, 0.4, 1), carry: 1 }), 70);
  if (a.works && s.hour > 8 && s.hour < 17.5) opt(0.4 * day, 'hammer', () => ({ name: 'hammer', at: jitter(a.works!, 8), volume: 0.7 }), 12);

  opt(0.12 * z.quad * fair * hours(s.hour, 12, 20) * (crowd && crowd.count < 4 ? 0 : 1), 'strum', () => ({ name: 'quad_strum', at: talkers.length ? { x: talkers[0].position.x, y: talkers[0].position.y + 1, z: talkers[0].position.z } : around(15, 25), volume: 0.7 }), 60);
  if (a.window) opt(0.2 * z.dorm * evening * fair, 'window', () => ({ name: 'life_laugh', ...unseenSpeaker(a.window!.id, placeGender(a.window!.name)), at: jitter(a.window!, 5), volume: 0.6, range: 14, carry: 1, cutoff: 1800 }), 25);
  opt(0.12 * z.homes * (1 - rain), 'dog', () => ({ name: 'dog_bark', at: around(50, 100), volume: 0.6 }), 30);
  opt(0.15 * z.homes * clamp(wind * 3), 'chime', () => ({ name: 'yard_windchime', at: around(15, 25, 1), volume: 0.8 }), 30);
  if (sc.season !== 'winter') opt(0.06 * z.homes * fair * hours(s.hour, 10, 17), 'mower', () => ({ name: 'yard_mower', at: around(50, 80), volume: 0.7, carry: 0.5 }), 90);

  const v = a.venue;
  if (v && !v.indoor) {
    const g = gameOn(s) * (1 - smoothstep(50, 100 + 250 * v.size, v.dist)), size = 0.4 + 0.6 * v.size;
    const rim = () => (v.inside ? around(40, 70, 15) : toward(v.at, v.dist + 30, 15));
    const cutoff = 9000 - 7000 * smoothstep(0, 300, v.dist);
    const big = { carry: 1, cutoff, range: 80 };
    opt(0.9 * g * size, 'roar', () => ({ name: 'bowl_roar', at: rim(), volume: size * (real('bowl_roar') ? r(0.75, 1) : 1.1), ...big }), real('bowl_roar') ? 14 : 9);
    if (v.size > 0.7) {
      if (offered('bowl_chant')) opt(0.5 * g, 'chant', () => ({ name: 'bowl_chant', at: rim(), volume: 1, ...big }), 25);
      opt(0.4 * g, 'brass', () => ({ name: 'bowl_brass', at: rim(), volume: 0.9, ...big }), 30);
    }
  }
  const play = a.pitch && SPORT.find(([re]) => re.test(a.pitch!.kind));
  if (play && !(v && v.inside) && (!v || v.dist > 50 || play[1] !== 'sport_calls')) {
    const on = hours(s.hour, 14, 20, 1) * fair * (0.5 + 0.5 * Math.max(z.dorm, crowd ? crowd.level : 0.5));
    opt(0.6 * on, 'sport', () => ({ name: play[1], ...teamVoice(a.pitch!), at: jitter(a.pitch!, 10), volume: play[1] === 'sport_bat' ? 0.8 : 0.7 }), 10);
  }

  if (!opts.length) return null;
  let total = 0;
  for (const o of opts) total += o.w;
  let x = rng() * Math.max(total, 0.8);
  for (const o of opts) if ((x -= o.w) < 0) return o.make();
  return null;
}

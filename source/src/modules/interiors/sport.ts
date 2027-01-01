import type { InteriorRoom } from './api.ts';
import { vocab } from './catalog.ts';
import type { Kind } from './kinds.ts';

export type Sport = 'pool' | 'deck' | 'empty' | 'climbing' | 'rink' | 'cycle' | 'cardio' | 'mats' | 'yoga' | 'dance' | 'track'
  | 'tennis' | 'volleyball' | 'badminton' | 'pickleball' | 'racquetball' | 'squash' | 'football' | 'soccer' | 'baseball' | 'golf' | 'hitting' | 'turf' | 'livestock' | 'strength' | 'therapy';

const NAMED: [RegExp, Sport | 'basketball'][] = [
  [/basketball/, 'basketball'], [/(?<!table )\btennis/, 'tennis'], [/volleyball/, 'volleyball'], [/badminton/, 'badminton'], [/pickleball/, 'pickleball'],
  [/racquetball|racketball|\bhandball/, 'racquetball'], [/squash court|\bsquash\b/, 'squash'], [/football/, 'football'], [/soccer|futsal|field hockey|inline hockey/, 'soccer'],
  [/baseball|softball|\binfield|batting/, 'baseball'], [/\bgolf|putting|putt ?(lab|view)|chipping|short game/, 'golf'],
];
function named(text: string): Sport | 'basketball' | undefined {
  let at = Infinity, got: Sport | 'basketball' | undefined;
  for (const [re, s] of NAMED) { const i = text.search(re); if (i >= 0 && i < at) { at = i; got = s; } }
  return got;
}
const LIVESTOCK = /livestock|equine|equestrian|horse(s| riding| arena| show)?\b(?! ?shoe)|riding (arena|ring|hall)|rodeo/;

const SETS: Record<string, Sport> = {
  pool: 'pool', swimming_pool: 'pool', natatorium: 'pool', pool_deck: 'deck', climbing_wall: 'climbing', climbing: 'climbing', climbing_gym: 'climbing', bouldering: 'climbing',
  ice_rink: 'rink', rink: 'rink', cycle_studio: 'cycle', cycling_studio: 'cycle', spin_studio: 'cycle', cardio_room: 'cardio',
  yoga_studio: 'yoga', group_fitness: 'yoga', fitness_studio: 'yoga', combat_room: 'mats', mat_room: 'mats', wrestling_room: 'mats', martial_arts: 'mats', gymnastics_gym: 'mats',
  dance_studio: 'dance', indoor_track: 'track',
  tennis_court: 'tennis', volleyball_court: 'volleyball', badminton_court: 'badminton', pickleball_court: 'pickleball', racquetball_court: 'racquetball', squash_court: 'squash',
  football_field: 'football', soccer_field: 'soccer', baseball_field: 'baseball', batting_cages: 'baseball', golf_green: 'golf', golf_range: 'hitting', turf_field: 'turf', livestock_arena: 'livestock',
  weight_room: 'strength', therapy_gym: 'therapy',
};

export function sportOf(r: Pick<InteriorRoom, 'kind' | 'name' | 'use' | 'furnishingSet' | 'furnishings'>, kind: Kind): Sport | undefined {
  const raw = vocab(r.kind ?? ''), set = r.furnishingSet ? vocab(r.furnishingSet) : raw;
  const name = (r.name ?? '').toLowerCase(), about = `${name} ${(r.use ?? '').toLowerCase()}`;
  const has = new Set(Array.isArray(r.furnishings) ? r.furnishings.map((f) => vocab(f?.item ?? '')) : []);
  const any = (re: RegExp) => [...has].some((q) => re.test(q));
  const known = Object.hasOwn(SETS, set) ? SETS[set] : undefined;
  if (known === 'pool') return /\bformer\b|disused/.test(about) ? 'empty' : 'pool';
  if (known && (known !== 'dance' || set !== raw)) return known;
  if (set !== raw) return undefined;
  if (known === 'dance') {
    if (has.has('ballet_barre') || /repertoire|repertory|technique|choreograph/.test(about)) return 'dance';
    if (/cycling|cycle studio|spin studio/.test(name)) return 'cycle';
    return !/dance/.test(name) && (/yoga|pilates|stretch|meditation|fitness|multi.?purpose/.test(about) || has.has('yoga_mat')) ? 'yoga' : 'dance';
  }
  if (raw === 'other' || kind === 'game_room' || raw === 'event_hall') {
    if (/hitting bays?|driving range/.test(about)) return 'hitting';
    if (/golf simulator|\bputting\b|putt ?(lab|view)/.test(about) || has.has('golf_simulator')) return 'golf';
    return /(for|used for) group fitness/.test(about) ? 'yoga' : undefined;
  }
  if (raw === 'treatment_room' && /therapy gym/.test(name)) return 'therapy';
  if (kind === 'gym') {
    if (has.has('gymnastics_apparatus') || /gymnastics|wrestling/.test(name)) return 'mats';
    if (LIVESTOCK.test(about)) return 'livestock';
    const said = named(name) ?? named(about);
    if (said) return said === 'basketball' ? undefined : said;
    if (has.has('batting_cage')) return 'baseball';
    if (/rehab|therapy|athletic training/.test(name)) return 'therapy';
    if (raw === 'indoor_field' || has.has('turf_field')) return has.has('goal') ? 'soccer' : 'turf';
    if (has.has('basketball_hoop')) return undefined;
    if (has.has('goal') || /\bmac\b|multi.?activity/.test(about)) return 'soccer';
    return has.has('net') ? 'volleyball' : undefined;
  }
  if (kind !== 'fitness') return undefined;
  const lifts = any(/rack|weight|bench_press/);
  if (has.has('wrestling_mat') || /combat|wrestl|judo|j[iu]u.?jitsu|martial|karate|taekwondo|dojo|boxing|gracie/.test(name) || /tactics training/.test(about)) return 'mats';
  if (/throwing|batting/.test(name)) return 'baseball';
  if (/therapy|rehab/.test(name) || (has.has('massage_table') && !lifts && !has.has('treadmill'))) return 'therapy';
  if (/\bcycl|\bspin(ning)?\b/.test(name)) return 'cycle';
  if (/yoga|pilates|stretching|meditation|aerobics|group (fitness|exercise)|multi.?purpose|\bmind.?body/.test(name)) return 'yoga';
  if (lifts) return any(/treadmill|exercise_bike/) ? undefined : 'strength';
  if (has.has('yoga_mat') && !has.has('exercise_bike') && !has.has('treadmill')) return 'yoga';
  if (has.has('exercise_bike') && !any(/treadmill|rowing|table|mat/)) return 'cycle';
  if (/cardio/.test(name)) return 'cardio';
  if (!Array.isArray(r.furnishings) && /^weight room/.test(name || about.trim())) return 'strength';
  return undefined;
}

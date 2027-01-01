import { SOUNDS, type SoundDef } from './catalog.ts';
import { surfaceOf } from './sounds.ts';
import './loops.ts';
import './space/recipes.ts';
import './nbridge1/rain-sound.ts';
import './score/stingers.ts';
import './nport2/riders-sound.ts';
import './action/recipes.ts';
import './action/extra-recipes.ts';
import { isScoreEntry } from './adaptive/entry.ts';
import './action/fight-recipes.ts';
import './nport2/cycle-sound.ts';
import './phone-sound/recipes.ts';
import './move-kazoo/sounds.ts';

export { SOUNDS, renderSound, type SoundDef } from './catalog.ts';
export { SURFACES, type Surface } from './sounds.ts';
export { surfaceOf };
export { ENGINES, MOPED, MOPED_BANDS, engineBaseRpm, type EngineSpec } from './loops.ts';

export const ALIASES: Record<string, string> = {
  footstep: 'step_concrete', step: 'step_concrete', whoosh: 'swing', hit: 'punch', damage: 'hurt', fall: 'land',
  honk: 'horn', collision: 'crash', impact: 'impact_soft', bump: 'crash_light', glass: 'glass_break', explode: 'explosion', skid: 'screech', start: 'activity_start', tick: 'countdown', go: 'countdown_go', bus_door_open: 'bus_door', bus_stop_chime: 'bus_chime', skid_short: 'tire_chirp',
  brakes: 'bus_brake', air_brake: 'bus_brake', airbrake: 'bus_brake', bus_brakes: 'bus_brake', stop_request: 'bus_chime', chime_bus: 'bus_chime',
  car_door_close: 'car_door', ignition: 'engine_start',
  money: 'cash', coin: 'coins', earn: 'cash', purchase: 'buy', spend: 'pay', register: 'cash', kaching: 'cash',
  ui_click: 'click', button: 'click', ui_hover: 'hover', confirm: 'select', accept: 'select', cancel: 'back', menu_open: 'open', menu_close: 'close', denied: 'error', fail: 'activity_fail',
  notification: 'notify', alert: 'notify', ping: 'notify', sms: 'message', text: 'message',
  success: 'activity_success', complete: 'activity_success', win: 'activity_success', mission_start: 'activity_start', mission_passed: 'activity_success', mission_complete: 'activity_success', mission_failed: 'activity_fail', lose: 'activity_fail',
  reward: 'unlock_reward', wasted: 'death', died: 'death', arrested: 'busted', escaped: 'wanted_clear',
  moped: 'engine_moped', chopper: 'helicopter', rotor: 'helicopter', helicopter_rotor: 'helicopter',
  siren_loop: 'siren', wail: 'siren', yelp: 'siren_yelp', skid_loop: 'skid',
  day: 'amb_day', night: 'amb_night', crickets: 'amb_night', crowd: 'amb_crowd', traffic: 'amb_traffic', wind: 'amb_wind', rain: 'amb_rain', room: 'amb_room', room_tone: 'amb_room', water: 'amb_water',
  engine: 'engine_sedan', voice: 'chatter', talk: 'chatter',
  item: 'pickup', pickup_item: 'pickup', door_shut: 'door_close', footsteps: 'step_concrete', chime: 'bell', tower_bell: 'bell',
};

const FAMILY: Record<string, string> = {};
const fam = (f: string, names: string) => names.split(' ').forEach((n) => (FAMILY[n] = f));
fam('door', 'door door_open door_close door_heavy door_auto door_metal shop_bell');
fam('car_door', 'car_door car_door_open');
fam('start', 'engine_start_sport engine_stop_sport engine_start engine_start_heavy engine_start_small engine_stop');
fam('money', 'cash pay coins buy');
fam('hit', 'punch punch_heavy kick block hurt crash_body');
fam('crash', 'crash crash_light crash_heavy crash_bike crash_body glass_break');
fam('horn', 'horn horn_double horn_long horn_truck horn_moped horn_scooter bike_bell');
fam('bus', 'bus_door bus_door_close bus_chime fare_beep');
fam('siren', 'siren_chirp siren_blip');
fam('swing', 'swing');
fam('cue', 'checkpoint objective');
fam('ui', 'click select back open close tab toggle map_open map_close phone_open phone_close pause unpause');
fam('stinger', 'activity_start activity_success activity_fail level_up unlock_reward wanted wanted_clear busted death home sleep race_start');
export const familyOf = (name: string) => (Object.hasOwn(FAMILY, name) ? FAMILY[name] : name);

export function normName(n: string) {
  return String(n).trim().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[\s\-.:/]+/g, '_');
}

export function resolve(name: string, loop = false): SoundDef | undefined {
  const n = normName(name);
  const alias = (k: string) => (Object.hasOwn(ALIASES, k) ? SOUNDS.get(ALIASES[k]) : undefined);
  const base = n.replace(/^(sfx|snd|sound|audio|ui)_/, '').replace(/^footsteps?_/, 'step_');
  let other: SoundDef | undefined;
  for (const t of [n, base, base.replace(/_v?\d+$/, ''), base.replace(/s$/, '')]) {
    const cands = [SOUNDS.get(t), alias(t)];
    if (loop) cands.push(SOUNDS.get(`${t}_loop`), SOUNDS.get(`${t}_hold`), SOUNDS.get(`amb_${t}`));
    for (const d of cands) { if (d && !!d.loop === loop) return d; other ??= d; }
    if (Object.hasOwn(CLIP_NAMES, t)) other ??= SOUNDS.get(CLIP_NAMES[t]);
  }
  return other;
}

export interface ClipEntry { id: string; name?: string; subcategory?: string; tags?: string[]; path?: string; audio?: { loop?: boolean; duration_s?: number; spatial?: boolean } | null; extra?: Record<string, unknown> | null }

const STOP = new Set(['audio', 'aud', 'snd', 'sfx', 'sound', 'fx', 'loop', 'looping', 'looped', 'seamless', 'mono', 'stereo', 'var', 'variant', 'variation', 'v', 'a', 'b', 'c', 'd', 'amb', 'ambience', 'ambient', 'ambiance', 'bed', 'atmo', 'atmosphere', 'atmos', 'bg', 'foley', 'clip', 'ogg', 'generic', 'oneshot', 'on', 'the', 'of', 'env', 'generated']);
const SYN: Record<string, string> = {
  footstep: 'step', footsteps: 'step', steps: 'step', foot: 'step', walk: 'step', walking: 'step',
  honk: 'horn', honking: 'horn', collision: 'crash', collisions: 'crash', vehicle: 'car', automobile: 'car', motor: 'engine',
  closing: 'close', shut: 'close', closed: 'close', opening: 'open', opens: 'open', closes: 'close',
  sidewalk: 'concrete', pavement: 'concrete', cement: 'concrete', stone: 'concrete', cobblestone: 'brick', cobble: 'brick', pavers: 'brick',
  wooden: 'wood', hardwood: 'wood', parquet: 'wood', earth: 'dirt', soil: 'dirt', mud: 'dirt', marble: 'tile', leaf: 'leaves',
  money: 'cash', coin: 'coins', kaching: 'cash', purchase: 'buy',
  brakes: 'brake', braking: 'brake', airbrake: 'brake', pneumatic: 'air', skidding: 'skid', screech: 'skid', screeching: 'skid', squeal: 'skid', squealing: 'skid', tires: 'tire', tyre: 'tire', tyres: 'tire',
  buttons: 'button', btn: 'button', interface: 'ui', gui: 'ui', notification: 'notify',
  birds: 'bird', birdsong: 'bird', daytime: 'day', nighttime: 'night', crickets: 'cricket', people: 'crowd', crowds: 'crowd', murmur: 'crowd', walla: 'crowd',
  rainfall: 'rain', raining: 'rain', indoor: 'room', interior: 'room', indoors: 'room', roomtone: 'room', hvac: 'room',
  sirens: 'siren', splashing: 'splash', breaking: 'break', shatter: 'break', wail: 'siren', shattering: 'break', smash: 'break', broken: 'break',
  startup: 'start', starting: 'start', ignition: 'start', successful: 'success', passed: 'success', complete: 'success', completed: 'success', victory: 'success', failed: 'fail', failure: 'fail', lose: 'fail', defeat: 'fail',
  mission: 'activity', quest: 'activity', jingle: 'stinger',
  chimes: 'chime', bells: 'bell', bicycle: 'bike', small: 'light', large: 'heavy', big: 'heavy',
  cars: 'car', doors: 'door', hits: 'hit', punches: 'punch', punching: 'punch', thunderclap: 'thunder', urban: 'city',
};

function tokens(s: string) {
  const out = new Set<string>();
  for (let w of normName(s).split('_')) {
    if (!w || /\d/.test(w) || STOP.has(w)) continue;
    if (Object.hasOwn(SYN, w)) w = SYN[w];
    out.add(w);
  }
  return out;
}

const SIGS: Record<string, string[]> = {
  step_concrete: ['step', 'step concrete'], step_asphalt: ['step asphalt', 'step road'], step_brick: ['step brick'], step_grass: ['step grass'], step_dirt: ['step dirt'],
  step_gravel: ['step gravel'], step_sand: ['step sand'], step_snow: ['step snow'], step_wood: ['step wood'], step_tile: ['step tile'], step_carpet: ['step carpet'], step_metal: ['step metal'], step_water: ['step water'], step_leaves: ['step leaves'],
  horn: ['horn', 'car horn'], horn_truck: ['truck horn', 'bus horn'], bike_bell: ['bike bell'], horn_hold: ['horn', 'car horn', 'horn hold'], horn_truck_hold: ['truck horn', 'bus horn'],
  crash: ['crash', 'car crash'], crash_light: ['crash light'], crash_heavy: ['crash heavy'],
  glass_break: ['glass break'], car_door: ['car door'], car_door_open: ['car door open'], car_lock: ['car lock'],
  engine_start: ['engine start', 'car start'], engine_stop: ['engine stop'],
  bus_brake: ['air brake', 'bus brake', 'brake hiss', 'truck brake', 'brake release'], brake_squeal: ['brake skid'], bus_door: ['bus door'], bus_chime: ['bus chime', 'stop request', 'stop requested'],
  skid: ['skid', 'tire skid'], road_noise: ['road noise', 'tire roll'],
  siren: ['siren', 'police siren'], siren_yelp: ['siren yelp'], siren_hilo: ['siren hilo', 'siren hi lo'], siren_fire: ['fire siren', 'firetruck siren'], police_radio: ['police radio'],
  door: ['door'], door_open: ['door open'], door_close: ['door close'], knock: ['knock', 'door knock'], elevator_ding: ['elevator ding', 'elevator bell'],
  punch: ['punch', 'hit punch'], swing: ['swing', 'whoosh', 'swoosh'],
  cash: ['cash', 'cash register'], coins: ['coins'], buy: ['buy'],
  click: ['click', 'ui click', 'button'], hover: ['hover', 'rollover'], select: ['ui select', 'ui confirm'], back: ['ui back', 'ui cancel'], open: ['ui open', 'menu open'], close: ['ui close', 'menu close'], error: ['ui error'], notify: ['notify', 'ui notify'],
  activity_start: ['activity start'], activity_success: ['activity success', 'stinger success'], activity_fail: ['activity fail', 'stinger fail'], checkpoint: ['checkpoint'],
  countdown: ['countdown'], thunder: ['thunder'], bird: ['bird', 'bird chirp'], dog_bark: ['dog bark', 'dog'],
  amb_day: ['day', 'bird', 'park'], amb_night: ['night', 'cricket'], amb_crowd: ['crowd'], amb_traffic: ['traffic', 'city'], amb_wind: ['wind'], amb_rain: ['rain'], amb_rain_heavy: ['rain heavy', 'storm'],
  amb_water: ['water', 'river', 'stream', 'creek'], amb_room: ['room', 'room tone'], amb_office: ['office'], amb_library: ['library'], amb_cafe: ['cafe', 'restaurant', 'cafeteria'], amb_bar: ['bar', 'pub'], amb_shop: ['shop', 'store'], amb_stadium: ['stadium'], amb_construction: ['construction'],
  engine_sedan: ['engine', 'car engine', 'engine idle'], engine_bus: ['bus engine'], engine_truck: ['truck engine', 'diesel engine', 'diesel'], engine_sports: ['sports engine', 'sport engine'],
  fountain: ['fountain'], helicopter: ['helicopter', 'helicopter rotor', 'rotor'], engine_bus_electric: ['bus electric'], fire: ['fire crackle', 'campfire'],
};
const SIGNATURES: [SoundDef, Set<string>][] = [];
for (const d of SOUNDS.values()) {
  const list = SIGS[d.name] ?? [];
  const own = tokens(d.name);
  if (own.size >= 2) SIGNATURES.push([d, own]);
  for (const s of list) SIGNATURES.push([d, tokens(s)]);
}
const FILLER = new Set(['car', 'ui', 'stinger', 'idle', 'medium', 'single', 'short', 'normal', 'default', 'distant', 'outdoor', 'nature', 'weather', 'dry', 'soft', 'hard', 'run', 'running', 'calm', 'busy', 'tone', 'police', 'air', 'hiss', 'tire', 'menu', 'room', 'city', 'campus', 'low', 'high', 'rpm', 'close']);

export function clipStem(id: string) {
  return normName(id).replace(/^(audio|aud|snd|sfx|sound)_/, '').replace(/_(v|var|take)?\d+$/, '').replace(/_(loop|looped)$/, '');
}

const CLIP_NAMES: Record<string, string> = {
  hit: 'hurt', hit_wood: 'impact_wood', hit_metal: 'impact_metal', road_roll: 'road_noise', bike_freewheel: 'engine_bike',
  train_horn_far: 'train_horn', crosswalk_chirp: 'crosswalk_loop', crowd_cheer: 'cheer', quad_day: 'amb_day', campustown: 'amb_street',
  thunderstorm: 'amb_rain_heavy', dining_hall: 'amb_cafe', altgeld_bell: 'bell', door_glass_open: 'door_heavy', door_glass_close: 'door_heavy',
  switch_on: 'light_switch', switch_off: 'light_switch', elevator_open: 'elevator_door', elevator_close: 'elevator_door', register: 'buy',
  register_classic: 'cash', keyboard_typing: 'typing_loop', keyboard_key: 'type',
};

export function matchClip(e: ClipEntry): string | undefined {
  if (isScoreEntry(e)) return undefined;
  const explicit = e.extra?.sound;
  if (typeof explicit === 'string') return resolve(explicit, !!e.audio?.loop)?.name;
  const raw = normName(e.id).replace(/^(audio|aud|snd|sfx|sound|amb)_/, '').replace(/_\d+$/, '');
  const stem = clipStem(e.id), sub = e.subcategory ? normName(e.subcategory) : '';
  const loop = !!(e.audio?.loop ?? /(^|_)(loop|amb|ambience|ambient)(_|$)/.test(normName(e.id)));
  if (typeof e.extra?.surface === 'string' && /step/.test(`${stem} ${sub}`)) {
    const s = surfaceOf(e.extra.surface);
    if (s && !loop) return `step_${s}`;
  }
  const exact = (k: string) => {
    k = k.replace(/^ui_/, '');
    for (const c of loop ? [k, `amb_${k.replace(/^(amb|ambience|ambient)_/, '')}`, `${k}_hold`, `${k}_loop`] : [k]) {
      const d = SOUNDS.get(c);
      if (d && !!d.loop === loop) return d.name;
      const a = Object.hasOwn(ALIASES, c) ? SOUNDS.get(ALIASES[c]) : undefined;
      if (a && !!a.loop === loop) return a.name;
    }
    return undefined;
  };
  if (Object.hasOwn(CLIP_NAMES, raw)) return CLIP_NAMES[raw];
  const hit = exact(stem) ?? fuzzy(tokens(stem), loop);
  if (hit || !sub) return hit;
  const st = tokens(sub);
  const both = fuzzy(tokens(`${stem}_${sub}`), loop) ?? (exact(sub) && [...tokens(stem)].every((w) => st.has(w) || FILLER.has(w)) ? exact(sub) : undefined);
  return both;
}

function fuzzy(t: Set<string>, loop: boolean) {
  let best: string | undefined, score = 0;
  for (const [d, sig] of SIGNATURES) {
    if (!!d.loop !== loop || sig.size <= score) continue;
    let all = true;
    for (const w of sig) if (!t.has(w)) { all = false; break; }
    if (!all) continue;
    for (const w of t) if (!sig.has(w) && !FILLER.has(w)) { all = false; break; }
    if (all) { best = d.name; score = sig.size; }
  }
  return best;
}

export function isMusicClip(e: ClipEntry) {
  if (isScoreEntry(e)) return false;
  return /(^|_)(music|radio|song|track)(_|$)/.test(normName(`${e.subcategory ?? ''}`)) || /^(audio_|aud_|snd_|sfx_)?(music|radio_music)_/.test(normName(e.id));
}

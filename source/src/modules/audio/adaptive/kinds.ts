
export type Flavor = 'sport' | 'rescue' | 'race' | 'roam';

export interface Profile {
  style: 'own' | 'calm' | 'job' | 'rush' | 'hunt' | 'beats';
  base: number;
  flavor?: Flavor;
  stepwise?: boolean;
  reads?: boolean;
}

const P = (style: Profile['style'], base = 0.5, flavor?: Flavor): Profile => ({ style, base, flavor });
const game = (base = 0.5): Profile => ({ ...P('job', base, 'sport'), stepwise: true });
const errand = (base = 0.45): Profile => ({ ...P('job', base, 'roam'), stepwise: true });

export const KINDS: Record<string, Profile> = {
  intro: P('calm'), tour: P('calm'), photo: P('calm'), collectibles: P('calm'),
  delivery: P('job'), taxi: P('job', 0.45, 'roam'),
  dash: P('rush', 0.68), street_race: P('rush', 0.68, 'race'), bike_race: P('rush', 0.62, 'sport'),
  stunt_challenge: P('rush', 0.68, 'race'), car_errand: P('job', 0.45, 'roam'),
  paramedic: P('rush', 0.58, 'rescue'), firefighter: P('rush', 0.6, 'rescue'), pursuit: P('hunt', 0.68), sparring: P('rush', 0.62, 'sport'),
  furniture_delivery: P('job', 0.42, 'roam'), parade_escort: P('job', 0.42, 'roam'),
  basketball: game(), disc_catch: game(), field_goals: game(0.4), riddle_quest: P('calm'), tour_guide: P('calm'), treasure_quest: P('calm'),
  lantern_event: P('calm'), orienteering_challenge: P('job', 0.5, 'sport'),
  parcel_favor: errand(0.5), item_search: P('calm'), study_scramble: errand(0.55), auto_repair: P('calm'), ride_request: P('job', 0.42, 'roam'),
  drumline: P('own'), bike_share: P('job', 0.45, 'roam'), bike_time_trial: P('rush', 0.62, 'sport'),
  stoplight_challenge: P('rush', 0.7, 'race'), friendly_sprint: P('rush', 0.62, 'sport'),
  driving_school: P('job', 0.45, 'roam'), precision_parking: P('job', 0.45),
  story: { ...P('beats', 0.5, 'roam'), stepwise: true, reads: true },
};

const RACE = /(^|[_-])(race|racing|rally|sprint|dash|drift|stunt|trial|circuit|derby|rush|time_?attack|kart)/i;
const PURSUIT = /(^|[_-])(chase|pursu|escape|getaway|heist|flee|manhunt|evade|fight|brawl|bounty|patrol)/i;
const RESCUE = /(^|[_-])(rescue|emergenc|medic|paramedic|ambulance|fire(?!work))/i;
const SPORT = /(^|[_-])(ball|basket|soccer|football|frisbee|disc|golf|sport|hoops|baseball|tennis|minigame|skat|trick|scoot|cornhole|orienteer|parkour|obstacle)/i;
const ROAD = /(^|[_-])(road_?trip|roadtrip|trip|taxi|ride|lift|cruise|carpool|chauffeur|courier|parcel|favor|favour|convoy|escort|haul)/i;
const CALM = /(^|[_-])(intro|tour|photo|collect|discover|explor|sightsee|relax|errand|stroll|fish|scaveng|riddle|treasure|puzzle|search|guide|lantern|picnic|meditat)/i;
const STORY = /(^|[_-])(story|chapter|mission|episode)/i;

const guessed = new Map<string, Profile>();
export function profileOf(kind: string): Profile {
  if (Object.hasOwn(KINDS, kind)) return KINDS[kind];
  let p = guessed.get(kind);
  if (!p) { if (guessed.size > 200) guessed.clear(); guessed.set(kind, (p = guess(kind))); }
  return p;
}
function guess(kind: string): Profile {
  if (/(^|[_-])(drumline|rhythm|karaoke|concert|busk)/i.test(kind)) return P('own');
  if (PURSUIT.test(kind)) return P('hunt', 0.68);
  if (RACE.test(kind)) return P('rush', 0.68, 'race');
  if (RESCUE.test(kind)) return P('rush', 0.58, 'rescue');
  if (SPORT.test(kind)) return game();
  if (STORY.test(kind)) return KINDS.story;
  if (ROAD.test(kind)) return P('job', 0.45, 'roam');
  if (CALM.test(kind)) return P('calm');
  return { ...P('job'), reads: true };
}

const HUNT_STEP = /^(chase|pursue|stop (him|her|them|the (car|driver|van|truck|thief|suspect|joyrider|runaway))|run (down|after)|escape|lose (the (cops|police)|your tail|them)|shake (off|them)|get away|outrun|evade|cut off)\b/i;
const HUNT_PROGRESS = /^(losing them|catching up \d|get closer$)/i;
const RACE_STEP = /^(rush|hurry (to|back)|race (to|against|back|across|home|[a-z]+ to)|get (back )?to .+ before|beat .+ to|win the race|finish (the race|first|ahead)|speed to|floor it)\b/i;
const TAIL = /^(suspicion|unseen$|ease off$|too far!)/i;
const AWAY = /\((f|press f|\{key:vehicle(?:@\w+)?\})\)\s*$|^(hurry back|get back in|return to (the|your) (car|cab|van|truck))/i;

export type StepMood = 'chase' | 'drive' | 'sneak' | 'away' | null;
export function actionStep(goal: string, progress = ''): StepMood {
  const t = goal.trim(), p = progress.trim();
  if (TAIL.test(p)) return 'sneak';
  if (HUNT_STEP.test(t) || HUNT_PROGRESS.test(p)) return 'chase';
  if (RACE_STEP.test(t)) return 'drive';
  return AWAY.test(t) || /^hurry/i.test(p) ? 'away' : null;
}

export function progressOf(text: string | undefined): number | null {
  const m = text && /(\d[\d,]*)\s*\/\s*(\d[\d,]*)/.exec(text);
  if (!m) return null;
  const a = Number(m[1].replace(/,/g, '')), b = Number(m[2].replace(/,/g, ''));
  return b > 0 && a <= b ? a / b : null;
}
export const placeOf = (text: string | undefined) => Number(text && /^(\d+)(st|nd|rd|th)\b/.exec(text)?.[1]) || 0;

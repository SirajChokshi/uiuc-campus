import type { XZ } from '../../core/data.ts';
import type { ActivityInfo } from '../activities/api.ts';
import { dist, pretty } from './util.ts';

export type ShelfId = 'jobs' | 'racing' | 'games' | 'explore' | 'story' | 'more';

interface Shelf { id: ShelfId; name: string; icon: string; color: string }
const SHELVES: Shelf[] = [
  { id: 'jobs', name: 'Jobs & errands', icon: 'box', color: '#ff8a3d' },
  { id: 'racing', name: 'Racing & driving', icon: 'flag', color: '#ef5a62' },
  { id: 'games', name: 'Sports & games', icon: 'trophy', color: '#b46cff' },
  { id: 'explore', name: 'Exploring', icon: 'compass', color: '#3fae8c' },
  { id: 'story', name: 'Story', icon: 'book', color: '#f7bb45' },
  { id: 'more', name: 'More activities', icon: 'star', color: '#8f9bb3' },
];

type Kind = [label: string, shelf: ShelfId, icon?: string];
const KINDS: Record<string, Kind> = {
  intro: ['Orientation', 'story', 'flag'],
  story: ['Story', 'story', 'book'],

  delivery: ['Delivery', 'jobs', 'box'],
  taxi: ['Cabby', 'jobs', 'car'],
  errand_parcel: ['Mail round', 'jobs', 'box'],
  errand_drink: ['Party errand', 'jobs', 'cup'],
  errand_books: ['Library errand', 'jobs', 'book'],
  car_errand: ['Car pickup', 'jobs', 'car'],
  bike_share: ['Bike share', 'jobs', 'bike'],
  paramedic: ['Paramedic', 'jobs', 'cross'],
  pursuit: ['Police patrol', 'jobs', 'shield'],
  firefighter: ['Firefighting', 'jobs', 'shield'],
  furniture_delivery: ['Moving', 'jobs', 'box'],
  parade_escort: ['Escort', 'jobs', 'car'],
  sprint_chase: ['Foot chase', 'jobs', 'bolt'],
  bike_chase: ['Bike chase', 'jobs', 'bike'],
  parcel_favor: ['Favor', 'jobs', 'box'],
  item_search: ['Search', 'jobs', 'search'],
  ride_request: ['Lift', 'jobs', 'car'],

  street_race: ['Street race', 'racing', 'flag'],
  bike_race: ['Bike race', 'racing', 'bike'],
  bike_time_trial: ['Time trial', 'racing', 'bike'],
  dash: ['Footrace', 'racing', 'bolt'],
  friendly_sprint: ['Footrace', 'racing', 'bolt'],
  stoplight_challenge: ['Street race', 'racing', 'flag'],
  stunt_challenge: ['Stunt driving', 'racing', 'car'],
  precision_parking: ['Parking', 'racing', 'parking'],
  driving_school: ['Driving lesson', 'racing', 'car'],

  basketball: ['Basketball', 'games', 'trophy'],
  disc_catch: ['Flying disc', 'games', 'trophy'],
  field_goals: ['Football', 'games', 'trophy'],
  volleyball: ['Volleyball', 'games', 'trophy'],
  sparring: ['Boxing', 'games', 'shield'],
  skate_session: ['Skateboarding', 'games', 'bolt'],
  drumline: ['Music', 'games', 'music'],
  club_fair: ['Campus clubs', 'games', 'person'],

  tour: ['Tour', 'explore', 'compass'],
  photo: ['Photography', 'explore', 'camera'],
  collectibles: ['Collecting', 'explore', 'gem'],
  riddle_quest: ['Riddles', 'explore', 'search'],
  tour_guide: ['Tour guiding', 'explore', 'person'],
  orienteering_challenge: ['Orienteering', 'explore', 'compass'],
  treasure_quest: ['Treasure hunt', 'explore', 'gem'],
  lantern_event: ['Night walk', 'explore', 'moon'],
  scenic_tour: ['Scenic drive', 'explore', 'road'],
};

const GUESS: [RegExp, ShelfId][] = [
  [/story|chapter|campaign/, 'story'],
  [/errand|deliver|job|courier|escort|favor|taxi|rescue/, 'jobs'],
  [/race|racing|rally|trial|sprint|drift|stunt|driv/, 'racing'],
  [/ball|sport|game|skat|golf|tennis|soccer|hoops|music/, 'games'],
  [/tour|explore|hunt|quest|photo|treasure|collect|walk/, 'explore'],
];

function kindOf(kind: string | undefined): Kind {
  const k = String(kind ?? '');
  if (Object.hasOwn(KINDS, k)) return KINDS[k];
  const shelf = GUESS.find(([re]) => re.test(k))?.[1] ?? 'more';
  return [/^[a-z]{3,14}$/i.test(k) ? pretty(k.toLowerCase()) : 'Activity', shelf];
}

export function activityKind(a: ActivityInfo) {
  const [label, shelf] = kindOf(a.kind);
  const ch = shelf === 'story' && /chapter (\d+)/i.exec(a.description ?? '');
  return ch ? `Chapter ${ch[1]}` : label;
}

export const activityGlyph = (a: ActivityInfo) => (Object.hasOwn(KINDS, a.kind) ? KINDS[a.kind][2] : undefined);
const shelfOf = (a: ActivityInfo) => kindOf(a.kind)[1];

const PLAIN = 10;
const PICKS = 3;
const UNASKED = /pursuit|bounty|fight|brawl|takedown|getaway/;

export interface Catalog {
  lead?: ActivityInfo;
  picks: ActivityInfo[];
  shelves: (Shelf & { list: ActivityInfo[] })[];
}

 
export function openingFirst(list: readonly ActivityInfo[], given: readonly ActivityInfo[]): ActivityInfo | undefined {
  if (given.some((a) => a?.done && a.kind !== 'intro' && shelfOf(a) === 'story')) return undefined;
  return list.find((a) => a.kind === 'intro' && !a.done);
}

export function leadWithOpening(list: ActivityInfo[], given: readonly ActivityInfo[]): ActivityInfo[] {
  const first = openingFirst(list, given);
  return first ? [first, ...list.filter((a) => a !== first)] : list;
}

export function catalog(list: ActivityInfo[], given: readonly ActivityInfo[], me: XZ, o: { anywhere: (a: ActivityInfo) => boolean; wanted?: ActivityInfo | null; busy?: boolean }): Catalog | null {
  if (list.length <= PLAIN) return null;
  const open = given.filter((a) => list.includes(a) && !a.done && shelfOf(a) === 'story');
  const lead = o.busy ? undefined : open.find((a) => a.kind !== 'intro') ?? open[0];

  const picks: ActivityInfo[] = [];
  if (!o.busy) {
    const tried = new Set(list.filter((a) => a.done).map((a) => a.kind));
    const pool = list.filter((a) => shelfOf(a) !== 'story');
    const fresh = (a: ActivityInfo) => (a.done ? 2 : tried.has(a.kind) ? 1 : 0);
    const far = (a: ActivityInfo) => (o.anywhere(a) ? 0 : dist(a.at, me));
    const ranked = pool.filter((a) => !UNASKED.test(a.kind)).sort((a, b) => fresh(a) - fresh(b) || far(a) - far(b));
    const first = pool.find((a) => a.id === o.wanted?.id);
    if (first) picks.push(first);
    for (const a of ranked) if (picks.length < PICKS && !picks.some((p) => shelfOf(p) === shelfOf(a))) picks.push(a);
    for (const a of ranked) if (picks.length < PICKS && !picks.includes(a)) picks.push(a);
  }

  const ordered = leadWithOpening(list, given);
  const shelves = SHELVES.map((s) => ({ ...s, list: ordered.filter((a) => shelfOf(a) === s.id) }))
    .filter((s) => s.list.some((a) => a !== (o.busy ? lead : openingFirst(list, given) ?? lead)));
  return { lead: o.busy ? lead : openingFirst(list, given) ?? lead, picks, shelves };
}

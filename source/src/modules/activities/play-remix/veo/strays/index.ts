import type { BikeKind, PlaceAsk, Slice } from '../api.ts';
import { pump, tangle, tracker } from './hands.ts';
import { exhibit, notes, witness } from './people.ts';
import { artworks, busStops, doors, green, grounds, hedges, landmarks, settle, things, type Find } from './places.ts';

type Tier = (ask: PlaceAsk) => Find[];
type Def = Omit<BikeKind, 'group' | 'stuck' | 'place'> & { tiers: Tier[]; spare: [string, string];   anywhere?: boolean };

const stray = ({ tiers, spare, anywhere, ...k }: Def): BikeKind => ({ ...k, group: 'stray', stuck: true, place: (ask) => settle(ask, tiers.map((t) => () => t(ask)), spare, anywhere) });
const by = (kind: RegExp, where: string, tag: string, gap = 2.6): Tier => (ask) => things(ask, kind, gap, () => [where, tag]);

const ARTS = /\bart\b|design|architect|music|band|krannert|dance|auditorium|allen hall/i;

export const STRAYS: Slice = [
  stray({ id: 'exhibit', title: 'Art installation', blurb: 'Photograph it and the artist lets go', icon: 'photo', pay: 20, extra: 12, weight: (a) => (a.setting === 'arts' ? 4 : 3),
    tiers: [artworks, (a) => doors(a, ARTS, 'art'), (a) => [...(a.setting === 'arts' ? [...landmarks(a, false), ...doors(a, /./, 'art')] : []), ...grounds(a, ['plaza'], green('on', 'the plaza', 'art'))]], spare: ['at the pop-up art show', 'art'], start: exhibit }),
  stray({ id: 'witness', title: 'Lost fob', blurb: 'Ask a witness where the fob fell', icon: 'search', pay: 15, extra: 10,
    tiers: [busStops, (a) => landmarks(a, false), (a) => doors(a)], spare: ['where the last rider left it', 'door'], anywhere: true, start: witness }),
  stray({ id: 'tracker', title: 'Follow the beep', blurb: 'Track the lost tracker by its beeping', icon: 'compass', pay: 15, extra: 12, weight: () => 1.5,
    tiers: [(a) => [...hedges(a), ...grounds(a, ['garden'], green('by', 'the garden', 'garden'))], (a) => [...by(/^planter$/, 'by the planters', 'garden')(a), ...grounds(a, ['wood'], green('under', 'the trees', 'wood'))], (a) => grounds(a, ['park', 'grass'], green('out on', 'the lawn', 'lawn'))],
    spare: ['off the path', 'lawn'], anywhere: true, start: tracker }),
  stray({ id: 'tangle', title: 'All tangled up', blurb: 'Tug in rhythm to free the bike', icon: 'shield', pay: 10, extra: 8, weight: () => 1.3,
    tiers: [by(/^picnic_table$/, 'by the picnic table', 'picnic', 3), by(/^bike_rack$/, 'at the bike rack', 'rack', 3)], spare: ['in a knot of cables', 'rack'], start: tangle }),
  stray({ id: 'pump', title: 'Soft tires', blurb: 'Pump both tires to just the right firmness', icon: 'wrench', pay: 10, extra: 8, weight: () => 2,
    tiers: [by(/^bike_repair$/, 'at the repair stand', 'repair'), (a) => (a.setting === 'dorm' || a.setting === 'sport' ? by(/^bike_rack$/, 'by the bike rack', 'rack', 3)(a) : [])], spare: ['with two soft tires', 'spare'], start: pump }),
  stray({ id: 'notes', title: 'Runaway notes', blurb: 'Chase down the notes with the unlock code', icon: 'book', pay: 15, extra: 12, weight: (a) => (a.setting === 'library' ? 2 : 1),
    tiers: [(a) => [...by(/^bench$/, 'by the bench', 'bench')(a), ...landmarks(a, true)], (a) => grounds(a, ['grass', 'park'], green('on', 'the lawn', 'lawn'))], spare: ['off the path', 'lawn'], anywhere: true, start: notes }),
];

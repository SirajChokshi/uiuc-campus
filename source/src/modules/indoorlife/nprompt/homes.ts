import type { AuthoredSurvey, InteriorRoom } from '../../interiors/api.ts';
import { closed, TRADE } from '../anchors.ts';
import type { Anchor } from '../api.ts';
import { holds } from '../roomname.ts';

type ShopAnchor = Extract<Anchor, { type: 'shop' }>;
type Room = AuthoredSurvey['rooms'][number];

const HOMES = /^(bedroom|living|apartment|dorm)$/, SHARED = /mail_?room|leasing|package_room|laundry/;
const HOUSING = /apart|resid|dorm|housing|flats/;
const SERVES = new Set(Object.values(TRADE).flat().filter((k) => k !== 'kitchen' && k !== 'dining'));

const known = new WeakMap<AuthoredSurvey, boolean>();
export function homesOnly(s: AuthoredSurvey) {
  let yes = known.get(s);
  if (yes !== undefined) return yes;
  const apart = !s.partial && (s.tenant || !s.ways.some((w) => w.kind === 'exit'));
  const lived = s.rooms.some((r) => HOMES.test(r.kind) || SHARED.test(r.room.kind));
  if (s.id.startsWith('int_sc_')) yes = apart || (lived && HOUSING.test(s.layout.kind ?? '') && !s.rooms.some((r) => SERVES.has(r.kind) && !/fitness|gym/.test(r.kind)));
  else yes = apart && lived && !s.rooms.some((r) => SERVES.has(r.kind) && !/fitness|gym/.test(r.kind));
  known.set(s, yes);
  return yes;
}

export function housed(r: Room | undefined, a: ShopAnchor, named: (r: InteriorRoom) => boolean) {
  if (!r || closed(r.room, r.kind)) return false;
  if (r.room.tenant) return holds(r.room, a.id, a.name) >= 2;
  return (SERVES.has(r.kind) || r.kind === 'dining') && named(r.room);
}

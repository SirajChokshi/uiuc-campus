import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { Ctx } from '../../../core/types.ts';
import { decideGender, type Appearance } from '../../characters/api.ts';
import type { AuthoredSurvey } from '../../interiors/api.ts';
import type { Trade } from '../wardrobe.ts';
import { plainRole } from './gender-cast.ts';
import { uniformFor, wardrobeFrom } from './gender-look.ts';
import { inPolygon } from '../../../core/geo.ts';
import { authoredAt } from './gender-authored.ts';
import { buildingOf, castRole, roomGender } from './gender-place.ts';

export function authoredHost(ctx: Ctx, s: AuthoredSurvey, level: number, h: { at: XZ; room?: string }, y: number, seed: number, trade: Trade): Appearance {
  const id = s.roomAt?.(level, h.at, y), on = s.rooms.filter((q) => q.level === level);
  const r = (id && on.find((q) => q.room.id === id)) || on.filter((q) => inPolygon(q.room.polygon, h.at[0], h.at[1])).sort((a, b) => a.area - b.area)[0] || on.find((q) => q.room.id === h.room);
  const b = buildingOf([s.layout.name, s.name, s.source?.name], s.layout.kind);
  const tenant = r?.room.tenant ? ctx.data?.businesses?.find((q) => q.id === r.room.tenant)?.name : undefined;
  const seen = authoredAt(h.at[0], h.at[1], y, s.layout.buildingId, undefined, level);
  const place = seen !== undefined ? seen : roomGender(r?.room ?? { id: '', kind: '', polygon: [] }, r?.kind ?? '', b, s.levels.find((l) => l.level === level)?.name, tenant);
  const role = castRole(place, plainRole({}, 'desk', trade), true), gender = decideGender({ role, seed });
  return uniformFor(trade, seed, makeRng(seed, 'host'), wardrobeFrom(ctx.services.characters, (id) => ctx.assets?.get(id)), gender, role);
}

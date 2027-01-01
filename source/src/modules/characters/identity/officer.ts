import type { Appearance } from '../api.ts';
import { dyeable, inSeason, type Model, type Wardrobe } from '../authored.ts';
import type { Gender } from '../gender/index.ts';
import { uniformFor } from '../kit/cast.ts';
import { isOfficer, takesUnstated, wearable } from './gender.ts';

export const uniformed = (m: Model) => (m.kit ? !!uniformFor(m.kit, 'police') : m.role === 'police' || isOfficer(m.job));

export function officerOf(w: Wardrobe, a: Appearance, gender: Gender, r: number): Model | null {
  if (a.skin) return null;
  const kits = w.kits(gender).filter(uniformed);
  if (kits.length) return kits[Math.floor(r * kits.length) % kits.length];
  const all = wearable(w.models, gender, takesUnstated(a)).filter((m) => !m.kit && m.role !== 'player' && uniformed(m) && dyeable(m, a, 'police'));
  const own = all.filter((m) => m.common && inSeason(m.season, w.season)), list = own.length ? own : all.filter((m) => inSeason(m.season, w.season));
  return list.length ? list[Math.floor(r * list.length) % list.length] : null;
}

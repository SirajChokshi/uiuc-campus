import { tellDoors } from '../../../core/hillclimb/walkin-rest-authored.ts';
import type { City } from '../model.ts';
import { hasSite } from '../sites/_registry.ts';

export function linkDoors(owner: object, city: City, claimed: ReadonlySet<string>, covered: ReadonlySet<string>) {
  tellDoors(owner, (id, e) => {
    const m = city.models.get(id);
    if (!m || claimed.has(id) || covered.has(id)) return { site: true, y: null };
    if (!m.detail || m.finish || !m.doors) city.detail(m);
    const o = m.doors?.find((d) => d.src === e) ?? m.doors?.find((d) => Math.hypot(d.src.at[0] - e.at[0], d.src.at[1] - e.at[1]) < 0.05);
    return { site: hasSite(id) || !!m.site, y: o ? o.ground + o.rise : null };
  });
}

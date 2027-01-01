import { owned } from '../sites/_owned.ts';
import type { MeshBuf } from '../mesh.ts';
import type { City, Model } from '../model.ts';
import type { Style } from '../style.ts';
import { BAYS } from './bays-facts.ts';
import { authored, drawBays, laidOn, layBays } from './bays-fit.ts';

const fitted = ({ b }: Model) => (Object.hasOwn(BAYS, b.id) && b.provenance && b.provenance.status !== 'fixture' && !authored(b) && !owned(b.id) ? BAYS[b.id] : undefined);

export function restyleBays(m: Model, st: Style) { for (const k of fitted(m)?.drop ?? []) st.feat.delete(k); }
export function fitBays(city: City, m: Model) {
  const F = fitted(m);
  if (F) try { layBays(city, m, F); } catch (err) { console.warn(`buildings: could not fit bays to ${m.id}`, err); }
}
export function trimBays(m: Model, i: number, b: MeshBuf, lod: number, col = false) { const L = laidOn(m); if (L) drawBays(L, i, b, lod, col); }

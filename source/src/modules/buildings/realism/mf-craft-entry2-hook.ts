import type { Kit, SignSpot } from '../build.ts';
import type { Shop } from '../fittings.ts';
import type { Cut, P3 } from '../mesh.ts';
import type { Door, Model, Wall } from '../model.ts';

export interface Claim {
  draw(k: Shop, model: Model, kit: Kit, signs: SignSpot[]): void;
  lamp?: P3;
}

const claims = new WeakMap<Door, Claim>();
const ways = new WeakMap<Wall, Cut[]>();

export const claim = (o: Door, c: Claim) => { claims.set(o, c); };
export const claimed = (o: Door) => claims.has(o);
export const openWay = (w: Wall, c: Cut) => { const l = ways.get(w); if (l) l.push(c); else ways.set(w, [c]); };
export const waysThrough = (w: Wall) => ways.get(w);

export function ownEntrance(c: { model: Model; kit: Kit; lod: number; ex: { signs: SignSpot[]; lamps: P3[] } }, o: Door, shop: () => Shop): boolean {
  const k = claims.get(o);
  if (!k || !c.model.site || c.model.site.failed) return false;
  const s = shop(), m = s.col ?? s.m, nv = m.nv, ni = m.ni, ns = c.ex.signs.length;
  try { k.draw(s, c.model, c.kit, c.ex.signs); } catch (err) {
    m.nv = nv; m.ni = ni; c.ex.signs.length = ns;
    claims.delete(o);
    console.warn(`buildings: entrance of ${c.model.id} failed and is left to the generator`, err);
    return false;
  }
  m.style = m.bay = 0;
  if (k.lamp && c.lod === 0 && o.main) c.ex.lamps.push(k.lamp);
  return true;
}

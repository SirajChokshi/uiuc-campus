import type { XZ } from '../../../core/data.ts';
import type { Kit, SignSpot } from '../build.ts';
import type { Shop } from '../fittings.ts';
import type { City, Detail, Door, Ids, Mass, Model } from '../model.ts';
import type { Style } from '../style.ts';

export type { XZ };
export interface MassSite extends Shop {
  model: Model; mass: Mass; detail: Detail; index: number; doors: Door[];
    top: number;
  quality: string; kit: Kit; signs: SignSpot[];
}
export interface Look {
  covers?(b: Model['b']): boolean;
  arrange?(city: City, m: Model, reg: (d: Detail, st: Style) => Ids): void;
  draw?(k: MassSite): void;
  collide?(k: MassSite): void;
}

export function eachMass(look: Look, k: Shop, model: Model, kit: Kit, signs: SignSpot[]) {
  model.masses.forEach((mass, index) => {
    const detail = model.detail![index];
    if (detail.style.arch === 'canopy') return;
    const site: MassSite = {
      ...k, kit, signs, gr: k.col ? 0 : mass.grounded ? model.base || 1e-3 : 0, model, mass, detail, index,
      doors: model.doors!.filter((o) => o.mass === index), top: mass.y1 + (detail.roof.shape === 'flat' ? detail.style.parapet : 0),
      quality: k.fine ? 'high' : 'low',
    };
    (k.col ? look.collide : look.draw)?.(site);
    k.m.cuts = null;
  });
}

export function arrangeWith(look: Look, city: City, m: Model) {
  look.arrange?.(city, m, (d, s) => {
    const ids: Ids = [city.addStyle(s.win), s.ground ? city.addStyle(s.ground.win) : 0, s.top ? city.addStyle(s.top.win) : 0];
    d.ids.set(s, ids); if (s === d.style) d.winId = ids[0];
    return ids;
  });
}

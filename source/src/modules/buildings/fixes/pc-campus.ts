import { owned } from '../sites/_owned.ts';
import type { City, Model } from '../model.ts';
import type { Shop } from '../fittings.ts';
import type { Kit, SignSpot } from '../build.ts';
import { eachMass, arrangeWith } from './pc-campus-site.ts';
import { IRWIN, irwin } from './pc-campus-irwin.ts';
import { LUNDGREN, lundgren } from './pc-campus-lundgren.ts';
import { MORRILL, morrill } from './pc-campus-morrill.ts';
import type { Look } from './pc-campus-site.ts';

const FRONTS = new Map<string, Look>([[IRWIN, irwin], [MORRILL, morrill], [LUNDGREN, lundgren]]);

const pcCampus: Look = {
  covers: (b) => FRONTS.has(b.id) && !owned(b.id),
  arrange: (city, m, reg) => FRONTS.get(m.id)?.arrange?.(city, m, reg),
  draw: (k) => FRONTS.get(k.model.id)?.draw?.(k),
  collide: (k) => FRONTS.get(k.model.id)?.collide?.(k),
};

export const hasCampus = (model: Model) => pcCampus.covers!(model.b);
export const drawCampus = (k: Shop, model: Model, kit: Kit, signs: SignSpot[]) => eachMass(pcCampus, k, model, kit, signs);
export const arrangeCampus = (city: City, model: Model) => arrangeWith(pcCampus, city, model);

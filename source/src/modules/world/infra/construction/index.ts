import type { XZ } from '../../../../core/data.ts';
import type { InfraPlan } from '../plan.ts';
import type { Part } from '../types.ts';
import { COLS, ROWS, canopy, contact, dressed, fence, ground, heap, mdl, rut, sign, thing, worked } from './draw.ts';
import type { Fact } from './facts.ts';
import { Around } from './field.ts';
import { LUMBER, SHEATH } from './model.ts';
import { planSite, type Site } from './site.ts';
import { scaffold, structure, towerCrane } from './structure.ts';

export interface Works { sites: Site[]; boards: Fact[] }
export const WORKS = new WeakMap<InfraPlan, Works>();

const centre = (q: XZ[]): XZ => [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length];

export const part: Part = {
  name: 'construction',
  layers: [
    { id: LUMBER, scans: ['mat_wood_oak'], key: 'wood', tile: 1.8, recolor: 0xe0e0e0, contrast: 0.5, rough: 0.8, vary: 0.4, age: 'grime' },
    { id: SHEATH, key: 'stucco', tile: 4.88, recolor: 0xe6e6e6, contrast: 1, vary: 0.35, age: 'grime' },
  ],
  plan(p) {
    const W: Works = { sites: [], boards: [{ stage: 'earth' }] };
    WORKS.set(p, W);
    const cellOf = (f: Fact) => {
      let i = W.boards.indexOf(f);
      if (i < 0 && W.boards.length < COLS * ROWS) i = W.boards.push(f) - 1;
      return i;
    };
    let A: Around | null = null;
    for (const z of p.M.zones.list) {
      if (z.a.kind !== 'construction') continue;
      const S = planSite(p, (A ??= new Around(p)), z, cellOf);
      if (S) { W.sites.push(S); file(p, S); }
    }
  },
};

function file(p: InfraPlan, S: Site) {
  const { frame: f, crane: c, canopy: k } = S;
  if (f) p.add(f.x, f.z, (o) => structure(dressed(o, f.x, f.z), f));
  if (c) p.add(c.x, c.z, (o) => towerCrane(mdl(o, c.x, c.z, o.big).frame(c.x, c.y, c.z, c.yaw), c.h, c.jib, c.drop, c.trolley, c.base));
  if (k) p.add(k.a[0], k.a[1], (o) => canopy(o, k));
  for (const it of S.items) p.add(it.x, it.z, (o) => { thing(o, it); contact(o, S, it); });
  for (const it of S.small) p.add(it.x, it.z, (o) => thing(o, it));
  for (const r of S.runs) { const [x, z] = centre(r.pts); p.add(x, z, (o) => fence(o, S, r)); }
  for (const h of S.heaps) p.add(h.x, h.z, (o) => heap(o, h));
  for (const s of S.signs) p.add(s.x, s.z, (o) => sign(o, s));
  S.ruts.forEach((r, i) => { const [x, z] = centre(r); p.add(x, z, (o) => rut(o, S, r, i)); });
  for (const q of S.aprons) { const [x, z] = centre(q); p.add(x, z, (o) => ground(o, S, q, false)); }
  for (const q of S.lots) { const [x, z] = centre(q); p.add(x, z, (o) => worked(o, S, q)); }
  for (const q of S.pads) { const [x, z] = centre(q); p.add(x, z, (o) => ground(o, S, q, true)); }
  for (const s of S.scaffolds) p.add(s.x, s.z, (o) => scaffold(dressed(o, s.x, s.z).frame(s.x, s.y, s.z, s.yaw), s.len, s.lifts));
}

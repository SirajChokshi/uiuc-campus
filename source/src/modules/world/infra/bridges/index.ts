import { trimCreekCheeks } from '../../creek/fix-deck-wings.ts';
import { planBoardwalks } from '../../terrainfix/bridges/boardwalk-draw.ts';
import { sweepWings } from '../../terrainfix/rail/swept-wings.ts';
import { buildRaceCrossing } from '../../creek/fix-race.ts';
import type { InfraPlan } from '../plan.ts';
import type { Part } from '../types.ts';
import { furnish } from './furnish.ts';
import { rect, sided } from './geo.ts';
import { drawHeavy, fixture } from './heavy.ts';
import { masses } from './masses.ts';
import { drawLight } from './light.ts';
import { Ctx, barrier } from './parts.ts';
import { atlasOf, type Atlas } from './signs.ts';
import { isHeavy, survey, type Bridge } from './survey.ts';
import { mountLamps } from '../../terrainfix/bridges/under-lamps.ts';

export interface Bridges { all: Bridge[]; atlas: Atlas }
export const planned = new WeakMap<InfraPlan, Bridges>();

function ramp(c: Ctx) {
  const b = c.b;
  for (const sd of b.sides) {
    const st0 = b.st.end[0].trim, st1 = b.len - b.st.end[1].trim;
    if (st1 - st0 < 1) continue;
    const ss = b.A.stations(st0, st1, 4);
    let run: number[] = [], fence: number[] = [];
    const flush = () => {
      if (run.length > 1) c.big.use(c.conc).loft(run, (s) => { const g = Math.min(-0.1, b.ground(s, sd.d * (sd.w + 0.4)) - b.deck(s) - 0.5); return sided(sd.d, sd.w, rect(0, 0.4, g, sd.h, 0, 0.75, 1)); }, (s) => b.deck(s), { caps: true });
      run = [];
    };
    const close = () => { if (fence.length > 1) barrier(c, sd, fence[0], fence[fence.length - 1], b.cls === 'walk' ? 'rails' : 'jersey', sd.w + 0.12, sd.h); fence = []; };
    for (const s of ss) {
      const h = b.deck(s) - b.ground(s);
      if (h > 0.1) run.push(s); else { if (run.length) run.push(s); flush(); }
      if (h > 0.7) fence.push(s); else { if (fence.length) fence.push(s); close(); }
    }
    flush(); close();
  }
}

export const part: Part = {
  name: 'bridges',
  plan(p) {
    const all = survey(p);
    planBoardwalks(p);
    for (const b of all) {
      if (!b.ramp) { furnish(p, b); sweepWings(p, b); }
      trimCreekCheeks(p, b);
      p.took.deck.add(b.st);
      for (const m of b.mates) p.took.deck.add(m.st);
      for (const w of b.solids) {
        const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l = Math.hypot(dx, dz);
        if (l > 0.05 && w.y1 > w.y0) p.box((w.a[0] + w.b[0]) / 2, w.y0, (w.a[1] + w.b[1]) / 2, w.t, w.y1 - w.y0, l, Math.atan2(dx, dz), 'bridge');
      }
    }
    const lit = mountLamps(p, all);
    for (const b of all) masses(b, (ring, lo, hi) => p.structure(ring, lo, hi));
    const atlas = atlasOf(all);
    planned.set(p, { all, atlas });
    for (const b of all) {
      const [x, z] = b.A.xz(b.len / 2);
      if (b.ramp && b.high < 0.12) continue;
      p.add(x, z, (o) => {
        const c = new Ctx(b, o);
        for (const k of [o.big, o.mid, o.flat]) k.frame(0, 0, 0, 0);
        if (b.ramp) ramp(c); else if (isHeavy(b)) drawHeavy(c, atlas); else drawLight(c);
        if (c.q && lit.has(b)) for (const l of b.lamps) fixture(c, l);
        for (const k of [o.big, o.mid, o.flat]) k.u0 = 0;
      });
    }
    buildRaceCrossing(p);
  },
};

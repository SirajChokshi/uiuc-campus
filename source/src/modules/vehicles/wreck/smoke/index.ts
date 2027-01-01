import type { Blow } from '../api.ts';
import type { Slice, Stage, Wreck } from '../state.ts';
import { heavyBlow, heavyLayout, heavyReach, heavyWorks, heavyWorn, worksFor } from './heavy.ts';
import { WORN, engineDamage, layoutOf, reach, reachOfZones, weightFor, type Layout } from './engine.ts';

interface Tally {
  layout: Layout;
  raw: number;
  weighed: number;
  health: number;
  wrote: number;
}

let stage: Stage | null = null;
const reached = (w: Wreck, t: Tally, b: Blow) => (heavyWorks(w.car) ? (heavyBlow(w, b, stage), heavyReach(worksFor(w), b, w.car.spec.w, w.car.spec.l)) : reach(t.layout, b.x, b.z, b.nx, b.nz, b.spread, w.car.spec.w, w.car.spec.l));

const healthOf = (w: Wreck) => Math.min(100, Math.max(0, w.car.health));

function tally(w: Wreck): Tally {
  let t: Tally | undefined = w.own.smoke;
  if (!t) {
    const c = w.car;
    t = w.own.smoke = { layout: layoutOf(c.kind, c.spec.l, c.seat?.z, !!c.object?.userData?.electric), raw: 0, weighed: 0, health: 100, wrote: 0 };
    if (heavyWorks(c)) t.layout = heavyLayout(worksFor(w));
  }
  return t;
}

function add(t: Tally, cost: number, weight: number) {
  if (cost > 0) { t.raw += cost; t.weighed += cost * weight; }
}

function adopt(w: Wreck, t: Tally, health: number) {
  if (w.engine === t.wrote) return false;
  const loss = 100 - health;
  t.wrote = w.engine; t.health = health;
  t.raw = loss > 0 ? loss : 0;
  t.weighed = t.raw * weightFor(loss / 100, w.engine, reachOfZones(t.layout, w.zones));
  return true;
}

function settle(w: Wreck, t: Tally) {
  const h = (t.health = healthOf(w));
  w.engine = t.wrote = h >= 99.5 ? 0 : engineDamage(1 - h / 100, t.raw > 0 ? t.weighed / t.raw : reachOfZones(t.layout, w.zones));
}

export const slice: Slice = {
  open(st) { stage = st; },
  blow(w: Wreck, b: Blow) {
    const t = tally(w), h = healthOf(w);
    if (w.own.restoring) {
      add(t, b.cost, reached(w, t, b));
      settle(w, t);
      return;
    }
    const before = Math.min(100, h + b.cost);
    adopt(w, t, before);
    add(t, t.health - before, WORN);
    add(t, b.cost, reached(w, t, b));
    settle(w, t);
  },
  worn(w: Wreck, k: number) {
    const t = tally(w), h = healthOf(w);
    heavyWorn(w, k);
    if (k < 1) {
      adopt(w, t, 100 - (100 - h) / k);
      t.raw *= k; t.weighed *= k;
    } else if (adopt(w, t, h)) return;
    else if (t.health === h) return;
    else add(t, t.health - h, WORN);
    settle(w, t);
  },
  mend(w: Wreck) { w.engine = 0; delete w.own.smoke; delete w.own.heavyWorks; },
  pack({ w }) {
    const t: Tally | undefined = w.own.smoke, h = healthOf(w);
    if (t ? t.health === h && t.wrote === w.engine : h >= 99.5) return;
    const now = t ?? tally(w);
    if (adopt(w, now, h)) return;
    add(now, now.health - h, WORN);
    settle(w, now);
  },
};

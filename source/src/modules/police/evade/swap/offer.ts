import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../nav.ts';
import type { Chase, ChaseMark } from '../../pursuit/api.ts';
import { likeness, type Guise } from '../../tactics/disguise.ts';
import type { Eyes } from './eyes.ts';
import { describe, guiseOf, isAuto } from './looks.ts';
import { posOf, watching } from './oldcar.ts';
import { OFFER } from './rules.ts';

const CIVIL = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi']);
const LOOSE = new Set(['vehicles', 'traffic', 'test']);

export class Offer {
  picks: { v: Vehicle; mark: ChaseMark }[] = [];
  private c: Chase;
  private eyes: Eyes;
  private wait = 0;

  constructor(c: Chase, eyes: Eyes) { this.c = c; this.eyes = eyes; }

  clear() { this.picks.length = 0; this.wait = 0; }

  private usable(v: Vehicle, known: number | null) {
    if (v.driver !== 'none' || v.id === known || !isAuto(v) || !CIVIL.has(v.kind) || !LOOSE.has(v.owner) || v.health < 40 || Math.abs(v.speed) > 1) return false;
    if ((v as { enterable?: boolean }).enterable === false) return false;
    const s = this.c.ctx.services.vehicles.status?.(v);
    return !s || (s.drivable && !s.flipped && !s.locked);
  }

  update(dt: number, known: number | null, guise: Guise | null) {
    if ((this.wait -= dt) > 0) return;
    this.wait = OFFER.every;
    const c = this.c, h = c.h, V = c.ctx.services.vehicles, p = c.ctx.services.player.position;
    const cops = [...h.cars, ...h.cops].filter(watching).map(posOf);
    const kept = new Set(this.picks.map((k) => k.v));
    const list: { v: Vehicle; cost: number }[] = [];
    for (const v of V.near(p.x, p.z, OFFER.reach)) {
      const { x, y, z } = v.position;
      if (Math.abs(y - p.y) > 4 || !this.usable(v, known)) continue;
      let cost = dist(x, z, p.x, p.z) + (guise ? likeness(guise, guiseOf(v)) * 70 : 0);
      for (const [cx, cz] of cops) { const d = dist(cx, cz, x, z); if (d < 70) cost += (70 - d) * 1.5; }
      if (kept.has(v)) cost -= 15;
      list.push({ v, cost });
    }
    list.sort((a, b) => a.cost - b.cost);
    const short = list.slice(0, 8);
    for (const k of short) {
      const { x, y, z } = k.v.position;
      k.cost += this.eyes.around(x, y, z, 3).length * 10;
      if (!h.obs.sees(p.x, p.z, x, z)) k.cost += 20;
    }
    short.sort((a, b) => a.cost - b.cost);
    const out: typeof this.picks = [];
    for (const { v } of short) {
      if (out.length >= OFFER.count) break;
      if (out.some((o) => dist(o.v.position.x, o.v.position.z, v.position.x, v.position.z) < OFFER.apart)) continue;
      out.push(this.picks.find((k) => k.v === v) ?? { v, mark: { kind: 'swap', at: [v.position.x, v.position.z], label: `Swap to ${describe(v)}` } });
    }
    this.picks = out;
  }
}

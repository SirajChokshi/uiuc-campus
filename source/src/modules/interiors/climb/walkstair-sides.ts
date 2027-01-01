
import type { Ctx } from '../../../core/types.ts';
import { dipped, openTerrain } from '../../player/body.ts';
import { sink, sunk, type Sunk } from '../../player/sunk-floor.ts';
import { carving, prisms } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import { clearSeated } from '../ewperf/cause-seat-clear.ts';
import type { Live } from '../ewperf/inwalk-hold.ts';
import { rectOf } from '../geom.ts';
import type { Hero } from '../hero.ts';
import type { Mesher } from '../mesher.ts';
import { fillUnder } from './walkstair-fill.ts';
import { lidOn } from './walkstair-lid.ts';
import { NEAR, StairLight } from './walkstair-light.ts';
import { wellsOn } from './walkstair-plan.ts';
import { aheadOf, beyond, sideOf, type WalkStair } from './walkstair-spec.ts';

interface Owner { surf: { meshes(M: Mesher, into: Live['built']['group']): void }; light?(l: Live): void }
type Dip = (x: number, y: number, z: number) => boolean;
interface Dips { was?: Dip; open: boolean; list: Set<Sunk[]>; mine?: Dip }
const dips = new WeakMap<object, Dips>();

class AllDips implements Dips {
  was: Dip | undefined; open: boolean; list = new Set<Sunk[]>();
  mine: Dip = (x, y, z) => !!this.was?.(x, y, z) || [...this.list].some((l) => l.some((b) => inside(b, { x, y, z })));
  constructor(was: Dip | undefined, open: boolean) { this.was = was; this.open = open; }
}

export function dipAt(ph: Ctx['physics'], boxes: Sunk[]) {
  const off = boxes.map((b) => sink(ph, b));
  let all = dips.get(ph);
  if (!all) {
    all = new AllDips(dipped.get(ph), openTerrain.has(ph));
    dips.set(ph, all);
    dipped.set(ph, all.mine!);
  }
  all.list.add(boxes);
  openTerrain.add(ph);
  return () => {
    if (!all.list.delete(boxes)) return;
    for (const f of off) f();
    if (all.list.size) return;
    dips.delete(ph);
    if (dipped.get(ph) === all.mine) { if (all.was) dipped.set(ph, all.was); else dipped.delete(ph); }
    if (!all.open && !sunk(ph)) openTerrain.delete(ph);
  };
}

export class Sides {
  readonly light: StairLight;
  private ctx: Ctx; private O: Owner;
  private under: { l: Live; n: number; off: () => void } | null = null;
  private ground: { l: Live; off: (() => void)[]; boxes: Sunk[] } | null = null;

  constructor(ctx: Ctx, O: Owner, held: (l: Live) => boolean, hook = true) {
    this.ctx = ctx; this.O = O; this.light = new StairLight(ctx);
    const light = hook ? O.light?.bind(O) : undefined;
    if (light) O.light = (l) => {
      if (held(l)) this.light.light(l, l.built.lamps, ctx.services.player.position, 300);
      else if (wellsOn(l.plan.floor).length) this.light.adopt(l, l.off, () => light(l));
      else light(l);
    };
  }
  get stats() { return { under: !!this.under, ...this.light.stats }; }

  private hushed: { l: Live; most: number } | null = null;
  private most = 300;
  show(l: Live, most = 300) {
    this.most = most;
    if (this.hushed?.l === l) { this.hushed.most = most; return; }
    this.hushed = null;
    this.light.light(l, l.built.lamps, this.ctx.services.player.position, most);
  }
  hush(l: Live, on: boolean) {
    if (on) { if (this.hushed?.l !== l) { this.hushed = { l, most: this.most }; if (this.light.lit === l) this.light.dark(); } }
    else if (this.hushed?.l === l) { const most = this.hushed.most; this.hushed = null; this.show(l, most); }
  }

  join(h: Hero, l: Live, stairs: WalkStair[]) {
    this.fill(h, l, stairs);
    if (this.ground?.l === l) return;
    this.unground();
    const ph = this.ctx.physics, off: (() => void)[] = [];
    const low = stairs.filter((w) => [...w.well, w.hop.at.at].some(([x, z]) => this.ctx.geo.height(x, z) > Math.min(w.y, w.hop.at.y) - 0.3));
    const boxes: Sunk[] = low.map((w) => {
      const b = rectOf([...w.well, w.hop.at.at, beyond(w, w.landing)]);
      return { x0: b.x0 - 2, z0: b.z0 - 2, x1: b.x1 + 2, z1: b.z1 + 2, lo: Math.min(w.y, w.hop.at.y) - 1.5, hi: Math.max(w.y, w.hop.at.y) + 2 };
    });
    const carve = carving(low.flatMap((w) => prisms([w.well], Math.min(w.y, w.hop.at.y) - 0.5, Math.max(w.y, w.hop.at.y) + Math.min(w.height, lidOn(l.plan.floor)?.clear ?? w.height), 0.1)));
    if (carve) off.push(clearGround(this.ctx, carve));
    clearSeated(this.ctx, { plan: l.plan, y: l.y, off });
    if (boxes.length) off.push(dipAt(ph, boxes));
    this.ground = { l, off, boxes };
  }

  private fill(h: Hero, l: Live, stairs: WalkStair[]) {
    const n = h.colliders.length;
    if (this.under?.l === l && this.under.n === n) return;
    this.under?.off();
    this.under = { l, n, off: fillUnder(this.ctx.physics, this.O.surf, l, stairs, h.colliders, h.spec.b.id) };
  }

  follow() {
    const b = (this.ctx.services.player as unknown as { body?: { underground: boolean } }).body, p = this.ctx.services.player.position;
    if (!b || !this.ground?.boxes.length) return;
    openTerrain.add(this.ctx.physics);
    if (!b.underground && this.ground.boxes.some((q) => inside(q, p)) && p.y < this.ctx.geo.height(p.x, p.z) + 0.5) b.underground = true;
  }

  update(dt: number, h: Hero, l: Live | null, stairs: WalkStair[]) {
    if (l) this.fill(h, l, stairs);
    const p = this.ctx.services.player.position;
    this.light.update(dt, stairs.some((w) => Math.abs(p.y - w.y) < 1.5 && Math.abs(aheadOf(w, p.x, p.z)) < NEAR && Math.abs(sideOf(w, p.x, p.z)) < w.width / 2 + 1));
  }

  unloaded(l: Live) { if (this.light.lit === l) this.light.dark(); }

  private unground() {
    const g = this.ground;
    if (!g) return;
    this.ground = null;
    for (const off of g.off.reverse()) off();
  }

  end(keep?: Live) {
    this.hushed = null;
    if (!keep || this.light.lit !== keep) this.light.end();
    this.under?.off(); this.under = null;
    this.unground();
  }
}
const inside = (b: Sunk, p: { x: number; y: number; z: number }) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y > b.lo && p.y < b.hi;

import type { Road, XZ } from '../../../../core/data.ts';
import { GROUP } from '../../../../core/physics.ts';
import { dist, type Path } from '../../nav.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import type { Chase, Unit } from '../api.ts';
import { NAME, RANK } from './tune.ts';

export type Cop = Officer & { path: Path | null; s: number; goal: XZ; fresh: boolean; barred: boolean; car: Car | null };
export type Car = Cruiser & { crew: number; goal: XZ; road: Road | null; lane: number };

export interface Tally { round: number; fresh: number; drops: number; dropped: number; foiled: number; rings: number; guards: number; held: number; slipped: number }

export class Desk {
  readonly c: Chase;
  readonly rnd: () => number;
  tally: Tally = Desk.blank();
  private said = -99;
  private n = 0;

  constructor(c: Chase) { this.c = c; this.rnd = c.ctx.rng('police-pursuit-cordon'); }
  static blank(): Tally { return { round: 0, fresh: 0, drops: 0, dropped: 0, foiled: 0, rings: 0, guards: 0, held: 0, slipped: 0 }; }

  get h() { return this.c.h; }
  get cops() { return this.c.h.cops as Cop[]; }
  get cars() { return this.c.h.cars as Car[]; }
  get now() { return this.c.ctx.time; }
  get top() { return Math.min(this.c.tac.cordon.top, 9.4); }

  units() {
    let n = 0;
    for (const o of this.cops) if (o.state === 'chase' || o.state === 'search') n++;
    for (const k of this.cars) if ((k.mode === 'chase' || k.mode === 'search') && k.crew > 0) n++;
    return n;
  }

  claim(u: Unit) { return this.c.claim(u, NAME, RANK); }
  mine(u: Unit) { return this.c.holder(u) === NAME; }
  free(u: Unit) { this.c.free(u, NAME); }
  open(u: Unit) { const by = this.c.holder(u); return (!by || by === 'sweep') && !this.c.busy(u); }

  fit(o: Cop, state: 'chase' | 'search') {
    const F = this.c.tac.feet;
    return o.state === state && o.wait <= 0 && o.stuck < 1.5 && this.open(o) && !F.busy(o) && !F.stride.stranded(o);
  }
  roadworthy(k: Car, mode: 'chase' | 'search') { return k.mode === mode && k.crew > 0 && k.v.health > 0 && k.d.stuck < 2 && this.open(k); }

  hidden(x: number, z: number) { return this.c.tac.screen.hides(x, z); }

  clearGround(x: number, z: number) {
    const S = this.c.ctx.services;
    if (S.vehicles.near(x, z, 3).length || S.world?.surfaceAt?.(x, z) === 'water') return false;
    return !this.c.ctx.physics.raycast({ x, y: this.h.groundY(x, z) + 3, z }, { x: 0, y: -1, z: 0 }, 2.6, GROUP.prop);
  }

  room(x: number, z: number, state: 'chase' | 'search', far = 66) {
    if (this.cops.length < this.h.q.cops) return true;
    const p = this.c.ctx.services.player.position;
    let worst: Cop | null = null, wd = far;
    for (const o of this.cops) {
      const d = Math.min(dist(o.position.x, o.position.z, x, z), dist(o.position.x, o.position.z, p.x, p.z));
      if (d > wd && (o.car ? state === 'search' : d > 66) && o.state === state && this.open(o) && !this.c.tac.screen.shows(o)) { wd = d; worst = o; }
    }
    if (worst) this.h.dropCop(worst);
    return !!worst;
  }

  lay(o: Cop, route: Path, to: XZ) {
    o.path = route; o.s = 0; o.goal = [to[0], to[1]]; o.barred = false; o.repath = Math.max(o.repath, 1.5);
    this.c.tac.feet.planned(o);
  }

  say(lines: readonly string[], u?: Unit, gapS = 12) {
    if (this.now - this.said < gapS) return;
    this.said = this.now;
    this.c.radio(lines[this.n++ % lines.length], u);
  }
  moment(kind: string, at: XZ, text: string) { this.c.ctx.events.emit('police:moment', { kind, at, text }); }
}

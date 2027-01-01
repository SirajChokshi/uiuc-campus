
import { covered } from '../../footcops/porch.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import type { Chase, Layer, MakeLayer } from '../api.ts';
import { Desk, type Car, type Cop } from './common.ts';
import { Intercepts } from './intercept.ts';
import { Perimeter } from './perimeter.ts';
import { NAME, RING, ROUND } from './tune.ts';

export { DROP, FOIL, RING, ROUND } from './tune.ts';

export class Containment implements Layer {
  readonly name = NAME;
  readonly chase: Intercepts;
  readonly ring: Perimeter;
  private D: Desk;
  private afoot = false;
  private ground = true;
  private look = 0;

  constructor(c: Chase) {
    this.D = new Desk(c);
    this.chase = new Intercepts(this.D);
    this.ring = new Perimeter(this.D);
    this.hook();
  }

  get tally() { return this.D.tally; }

  private hook() {
    const T = this.D.c.tac, S = T.squad, W = T.sweep, I = this.chase, P = this.ring, D = this.D;
    const update = S.update.bind(S), stride = T.stride.bind(T);
    S.update = (dt, level, list, live, x, z, vx, vz, sprint) => update(dt, level, I.runs.length ? list.filter((o) => !I.has(o as Cop)) : list, live, x, z, vx, vz, sprint);
    T.stride = (o, gap, resting, dt) => {
      const s = stride(o, gap, resting, dt);
      return I.has(o as Cop) && T.footwork.off < 0 && !D.c.busy(o) ? Math.min(D.top / D.h.sprint, Math.max(s, ROUND.pace)) : s;
    };
    const recycle = T.recycle.bind(T);
    T.recycle = () => { recycle(); I.dispatch(); };
    const pace = W.pace.bind(W), arrive = W.arrive.bind(W), pose = W.pose.bind(W), guarding = W.guarding.bind(W);
    W.pace = (o, left, usual) => P.pace(o, left) || pace(o, left, usual);
    W.arrive = (o, x, z) => P.arrive(o, x, z) || arrive(o, x, z);
    W.pose = (o, x, z, dt) => (P.guards.length ? P.pose(o as Cop, x, z) : null) ?? pose(o, x, z, dt);
    W.guarding = (o) => P.holding(o) || guarding(o);
  }

  reset() { this.chase.reset(); this.ring.end(); this.D.tally = Desk.blank(); this.afoot = false; this.look = 0; }
  lost() { this.chase.stop(); if (this.afoot && this.D.c.level >= RING.from && this.able) this.ring.begin(); }
  found() { this.ring.end(); }

  private get able() {
    const C = this.D.c;
    return !C.idle && !C.scripted && !C.h.indoors && C.h.everSeen && !C.opts.at && C.allows('intercept');
  }

  update(dt: number) {
    const D = this.D, C = D.c, h = D.h, T = C.tac, p = C.ctx.services.player;
    if (h.seen) this.afoot = p.mode === 'foot' && !(h as { skater?: { rolling: boolean } }).skater?.rolling;
    if (!this.afoot || C.idle || C.scripted) { this.chase.stop(); if (this.ring.area || C.idle) this.ring.end(); return; }
    if (h.wanted.searching) { this.ring.update(dt); return; }
    if (!ROUND.every[C.level] || h.lostTrail || T.footwork.off >= 0 || T.feet.scuffle.busy || T.clinging) { this.chase.stop(); return; }
    if (h.seen && (this.look -= dt) <= 0) {
      this.look = 0.5;
      const { x, y, z } = p.position;
      this.ground = (p.grounded === false || Math.abs(y - h.groundY(x, z, y)) < 1.5) && !covered(h.obs, x, z);
    }
    const riding = !!C.layer<Layer & { riding?: boolean }>('ride')?.riding;
    this.chase.update(dt, this.ground && !riding && !T.breath.on && !T.lazy);
  }

  aimFoot(c: Officer) { return this.chase.runs.length ? this.chase.aim(c as Cop) : null; }
  steer(c: Cruiser, dt: number) { return this.chase.steer(c as Car, dt) || this.ring.steer(c as Car, dt); }
  searchSpot(c: Officer) { return this.ring.spot(c as Cop); }
  searchGoal(c: Cruiser) { return this.ring.goal(c as Car); }
  clear(x: number, _y: number, z: number) { return this.ring.clear(x, z); }
  cool(rate: number) { return this.ring.slipped ? rate * RING.slip : rate; }
}

export const make: MakeLayer = (c) => new Containment(c);

import type { Vehicle } from '../../../../vehicles/api.ts';
import type { Person } from '../../../packs/encounters/stage.ts';
import { castOf } from '../cast.ts';
import type { Run } from '../contract.ts';
import { roadworthy } from '../rules.ts';

export type Seat = 'waiting' | 'left' | 'boarding' | 'aboard' | 'out';

export class Rider {
  state: Seat = 'waiting';
  private run: Run;
  private p: Person;
  private car: Vehicle | null = null;
  private t = 0;
  private check = 1;
  private done: (() => void) | null = null;

  constructor(run: Run, p: Person) {
    this.run = run; this.p = p;
    run.s.cleanup(() => this.out(true));
  }

  private get cast() { return castOf(this.run.ctx, this.p.actor ?? this.p.ch); }

  get ready() {
    const a = this.p.actor, st = a?.state;
    if (!this.run.st.people.includes(this.p) || this.p.lent) return false;
    if (st === 'hurt' || st === 'down' || st === 'removed' || st === 'flee') return false;
    const c = this.cast;
    return !c || (c.alive && !c.seized && !c.hurt);
  }

  board(done: () => void) {
    if (this.state !== 'waiting') return;
    this.state = 'boarding'; this.t = 0; this.done = done;
    this.car = this.run.s.car ?? this.run.ride;
    const c = this.cast;
    if (c) c.role = 'ally';
    this.run.board(this.p, () => this.seated());
  }

  private seated() {
    if (this.state !== 'boarding') { if (this.state === 'out') this.eject(true); return; }
    this.state = 'aboard';
    this.settle();
    const f = this.done; this.done = null;
    f?.();
  }

  private settle() {
    const a = this.p.actor, car = this.run.s.car;
    if (!this.p.rides || !a || !car || !roadworthy(car)) return;
    if (a.vehicle === car) { this.car = car; return; }
    if (a.state === 'hurt' || a.state === 'down') return;
    this.car = car;
    this.p.board(car, true, () => {});
  }

  tick(dt: number) {
    this.t += dt;
    if (this.state === 'boarding' && this.t > 10) this.seated();
    if (this.state === 'aboard' && (this.check -= dt) <= 0) { this.check = 2; this.settle(); }
  }

  out(now = false) {
    if (this.state === 'out') { if (now) this.eject(true); return; }
    if (this.state !== 'boarding' && this.state !== 'aboard') return;
    this.state = 'out'; this.done = null;
    if (!this.run.st.people.includes(this.p)) return;
    const p = this.p, a = p.actor;
    if (p.rides && a) {
      if (!a.vehicle) { p.stop(); p.face = () => this.run.me; return; }
      if (now) this.eject(true); else this.run.alight(p);
      p.face = () => this.run.me;
      return;
    }
    p.stop();
    const car = this.car && this.run.st.alive(this.car) ? this.car : null;
    if (car && car !== (this.run.s.car ?? this.run.ride)) {
      const o = car.size.x / 2 + 0.6;
      p.place([car.position.x + Math.cos(car.yaw) * o, car.position.z - Math.sin(car.yaw) * o], car.yaw);
      p.show(true); p.face = () => this.run.me;
    } else this.run.alight(p);
  }

  private eject(now: boolean) {
    const a = this.p.actor;
    if (a?.vehicle) void a.exit?.({ instant: now });
  }
}

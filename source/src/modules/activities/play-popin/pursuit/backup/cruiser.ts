import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../../core/geo.ts';
import type { PursueOptions } from '../../../../traffic/api.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { at, local } from '../../../packs/jobs/roads.ts';
import { clamp, toward } from '../../../packs/jobs/rules.ts';
import { keeperOf } from '../../../play-world/patrol/keeper.ts';
import { cruiser, flag, frame, type Call, type Help } from './help.ts';
import * as L from './lines.ts';
import type { Pose } from './plan.ts';
import { PATIENCE, SHIFT_ON } from './rules.ts';

type State = 'coming' | 'lead' | 'tail';

class Wheel {
  readonly v: Vehicle;
  readonly o: PursueOptions = { speed: 30, gap: 1.5, urgent: true, mode: 'follow' };
  goal: () => XZ;
  private c: Call; private speed = 0; private hand: boolean;
  constructor(c: Call, v: Vehicle, goal: () => XZ) {
    this.c = c; this.v = v; this.goal = goal;
    this.hand = !c.sc.ctx.services.traffic?.pursue;
    if (this.hand) v.setKinematic(true); else this.order();
  }
  order() { if (!this.hand) this.c.sc.ctx.services.traffic!.pursue!(this.v, () => this.goal(), this.o); }
  tick(dt: number) {
    const v = this.v, T = this.c.sc.ctx.services.traffic;
    if (!this.hand) { if (!T!.driver?.(v)) this.order(); return; }
    const p = at(v.position), g = this.goal(), d = dist(p, g);
    this.speed = toward(this.speed, d < 3 ? 0 : this.o.speed ?? 20, 8 * dt);
    if (this.speed < 0.05) return;
    const yaw = v.yaw + clamp(wrapAngle(yawFromDir(g[0] - p[0], g[1] - p[1]) - v.yaw), -2 * dt, 2 * dt);
    const [x, z] = local(p, yaw, this.speed * dt);
    v.place(x, this.c.sc.ctx.services.world?.groundY(x, z) ?? v.position.y, z, yaw, this.speed);
  }
  park() {
    this.c.sc.ctx.services.traffic?.release(this.v);
    const v = this.v, { x, y, z } = v.position, yaw = v.yaw, sp = clamp(v.speed, 0, 10);
    v.setKinematic(false); v.place(x, y + 0.05, z, yaw, sp); v.driver = 'ai'; v.control(0, 0, 1);
  }
}

export class Cruiser implements Help {
  readonly cars: Vehicle[];
  readonly label = 'Backup';
  private c: Call; private w: Wheel;
  private state: State = 'coming';
  private t = 0; private on = 0; private box = 0; private slow = 1; private start: number; private lost = 0; private alone = 0;
  private meet: { path: Path; s: number } | null;
  private off: () => void; private over = false; private closing = false;

  static make(c: Call, spot: Pose & { ahead: number | null }) {
    const k = keeperOf(c.sh);
    if (k) k.room(spot.at, 20); else c.sc.ctx.services.traffic?.clear?.(spot.at[0], spot.at[1], 25);
    const v = cruiser(c.sh, spot.at, spot.yaw, 1212);
    return v ? new Cruiser(c, v, spot.ahead) : null;
  }

  private constructor(c: Call, v: Vehicle, ahead: number | null) {
    this.c = c;
    this.cars = c.grade === 'far' ? [] : [v];
    const { sh, sc, chase } = c, d = chase.suspect.d;
    this.meet = ahead !== null && d.path ? { path: d.path, s: ahead } : null;
    this.start = Math.max(1, dist(at(v.position), d.at));
    this.w = new Wheel(c, v, () => this.aim());
    this.off = sc.mark(() => at(v.position), { kind: 'backup', label: `Backup: ${L.UNIT}`, icon: 'shield', mapOnly: true });
    sh.sound('police_radio', 0.8);
    const bad = c.grade === 'far';
    sh.panel.callout(bad ? 'Called too far back' : 'Backup on the way', bad ? WARN : COOL, bad ? `${L.UNIT} is going in alone` : `${L.UNIT} is moving to cut them off`);
    sc.radio(sh.any(bad ? L.SEND_FAR : L.SEND));
    sc.emit('pursuit:backup', { state: 'called', vehicle: v });
  }

  private aim(): XZ {
    const d = this.c.chase.suspect.d;
    if (this.state === 'tail') return d.at;
    if (this.state === 'coming' && this.meet) return this.meet.path.sample(this.meet.s + 70).at;
    return d.ahead(50);
  }

  private lead() {
    const d = this.c.chase.suspect.d, v = this.w.v, p = at(v.position);
    if (d.routed && d.path) {
      const q = d.path.project(p, Math.max(0, d.s - 60), d.s + 120);
      if (q.d < 12) return q.s - d.s;
    }
    return frame(d.v, v.position).f;
  }

  private join(state: 'lead' | 'tail') {
    const { sh, sc } = this.c, first = this.state === 'coming';
    this.state = state; this.lost = 0; this.c.cap(Infinity);
    this.w.o.offset = state === 'tail' ? 0 : undefined;
    this.w.o.gap = state === 'tail' ? 2 : 1.5;
    if (first) {
      sc.emit('pursuit:backup', { state: 'joined', vehicle: this.w.v });
      sh.panel.callout('Backup’s here', COOL, state === 'lead' ? 'Get behind them to box them in' : 'Get in front to box them in', true);
      sh.say(L.UNIT, sh.any(state === 'lead' ? L.JOIN : L.JOIN_BACK));
    }
  }

  tick(dt: number) {
    const { chase, sh, sc, grade } = this.c, s = chase.suspect, d = s.d, g = s.grip, v = this.w.v, o = this.w.o;
    if (!g || !sh.stage.cars.has(v)) return false;
    this.t += dt;
    this.w.tick(dt);
    const gap = dist(at(v.position), d.at), sp = Math.max(0, d.v.speed), f = this.lead();
    const same = Math.cos(v.yaw - d.v.yaw) > 0.3;

    if (this.state === 'coming') {
      if (this.meet && (d.path !== this.meet.path || !d.routed)) this.meet = null;
      if (this.meet) {
        const eta = (this.meet.s - d.s) / Math.max(8, sp);
        const mine = dist(at(v.position), this.meet.path.sample(this.meet.s).at) / 10;
        o.speed = eta > mine + 3.5 && this.t < 8 ? 0 : f < 80 || this.t > 6 ? clamp(sp * 0.4, 5, 9) : 14;
        if (eta < 0) this.meet = null;
      } else { o.speed = 38; if (this.t > 6) this.c.cap(12); }
      if (gap < (this.t > 6 ? 90 : 60) && f > 4 && same) this.join('lead');
      else if (gap < 35 && f <= 4 && !this.meet) this.join(this.playerAhead() ? 'tail' : 'lead');
      if (grade === 'far' && this.t > 8) return this.leave(true);
      if (this.t > 22) {
        this.c.refund();
        sh.panel.callout('Backup held up', WARN, 'Charge returned');
        sh.say(L.UNIT, 'Can’t get through. Call me again in a bit.');
        return false;
      }
      return true;
    }

    this.on += dt;
    const feet = (v.size.z + d.v.size.z) / 2;
    const blown = grade === 'far', near = !blown && s.gap < 28 && sc.driving;
    if (this.state === 'lead') {
      const want = feet + (this.closing ? 2 : 6);
      if (f < feet * 0.6) {
        o.offset = frame(d.v, sc.ride.position).r > 0 ? -3.2 : 3.2;
        o.speed = Math.max(14, sp + 10);
      } else {
        o.offset = undefined;
        o.speed = Math.max(f > 25 ? 5 : 0, sp + (want - f) * 0.7 + (this.closing ? 0 : 0.5));
        if (o.speed < 0.6) o.speed = 0;
      }
    } else o.speed = Math.max(14, sp + 10);

    const engaged = gap < 30;
    this.lost = engaged ? 0 : this.lost + dt;
    const placed = this.state === 'lead' ? f > 2 && gap < 22 : gap < 18 && this.playerAhead();
    this.closing = placed && near;

    const floor = this.closing ? 0.22 : grade === 'far' ? 0.75 : 0.55;
    this.slow = toward(this.slow, engaged ? floor : 1, (this.closing ? 0.5 : 0.25) * dt);
    this.c.cap(engaged || this.slow < 1 ? Math.max(this.closing ? 3.5 : 6, 20 * this.slow) : Infinity);
    if (engaged && !blown && g.integrity > 0.3) g.hurt(0.012 * dt);

    this.box = clamp(this.box + (this.closing && sp < 10 ? dt / 3 : -dt / 3));
    if (this.box >= 1 && g.holding <= 0) { chase.stop('box'); return false; }

    if (blown && (this.alone += dt) > PATIENCE) return this.leave(true);
    if (!engaged && this.lost > 6 && this.on > 10) return this.leave(false);
    if (this.on > SHIFT_ON && !this.closing) {
      if (engaged && g.integrity < 0.35 && grade !== 'far') { chase.stop('backup'); return false; }
      return this.leave(false);
    }
    return true;
  }

  private playerAhead() { const { sc, chase } = this.c; return chase.suspect.gap < 30 && frame(chase.suspect.v, sc.ride.position).f > 1; }

  private leave(blown: boolean) {
    const { sh } = this.c;
    sh.panel.callout(blown ? 'Backup wasted' : 'Backup peeling off', WARN, blown ? 'Get closer before you call' : 'They’re all yours');
    sh.say(L.UNIT, sh.any(blown ? L.ALONE : L.GONE));
    return false;
  }

  bar(): Bar {
    if (this.state === 'coming') {
      const m = dist(at(this.w.v.position), this.c.chase.suspect.at);
      return { label: 'Backup', value: clamp(1 - m / this.start), text: `${Math.round(m / 10) * 10} m`, color: COOL };
    }
    if ((this.c.chase.suspect.grip?.holding ?? 0) > 0) return { label: 'Backup', value: 1, text: 'Holding', color: GOOD };
    if (this.box > 0) return { label: 'Boxing in', value: Math.max(this.box, this.c.chase.suspect.grip?.holding ?? 0), text: 'Hold it!', color: GOOD };
    return { label: 'Backup', value: clamp(1 - this.on / SHIFT_ON), text: this.c.grade === 'far' ? 'Out alone' : this.state === 'lead' ? 'Get behind them' : 'Get in front', color: COOL, urgent: this.on > SHIFT_ON - 6 };
  }

  paint() { const p = this.w.v.position; flag(this.c.sh, this, { x: p.x, y: p.y + this.w.v.size.y + 1.6, z: p.z }); }

  end(how: string | null) {
    if (this.over) return;
    this.over = true;
    const { sh, sc } = this.c, v = this.w.v;
    this.c.cap(Infinity);
    this.off();
    this.cars.length = 0;
    if (how && this.state !== 'coming' && this.c.grade !== 'far' && (how === 'box' || how === 'pin' || this.closing)) this.c.credit('Boxed in with backup');
    sc.emit('pursuit:backup', { state: 'left', vehicle: v });
    const k = keeperOf(sh);
    if (k) { k.cruiser(v, !!how); return; }
    const T = sc.ctx.services.traffic;
    if (how || !T?.driveTo) this.w.park();
    else {
      v.siren = false;
      const away = local(at(v.position), v.yaw, 400);
      void T.driveTo(v, away[0], away[1], { speed: 14, urgent: true });
    }
    let t = 0;
    this.c.after((dt) => { if ((t += dt) < 8) return true; v.siren = false; return false; });
    sh.leaveCar(v);
  }
}

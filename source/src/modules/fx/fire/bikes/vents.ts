import type { V3 } from '../../../../core/physics.ts';
import { burnOn } from '../../../traffic/nchase/scene.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { awaitingDriver } from '../../../vehicles/nsound/ignition.ts';
import { damageReport, type Blow } from '../../../vehicles/wreck/api.ts';
import { chaseOf } from '../../../vehicles/wreck/limp/chase.ts';
import { Bonds } from '../../drive-smoke/chase.ts';
import { STAGE, burstOf, mostVenting, shareOf, vent, ventOf, warmth, type Vent } from '../../drive-smoke/model.ts';
import type { Car, Run } from '../../driving/drive.ts';
import { fireStrength, ramp } from '../../driving/model.ts';
import type { Fx } from '../../system.ts';
import { fireOf, type FireService, type VehicleBurn } from '../api.ts';
import { restartBurn, startsOver } from '../restart.ts';
import { bikeFire, bikeTaken, bikeVentAt, burnBike, endBike, forgetBike } from './burn.ts';
import { bikeDamage, bikeMayBurn } from './damage.ts';
import { bikeFuel, bikeKind, isBike, type BikeKind } from './kind.ts';

interface State { warm: number; seen: number; hurt: number; burn: number; scorched: boolean; burst: number; burstT: number; puff: number; arc: number }

const BURST = 1.2, PUFF = 0.3;
const service = (s: Fx): FireService | null => fireOf(s.ctx) ?? s.ctx.services?.fx?.fire ?? null;

export function bikeVentOf(kind: BikeKind, d: number, wrecked: boolean, out: Vent) {
  ventOf(d, kind === 'ebike' || kind === 'scooter', wrecked, out);
  if (kind === 'pedal') {
    out.smoke = wrecked ? 1 : 0.7 * ramp(0.55, 0.95, d);
    out.steam = 0; out.arc = 0;
    out.shade = 0.12 - 0.08 * d;
    out.lick = wrecked ? 0 : 0.6 * ramp(0.88, 0.98, d);
  }
  out.leak = out.pipe = 0;
  return out;
}

class BikeVents {
  private s: Fx;
  private states = new WeakMap<Vehicle, State>();
  private live = new Set<Vehicle>();
  private bonds: Bonds;
  private out = vent();
  private told: VehicleBurn = { damage: 0, heat: 0, smoke: 0, steam: 0, soot: 0, age: 0, clear: 0, share: 1, bias: 0, vx: 0, vz: 0, floor: 0 };
  private at: V3 = { x: 0, y: 0, z: 0 };
  private idle = {} as Run;
  private most: number;

  constructor(s: Fx) {
    this.s = s;
    this.bonds = new Bonds(s.ctx);
    this.most = Math.max(2, mostVenting(s.fx.density) - 1);
    s.ctx.events?.on('vehicle:blow', (b) => this.blow(b));
  }

  private state(v: Vehicle) {
    let e = this.states.get(v);
    if (!e) {
      const now = this.s.fx.now;
      this.states.set(v, (e = { warm: now, seen: now, hurt: 0, burn: 0, scorched: false, burst: 0, burstT: 0, puff: 0, arc: 1 }));
    }
    return e;
  }

  private blow(b: Blow) {
    const v = b.vehicle, s = this.s;
    if (!v?.object || !isBike(v) || !s.near(v.position.x, v.position.z, 70) || !bikeMayBurn(s.ctx, v)) return;
    if (s.fx.now - b.time > 1) return;
    const e = this.state(v), k = burstOf(b.amount, 1);
    e.warm = s.fx.now;
    if (k <= 0 || bikeKind(v) === 'pedal' || bikeDamage(v) < 0.15) return;
    e.burst = Math.max(k, e.burstT > 0 ? e.burst : 0); e.burstT = BURST; e.puff = 0;
  }

  restart(v: Vehicle) {
    restartBurn(this.states.get(v));
    const f = service(this.s);
    if (f) forgetBike(f, v);
    this.live.delete(v);
  }

  private end(v: Vehicle) {
    const f = service(this.s);
    if (f) endBike(f, v);
    this.live.delete(v);
  }

  ignite(v: Vehicle, vx: number, vz: number) {
    const f = service(this.s);
    if (!f || !bikeMayBurn(this.s.ctx, v) || bikeTaken(f, v)) return;
    const kind = bikeKind(v), at = bikeVentAt(f, v, 0, this.at), velocity = { x: vx * 0.6, y: 0, z: vz * 0.6 }, floor = v.position.y;
    if (kind === 'pedal') f.smoke(at, { radius: 0.4, velocity, soot: 0.8, density: 0.8, floor });
    else f.burst(at, { fuel: bikeFuel(kind), radius: kind === 'moped' ? 0.6 : 0.45, velocity, floor });
    bikeFire(f, v)?.flare(0.8);
    if (kind !== 'pedal') this.s.fx.emit('sparks', at, { count: 10, velocity, floor });
  }

  wake(c: Car, dt: number) {
    const v = c.v, s = this.s, i = this.idle;
    if (!(v.health < 99.5)) return;
    i.dt = dt; i.g = s.ground(v.position.x, v.position.z, v.position.y); i.grounded = Math.abs(v.position.y - i.g) < 0.8;
    i.speed = i.fwd = 0; i.dist = Math.hypot(v.position.x - s.cam.x, v.position.z - s.cam.z); i.mine = false;
    i.lod = Math.max(0, 1.3 - i.dist / s.q.range) * 0.7 * s.fx.density * s.fx.load;
    this.run(c, i, false);
  }

  run(c: Car, r: Run, aged: boolean) {
    const v = c.v, s = this.s, f = service(s), now = s.fx.now, dt = r.dt;
    if (!f) return;
    if (startsOver(v)) { restartBurn(c); this.restart(v); }
    const wrecked = v.health <= 0, kind = bikeKind(v), ev = kind === 'ebike' || kind === 'scooter';
    if (!(v.health < 99.5) || !bikeMayBurn(s.ctx, v) || (c.surf.kind === 'water' && s.ctx.services.vehicles?.status?.(v).condition === 'flooded')) { this.end(v); return; }
    const own = bikeDamage(v, damageReport(v)), hunt = wrecked ? null : chaseOf(s.ctx, v), bond = wrecked ? null : this.bonds.find(v, hunt);
    const dmg = wrecked ? 1 : this.bonds.damage(bond, v, own, ev), e = this.state(v), away = now - e.seen;
    e.seen = now;
    if (dmg > e.hurt + 0.01 || (v.driver !== 'none' && !wrecked && !awaitingDriver(v))) e.warm = now;
    e.hurt = dmg;
    if (wrecked) {
      if (away > 0.5 && e.burn > 0) c.burn = Math.max(c.burn, burnOn(v, e.burn, away));
      if (!aged) c.burn = burnOn(v, c.burn, dt);
      e.burn = c.burn; c.scorched ||= e.scorched;
    } else { e.burn = c.burn = 0; e.scorched = c.scorched = false; }

    const o = bikeVentOf(kind, dmg, wrecked, this.out);
    let share = 1;
    if (bond && dmg >= STAGE.steam) {
      share = this.bonds.share(bond, v, own, v.health, ev, r.mine ? 1 : 0.6, now, dt, o);
      if (kind === 'pedal') { o.smoke = Math.max(o.smoke, o.steam * 0.5); o.steam = 0; }
    }
    const fire = wrecked ? fireStrength(e.burn) : 0, spent = wrecked ? ramp(40, 110, e.burn) : 0;
    const level = (wrecked ? 1 : warmth(now - e.warm)) * (1 - spent) * share;
    if (e.burstT > 0) this.puff(c, r, e, kind, dmg, f);
    if (level <= 0 || o.steam + o.smoke + fire <= 0 || !this.hold(v, r.mine)) { this.end(v); return; }

    if (o.arc > 0 && (e.arc -= dt * o.arc) <= 0) {
      e.arc = s.fx.r(0.8, 2.2);
      s.fx.emit('sparks', bikeVentAt(f, v, s.fx.rand(), this.at), { count: 5, scale: 0.6, power: 0.4, floor: v.position.y, stream: true });
    }
    const t = this.told, surge = 0.85 + 0.2 * Math.sin(now * 2.1 + v.id);
    t.damage = dmg;
    t.steam = o.steam > 0 ? (0.4 + 0.5 * o.steam) * surge * level : 0;
    t.smoke = o.smoke > 0 ? (wrecked ? 0.9 - spent * 0.6 : (0.3 + 0.5 * o.smoke) * level) * surge : 0;
    t.heat = fire > 0.02 ? fire : o.lick > 0 ? (0.4 + 0.3 * o.lick) * level : 0;
    t.soot = Math.max(0, Math.min(1, 1.03 - (o.shade + spent * 0.2) * 2.4));
    t.age = e.burn;
    t.clear = r.mine && !wrecked ? 0.7 : 0;
    t.share = shareOf(this.live.size);
    t.bias = 0;
    t.vx = c.vx; t.vz = c.vz; t.floor = Math.min(r.g, v.position.y);
    if (burnBike(f, v, t, dt, now)) s.fx.spawned.steam += t.steam * 10 * dt;
    if (fire > 0.02 && !c.scorched && r.speed < 1 && r.grounded && e.burn > 2) {
      const p = bikeVentAt(f, v, 0, this.at);
      c.scorched = e.scorched = true;
      s.decal('scorch', { x: p.x, y: v.position.y, z: p.z }, { size: 1, length: v.size.z * 0.9, yaw: v.yaw });
    }
  }

  private hold(v: Vehicle, mine: boolean) {
    if (this.live.has(v)) return true;
    for (const q of this.live) if (this.s.fx.now - this.state(q).seen > 0.3) this.live.delete(q);
    if (this.live.size >= this.most && !mine) return false;
    this.live.add(v);
    return true;
  }

  private puff(c: Car, r: Run, e: State, kind: BikeKind, dmg: number, f: FireService) {
    e.burstT -= r.dt;
    if ((e.puff -= r.dt) > 0) return;
    e.puff = PUFF;
    const steam = kind === 'moped' && dmg < STAGE.grey, at = bikeVentAt(f, c.v, this.s.fx.rand(), this.at);
    f.smoke(at, { radius: 0.25 + 0.2 * e.burst, velocity: { x: c.vx * 0.7, y: 0, z: c.vz * 0.7 }, density: 0.5 + 0.3 * e.burst, soot: kind === 'moped' ? 0.8 : 0.4, steam: steam ? 1 : 0, linger: 0.6, floor: Math.min(r.g, c.v.position.y) });
  }
}

const all = new WeakMap<Fx, BikeVents>();
export function bikeVents(s: Fx) {
  let b = all.get(s);
  if (!b) all.set(s, (b = new BikeVents(s)));
  return b;
}

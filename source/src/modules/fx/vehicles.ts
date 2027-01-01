import type { V3 } from '../../core/physics.ts';
import type { Vehicle, VehicleKind } from '../vehicles/api.ts';
import { engineHealth } from '../vehicles/bugdrive/engine.ts';
import { readAnchors } from './anchors.ts';
import { Track } from './decals.ts';
import { awaitingDriver } from '../vehicles/nsound/ignition.ts';
import type { RGB } from './effects.ts';
import { ExhaustSmoke } from './fire/drive/exhaust.ts';
import { crashFx } from './driving/crash.ts';
import { ventIdle, vents } from './drive-smoke/index.ts';
import { endEngine, igniteEngine } from './fire/vehicles/engine.ts';
import { vehicleFires, vehicleTaken } from './fire/vehicles/index.ts';
import { ledger } from './fire/vehicles/owned.ts';
import { restartBurn, startsOver } from './fire/restart.ts';
import { igniteBike } from './fire/bikes/index.ts';
import { Drive, More, type Run } from './driving/drive.ts';
import { LAMPS } from './driving/lamps.ts';
import { SteadyLamps } from './rendering/lightpop/steady.ts';
import type { Surface } from './ground.ts';
import { chill, plume, WARMUP, type Plume } from './ngarage/exhaust.ts';
import { rgbOf, type Fx } from './system.ts';

const HEAVY = new Set<VehicleKind>(['bus', 'truck', 'firetruck', 'ambulance']);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const crashSeverity = (force: number) => (Number.isFinite(force) ? clamp01((Math.abs(force) - 1.5) / 24) : 0.3);

interface State {
  v: Vehicle;
  x: number; z: number;
  vx: number; vz: number;
  acc: number;
  slip: number;
  seen: number;
  surf: Surface; surfT: number;
  tracks: Track[];
  wheels: [number, number][];
  exhaust: V3 | null;
  pipe: ExhaustSmoke | null;
  paint: RGB[] | undefined;
  boost: number;
  warm: number;
  burn: number;
  scorched: boolean;
  lastCrash: number;
  fresh: boolean;
  more: More;
}

export class VehicleFx {
  private s: Fx;
  private states = new Map<Vehicle, State>();
  private frame = 0;
  private list: Vehicle[] = [];
  private scanT = 0;
  private drive: Drive;
  private run = {} as Run;
  private plume = {} as Plume;

  constructor(s: Fx) { this.s = s; this.drive = new Drive(s); s.lamps.steady = new SteadyLamps(LAMPS, s.ctx); vents(s); vehicleFires(s.ctx); }

  private state(v: Vehicle) {
    let st = this.states.get(v);
    if (st) return st;
    const obj = v.object;
    const paint: RGB[] | undefined = typeof obj.userData.paint === 'string' ? [rgbOf(obj.userData.paint)] : undefined;
    const { wheels, exhaust } = readAnchors(v), surf = this.s.surface(v.position.x, v.position.z, undefined, v.position.y);
    st = {
      v, x: v.position.x, z: v.position.z, vx: 0, vz: 0, acc: 0, slip: 0, seen: this.frame,
      surf, surfT: 0,
      tracks: wheels.map(() => new Track()), wheels, exhaust, pipe: null, paint, boost: 0, warm: 1, burn: 0, scorched: false, lastCrash: -1, fresh: true,
      more: new More(v, wheels.length, surf),
    };
    this.states.set(v, st);
    return st;
  }

  started(v: Vehicle) { const st = this.state(v); st.boost = 1.2; if (Math.abs(v.speed) < 1) st.warm = 0; }

  restart(v: Vehicle) {
    restartBurn(this.states.get(v));
    vents(this.s).restart(v);
    const fire = vehicleFires(this.s.ctx);
    if (!fire) return;
    endEngine(fire, v);
    ledger(fire).spent.delete(v);
  }

  wrecked(v: Vehicle) {
    if (startsOver(v)) this.restart(v);
    const { x, y, z } = v.position;
    if (this.s.near(x, z) && igniteBike(this.s, v, this.state(v).vx, this.state(v).vz)) return;
    if (v.kind === 'bike' || v.kind === 'scooter' || !this.s.near(x, z)) return;
    const st = this.state(v), vel = { x: st.vx * 0.6, y: 0, z: st.vz * 0.6 }, fire = vehicleFires(this.s.ctx);
    if (fire && vehicleTaken(fire, v)) return;
    const at = { ...(igniteEngine(fire, v, vel.x, vel.z, y) ?? this.drive.engine(st.more, v)) };
    this.s.fx.emit('sparks', at, { count: 18, velocity: vel, floor: y });
  }

  crash(e: { vehicle: Vehicle; other?: Vehicle; force: number; x: number; y: number; z: number; weighed?: { harder?: boolean } }) {
    const v = e.vehicle;
    if (!v?.position) return 0;
    const x = Number.isFinite(e.x) ? e.x : v.position.x, z = Number.isFinite(e.z) ? e.z : v.position.z;
    if (!this.s.near(x, z, this.s.q.range * 1.5)) return 0;
    const st = this.state(v), now = this.s.ctx.time;
    if (now - st.lastCrash < 0.15 && !e.weighed?.harder) return 0;
    st.lastCrash = now;
    const them = e.other?.position ? this.state(e.other) : undefined, ovx = them?.vx ?? 0, ovz = them?.vz ?? 0;
    if (them) them.lastCrash = now;
    const sev = crashSeverity(e.force);
    const floor = this.s.floor(x, v.position.y, z);
    const y = Math.max(Number.isFinite(e.y) ? e.y : v.position.y, floor + 0.35);
    const at = { x, y, z };
    let ox = x - v.position.x, oz = z - v.position.z;
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const vx = st.vx, vz = st.vz;
    this.s.defer(() => crashFx(this.s, { v, other: e.other, paint: st.paint?.[0], at, sev, ox, oz, vx, vz, ovx, ovz, surf: st.surf, floor }));
    return sev;
  }

  update(dt: number) {
    const svc = this.s.ctx.services.vehicles;
    const steady = this.s.lamps.steady!;
    if (dt > 0) { if (steady.begin(this.s.cam, dt)) this.scanT = 0; this.drive.begin(); }
    if (!svc || dt <= 0 || this.s.indoors) { if (dt > 0) steady.end(this.s.lamps, dt); return; }
    this.frame++;
    const cam = this.s.cam, range = this.s.q.range;
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.25;
      this.list = (svc.near(cam.x, cam.z, range + 20) ?? []).filter((v) => v?.position);
      if (this.list.length > 40) this.list = this.list.sort((a, b) => Math.hypot(a.position.x - cam.x, a.position.z - cam.z) - Math.hypot(b.position.x - cam.x, b.position.z - cam.z)).slice(0, 40);
    }
    const mine = this.s.ctx.services.player?.vehicle;
    if (mine && this.list[0] !== mine) this.list = [mine, ...this.list.filter((v) => v !== mine)];
    for (const v of this.list) {
      if (v.object?.parent === null && !svc.all.includes(v)) continue;
      this.one(this.state(v), dt);
    }
    steady.end(this.s.lamps, dt);
    if (this.frame % 120 === 0) for (const [v, st] of this.states) if (this.frame - st.seen > 120) { endEngine(vehicleFires(this.s.ctx), v, true); this.states.delete(v); }
  }

  private one(st: State, dt: number) {
    const { v } = st, { fx } = this.s, s = this.s;
    const { x, y, z } = v.position;
    const mx = (x - st.x) / dt, mz = (z - st.z) / dt;
    const jumped = Math.hypot(mx, mz) > 120 || this.frame - st.seen > 1;
    st.x = x; st.z = z; st.seen = this.frame;
    if (jumped) { st.fresh = true; st.tracks.forEach((t) => t.end()); st.more.reset(); }
    const fwdX = -Math.sin(v.yaw), fwdZ = -Math.cos(v.yaw);
    let vx = mx, vz = mz;
    const body = v.body;
    const dynamic = !!body?.isValid() && body.isDynamic();
    if (dynamic) { const l = body!.linvel(); vx = l.x; vz = l.z; }
    else if (st.fresh) { vx = fwdX * (v.speed || 0); vz = fwdZ * (v.speed || 0); }
    const before = Math.hypot(st.vx, st.vz);
    const blend = st.fresh ? 1 : 1 - Math.exp(-dt * 20);
    st.vx += (vx - st.vx) * blend; st.vz += (vz - st.vz) * blend;
    const speed = Math.hypot(st.vx, st.vz);
    if (st.fresh) { st.acc = 0; st.slip = 0; st.fresh = false; }
    else st.acc += ((speed - before) / dt - st.acc) * (1 - Math.exp(-dt * 8));

    if (startsOver(v)) this.restart(v);
    const hp = Number.isFinite(v.health) ? v.health / 100 : 1;
    const active = (v.driver !== 'none' && !awaitingDriver(v)) || speed > 0.5 || hp < 0.5;
    if (!active) { if (st.more.live) { st.slip = 0; st.burn = 0; st.scorched = false; st.more.reset(); st.more.live = false; st.tracks.forEach((t) => t.end()); } if (hp < 0.995) ventIdle(s, st, dt); else endEngine(vehicleFires(s.ctx), v); return; }
    st.more.live = true;

    const dist = Math.hypot(x - s.cam.x, z - s.cam.z);
    const mine = v.driver === 'player';
    const lod = (mine ? 1 : clamp01(1.3 - dist / s.q.range) * 0.7) * fx.density * fx.load;
    const heavy = HEAVY.has(v.kind);

    if ((st.surfT -= dt) <= 0) { st.surfT = 0.15; st.surf = s.surface(x, z, undefined, y); }
    const g = s.ground(x, z, y);
    const grounded = Math.abs(y - g) < 0.8 && !v.handling?.airborne;

    const fwd = st.vx * fwdX + st.vz * fwdZ, slip = clamp01(v.slip ?? 0);
    st.slip += (slip - st.slip) * (1 - Math.exp(-dt * 12));

    const r = this.run;
    r.dt = dt; r.g = g; r.grounded = grounded; r.speed = speed; r.fwd = fwd; r.fx = fwdX; r.fz = fwdZ;
    r.lod = lod; r.hp = mine && hp < 0.5 ? engineHealth(s.ctx, v) / 100 : hp; r.dist = dist; r.mine = mine; r.heavy = heavy; r.dynamic = dynamic;
    this.drive.run(st, r);

    st.boost = Math.max(0, st.boost - dt);
    if (st.exhaust && !v.object.userData.electric && v.driver !== 'none' && hp > 0 && (mine || dist < 45)) {
      st.warm = Math.min(1, st.warm + dt / WARMUP);
      const env = s.ctx.services.env, push = clamp01(Math.abs(v.throttle ?? 0) * (0.3 + st.acc / 4));
      const P = plume(this.plume, chill(s.weather, s.snow, env?.night ?? 0, env?.time ?? 13), push, st.boost / 1.2, st.warm, hp, heavy);
      const fade = clamp01(1 - (speed - 8) / 10);
      if (P.rate > 0 && fade > 0) {
        st.pipe ??= new ExhaustSmoke(v, st.exhaust);
        st.pipe.run(fx.shared.service, P, fade * lod / fx.density, push, st.vx, st.vz, mine, dt);
      } else st.pipe?.rest(dt);
    } else st.pipe?.rest(dt);
  }
}

import { shielded } from '../../vehicles/peaceful-riders/rules.ts';
import { ridersKept, ridersOpen } from '../peaceful-borrow/borrow.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { wornTo } from '../../vehicles/takedown/damage-wear.ts';
import type { DriverInfo, TrafficService } from '../api.ts';
import { calmCrew } from '../peaceful-chase/block.ts';
import { BIKE } from '../graph.ts';
import { startHeight } from '../ground.ts';
import type { Sim } from '../sim.ts';
import { classOf, Driver, specOf, type Surroundings } from './driver.ts';
import { Manners } from './manners.ts';
import { Nav } from './nav.ts';
import { overlap, type Obstacle } from './pilot.ts';
import { Terrain } from './scenery.ts';

const M = { x: 0, z: 0, dx: 0, dz: 0, hl: 0, hw: 0 };

const rider = (on: boolean, o: Obstacle) => { if (on) o.rider = true; return o; };

interface Prev { driver: Vehicle['driver']; kinematic: boolean }

interface Seat {
  v: Vehicle; d: Driver; was: Prev;
  loose: number; hitAt: number;
  gx: number; gz: number;
  owed: number;
  brakeUntil: number;
  health: number;
  attack: boolean;
}

export interface Hooks {
  surface(x: number, z: number, nearY?: number): number;
  visible(x: number, z: number): boolean;
  take(v: Vehicle): Prev | null;
  released(v: Vehicle): void;
}

export function drivers(ctx: Ctx, sim: Sim, hooks: Hooks) {
  const S = ctx.services, seats = new Map<Vehicle, Seat>();
  let env: Surroundings | null = null, live = false, listening = false;
  const crew = new Set<Driver>(), manners = new Manners(sim);
  const before = { x: 0, z: 0 };

  const setup = (): Surroundings => {
    if (env) return env;
    const scene = new Terrain(ctx.geo, ctx.data.areas ?? []);
    const o = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
    scene.live = (ax, az, bx, bz, y) => {
      const d = Math.hypot(bx - ax, bz - az);
      if (!live || d < 0.1) return false;
      o.x = ax; o.y = y + 0.8; o.z = az; dir.x = (bx - ax) / d; dir.z = (bz - az) / d;
      const h = ctx.physics.raycast(o, dir, d, GROUP.static | GROUP.prop);
      return !!h && Math.abs(h.normal.y) < 0.6;
    };
    return (env = {
      nav: new Nav(sim.g, ctx.data.roads ?? []), scene, rng: ctx.rng('traffic-drivers'),
      crew: () => crew, busy: (c, dist, v, hl, waited, need, me) => manners.busy(c, dist, v, hl, waited, need, me),
      around: (x, z, r, self) => {
        const out: Obstacle[] = [];
        sim.around(x, z, r, (a) => { out.push(rider(a.cls === BIKE, manners.describe(a, self.p.y))); });
        for (const b of sim.bodies) {
          if (b.ref === self.ref || Math.abs(b.x - x) > r || Math.abs(b.z - z) > r) continue;
          const person = b.kind === 'ped' || b.kind === 'player', other = seats.get(b.ref as Vehicle);
          const patience = other ? 60 : b.player ? 4 : b.ai ? (b.dwelling ? 2 : 12) : 1;
          out.push(rider(classOf((b.ref as Vehicle | undefined)?.kind ?? 'sedan') === BIKE, { x: b.x, y: b.y ?? self.p.y, z: b.z, vx: b.vx, vz: b.vz, dx: b.dx, dz: b.dz, hl: b.hl, hw: b.hw, kind: person ? 'person' : other ? 'rival' : 'car', patience, hard: !!(b.ref as Vehicle | undefined)?.kinematic, ref: b.ref }));
        }
        if (S.pedestrians && !S.pedestrians.count) for (const q of S.pedestrians.near(x, z, r)) {
          if (q.state === 'sit') continue;
          const o = q.position;
          out.push({ x: o.x, y: o.y, z: o.z, vx: q.velocity?.x ?? 0, vz: q.velocity?.z ?? 0, dx: 0, dz: 1, hl: 0.35, hw: 0.35, kind: 'person', ref: q });
        }
        return out;
      },
      visible: (x, z) => Math.hypot(x - S.player.position.x, z - S.player.position.z) < 40 || hooks.visible(x, z),
      signal: (e) => sim.signalFor(e),
      grip: () => Math.max(0.75, sim.speedK),
      bump: (v, speed) => seats.get(v as Vehicle)?.d.bumped(speed),
    });
  };

  const ready = () => {
    const e = setup();
    if (listening) return e;
    listening = true;
    ctx.events.on('vehicle:enter', ({ vehicle }) => { const s = seats.get(vehicle); if (s) lose(s, 'stolen'); });
    ctx.events.on('vehicle:crash', (e) => {
      const a = seats.get(e.vehicle), b = e.other && seats.get(e.other);
      if (a) hit(a, e.force, e.other);
      if (b) hit(b, e.force, e.vehicle);
    });
    return e;
  };

  const usable = (v: Vehicle) => !!v && v.driver !== 'player' && !ridersKept(v) && v.health > 0 && S.vehicles.all.includes(v);

  const seat = (v: Vehicle): Seat => {
    const cur = seats.get(v);
    if (cur) return cur;
    const e = ready(), was = hooks.take(v) ?? { driver: v.driver, kinematic: !!v.kinematic }, speed = v.speed;
    v.control(0, 0, 0);
    v.driver = 'ai'; v.indicator = null;
    v.setKinematic(true);
    const d = new Driver(e, v.kind, v.position.x, v.position.y, v.position.z, v.yaw, speed, specOf(v.kind, v.size.x, v.size.z, v.topSpeed), v);
    const s: Seat = { v, d, was, loose: 0, hitAt: -9, gx: NaN, gz: NaN, owed: 0, brakeUntil: 0, health: v.health, attack: false };
    seats.set(v, s); crew.add(d);
    ridersOpen(v);
    return s;
  };

  const drop = (s: Seat) => { seats.delete(s.v); crew.delete(s.d); s.v.indicator = null; s.d.cancel(); };
  const lose = (s: Seat, reason: 'hit' | 'stolen') => {
    if (reason === 'hit' && shielded(s.v)) return;
    drop(s);
    const v = s.v;
    if (reason === 'stolen' && ridersKept(v)) return;
    if (reason === 'hit') { v.setKinematic(false); v.control(0, 0, 1); if (v.driver === 'ai') v.driver = s.was.driver; }
    ctx.events.emit('traffic:handover', { vehicle: v, reason });
  };
  const release = (v: Vehicle, keep = false) => {
    const s = seats.get(v);
    if (!s) return false;
    drop(s);
    v.control(0, 0, 0);
    if (keep) {
      if (v.driver === 'ai') v.driver = s.was.driver;
      if (s.was.kinematic) v.setKinematic(true); else if (s.loose <= 0) v.setKinematic(false);
      return true;
    }
    v.place(v.position.x, v.position.y, v.position.z, v.yaw, 0);
    if (v.driver === 'ai') v.driver = s.was.driver;
    v.setKinematic(s.was.kinematic);
    hooks.released(v);
    return true;
  };

  const hit = (s: Seat, force: number, by?: Vehicle) => {
    const { v, d } = s, p = d.p, them = by?.body;
    if (shielded(v)) return;
    unhurt(s);
    if (s.loose > 0 || !by || !them?.isValid() || !them.isDynamic() || ctx.time - s.hitAt < 1 || force < 2) return;
    s.hitAt = ctx.time;
    s.loose = d.mode === 'ram' ? 0.7 : d.mode === 'follow' ? 1.5 : 1.1;
    let nx = p.x - by.position.x, nz = p.z - by.position.z;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    const player = by.driver === 'player';
    const ovx = player ? before.x : -Math.sin(by.yaw) * by.speed, ovz = player ? before.z : -Math.cos(by.yaw) * by.speed;
    const mvx = p.fx * p.v, mvz = p.fz * p.v, closing = Math.max(0, (ovx - mvx) * nx + (ovz - mvz) * nz);
    v.setKinematic(false);
    v.control(0, 0, d.mode === 'follow' ? 0.6 : 0.25);
    const me = v.body;
    if (!me?.isValid()) return;
    const k = them.mass() / (them.mass() + me.mass() || 1), take = Math.min(20, closing * k * 1.1);
    me.setLinvel({ x: mvx + nx * take, y: 0, z: mvz + nz * take }, true);
    const cur = them.linvel(), loss = closing - ((cur.x - mvx) * nx + (cur.z - mvz) * nz), back = Math.max(0, Math.min(14, loss - closing * (1 - k)));
    them.setLinvel({ x: cur.x + nx * back, y: cur.y, z: cur.z + nz * back }, true);
  };

  const engage = (s: Seat) => {
    const { v, d } = s, p = d.p, o = d.prey, other = o?.ref as Vehicle | undefined;
    if (!d.c.ram || !o || !other || other.kinematic !== false || !other.body?.isValid() || !other.body.isDynamic() || ctx.time - s.hitAt < 1.5) return;
    const look = 0.15 + 1 / 30;
    M.x = o.x + o.vx * look; M.z = o.z + o.vz * look; M.dx = o.dx; M.dz = o.dz; M.hl = o.hl; M.hw = o.hw;
    const fx = p.fx, fz = p.fz;
    if (!overlap(p.x + fx * p.v * look, p.z + fz * p.v * look, fx, fz, p.spec.hw + 0.1, p.spec.hl + 0.3, M)) return;
    const along = o.vx * fx + o.vz * fz, closing = p.v - along, cut = Math.max(0, closing - (5 + 6 * d.fury));
    s.hitAt = ctx.time; s.loose = 0.9; s.attack = true;
    if (cut > 0) v.place(p.x, p.y, p.z, p.yaw, Math.max(0, p.v - cut));
    v.setKinematic(false);
    v.control(0.4, 0, 0);
    d.landed();
  };

  const unhurt = (s: Seat) => { s.health = Math.min(s.health, wornTo(s.v)); if (s.v.health < s.health && s.d.mode !== 'ram') s.v.health = s.health; };

  const brace = (s: Seat, pv: Vehicle, dt: number) => {
    const { v, d } = s, p = d.p, b = pv.body;
    if (ctx.time - s.hitAt < 1.5 || Math.abs(pv.position.y - p.y) > 2.5 || !b?.isValid() || !b.isDynamic()) return;
    const u = b.linvel(), fx = p.fx, fz = p.fz, rx = p.x - pv.position.x, rz = p.z - pv.position.z;
    const closing = ((u.x - fx * p.v) * rx + (u.z - fz * p.v) * rz) / (Math.hypot(rx, rz) || 1);
    if (closing < 4) return;
    const look = 0.07 + dt;
    M.x = pv.position.x + u.x * look; M.z = pv.position.z + u.z * look; M.dx = -Math.sin(pv.yaw); M.dz = -Math.cos(pv.yaw); M.hl = pv.size.z / 2; M.hw = pv.size.x / 2;
    if (!overlap(p.x + fx * p.v * look, p.z + fz * p.v * look, fx, fz, p.spec.hw, p.spec.hl, M)) return;
    s.hitAt = ctx.time; s.loose = d.mode === 'ram' ? 0.9 : 1.2;
    v.setKinematic(false);
    v.control(0, 0, 0.2);
  };

  const regain = (s: Seat) => {
    const v = s.v, q = v.object.quaternion;
    if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.7) v.recover?.();
    const speed = v.speed;
    v.control(0, 0, 0);
    v.setKinematic(true);
    s.loose = 0; s.gx = NaN; s.attack = false;
    s.d.resume(v.position.x, v.position.y, v.position.z, v.yaw, speed);
  };

  const place = (s: Seat) => {
    const { d, v } = s, p = d.p;
    if (d.snapped) {
      d.snapped = false;
      const h = sim.g.near(p.x, p.z, 10, d.cls)[0];
      p.y = h ? startHeight(hooks.surface, h.lane, h.s, p.x, p.z) : hooks.surface(p.x, p.z);
      s.gx = NaN;
    }
    if (!(Math.abs(p.x - s.gx) + Math.abs(p.z - s.gz) < (d.far ? 6 : 0.4))) { p.y = hooks.surface(p.x, p.z, p.y); s.gx = p.x; s.gz = p.z; }
    v.place(p.x, p.y, p.z, p.yaw, p.v);
  };

  const update = (dt: number) => {
    manners.settle();
    if (!seats.size || dt <= 0) return;
    const pl = S.player, pv = pl.mode === 'drive' ? pl.vehicle : null, f = pl.position;
    const keep = Math.exp(-dt * 3);
    before.x *= keep; before.z *= keep;
    if (pv && Math.abs(pv.speed) >= Math.hypot(before.x, before.z) - 0.5) { before.x = -Math.sin(pv.yaw) * pv.speed; before.z = -Math.cos(pv.yaw) * pv.speed; }
    const reachOut = (sim.limits.view ?? sim.limits.radius) + 60;
    for (const s of seats.values()) {
      const { v, d } = s, p = d.p;
      if (!S.vehicles.all.includes(v)) { drop(s); continue; }
      if (v.driver === 'player') { lose(s, 'stolen'); continue; }
      if (v.driver !== 'ai') { drop(s); continue; }
      if (s.loose > 0 || ctx.time - s.hitAt < 4) unhurt(s);
      if (v.health <= 0 && !shielded(v)) { lose(s, 'hit'); continue; }
      s.health = v.health;
      if (Math.abs(p.spec.hl - v.size.z / 2) > 0.05 && v.size.z < 16) p.spec = specOf(v.kind, v.size.x, v.size.z, v.topSpeed);
      const dist = Math.hypot(v.position.x - f.x, v.position.z - f.z);
      if (v.kinematic === false && s.loose <= 0) { s.loose = 1.2; s.hitAt = ctx.time; }
      live = dist < 160;
      d.far = dist > reachOut + (d.far ? -40 : 40);
      if (s.loose > 0) {
        if (S.takedown?.of(v)?.seized) { s.loose = Math.max(s.loose, 0.6); s.hitAt = ctx.time; p.x = v.position.x; p.y = v.position.y; p.z = v.position.z; p.yaw = v.yaw; p.v = v.speed; continue; }
        s.loose -= dt;
        const slid = v.body?.isValid() ? Math.abs(v.body.angvel().y) : 0;
        if (s.loose < 0.5) v.control(0, 0, s.attack ? 0.3 : 0.1);
        const touching = !!pv && Math.hypot(pv.position.x - v.position.x, pv.position.z - v.position.z) < (pv.size.z + v.size.z) / 2 + 0.5 && Math.abs(pv.speed) > 6 && !!v.body?.isValid() && Math.abs(v.body.angvel().y) > 0.4;
        const age = ctx.time - s.hitAt;
        if ((s.loose > 0 || (slid > 1 && age < 3) || (touching && age < 3)) && dist < 180) { p.x = v.position.x; p.y = v.position.y; p.z = v.position.z; p.yaw = v.yaw; p.v = v.speed; s.loose = Math.max(s.loose, 1e-3); continue; }
        regain(s);
      } else if (Math.abs(v.position.x - p.x) + Math.abs(v.position.z - p.z) > 1) { d.resume(v.position.x, v.position.y, v.position.z, v.yaw, v.speed); s.gx = NaN; }
      s.owed += dt;
      if (d.far && s.owed < 0.2) continue;
      const n = d.far ? 1 : Math.ceil(s.owed / 0.05 - 1e-6);
      for (let i = 0; i < n; i++) d.update(s.owed / n);
      s.owed = 0;
      if (p.acc < -1.2) s.brakeUntil = ctx.time + 0.3;
      place(s);
      if (d.c.ram) engage(s);
      if (pv && dist < 16 && s.loose <= 0 && d.cls !== BIKE && classOf(pv.kind) !== BIKE) brace(s, pv, dt);
    }
  };

  const trip = (v: Vehicle, go: (d: Driver, done: (ok: boolean) => void) => void) => new Promise<boolean>((resolve) => {
    if (!usable(v)) return resolve(false);
    const had = seats.has(v), s = seat(v);
    let failed = false;
    go(s.d, (ok) => { failed = !ok; resolve(ok); });
    if (failed && !had) { seats.delete(v); crew.delete(s.d); v.driver = s.was.driver; v.setKinematic(s.was.kinematic); }
  });

  const service: Required<Pick<TrafficService, 'pursue' | 'flee' | 'race' | 'lead' | 'driver'>> = {
    pursue(v, target, opts) { if (typeof target === 'function' && usable(v)) seat(v).d.pursue(target, opts ?? {}); },
    flee(v, from, opts) { if (typeof from === 'function' && usable(v)) seat(v).d.flee(from, opts ?? {}); },
    race: (v, points, opts) => trip(v, (d, done) => d.race(points, opts ?? {}, done)),
    lead: (v, to, follower, opts) => (typeof follower === 'function' ? trip(v, (d, done) => d.lead(to, follower, opts ?? {}, done)) : Promise.resolve(false)),
    driver(v) {
      const s = seats.get(v);
      if (!s) return null;
      const st = s.d.status();
      if (s.loose > 0 && st.state !== 'arrived') st.state = 'recover';
      return st;
    },
  };
  const info = (v: Vehicle): DriverInfo | null => {
    const s = seats.get(v);
    if (!s) return null;
    const { d } = s;
    return { indicator: d.indicator, braking: Math.abs(d.p.v) < 0.3 || ctx.time < s.brakeUntil, waiting: d.held ?? d.p.wait, street: d.street() };
  };
  const mark = () => {
    if (!seats.size) return;
    for (const b of sim.bodies) {
      const s = seats.get(b.ref as Vehicle);
      if (!s || s.d.far) continue;
      if (s.d.hurrying && s.d.p.v > 2) b.siren = true;
      manners.guard(b, s.v);
      const x = s.d.holding;
      if (x) manners.grant(x);
    }
  };
  calmCrew(service);
  return { ...service, info, update, mark, release, has: (v: Vehicle) => seats.has(v) };
}

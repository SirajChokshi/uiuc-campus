import { shielded } from '../vehicles/peaceful-riders/rules.ts';
import * as THREE from 'three/webgpu';
import type { DriverInfo, Room } from './api.ts';
import { Clearance, type Hinge } from './drivers/clearance.ts';
import { defineModule, type Quality } from '../../core/types.ts';
import { holdNudged, onNudge } from '../vehicles/drive-lights/nudge.ts';
import { claimPushed, notePushed, rejoinPushed } from './drive-lights/rejoin.ts';
import type { Ped } from '../pedestrians/api.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { caughtInPileUp } from '../vehicles/bugdrive/pileup.ts';
import { drivers } from './drivers/crew.ts';
import { responders } from './nchase/depot.ts';
import { BIKE, BUS, CAR, LaneGraph, type WorldControl } from './graph.ts';
import { startHeight } from './ground.ts';
import { shareMiddle } from './ngarage/scramble.ts';
import { wrecked } from './nstuck/bender.ts';
import { waitForThief } from '../vehicles/njack/approach.ts';
import { LifeHost } from './behavior/host.ts';
import { Curbs } from './ncrowd/curbside.ts';
import { guideOf } from './behavior/foresight.ts';
import { obstacle, type Obstacle } from './hillclimb/sctraffic.ts';
import { streetFiller } from '../../core/seamless/tripflow-street.ts';
import { Sim, type Agent, type Body, type Limits } from './sim.ts';
import { hobble, hobbling } from './drive-jams/hobble.ts';
import { hooks } from './drive-hooks/index.ts';
import { chauffeur } from './cabby-chauffeur/index.ts';
import { ridersKept, ridersOpen, ridersOpenNear, ridersTrafficBorrow } from './peaceful-borrow/borrow.ts';

const LIMITS: Record<Quality, Limits> = {
  low: { radius: 200, cars: 40, bikes: 6, view: 180 },
  medium: { radius: 260, cars: 70, bikes: 10, view: 260 },
  high: { radius: 320, cars: 110, bikes: 14, view: 350 },
  ultra: { radius: 380, cars: 160, bikes: 20, view: 450 },
};

interface Car {
  v: Vehicle;
  a: Agent;
  own: boolean;
  was: { driver: Vehicle['driver']; kinematic: boolean };
  health: number;
  asked: number;
  seen: number;
  gx: number; gz: number; stride: number;
  info?: DriverInfo;
}
interface Wreck { v: Vehicle; since: number; health: number; severe: boolean }

const STANDING = new Set(['wait', 'idle', 'npc', 'chat', 'phone', 'greet']);

let step: (dt: number) => void = () => {};

const turnOf = (a: Agent) => (a.indicator === 'left' || a.indicator === 'right' ? a.indicator : null);

export default defineModule({
  name: 'traffic',
  order: 80,
  init(ctx) {
    const S = ctx.services;
    const world = S.world;
    const control: WorldControl | undefined = world?.control ? (n, r) => world.control!(n, r) : undefined;
    const graph = new LaneGraph(ctx.data.roads ?? [], ctx.data.props ?? [], ctx.data.manifest.bounds, control);
    const cars = new Map<Vehicle, Car>(), wrecks = new Map<Vehicle, Wreck>();
    let lastHorn = -9;
    const horn = (vehicle: Vehicle) => { lastHorn = ctx.time; ctx.events.emit('vehicle:horn', { vehicle }); ctx.events.emit('traffic:honk', { vehicle }); };
    const frustum = new THREE.Frustum(), mat = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 4);
    const surface = (x: number, z: number, nearY?: number) => {
      const y = world?.groundY(x, z, nearY);
      return y !== undefined && Number.isFinite(y) ? y : ctx.geo.height(x, z);
    };
    const ground = (a: Agent) => (Number.isNaN(a.y) ? startHeight(surface, a.lane, a.s, a.x, a.z) : surface(a.x, a.z, a.y));

    const hidden = (x: number, y: number, z: number, d: number) => {
      const c = ctx.camera.position;
      let run = 0;
      for (let t = 12; t < d - 12; t += 8) {
        const f = t / d, b = ctx.geo.buildingAt(c.x + (x - c.x) * f, c.z + (z - c.z) * f);
        if (b && b.height > 5 && b.baseY + b.height > c.y + (y - c.y) * f + 3) { if (++run > 1) return true; } else run = 0;
      }
      return false;
    };
    const visible = (x: number, z: number, bike = false) => {
      const c = ctx.camera.position, far = (sim.limits.view ?? sim.limits.radius) * (bike ? 0.45 : 1);
      const y = ctx.geo.height(x, z) + 1, d = Math.hypot(x - c.x, z - c.z), d3 = Math.hypot(d, y - c.y);
      if (d3 > far + 6) return false;
      sphere.center.set(x, y, z); sphere.radius = 10 + d * 0.06;
      if (!frustum.intersectsSphere(sphere)) return false;
      if (d < 90) return true;
      const nx = (-(z - c.z) / d) * 5, nz = ((x - c.x) / d) * 5;
      return !(hidden(x + nx, y + 2, z + nz, d) && hidden(x - nx, y + 2, z - nz, d));
    };
    const facing = { x: 0, z: -1 };

    const fit = (a: Agent, v: Vehicle) => {
      if (v.topSpeed && v.topSpeed > 0) a.h = { ...a.h, top: Math.min(a.h.top, v.topSpeed) };
      if (v.size.z > 0.5) a.hl = Math.min(v.size.z / 2, 10);
      if (v.size.x > 0.2) a.hw = Math.min(v.size.x / 2, 1.8);
      hobble(ctx, a, v);
    };
    const place = (c: Car) => {
      const { a, v } = c;
      if (!(Math.abs(a.x - c.gx) + Math.abs(a.z - c.gz) < c.stride)) { a.y = ground(a); c.gx = a.x; c.gz = a.z; }
      v.place(a.x, a.y, a.z, a.yaw, a.v);
    };
    const bind = (a: Agent, v: Vehicle, own: boolean, was: Car['was']) => {
      v.driver = 'ai';
      v.setKinematic(true);
      const c: Car = { v, a, own, was, health: v.health, asked: -9, seen: 0, gx: NaN, gz: NaN, stride: 0.25 };
      a.body = c;
      cars.set(v, c);
      ridersOpen(v);
      place(c);
      return c;
    };
    const unbind = (c: Car) => { cars.delete(c.v); c.v.indicator = null; sim.drop(c.a); };

    const sim = new Sim(graph, {
      spawn(a) {
        a.y = ground(a);
        const v = S.vehicles.spawn(a.kind, a.x, a.z, a.yaw, { owner: 'traffic', kinematic: true, driver: 'ai', y: a.y });
        fit(a, v);
        bind(a, v, true, { driver: 'none', kinematic: false });
        return true;
      },
      visit(a) {
        a.y = ground(a);
        const v = S.vehicles.visitingBus?.(a.x, a.z, a.yaw, a.lane.edge.rank >= 4 && a.lane.edge.laneW > 3, { owner: 'traffic', kinematic: true, driver: 'ai', y: a.y });
        if (!v) return false;
        fit(a, v);
        bind(a, v, true, { driver: 'none', kinematic: false });
        return true;
      },
      remove(a) {
        const c = a.body as Car;
        cars.delete(c.v);
        if (!ridersKept(c.v)) S.vehicles.remove(c.v);
      },
      honk(a) {
        if (Math.hypot(a.x - sim.focus.x, a.z - sim.focus.z) < 120 && ctx.time - lastHorn > 0.6) horn((a.body as Car).v);
      },
      signal: (node, road) => world?.signal(node, road) ?? 'none',
      visible,
      facing: () => facing,
      hour: () => S.env?.time ?? 12,
    }, ctx.rng('traffic'), { ...(LIMITS[ctx.config.quality] ?? LIMITS.high), slice: ctx.config.capture ? undefined : 1.5 });

    const hinges = new WeakMap<Vehicle, Hinge>();
    const clearance = (sim.clearance = new Clearance(sim, sim.way, ctx.data.roads ?? []));
    clearance.hinge = (b) => {
      const v = b.ref as Vehicle, t = v?.trailer;
      if (!t) return null;
      let h = hinges.get(v);
      if (!h) hinges.set(v, (h = { back: t.joint.z, reach: t.joint.axle - t.joint.z, dx: 0, dz: 1 }));
      h.dx = -Math.sin(v.yaw + t.bend); h.dz = -Math.cos(v.yaw + t.bend);
      return h;
    };
    const life = new LifeHost(ctx, sim, horn);

    const giveBack = (c: Car) => {
      unbind(c);
      const { v } = c;
      v.place(v.position.x, v.position.y, v.position.z, v.yaw, 0);
      if (v.driver === 'ai') v.driver = c.was.driver;
      v.setKinematic(c.was.kinematic);
    };

    const stolen = (c: Car) => {
      unbind(c);
      if (ridersKept(c.v)) return;
      ctx.events.emit('traffic:handover', { vehicle: c.v, reason: 'stolen' });
    };

    const hit = (c: Car, impact: number, by?: Vehicle) => {
      const { v, a } = c;
      if (shielded(v)) return;
      if (a.cruising) { unbind(c); return; }
      if (a.cls !== BIKE) horn(v);
      unbind(c);
      v.setKinematic(false);
      v.control(0, 0, 1);
      if (by?.driver === 'player') shove(v, by, a);
      ctx.events.emit('traffic:handover', { vehicle: v, reason: 'hit' });
      if (c.own) {
        const severe = wrecked(impact, v.health) || a.cls === BIKE || v.health <= c.health * 0.5;
        if (severe) v.driver = 'none';
        else v.indicator = 'hazard';
        wrecks.set(v, { v, since: ctx.time, health: c.health, severe });
        life.crashed(v, a, impact, by, severe);
      } else if (v.driver === 'ai') v.driver = c.was.driver;
    };

    const shove = (v: Vehicle, by: Vehicle, a: Agent) => {
      const me = v.body, them = by.body;
      if (!me?.isValid() || !them?.isValid() || !me.isDynamic()) return;
      let nx = a.x - by.position.x, nz = a.z - by.position.z;
      const d = Math.hypot(nx, nz) || 1;
      nx /= d; nz /= d;
      const closing = (recent.x - a.dx * a.v) * nx + (recent.z - a.dz * a.v) * nz;
      if (closing <= 0) return;
      const k = them.mass() / (them.mass() + me.mass() || 1);
      me.setLinvel({ x: a.dx * a.v + nx * closing * k, y: 0, z: a.dz * a.v + nz * closing * k }, true);
      if (them.isDynamic()) {
        const cur = them.linvel(), loss = closing - (cur.x - a.dx * a.v) * nx - (cur.z - a.dz * a.v) * nz, back = Math.max(0, loss - closing * (1 - k));
        them.setLinvel({ x: cur.x + nx * back, y: cur.y, z: cur.z + nz * back }, true);
      }
    };

    let released: Vehicle | null = null;
    const recent = { x: 0, z: 0 };

    const crew = drivers(ctx, sim, {
      surface, visible, released: (v) => { released = v; },
      take: (v) => { wrecks.delete(v); const c = cars.get(v); if (!c) return null; unbind(c); return c.was; },
    });
    const curbside = new Curbs(sim, {
      agent: (v) => cars.get(v)?.a ?? null, plain: (v) => !(v as { model?: { utility?: boolean } }).model?.utility, busy: (v) => cars.has(v) || crew.has(v) || wrecks.has(v) || !S.vehicles.all.includes(v),
      take: (a, v) => { v.owner = 'traffic'; bind(a, v, true, { driver: 'none', kinematic: false }); },
      drop: (v) => { const c = cars.get(v)!; unbind(c); v.driver = 'none'; },
    });
    streetFiller(ctx, { get filling() { return sim.filling; }, hurry(ms) { sim.hurried = ms; } });
    ctx.services.traffic = {
      curbside,
      chauffeur: chauffeur(ctx, sim, { cars, wrecks, crew, fit, bind, surface }),
      ...hooks(ctx, sim, { cars, wrecks, crew, fit, bind }),
      pursue: crew.pursue, flee: crew.flee, race: crew.race, lead: crew.lead, driver: crew.driver,
      get density() { return sim.density; },
      set density(d) { sim.density = Number.isFinite(d) ? Math.max(0, Math.min(d, 5)) : 1; },
      get count() { return cars.size; },
      driveTo(v, x, z, opts = {}) {
        crew.release(v, true);
        return new Promise<boolean>((resolve) => {
          if (!v || !Number.isFinite(x) || !Number.isFinite(z) || v.driver === 'player' || !S.vehicles.all.includes(v)) return resolve(false);
          const c = cars.get(v);
          const cls = v.kind === 'bike' || v.kind === 'scooter' ? BIKE : v.kind === 'bus' ? BUS : CAR;
          const t = c?.a.trip;
          if (c && t && !c.a.helm && t.urgent === !!opts.urgent && (Math.hypot(t.x - x, t.z - z) < 4 || (ctx.time - c.asked < 0.5 && Math.hypot(t.x - x, t.z - z) < 40))) {
            const old = t.done;
            t.done = resolve; t.speed = opts.speed && opts.speed > 0 ? opts.speed : undefined;
            if (t.urgent && (t.x !== x || t.z !== z)) t.updated = sim.time;
            old(false);
            return;
          }
          let car = c, r = c ? sim.route(cls, c.a.x, c.a.z, c.a.yaw, x, z, c.a) : null;
          if (!r || !car) {
            r = sim.route(cls, v.position.x, v.position.z, v.yaw, x, z);
            if (!r) return resolve(false);
            if (c) unbind(c);
            wrecks.delete(v);
            const a = sim.adopt(v.kind, v.position.x, v.position.z, v.yaw, v.speed, r.start.lane, r.start.s);
            fit(a, v);
            a.y = v.position.y;
            car = bind(a, v, c?.own ?? false, c?.was ?? { driver: v.driver, kinematic: v.kinematic ?? false });
          }
          car.asked = ctx.time;
          car.a.siren = v.siren || !!opts.urgent;
          sim.setTrip(car.a, r, x, z, resolve, opts);
        });
      },
      release(v) {
        if (crew.release(v)) return;
        const c = cars.get(v);
        released = c ? v : null;
        if (c) giveBack(c);
        wrecks.delete(v);
      },
      clear(x = 0, z = 0, r = Infinity) {
        for (const c of [...cars.values()]) if (c.a.ambient && Math.hypot(c.a.x - x, c.a.z - z) <= r) { unbind(c); if (!ridersKept(c.v)) S.vehicles.remove(c.v); }
      },
      shareMiddle: (x, z, hold) => shareMiddle(sim, x, z, hold),
      info(v) {
        if (crew.has(v)) return crew.info(v);
        const c = cars.get(v);
        if (!c) return null;
        const a = c.a, m = a.mood, o = c.info;
        const indicator = sim.life.hazard(a) ? 'hazard' : turnOf(a) ?? (hobbling(a) ? 'hazard' : null), braking = a.v < 0.3 || sim.time < a.brakeUntil, street = a.lane.edge.road.name;
        if (o && o.indicator === indicator && o.braking === braking && o.waiting === a.wait && o.street === street && o.doing === m?.act && o.personality === m?.t.kind) return o;
        return (c.info = { indicator, braking, waiting: a.wait, street, personality: m?.t.kind, doing: m?.act });
      },
      share(v, course) {
        const b = pool.get(v);
        if (!b || cars.has(v)) return null;
        b.x = v.position.x; b.y = v.position.y; b.z = v.position.z;
        if (b.yaw !== v.yaw) { b.yaw = v.yaw; b.dx = -Math.sin(v.yaw); b.dz = -Math.cos(v.yaw); }
        b.vx = b.dx * v.speed; b.vz = b.dz * v.speed; b.ai = v.driver === 'ai'; b.dwelling = false;
        return clearance.share(b, course) as Room<Vehicle> | null;
      },
      cruise(v, snap) {
        if (cars.has(v)) return cars.get(v)!.a.cruising;
        if (v.driver === 'player' || crew.has(v) || !S.vehicles.all.includes(v)) return false;
        const a = sim.roam(v.kind, v.position.x, v.position.z, v.yaw, v.speed, snap);
        if (!a) return false;
        fit(a, v); a.y = v.position.y;
        bind(a, v, false, { driver: v.driver, kinematic: v.kinematic ?? false });
        return true;
      },
    };

    const rescue = responders(ctx, sim, cars, surface, fit, bind, giveBack);
    ridersTrafficBorrow(ctx.services.traffic, (v) => crew.has(v) || (cars.has(v) && !v.unoccupied), () => rescue.call);
    const ev = ctx.events;
    ev.on('vehicle:enter', ({ vehicle }) => {
      const c = cars.get(vehicle);
      if (c) stolen(c);
      else if (vehicle === released && !ridersKept(vehicle)) ctx.events.emit('traffic:handover', { vehicle, reason: 'stolen' });
      released = null;
      wrecks.delete(vehicle);
    });
    ev.on('vehicle:crash', (e) => {
      for (const [me, other] of [[e.vehicle, e.other], [e.other, e.vehicle]] as [Vehicle | undefined, Vehicle | undefined][]) {
        const c = me && cars.get(me);
        if (!c || (other && cars.has(other))) continue;
        if (other?.driver === 'player' ? e.force > 1.2 || c.v.health < c.health : caughtInPileUp(c.v) || c.v.health < c.health * 0.95) hit(c, e.force, other);
      }
    });
    waitForThief(ctx, () => sim.time, (v) => cars.get(v)?.a);
    ev.on('vehicle:horn', ({ vehicle }) => {
      if (vehicle.driver === 'player') for (const { a } of cars.values()) if (a.blocker?.ref === vehicle && a.nerve > 0.5) sim.honk(a);
    });
    onNudge((v, by) => { const c = cars.get(v); if (!c?.own || !c.a.ambient || c.a.cls === BIKE || c.a.siren) return false; hit(c, 1.5, by); notePushed(v, c.a.lane); return true; });
    ev.on('player:attack', (p) => frighten(p.x, p.z, 4, 1.5));
    ev.on('ped:hit', (p) => { if (p.byPlayer) frighten(p.x, p.z, 35, 4); });
    ev.on('player:teleport', (p) => { if (Math.hypot(p.x - sim.focus.x, p.z - sim.focus.z) > 60) sim.refill(); });

    function frighten(x: number, z: number, r: number, secs: number) {
      sim.around(x, z, r, (a) => {
        if (!a.ambient || Math.hypot(a.x - x, a.z - z) > r + a.hl) return;
        if (!a.lane.src || a.v < 4) a.halt = sim.time + secs * (0.6 + a.nerve);
        if (a.nerve > 0.4) sim.honk(a);
      });
    }

    const pool = new WeakMap<Vehicle, Obstacle>();
    const foot: Body = obstacle('player', 0.4, 0.4);
    foot.player = true;
    const peds: Body[] = [], pedPool = new WeakMap<Ped, Body>();
    const movers: Body[] = [];
    let pedAt = -1, frame = 0;
    const cops = new Map<number, { x: number; z: number; t: number }>();

    const bodies = () => {
      const p = S.player, out = sim.bodies;
      out.length = 0; movers.length = 0; frame++;
      const all = S.vehicles.all;
      for (let i = 0; i < all.length; i++) {
        const v = all[i], c = cars.get(v);
        if (c) { c.seen = frame; continue; }
        let b = pool.get(v);
        if (!b) pool.set(v, (b = obstacle('vehicle', v.size.z / 2, v.size.x / 2, v)));
        b.x = v.position.x; b.y = v.position.y; b.z = v.position.z;
        if (b.yaw !== v.yaw) { b.yaw = v.yaw; b.dx = -Math.sin(v.yaw); b.dz = -Math.cos(v.yaw); }
        b.vx = b.dx * v.speed; b.vz = b.dz * v.speed;
        b.crew = v.driver === 'ai' && crew.has(v);
        b.turn = v.indicator === 'left' || v.indicator === 'right' ? v.indicator : null;
        b.player = v.driver === 'player'; b.ai = v.driver === 'ai'; b.siren = v.siren; b.dwelling = false;
        b.kind = wrecks.size && wrecks.has(v) ? 'crash' : 'vehicle';
        out.push(b);
        if (v.speed * v.speed >= 2) movers.push(b);
      }
      for (const bus of S.transit?.buses ?? []) { const b = pool.get(bus.vehicle); if (b) { b.dwelling = !!bus.atStop; b.guide = guideOf(bus, b.guide); } }
      if (!p.vehicle && !S.interiors?.inside) {
        foot.x = p.position.x; foot.y = p.position.y; foot.z = p.position.z; foot.vx = p.velocity.x; foot.vz = p.velocity.z; foot.ref = p;
        out.push(foot);
      }
      for (const b of peds) { const q = b.ref as Ped; b.x = q.position.x; b.z = q.position.z; }
      if (ctx.time - pedAt > 0.1) {
        pedAt = ctx.time;
        peds.length = 0;
        if (S.pedestrians) for (const q of S.pedestrians.near(p.position.x, p.position.z, 180)) {
          if (q.state === 'sit') continue;
          const v = STANDING.has(q.state) ? undefined : q.velocity;
          let b = pedPool.get(q);
          if (!b) pedPool.set(q, (b = obstacle('ped', 0.35, 0.35, q)));
          b.x = q.position.x; b.y = q.position.y; b.z = q.position.z; b.vx = v?.x ?? 0; b.vz = v?.z ?? 0; b.crossing = q.state === 'cross'; b.far = b.crossing ? S.pedestrians.farSide?.(q) : null;
          peds.push(b);
        }
        for (const q of S.police?.officers ?? []) {
          const last = cops.get(q.id), span = ctx.time - (last?.t ?? ctx.time);
          let vx = span > 0 ? (q.position.x - last!.x) / span : 0, vz = span > 0 ? (q.position.z - last!.z) / span : 0;
          if (vx * vx + vz * vz > 150) vx = vz = 0;
          cops.set(q.id, { x: q.position.x, z: q.position.z, t: ctx.time });
          const b = obstacle('ped', 0.35, 0.35, q);
          b.x = q.position.x; b.y = q.position.y; b.z = q.position.z; b.vx = vx; b.vz = vz; b.ai = q.state !== 'hold' && q.state !== 'down';
          peds.push(b);
        }
      }
      for (const b of peds) out.push(b);
    };

    const contacts = () => {
      for (const b of movers) {
        if (b.kind !== 'vehicle') continue;
        sim.around(b.x, b.z, b.hl + 10, (a) => {
          if (Math.abs(a.y - (b.y ?? a.y)) > 3 || !touching(a, b)) return;
          const impact = Math.hypot(b.vx - a.dx * a.v, b.vz - a.dz * a.v);
          if (b.player && impact > 1.5 && !(b.ref as Vehicle).body) hit(a.body as Car, impact);
          else if (!b.player && impact > 3 && a.v > 2 && Math.abs(a.dx * b.dx + a.dz * b.dz) < 0.7) a.halt = sim.time + 1;
        });
      }
    };

    const tidyWrecks = () => {
      for (const w of wrecks.values()) {
        const { v } = w, age = ctx.time - w.since;
        if (!S.vehicles.all.includes(v) || v.driver === 'player' || v.owner !== 'traffic' || ridersKept(v)) { wrecks.delete(v); continue; }
        if (v.health <= 0 || v.health < w.health * 0.5) w.severe = true;
        if (!w.severe && age > life.delay(v) && Math.abs(v.speed) < 1) {
          const h = rejoinPushed(sim, v, age - life.delay(v));
          const q = v.object.quaternion, upright = 1 - 2 * (q.x * q.x + q.z * q.z) > 0.8;
          if (h && upright) {
            wrecks.delete(v);
            const a = sim.adopt(v.kind, v.position.x, v.position.z, v.yaw, 0, h.lane, h.s);
            a.ambient = true; a.honkAt = sim.time + 10; a.y = v.position.y; v.indicator = null;
            fit(a, v);
            bind(a, v, true, { driver: 'none', kinematic: false });
            life.resumed(v, a);
            claimPushed(v, a);
            continue;
          }
          if (age > 12 + life.delay(v) - 4) w.severe = true;
        }
        if (w.severe && v.driver === 'ai') { v.driver = 'none'; v.indicator = null; }
        const d = Math.hypot(v.position.x - sim.focus.x, v.position.z - sim.focus.z);
        if (d > sim.limits.radius * 1.25 || (age > 40 && d > 60 && !rescue.holds(v) && !visible(v.position.x, v.position.z))) { wrecks.delete(v); S.vehicles.remove(v); }
      }
    };

    step = (dt) => {
      const p = S.player.position;
      sim.focus.x = p.x; sim.focus.z = p.z;
      ctx.camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(mat.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse), ctx.camera.coordinateSystem, ctx.camera.reversedDepth);
      const m = ctx.camera.matrixWorld.elements, ml = Math.hypot(m[8], m[10]) || 1;
      facing.x = -m[8] / ml; facing.z = -m[10] / ml;
      released = null;
      bodies();
      if (wrecks.size) holdNudged(wrecks, ctx.time, life);
      life.sense(S.player.vehicle ? pool.get(S.player.vehicle) : undefined, S.player.vehicle);
      if (S.env) sim.setWeather(S.env.weather, S.env.wetness);
      for (const c of cars.values()) {
        const { v, a } = c;
        if (c.seen !== frame || ridersKept(v)) { unbind(c); continue; }
        if (v.driver === 'player' || (S.player.vehicle === v && S.player.mode === 'drive')) { stolen(c); continue; }
        if (v.driver !== 'ai') { unbind(c); continue; }
        if (c.own && v.owner !== 'traffic' && a.ambient) { unbind(c); continue; }
        if (shielded(v)) c.health = v.health;
        if (v.health <= 0 || v.health < c.health * 0.92) { hit(c, ((c.health - v.health) / (c.health || 1)) * 30); continue; }
        if (!shielded(v) && Math.abs(v.position.x - a.x) + Math.abs(v.position.z - a.z) > 6 + a.v * 0.5) { if (c.own) hit(c, 5); else unbind(c); continue; }
        if (!a.trip?.urgent) a.siren = v.siren;
      }
      const pv = S.player.mode === 'drive' ? S.player.vehicle : null, keep = Math.exp(-dt * 3);
      recent.x *= keep; recent.z *= keep;
      if (pv && Math.abs(pv.speed) >= Math.hypot(recent.x, recent.z) - 0.5) { recent.x = -Math.sin(pv.yaw) * pv.speed; recent.z = -Math.cos(pv.yaw) * pv.speed; }
      contacts();
      crew.mark();
      sim.update(dt);
      crew.update(dt);
      for (const c of cars.values()) {
        const { a, v } = c;
        if (a.acc < -0.8 || (a.acc < -0.5 && sim.time < a.brakeUntil)) a.brakeUntil = sim.time + 0.4;
        c.stride = Math.abs(a.x - p.x) + Math.abs(a.z - p.z) > 160 ? 2.5 : 0.25;
        if (a.v > 0 || v.speed !== 0 || Math.abs(a.x - v.position.x) + Math.abs(a.z - v.position.z) > 0.005) place(c);
      }
      if (wrecks.size) tidyWrecks();
      rescue.update(dt);
      ridersOpenNear(ctx);
    };
  },
  update(dt) { step(dt); },
});

function touching(a: Agent, b: Body) {
  const rx = b.x - a.x, rz = b.z - a.z, r = a.hl + b.hl;
  if (rx * rx + rz * rz > r * r) return false;
  const sep = (ux: number, uz: number) => {
    const ra = a.hl * Math.abs(a.dx * ux + a.dz * uz) + a.hw * Math.abs(a.dx * uz - a.dz * ux);
    const rb = b.hl * Math.abs(b.dx * ux + b.dz * uz) + b.hw * Math.abs(b.dx * uz - b.dz * ux);
    return Math.abs(rx * ux + rz * uz) > ra + rb - 0.05;
  };
  return !sep(a.dx, a.dz) && !sep(-a.dz, a.dx) && !sep(b.dx, b.dz) && !sep(-b.dz, b.dx);
}

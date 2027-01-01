import { restartBurn } from '../fire/restart.ts';
import { idleBike, isBike, restartBike, ventBike, watchBikes } from '../fire/bikes/index.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { engineHealth } from '../../vehicles/bugdrive/engine.ts';
import { awaitingDriver } from '../../vehicles/nsound/ignition.ts';
import { damageReport, type Blow, type DamageReport } from '../../vehicles/wreck/api.ts';
import { chaseOf } from '../../vehicles/wreck/limp/chase.ts';
import { readAnchors } from '../anchors.ts';
import type { Car, Run } from '../driving/drive.ts';
import { clamp01, fireStrength, ramp } from '../driving/model.ts';
import type { RGB } from '../effects.ts';
import { burnEngine, endEngine, engineFire, lickHeat, puffEngine } from '../fire/vehicles/engine.ts';
import { engineEnd } from '../fire/vehicles/end.ts';
import { readAheadWith, vehicleFires } from '../fire/vehicles/index.ts';
import { HIT, MODE, TILE, type Spawn } from '../pool.ts';
import { DECAL_LIFT, type Fx } from '../system.ts';
import { Bonds, SETTLE } from './chase.ts';
import { HeavyVents } from './heavy.ts';
import { Marks, type Mark } from './leaks.ts';
import { COOL, STAGE, bayOf, burstOf, mostVenting, shareOf, underLoad, vent, ventOf, warmth, type Bay } from './model.ts';

const COOLANT: RGB = [0.02, 0.045, 0.03], OIL: RGB = [0.006, 0.005, 0.004];
const DROP_COOLANT: RGB = [0.12, 0.3, 0.14], DROP_OIL: RGB = [0.05, 0.04, 0.03];
const ARC: RGB = [0.55, 0.7, 1];

const BURST = 1.6;
const PUFF = 0.3;
const LEAK_NEAR = 32;

class Engine {
  readonly out = vent();
  readonly v: Vehicle;
  bay: Bay;
  pipe: V3 | null;
  model: string | undefined;
  refit = 4;
  warm: number;
  seen: number;
  hurt: number;
  burn = 0;
  scorched = false;
  load = 0; gain = 0; lean = 1; rank = 0;
  bias = 0;
  drip = 0; arc = 1;
  burst = 0; burstT = 0; burstX = 0; burstAt = -9; puff = 0;
  pool: Mark | null = null; poolBorn = 0; still = 0; grown = 0; grow = 0;
  gone = 0; left = 1;
  known = false; flooded = false; sense = 0; look = 0;

  constructor(v: Vehicle, now: number) {
    this.v = v; this.warm = this.seen = now; this.hurt = 0;
    this.bay = bayOf(v.kind, v.size, v.seat, null, engineEnd(v) > 0); this.pipe = null;
    this.fit(v);
  }

  fit(v: Vehicle) {
    this.model = v.modelId;
    const p = v.glassPane?.('front')?.corners;
    const screen = p ? { y: (p[0][1] + p[1][1]) / 2, z: (p[0][2] + p[1][2]) / 2, half: Math.abs(p[0][0] - p[1][0]) / 2 } : null;
    this.bay = bayOf(v.kind, v.size, v.seat, screen, engineEnd(v) > 0);
    this.pipe = readAnchors(v).exhaust;
  }
}

const early = new WeakMap<Vehicle, Engine>();
readAheadWith((v) => { if (!early.has(v)) early.set(v, new Engine(v, 0)); });

const FRESH = 1;
const restoring = (r: DamageReport) => !!(r as DamageReport & { own?: { restoring?: boolean } }).own?.restoring;

const running = (v: Vehicle) => v.driver !== 'none' && !awaitingDriver(v);

class Vents {
  private s: Fx;
  private engines = new WeakMap<DamageReport, Engine>();
  private slots: Engine[] = [];
  private most: number;
  private pools: Marks;
  private drops: Marks;
  private p: V3 = { x: 0, y: 0, z: 0 };
  private idle = {} as Run;
  private told = engineFire();
  private bonds: Bonds;
  private ahead = 0;
  private rx = 1; private ry = 0; private rz = 0;
  private ux = 0; private uy = 1; private uz = 0;
  private bx = 0; private by = 0; private bz = 1;
  private v!: Vehicle;
  private rear: Vehicle['object'] | null = null;
  readonly tally = { bursts: 0 };
  private heavy: HeavyVents;

  constructor(s: Fx) {
    this.s = s;
    const fx = s.fx, ground = (x: number, z: number, y: number) => {
      const g = s.ground(x, z, y);
      return (Math.abs(g - y) < 0.6 ? g : y) + DECAL_LIFT;
    };
    this.most = mostVenting(fx.density);
    this.pools = new Marks(fx.decals, 10, ground);
    this.drops = new Marks(fx.decals, Math.round(90 * Math.max(0.5, fx.density)), ground);
    this.heavy = new HeavyVents(s, { pools: this.pools, drops: this.drops, tally: this.tally, hold: (e, r) => this.hold(e as Engine, r), free: (e) => this.free(e as Engine), count: () => this.slots.length });
    s.ctx.events?.on('vehicle:blow', (b) => this.blow(b));
    this.bonds = new Bonds(s.ctx);
    watchBikes(s);
  }

  get active() { let n = 0; for (const e of this.slots) if (this.s.fx.now - e.seen < 0.3) n++; return n; }
  get marks() { return this.pools.laid + this.drops.laid; }

  private engine(v: Vehicle, r: DamageReport) {
    let e = this.engines.get(r);
    if (!e) {
      const had = early.get(v);
      if (had) { early.delete(v); had.warm = had.seen = this.s.fx.now; }
      this.engines.set(r, (e = had ?? new Engine(v, this.s.fx.now)));
      let last = -Infinity;
      for (const b of r.blows) last = Math.max(last, b.time);
      if (last > -Infinity && last < e.warm) e.warm = last;
    }
    return e;
  }

  restart(v: Vehicle) {
    restartBike(this.s, v);
    const r = damageReport(v);
    if (!r) return;
    restartBurn(this.engines.get(r));
    this.heavy.restart(r);
  }

  private blow(b: Blow) {
    const v = b.vehicle, s = this.s;
    if (!v?.object || !s.near(v.position.x, v.position.z, 70)) return;
    if (isBike(v)) return;
    const r = damageReport(v), now = s.fx.now;
    if (!r || restoring(r) || now - b.time > FRESH) return;
    if (this.heavy.takes(v)) return this.heavy.blow(b, r);
    const e = this.engine(v, r), ev = !!v.object.userData.electric;
    if (b.cost > 0) e.warm = now;
    const facing = ev ? Math.max(-b.nz, Math.abs(b.nx)) : b.nz * e.bay.end;
    const k = burstOf(b.amount, facing);
    if (k <= 0 || (now - e.burstAt < 1 && k <= e.burst * 1.5)) return;
    e.burst = k; e.burstT = BURST; e.burstAt = now; e.warm = now;
    e.burstX = Math.max(-1, Math.min(1, b.x / (v.size.x / 2)));
    this.tally.bursts++;
  }

  wake(c: Car, dt: number) {
    const v = c.v;
    if (idleBike(this.s, c, dt)) return;
    if (c.wheels.length === 2 || !(v.health < 99.5)) return;
    const r = damageReport(v);
    if (!r) return;
    if (this.heavy.takes(v)) return this.heavy.wake(c, dt, r);
    const s = this.s, now = s.fx.now;
    let e = this.engines.get(r);
    if (!e) { if (r.engine < STAGE.steam) return; e = this.engine(v, r); }
    if (e.burstT <= 0) {
      if (r.engine < STAGE.steam && !(e.hurt >= STAGE.steam && this.bonds.find(v, chaseOf(s.ctx, v)))) { e.hurt = r.engine; e.known = true; return; }
      if (now - e.warm > COOL[1] && !(e.known && r.engine > e.hurt + 0.01)) { e.hurt = r.engine; e.known = true; return; }
    }
    const i = this.idle, dist = Math.hypot(v.position.x - s.cam.x, v.position.z - s.cam.z);
    if ((e.look -= dt) <= 0) { e.look = 1; c.surf = s.surface(v.position.x, v.position.z, undefined, v.position.y); }
    i.dt = dt; i.g = s.ground(v.position.x, v.position.z, v.position.y); i.grounded = Math.abs(v.position.y - i.g) < 0.8;
    i.speed = i.fwd = 0; i.fx = -Math.sin(v.yaw); i.fz = -Math.cos(v.yaw); i.dist = dist; i.mine = false; i.dynamic = false; i.hp = v.health / 100;
    i.lod = clamp01(1.3 - dist / s.q.range) * 0.7 * s.fx.density * s.fx.load;
    i.heavy = v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck' || v.kind === 'ambulance';
    this.run(c, i);
  }

  run(c: Car, r: Run): boolean {
    const v = c.v;
    if (ventBike(this.s, c, r)) return true;
    if (c.wheels.length === 2 || !(v.health < 99.5)) return false;
    const rep = damageReport(v);
    if (!rep) return false;
    if (this.heavy.takes(v)) { this.heavy.run(c, r, rep); return true; }
    const s = this.s, fx = s.fx, now = fx.now, dt = r.dt, wrecked = v.health <= 0;
    const hunt = wrecked ? null : chaseOf(s.ctx, v), bond = wrecked ? null : this.bonds.find(v, hunt);
    const dmg = wrecked ? 1 : this.bonds.damage(bond, v, rep.engine, !!v.object.userData.electric);
    let e = this.engines.get(rep);
    if (!e) { if (dmg < STAGE.steam) return true; e = this.engine(v, rep); }
    if (dmg < STAGE.steam && e.burstT <= 0) { e.hurt = dmg; e.seen = now; e.known = true; if (running(v)) e.warm = now; endEngine(vehicleFires(s.ctx), v); return true; }

    const away = now - e.seen;
    e.seen = now;
    const on = running(v) && !wrecked;
    if (on) e.warm = now;
    if (dmg > e.hurt + 0.01) { e.left = 1; if (e.known) e.warm = now; }
    e.known = true;
    e.hurt = dmg;
    if (e.model !== v.modelId || (e.refit > 0 && (e.refit -= dt) <= 0)) e.fit(v);

    if (wrecked) {
      if (away > 0.5 && e.burn > 0) c.burn = Math.max(c.burn, e.burn + away);
      if (c.burn <= 0) c.burn = dt;
      e.burn = c.burn; c.scorched ||= e.scorched;
    } else { e.burn = c.burn = 0; e.scorched = c.scorched = false; }

    if ((e.sense -= dt) <= 0) {
      e.sense = 0.5;
      e.flooded = c.surf.kind === 'water' && s.ctx.services.vehicles?.status?.(v).condition === 'flooded';
      const z = rep.zones, f = e.bay.end < 0 ? 0 : 2;
      e.bias = Math.max(-1, Math.min(1, (z[f + 1] - z[f]) * 2 + (z[6 + f / 2] - z[4 + f / 2])));
    }
    if (e.flooded) { e.burstT = 0; this.free(e); endEngine(vehicleFires(s.ctx), v); return true; }

    const ev = !!v.object.userData.electric, o = ventOf(dmg, ev, wrecked, e.out);
    const warm = wrecked ? 1 : warmth(now - e.warm);
    let share = 1;
    if (bond) share = this.bonds.share(bond, v, rep.engine, hunt && v.driver === 'player' ? engineHealth(s.ctx, v) : v.health, ev, r.mine ? 1 : Math.min(1, Math.max(r.lod, 0.3) / fx.density), now, dt, o);
    const fire = wrecked ? fireStrength(e.burn) : 0, spent = wrecked ? ramp(40, 110, e.burn) : 0;
    const idle = (warm <= 0 || spent >= 1 || (o.steam + o.smoke <= 0)) && e.burstT <= 0;
    if (idle && !(hunt && bond!.draws)) { e.gain = 0; this.free(e); endEngine(vehicleFires(s.ctx), v); return true; }

    this.frame(v);
    const who = s.ctx.services?.player;
    const chase = r.mine && !wrecked && !who?.cameraShotActive && r.dist < 16 && (s.cam.x - v.position.x) * this.bx + (s.cam.z - v.position.z) * this.bz > r.dist * 0.5;
    if (chase) {
      const across = s.wind.x * this.rx + s.wind.z * this.rz;
      if (Math.abs(across) > 0.4) e.lean = Math.sign(across); else if (Math.abs(e.bias) > 0.3) e.lean = Math.sign(e.bias);
    }
    this.ahead = 0;
    if (bond) {
      const lead = who?.vehicle;
      if (!r.mine && lead && !who.cameraShotActive && r.dist < 45) {
        const along = (v.position.x - s.cam.x) * r.fx + (v.position.z - s.cam.z) * r.fz;
        if (along > r.dist * 0.7) this.ahead = ramp(4, 14, r.speed) * (1 - ramp(30, 45, r.dist)) * (hunt ? 1 : clamp01(bond.ease / SETTLE));
      }
      if (hunt && bond.draws) this.bonds.clear(s.emitters, v, chase ? 0.5 + 0.5 * ramp(2, 16, r.speed) : this.ahead * 0.5, chase ? this.rx * e.lean : 0, chase ? this.rz * e.lean : 0);
    }
    if (idle) {
      if (hunt && o.leak > 0 && warm > 0 && (r.mine || r.dist < LEAK_NEAR)) this.leak(c, r, e, o.leak * warm, dmg);
      e.gain = 0; this.free(e); endEngine(vehicleFires(s.ctx), v); return true;
    }
    if (o.leak > 0 && warm > 0 && (r.mine || r.dist < LEAK_NEAR)) this.leak(c, r, e, o.leak * warm, dmg);

    const held = this.hold(e, r);
    e.gain = clamp01(e.gain + (held ? dt * 2.5 : -dt * 1.5));
    if (away > 0.5 && held) e.gain = 1;
    if (e.gain <= 0) { e.burstT = 0; endEngine(vehicleFires(s.ctx), v); return true; }

    const seen = who?.wipingOut && Math.hypot(who.position.x - v.position.x, who.position.z - v.position.z) < 18 ? 0.25 : 1;
    const lod = Math.max(r.lod, 0.3) * seen * e.gain * (r.mine ? 1 : shareOf(this.slots.length));
    const K = r.heavy ? 1.45 : 1, speed = r.speed, move = ramp(2, 16, speed);
    const pedal = on ? Math.max(Math.abs(v.throttle ?? 0), r.dynamic ? 0 : clamp01(c.acc / 3) * 0.7) : 0;
    e.load += (clamp01(pedal) - e.load) * (1 - Math.exp(-dt * (pedal > e.load ? 6 : 2)));
    const push = ev ? 1 : underLoad(e.load);

    if (e.burstT > 0) this.burst(c, r, e, ev, dmg, K, Math.max(lod, 0.5 * fx.density), chase);

    const level = warm * (1 - spent) * share;
    if (level > 0 && o.arc > 0 && (e.arc -= dt * o.arc) <= 0) {
      e.arc = fx.r(0.7, 2.2);
      const side = fx.rand() < 0.5 ? -1 : 1;
      this.arc(c, this.at(side * v.size.x * 0.48, e.bay.sill, this.cell(e, side) * v.size.z), side, 5 + 6 * o.arc, lod);
    }
    const t = this.told, surge = 0.8 + 0.3 * Math.sin(now * 2.1 + v.id) * Math.sin(now * 0.8 + v.id);
    t.damage = dmg;
    t.steam = o.steam > 0 ? (0.4 + 0.6 * o.steam) * surge * (0.9 + 0.2 * e.load) * level : 0;
    t.smoke = o.smoke > 0 && level > 0 ? (wrecked ? 1.5 - spent * 1.1 : (0.45 + 0.6 * o.smoke) * push * level) * (ev ? 0.9 + 0.3 * surge : 1) : 0;
    t.shade = o.shade + spent * 0.22;
    t.heat = (fire > 0.02 ? fire : lickHeat(o.lick, now, v.id) * level) * e.gain;
    t.age = e.burn;
    t.clear = chase ? 0.5 + 0.5 * move : this.ahead * 0.5;
    t.share = seen * e.gain * (r.mine ? 1 : shareOf(this.slots.length));
    t.bias = e.bias;
    t.vx = c.vx; t.vz = c.vz; t.floor = Math.min(r.g, v.position.y);
    const lean = chase ? e.lean * (1.4 + 0.8 * move) : 0;
    t.leanX = this.rx * lean; t.leanZ = this.rz * lean; t.side = chase ? e.lean : 0;
    t.pipe = o.pipe > 0 && on && e.pipe && level > 0 && (r.mine || r.dist < 45) ? o.pipe * (0.2 + 0.5 * e.load) : 0;
    t.priority = r.mine ? 1 : 0; t.time = now; t.dt = dt; t.spawned = fx.spawned;
    burnEngine(vehicleFires(s.ctx), v, t);
    if (fire <= 0.02) return true;
    if (!c.scorched && speed < 1 && r.grounded && e.burn > 2) {
      const p = this.at(0, 0, ev ? 0 : e.bay.mid);
      c.scorched = e.scorched = true;
      s.decal('scorch', { x: p.x, y: v.position.y, z: p.z }, { size: v.size.x * 1.6, length: v.size.z * 0.7, yaw: v.yaw });
    }
    return true;
  }

  private free(e: Engine) {
    const i = this.slots.indexOf(e);
    if (i >= 0) this.slots.splice(i, 1);
  }

  private hold(e: Engine, r: Run) {
    const now = this.s.fx.now, L = this.slots;
    const rank = r.mine ? -1e3 : r.dist - e.hurt * 15 - (e.burn > 0 && e.burn < 60 ? 20 : 0);
    e.rank = rank;
    if (L.includes(e)) return true;
    for (let i = L.length - 1; i >= 0; i--) if (now - L[i].seen > 0.3) { L[i].gain = 0; L.splice(i, 1); }
    if (L.length >= this.most) {
      let worst = 0;
      for (let i = 1; i < L.length; i++) if (L[i].rank > L[worst].rank) worst = i;
      if (rank > L[worst].rank - 8) return false;
      L.splice(worst, 1);
    }
    L.push(e);
    return true;
  }

  private frame(v: Vehicle) {
    this.v = v;
    const q = v.object.quaternion, co = Math.cos(v.yaw), si = Math.sin(v.yaw);
    this.rear = null;
    if (v.trailer) for (const o of v.object.children) if (o.name === 'body_rear') { this.rear = o; break; }
    if (q && (q.x !== 0 || q.z !== 0)) {
      const { x, y, z, w } = q;
      this.rx = 1 - 2 * (y * y + z * z); this.ry = 2 * (x * y + z * w); this.rz = 2 * (x * z - y * w);
      this.ux = 2 * (x * y - z * w); this.uy = 1 - 2 * (x * x + z * z); this.uz = 2 * (y * z + x * w);
      this.bx = 2 * (x * z + y * w); this.by = 2 * (y * z - x * w); this.bz = 1 - 2 * (x * x + y * y);
    } else {
      this.rx = co; this.ry = 0; this.rz = -si; this.ux = 0; this.uy = 1; this.uz = 0; this.bx = si; this.by = 0; this.bz = co;
    }
  }

  private at(x: number, y: number, z: number) {
    const p = this.p, o = this.v.position, t = this.rear;
    if (t && z > this.v.trailer!.joint.z) {
      const a = 2 * Math.atan2(t.quaternion.y, t.quaternion.w), c = Math.cos(a), s = Math.sin(a);
      const tx = x * c + z * s + t.position.x; z = -x * s + z * c + t.position.z; x = tx;
    }
    p.x = o.x + this.rx * x + this.ux * y + this.bx * z;
    p.y = o.y + this.ry * x + this.uy * y + this.by * z;
    p.z = o.z + this.rz * x + this.uz * y + this.bz * z;
    return p;
  }

  private push(q: Spawn, c: Car, keep: number, x: number, y: number, z: number) {
    q.vx = c.vx * keep + this.rx * x + this.bx * z;
    q.vy = y;
    q.vz = c.vz * keep + this.rz * x + this.bz * z;
    return q;
  }

  private cell(e: Engine, side: number) { return (side > 0 ? 0.1 : -0.12) + e.bias * 0.05; }

  private burst(c: Car, r: Run, e: Engine, ev: boolean, dmg: number, K: number, lod: number, chase: boolean) {
    const fx = this.s.fx, b = e.bay, first = e.burstT === BURST, k = e.burst, left = e.burstT / BURST;
    e.burstT -= r.dt;
    if (ev && first) this.arc(c, this.at(e.burstX * b.half, b.sill + 0.2, b.face * 0.8), e.burstX < 0 ? -1 : 1, 10 + 10 * k, lod);
    if (!first && (e.puff -= r.dt) > 0) return;
    e.puff = PUFF;
    const sooty = !ev && dmg >= STAGE.grey + 0.08, fire = vehicleFires(this.s.ctx);
    const radius = (0.4 + 0.4 * k) * K * (chase ? 0.8 : 1), density = (0.5 + 0.5 * k) * (0.5 + 0.5 * left);
    for (let i = first ? 2 : 1; i > 0; i--) {
      if (puffEngine(fire, this.v, fx.rand(), radius, density, sooty ? Math.max(0.08, e.out.shade) : 0.4, sooty || ev ? 0 : 1, c.vx * 0.7, c.vz * 0.7, Math.min(r.g, this.v.position.y)) && !sooty && !ev) fx.spawned.steam += 3;
    }
  }

  private arc(c: Car, p: V3, side: number, count: number, lod: number) {
    const fx = this.s.fx, n = fx.n(count * lod), floor = this.v.position.y;
    fx.spawned.sparks += n;
    for (let i = 0; i < n; i++) {
      const q = fx.s.reset().at(p.x, p.y, p.z).color(ARC[0], ARC[1], ARC[2]).to(1, 0.6, 0.4).size(0.03, 0.015);
      this.push(q, c, 0.8, side * fx.r(1, 4), fx.r(0, 3), fx.sym(2));
      q.mode = MODE.streak; q.tile = TILE.streak; q.stretch = 0.025; q.life = fx.r(0.15, 0.45); q.delay = fx.r(0, 0.15);
      q.gravity = 9.8; q.drag = 1; q.glow = 5 + fx.dark * 4; q.fadeIn = 0; q.fadeOut = 0.5; q.floor = floor + 0.02; q.hit = HIT.bounce; q.bounce = 0.4;
      fx.soft.spawn(q);
    }
    if (n) fx.glow(p.x, p.y, p.z, ARC, 0.7, 0.08, 2);
  }

  private leak(c: Car, r: Run, e: Engine, k: number, dmg: number) {
    const s = this.s, fx = s.fx, b = e.bay, v = this.v, dt = r.dt;
    if (!r.grounded || c.surf.kind === 'water') return;
    const oil = dmg >= STAGE.grey + 0.06, tint = oil ? OIL : COOLANT;
    const side = e.bias < -0.1 ? -1 : e.bias > 0.1 ? 1 : v.id & 1 ? 1 : -1;
    const lx = side * v.size.x * (oil ? 0.22 : 0.18), lz = oil ? b.mid : b.face - b.end * 0.3;
    const p = this.at(lx, b.sill, lz), x = p.x, y = p.y, z = p.z;
    const soft = c.surf.kind === 'hard' ? 1 : 0.5;

    if (r.dist < 22 || r.mine) {
      e.drip += (2 + 6 * k) * Math.max(0.5, fx.density) * dt;
      for (; e.drip >= 1; e.drip--) {
        const col = oil ? DROP_OIL : DROP_COOLANT;
        const q = fx.s.reset().at(x + fx.sym(0.05), Math.max(y, r.g + 0.15), z + fx.sym(0.05)).color(col[0], col[1], col[2], 0.85).size(0.03);
        q.vel(c.vx * 0.9, -0.6, c.vz * 0.9);
        q.mode = MODE.streak; q.tile = TILE.drop; q.stretch = 0.05; q.gravity = 9.8; q.life = 0.6; q.floor = r.g; q.hit = HIT.die; q.fadeIn = 0; q.fadeOut = 0.9; q.sheen = 0.6;
        fx.soft.spawn(q);
      }
    }

    if (r.speed < 0.6) {
      e.still += dt;
      if (e.still < 0.6) return;
      const most = (1.1 + 1.1 * k) * (r.heavy ? 1.4 : 1);
      if (!e.pool || e.pool.born !== e.poolBorn || !this.pools.owns(e.pool) || Math.hypot(e.pool.x - x, e.pool.z - z) > 1.5) {
        const o = oil ? this.at(side * v.size.x * 0.42, 0, lz) : this.at(lx, 0, b.face - b.end * 0.2);
        const a = fx.r(0, 6.28);
        e.grown = 0.15; e.grow = 0;
        e.pool = this.pools.lay(o.x, r.g, o.z, Math.cos(a), Math.sin(a), most * Math.sqrt(e.grown), fx.r(1.1, 1.4), 1.3 * soft, tint, fx.now, 90);
        e.poolBorn = e.pool.born;
      }
      if (e.grown < 1 && (e.grow += dt) > 0.1) {
        e.grown = Math.min(1, e.grown + e.grow * (0.03 + 0.07 * k) * (1.3 - e.grown));
        e.grow = 0;
        this.pools.spread(e.pool, most * Math.sqrt(e.grown), 1.3 * soft);
      }
      return;
    }
    e.still = 0; e.pool = null;
    if (e.left <= 0) return;
    const step = r.speed * dt;
    e.gone += step; e.left -= step / 400;
    const gap = 1.6 - 0.8 * k;
    if (e.gone < gap) return;
    e.gone = -fx.r(0, gap * 0.8);
    const w = fx.r(0.18, 0.3) * (0.8 + 0.5 * k);
    this.drops.lay(x, r.g, z, c.vx / r.speed, c.vz / r.speed, w, 1.5 + Math.min(4, r.speed / 5), (0.6 + 0.5 * k) * soft * (0.4 + 0.6 * e.left) * (1 - s.wet * 0.5), tint, fx.now, 30);
  }
}

const all = new WeakMap<Fx, Vents>();
export function vents(s: Fx) {
  let v = all.get(s);
  if (!v) all.set(s, (v = new Vents(s)));
  return v;
}
export const ventEngine = (s: Fx, c: Car, r: Run) => vents(s).run(c, r);
export const ventIdle = (s: Fx, c: Car, dt: number) => vents(s).wake(c, dt);

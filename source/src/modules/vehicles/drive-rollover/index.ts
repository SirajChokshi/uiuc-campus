
import { underfoot } from '../../../core/paved-floors.ts';
import { GROUP, type RAPIER } from '../../../core/physics.ts';
import type { DamageOpts } from '../api.ts';
import type { DentBook, Dents } from '../dents.ts';
import { fallCost } from '../drive3c/body.ts';
import { waterDepth } from '../limits.ts';
import type { Car } from '../vehicle.ts';
import type { Blow } from '../wreck/api.ts';
import { slice as glass } from '../wreck/glass/index.ts';
import { layoutOf } from '../wreck/glass/layout.ts';
import { chaseOf } from '../wreck/limp/chase.ts';
import { slice as limp } from '../wreck/limp/index.ts';
import type { Drawn, Slice, Stage, Wreck } from '../wreck/state.ts';
import { cabinOf, type Cabin } from './cabin.ts';
import { grounding } from './hook.ts';
import { attach, headCode, SIZE } from './row.ts';
import { clamp, faceDown, flankDent, gather, HARD, landingOf, leadCorner, LEFT, ramp, RIGHT, ROOF, scrapeOf, toppleOf, wheelBlow } from './rules.ts';

interface Host {
  current?: Car | null;
  awake?: { forEach(f: (v: Car) => void): void };
  view?: { dents?: DentBook };
  life?: { lives?: { get(v: Car): { rules?: DamageOpts | null } | undefined } };
}

const NEAR = 70, WATCHED = 6;
const OVER = 0.8;
const DOWN = { x: 0, y: -1, z: 0 };
const SOFT = /grass|dirt|mud|sand|mulch|snow|field|lawn|earth/;

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export const fits = (v: Car) => !!v?.spec && !v.spec.two && !v.trailer && !v.indoor && v.spec.l <= 7 && (v.spec.mass ?? 1500) <= 3200 &&
  v.kind !== 'bus' && v.kind !== 'truck' && v.kind !== 'firetruck' && v.kind !== 'ambulance';

export class Rolled {
  crush = 0;
  readonly rub = new Float32Array(3);
  leanX = 0; leanZ = 0; slant = 0;
  shown = 0;
  readonly data = new Float32Array(SIZE);
  cabin: Cabin | null = null;
  of: unknown = null;

  any() { return this.crush > 0 || this.rub[0] > 0 || this.rub[1] > 0 || this.rub[2] > 0; }
  save() { return this.any() ? [this.crush, this.rub[ROOF], this.rub[LEFT], this.rub[RIGHT], this.leanX, this.leanZ, this.slant].map(r3) : undefined; }
  load(s: number[]) {
    [this.crush, this.rub[ROOF], this.rub[LEFT], this.rub[RIGHT], this.leanX, this.leanZ, this.slant] = s;
    this.shown = this.crush;
  }
  scale(k: number) {
    const f = (x: number) => (x * k < 0.05 ? 0 : x * k);
    this.crush = f(this.crush); this.shown = Math.min(this.shown, this.crush);
    for (let i = 0; i < 3; i++) this.rub[i] = f(this.rub[i]);
  }
}

class Tumble {
  car: Car | null = null;
  fall = 0; spin = 0;
  upright = 0;
  readonly dealt = new Float32Array(3);
  readonly run = new Float32Array(3);
  readonly pace = new Float32Array(3);
  before = 0;
  face = -1;
  soft = false;
  seen = false;
  done = false;
  begin(v: Car) {
    this.car = v; this.fall = this.spin = this.upright = this.before = 0; this.face = -1; this.soft = this.done = false;
    this.dealt.fill(0); this.run.fill(0); this.pace.fill(0);
  }
}

const o = { x: 0, y: 0, z: 0 }, lin = { x: 0, y: 0, z: 0 }, ang = { x: 0, y: 0, z: 0 }, nrm = { x: 0, y: 0, z: 0 };

export class Rollovers {
  private stage: Stage;
  private tumbles = Array.from({ length: WATCHED }, () => new Tumble());
  private live = 0;
  private offs: (() => void)[] = [];
  private walled = false;
  private dt = 0;
  private each = (v: Car) => this.look(v, this.dt);
  private hull!: RAPIER.Collider;

  constructor(stage: Stage) {
    this.stage = stage;
    const ev = stage.ctx.events;
    if (ev?.on) {
      this.offs.push(ev.on('vehicle:land', (e) => this.landed(e.vehicle as Car, e.airTime, e.force)));
      this.offs.push(ev.on('vehicle:repaired', (e) => { const t = this.find(e.vehicle as Car); if (t) t.done = true; }));
    }
    grounding.takes = (v, d, amount, cost) => this.grounded(v as Car, d, amount, cost);
  }

  close() { for (const f of this.offs) f?.(); this.offs = []; grounding.takes = null; }

  private get host() { return this.stage.ctx.services?.vehicles as unknown as Host | undefined; }
  private get now() { return this.stage.ctx.time ?? 0; }

  private allowed(v: Car) {
    const r = this.host?.life?.lives?.get(v)?.rules;
    if (!r) return 1;
    return (r.floor ?? 0) >= 90 ? 0 : clamp(r.scale ?? 1);
  }

  private mine(v: Car) { return v.driver === 'player' || v === this.host?.current; }

  private near(v: Car) {
    const eye = this.stage.ctx.camera?.position;
    if (!eye || this.mine(v)) return true;
    const dx = v.position.x - eye.x, dz = v.position.z - eye.z;
    return dx * dx + dz * dz < NEAR * NEAR;
  }

  private wet(v: Car) {
    if (v.depth > 0.3 || (v.chassis?.water ?? 0) > 0.3) return true;
    const W = this.stage.ctx.services?.world, p = v.cur ?? v.position;
    if (!W?.surfaceAt || W.surfaceAt(p.x, p.z, p.y) !== 'water') return false;
    if (W.groundY && p.y - W.groundY(p.x, p.z, p.y) > 1) return false;
    return waterDepth((x, z) => W.surfaceAt(x, z) === 'water', p.x, p.z, this.stage.ctx.data?.areas) > 0.3;
  }

  private record(v: Car) { return this.stage.record?.(v) ?? null; }

  private own(w: Wreck): Rolled {
    let R: Rolled | undefined = w.own.rollover;
    if (!R) { w.own.rollover = R = new Rolled(); attach(w.data, R.data); }
    if (w.own.rolled) { R.load(w.own.rolled); delete w.own.rolled; }
    return R;
  }

  private claim(v: Car, most: number) {
    const d = this.host?.view?.dents?.entry(v);
    if (!d || !(most > 0) || v.health >= 99.5) return 0;
    const owed = d.owed(v.health);
    if (!(owed > 0)) return 0;
    const took = Math.min(owed, most);
    if (owed - took > 0.01) d.follow(v.health + took, !v.depth);
    d.follow(v.health);
    return took;
  }

  private blowAt(v: Car, x: number, y: number, z: number, nx: number, nz: number, spread: number, amount: number, cost = 0): Blow {
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    return { vehicle: v, x, y, z, nx, nz, spread, amount, force: 4 + 40 * amount * amount, cost, time: this.now,
      at: { x: v.position.x + x * c + z * s, y: v.position.y + y, z: v.position.z - x * s + z * c } };
  }


  private landed(v: Car, air: number, fall: number) {
    if (!(fall > HARD) || !fits(v) || v.alive === false) return;
    const c = v.chassis, mine = this.mine(v), F = mine && c?.arcade?.active ? c.arcade.ride?.flight : null;
    const cost = F?.clean && !c!.water ? fallCost(fall, v.spec.tough, 100) : 0;
    if (this.wet(v)) { this.claim(v, cost); return; }
    if (F && !F.clean) return;
    const ok = this.allowed(v);
    if (ok <= 0) return;
    if (!mine) {
      if (!this.near(v) || v.owner === 'activities' || v.owner === 'police' || this.now - (v.lastCrash ?? -9) < 1) return;
      if (chaseOf(this.stage.ctx, v)) return;
    }
    let nose = F?.nose ?? 0, cant = F?.cant ?? 0;
    if (!F && v.curQ) { const q = v.curQ; nose = -2 * (q.y * q.z - q.w * q.x); cant = 2 * (q.x * q.y + q.w * q.z); }
    const k = landingOf(fall, air, F?.rough ?? 0) * ok;
    if (k <= 0) return;
    const paid = this.claim(v, cost * Math.max(1, this.host?.life?.lives?.get(v)?.rules?.scale ?? 1));
    const w = this.record(v), s = v.spec;
    if (!w || !s.axles) return;
    const i = leadCorner(nose, cant, v.id), a = wheelBlow(k);
    const over = (j: number, amount: number, paid: number) => {
      const side = j & 1 ? 1 : -1, z = j < 2 ? s.axles[0] : s.axles[s.axles.length - 1];
      limp.blow?.(w, this.blowAt(v, side * s.w / 2, s.r, z, side, 0, 0.3, amount, paid));
    };
    over(i, a, paid > 0 ? Math.max(paid, 46 * a * a) : 0);
    over(i ^ 1, a - 0.1, 0);
    w.rev++;
  }


  private find(v: Car) {
    if (!this.live) return null;
    for (const t of this.tumbles) if (t.car === v) return t;
    return null;
  }

  private watch(v: Car) {
    const had = this.find(v);
    if (had) return had;
    for (const t of this.tumbles) if (!t.car) { t.begin(v); this.live++; return t; }
    return null;
  }

  private drop(t: Tumble) { if (t.car) { t.car = null; this.live--; } }

  frame(dt: number, cars: readonly Car[]) {
    if (!(dt > 0)) return;
    if (this.live) for (const t of this.tumbles) t.seen = false;
    const awake = this.host?.awake;
    this.dt = dt;
    if (awake) awake.forEach(this.each);
    else for (let i = 0; i < cars.length; i++) this.look(cars[i], dt);
    if (this.live) for (const t of this.tumbles) if (t.car && !t.seen) this.drop(t);
  }

  private look(v: Car, dt: number) {
    const c = v.chassis, q = v.curQ;
    if (!c || !q) return;
    const up = 1 - 2 * (q.x * q.x + q.z * q.z);
    let t = this.find(v);
    if (!t) {
      if (up > 0.8 || c.grounded >= 3 || !fits(v) || !this.near(v)) return;
      if ((!this.mine(v) && v.owner === 'activities') || chaseOf(this.stage.ctx, v)) return;
      t = this.watch(v);
      if (!t) return;
    }
    t.seen = true;
    const b = v.body;
    if (!b?.isValid?.()) { this.drop(t); return; }
    b.linvel(lin); b.angvel(ang);
    const pace = Math.hypot(lin.x, lin.z), spin = Math.hypot(ang.x, ang.z);
    const fade = Math.exp(-dt * 4);
    t.fall = Math.max(-lin.y, t.fall * fade); t.spin = Math.max(spin, t.spin * fade);
    if (up > 0.8) { if ((t.upright += dt) > OVER) this.drop(t); return; }
    t.upright = 0;
    if (t.done) return;
    const right = 2 * (q.x * q.y + q.w * q.z), face = faceDown(up, right);
    if (face < 0) return;
    if (c.arcade?.active && (c.arcade as unknown as { rocker?: { rolling: boolean } }).rocker?.rolling) { t.done = true; return; }
    if (t.dealt[face] > 0 && pace < 1.5) return;
    if (!this.bears(v, up, right)) return;

    if (t.face !== face) {
      t.face = face;
      if (this.wet(v) || this.allowed(v) <= 0) { t.done = true; return; }
      const S = this.stage.ctx.services, p = v.cur;
      t.soft = SOFT.test(underfoot(S, S?.world?.surfaceAt?.(p.x, p.z, p.y) ?? '', p.x, p.y, p.z));
    }
    const ok = this.allowed(v), k = toppleOf(t.fall, pace, t.spin, v.spec.tough) * ok;
    if (t.dealt[face] === 0 || (face === ROOF && k > t.dealt[face] + 0.15)) this.strike(t, v, face, k, right, 0);

    if (pace > 1.5) {
      t.run[face] += pace * dt; t.pace[face] = Math.max(t.pace[face], pace);
      const w = this.record(v);
      if (!w) return;
      const R = this.own(w), r = scrapeOf(t.pace[face], t.run[face], t.soft) * ok;
      if (r > R.rub[face]) {
        if (face === ROOF && R.rub[face] < 0.4) {
          const rx = 1 - 2 * (q.y * q.y + q.z * q.z), rz = 2 * (q.x * q.z - q.w * q.y), fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
          const across = lin.x * rx + lin.z * rz, along = lin.x * fx + lin.z * fz;
          R.slant = clamp(-across / (Math.abs(along) < 1 ? 1 : along), -0.8, 0.8);
        }
        R.rub[face] = r;
      }
    }
  }

  private bears(v: Car, up: number, right: number) {
    const P = this.stage.ctx.physics;
    if (!P?.raycast) return false;
    const q = v.curQ, s = v.spec, h = s.h * 0.55;
    o.x = v.cur.x + 2 * (q.x * q.y - q.w * q.z) * h; o.y = v.cur.y + up * h; o.z = v.cur.z + 2 * (q.y * q.z + q.w * q.x) * h;
    const reach = Math.abs(up) * s.h * 0.45 + Math.abs(right) * s.w * 0.5 + 0.3;
    const hit = P.raycast(o, DOWN, reach, GROUP.ground | GROUP.static | GROUP.vehicle, v.body ?? undefined);
    return !!hit && hit.normal.y > 0.5;
  }

  private strike(t: Tumble, v: Car, face: number, k: number, right: number, cost: number) {
    const again = t.dealt[face] > 0;
    t.dealt[face] = Math.max(t.dealt[face], k, 0.01);
    if (k < 0.1) return;
    const w = this.record(v);
    if (!w) return;
    const R = this.own(w), s = v.spec, hw = s.w / 2, hl = s.l / 2, q = v.curQ;
    const C = this.cabin(w, R);
    R.rub[face] = Math.max(R.rub[face], 0.25 * k + 0.1);
    w.rev++;
    if (face !== ROOF) {
      const side = face === RIGHT ? 1 : -1, z = clamp((C.z0 + C.z1) / 2 - 0.2, -hl * 0.4, hl * 0.4);
      const spread = Math.min(1.6, hl * 0.65), amount = flankDent(k);
      const W = this.host?.view?.dents?.watch;
      w.dents.hit(side * hw, z, side, 0, spread, amount, s.w, s.l);
      if (W) W.hit(v, w.dents, undefined, { force: 4 + 40 * amount * amount, x: o.x, y: v.position.y + 0.7, z: o.z }, amount, cost, side * hw, z, side, 0, spread);
      if (k > 0.3) this.flankGlass(w, side, C.top, 0.56 + 0.4 * k);
      if (1 - 2 * (q.x * q.x + q.z * q.z) < -0.1) this.press(R, C, k * 0.4, side, 0, false, 0);
      return;
    }
    const fwdUp = -2 * (q.y * q.z - q.w * q.x);
    const leanX = Math.abs(right) > 0.2 ? -Math.sign(right) : -C.driver;
    const leanZ = Math.abs(fwdUp) > 0.08 ? -Math.sign(fwdUp) : -1;
    if (!again) t.before = R.crush;
    this.press(R, C, k, leanX, leanZ, again, t.before);
    if (again && k < 0.6) return;
    const x = R.leanX * hw * 0.5;
    this.glaze(w, x, C.top, -hl, 0, -1, hw, 0.55 + 0.6 * k);
    this.glaze(w, x, C.top, hl, 0, 1, hw, 0.5 + 0.6 * k);
    const hard = R.leanX < 0 ? -1 : 1;
    this.flankGlass(w, hard, C.top, 0.55 + 0.4 * k);
    this.flankGlass(w, -hard, C.top, 0.32 + 0.35 * k);
  }

  private press(R: Rolled, C: Cabin, k: number, leanX: number, leanZ: number, again: boolean, before: number) {
    const was = again ? before : R.crush;
    if (k >= was || R.crush === 0) {
      R.leanX = leanX * (leanX === C.driver ? 0.6 : 1);
      R.leanZ = leanZ * 0.8;
    }
    R.crush = gather(was, k);
  }

  private flankGlass(w: Wreck, side: number, y: number, amount: number) {
    const L = layoutOf(w.car.model, w.car.spec);
    if (!L) return;
    const i = side > 0 ? 1 : 0, F = L.main[2 + i], B = L.main[4 + i], x = (side * w.car.spec.w) / 2;
    if (F && B && Math.abs(B.z - F.z) < 1.8) { this.glaze(w, x, y, (F.z + B.z) / 2, side, 0, 1.2, amount); return; }
    if (F) this.glaze(w, x, y, F.z, side, 0, 0.2, amount);
    if (B) this.glaze(w, x, y, L.row ? (L.z0 + L.z1) / 2 : B.z, side, 0, 0.2, amount);
  }

  private glaze(w: Wreck, x: number, y: number, z: number, nx: number, nz: number, spread: number, amount: number) {
    if (!layoutOf(w.car.model, w.car.spec)) return;
    glass.blow?.(w, this.blowAt(w.car, x, y, z, nx, nz, spread, clamp(amount)));
  }

  private cabin(w: Wreck, R: Rolled) {
    const v = w.car, key = v.model?.lods?.[1] ?? v.spec;
    if (!R.cabin || R.of !== key) { R.cabin = cabinOf(v.model, v.spec); R.of = key; }
    return R.cabin;
  }

  private wall = (m: RAPIER.TempContactManifold) => {
    if (this.walled || !m.numContacts()) return;
    m.normal(nrm);
    if (Math.abs(nrm.y) < 0.6) this.walled = true;
  };
  private pair = (other: RAPIER.Collider) => {
    const P = this.stage.ctx.physics;
    if (this.walled || (P.tagOf(other)?.kind ?? 'ground') === 'ground') return;
    P.world.contactPair(this.hull, other, this.wall);
  };

  private grounded(v: Car, d: Dents, amount: number, cost: number) {
    const q = v.curQ, b = v.body, P = this.stage.ctx.physics;
    if (!v.chassis || !q || !b || !P?.world || !fits(v) || !(amount > 0)) return false;
    const up = 1 - 2 * (q.x * q.x + q.z * q.z), right = 2 * (q.x * q.y + q.w * q.z), face = faceDown(up, right);
    if (face < 0) return false;
    if (chaseOf(this.stage.ctx, v) || (!this.mine(v) && (v.owner === 'activities' || !this.near(v)))) return false;
    this.walled = false;
    for (let i = 0; i < b.numColliders() && !this.walled; i++) P.world.contactPairsWith((this.hull = b.collider(i)), this.pair);
    if (this.walled) return false;
    const t = this.watch(v);
    if (!t || !this.bears(v, up, right)) return false;
    if (t.done) return false;
    t.seen = true;
    d.follow(v.health);
    const k = clamp(Math.max(amount, toppleOf(t.fall, Math.hypot(v.chassis.preVel.x, v.chassis.preVel.z), t.spin, v.spec.tough))) * this.allowed(v);
    if (face === ROOF || t.dealt[face] === 0) this.strike(t, v, face, k, right, cost);
    return true;
  }

  mend(w: Wreck) {
    if (w.own.rollover && w.car.health >= 99.5 && w.car.alive !== false) w.zones.fill(0);
  }

  worn(w: Wreck, k: number) {
    if (w.own.rolled) this.own(w);
    if (k < 1) (w.own.rollover as Rolled | undefined)?.scale(k);
  }

  pack(f: Drawn) {
    const w = f.w;
    if (!w.own.rollover && !w.own.rolled) return;
    const R = this.own(w), C = this.cabin(w, R), D = R.data;
    R.shown += (R.crush - R.shown) * Math.min(1, f.dt * 14);
    if (Math.abs(R.crush - R.shown) < 0.005) R.shown = R.crush;
    const far = f.mine ? 1 : 1 - ramp(60, 86, f.dist);
    D[0] = R.shown * C.most; D[1] = R.rub[ROOF] * far; D[2] = R.rub[LEFT] * far; D[3] = R.rub[RIGHT] * far;
    D[4] = C.belt; D[5] = C.top; D[6] = C.z0; D[7] = C.z1;
    D[8] = R.leanX; D[9] = R.leanZ; D[10] = R.slant; D[11] = headCode(C.hx, C.hz, C.room);
  }
}

let now: Rollovers | null = null;

export const slice: Slice = {
  open(stage) { now?.close(); now = new Rollovers(stage); },
  worn(w, k) { now?.worn(w, k); },
  mend(w) { now?.mend(w); },
  frame(dt, cars) { now?.frame(dt, cars); },
  pack(f) { now?.pack(f); },
};

import { walkWay } from '../../core/hillclimb/walkin-way.ts';
import { ontoSeat, seatKeep } from '../../core/seat-keep.ts';
import { stepOver } from './bugwalk/slant.ts';
import { roundJog } from './ncol1/jog.ts';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../core/physics.ts';
import { ledges, LedgeStop } from './buginwalk/ledge.ts';
import { Seats } from './nfence/seats.ts';
import { Sidle } from './nfurn/sidle.ts';
import { Shove } from './carnudge/shove.ts';
import { Brush } from './feel/brush.ts';
import type { Thicket } from './nfence/thicket.ts';
import { wedged } from './njump/wedge.ts';
import { RailTops } from './njump/rail-top.ts';
import { Descent } from './ncarin1/descent.ts';
import { airSlide } from './njump/airslide.ts';
import type { Guide } from './tightrooms/passage.ts';
export { refreshQueries } from '../../core/physics.ts';
import { Ledges } from './nfurn/ledge.ts';
import { Pinch } from './nfurn/pinch.ts';
import { KeepOff } from './nfurn/keep.ts';
import { unperch } from './bugwalk/perch.ts';
import { Duck } from './agility/slide-body.ts';

const RADIUS = 0.27;
const HEIGHT = 1.76;
const SKIN = 0.03;
const HALF = HEIGHT / 2 - RADIUS;
const LIFT = HEIGHT / 2 + SKIN;
const STEP_UP = 0.42;
const OFF_SEAT = 2;
const SNAP = 0.4;
const RAMP_LIP = 0.8;
const MAX_SLOPE = (50 * Math.PI) / 180;
const MIN_FLOOR_NY = Math.cos(MAX_SLOPE);
const GRAVITY = 20;
const TERMINAL = 45;

const SOLID = GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop | GROUP.resting;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const UP = { x: 0, y: 1, z: 0 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

export const dipped = new WeakMap<object, (x: number, y: number, z: number) => boolean>();

export const openTerrain = new WeakSet<object>();

export const memberOf = (c: RAPIER.Collider, bit: number) => { const m = c.collisionGroups() >>> 16; return m !== GROUP.all && (m & bit) !== 0; };

interface Floor { y: number; ny: number; collider: RAPIER.Collider }

export class Body {
  readonly feet: V3 = { x: 0, y: 0, z: 0 };
  readonly vel: V3 = { x: 0, y: 0, z: 0 };
  readonly rigid: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  grounded = true;
  floor: RAPIER.Collider | null = null;
  underground = false;
  ghost: { y: number; minX: number; minZ: number; maxX: number; maxZ: number } | null = null;
  landed = 0;
  buried = false;

  private physics: Physics;
  private cc: RAPIER.KinematicCharacterController;
  private shove: Shove;
  private probe = new RAPIER.Ball(RADIUS);
  private capsule = new RAPIER.Capsule(HALF, RADIUS);
  private roomy = new RAPIER.Capsule(HALF - 0.05, RADIUS - 0.02);
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, DOWN);
  private out = { x: 0, y: 0, z: 0 };
  private airMode = false;
  private side = 1;
  readonly ledges: Ledges;
  readonly pinch: Pinch;
  private furn = new KeepOff();
  private torso = new RAPIER.Capsule(HALF - STEP_UP * 0.5, RADIUS + SKIN * 0.5);
  assist = true;
  thicket: Thicket | null = null;
  soak = false;
  private ledge: LedgeStop | null = null;
  private offSeat: { x: number; z: number } | null = null;
  private sidle: Sidle;
  private offFor = 0;
  private rails: RailTops | null = null;
  private left = { x: 0, y: Infinity, z: 0 };
  private offRail: { x: number; z: number } | null = null;
  private stood = 0;
  gravity: number | null = null;
  glide = false;
  brush = false;
  private brushing: Brush;
  private seats: Seats;
  guide: Guide | null = null;
  guided = false;
  readonly descent = new Descent(this);
  readonly duck: Duck;

  constructor(physics: Physics) {
    this.physics = physics;
    const w = physics.world;
    this.rigid = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = physics.tag(
      w.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(groups(GROUP.player, SOLID | GROUP.sensor)), this.rigid),
      { kind: 'player', id: 'player' },
    );
    this.brushing = new Brush(physics, this.collider);
    this.cc = w.createCharacterController(SKIN);
    this.cc.setSlideEnabled(true);
    this.cc.setMaxSlopeClimbAngle(MAX_SLOPE);
    this.cc.setMinSlopeSlideAngle(MAX_SLOPE + 0.1);
    this.shove = new Shove(this.cc, this.collider, 80);
    this.seats = new Seats(physics, this.cc);
    this.setAir(false);
    this.duck = new Duck(physics, this.collider, this.cc, this.capsule);
    this.ledges = new Ledges(physics, this.collider, this.feet, this.cc, this.shove, STEP_UP);
    this.pinch = new Pinch(physics, this.collider, this.feet, this.cc, this.shove, SKIN, STEP_UP);
    this.sidle = new Sidle(physics, this.collider);
  }

  private setAir(air: boolean) {
    this.airMode = air;
    this.seats.reset();
    if (air) { this.cc.disableAutostep(); this.cc.disableSnapToGround(); }
    else { this.cc.enableAutostep(this.duck?.step ?? STEP_UP, 0.12, false); this.cc.enableSnapToGround(SNAP); }
  }

  private readonly mask = SOLID;
  private filter(mask = this.mask) { return groups(GROUP.player, mask & GROUP.prop ? mask | GROUP.resting : mask); }
  private skipTerrain = (c: RAPIER.Collider) => c !== this.physics.ground && !(openTerrain.has(this.physics) && c.collisionGroups() >>> 16 === GROUP.ground);
  private get pred() { return this.underground ? this.skipTerrain : undefined; }

  setEnabled(on: boolean) { this.rigid.setEnabled(on); }

  place(x: number, y: number, z: number) {
    this.duck.set(false, !this.airMode);
    this.sidle.reset();
    Object.assign(this.feet, { x, y, z });
    Object.assign(this.vel, { x: 0, y: 0, z: 0 });
    const c = { x, y: y + LIFT, z };
    this.rigid.setTranslation(c, true);
    this.rigid.setNextKinematicTranslation(c);
    this.physics.world.propagateModifiedBodyPositionsToColliders();
    const f = this.groundGap(x, y, z, 0.15);
    this.floor = f?.collider ?? null;
    this.grounded = !!f || this.onGhost(x, y, z);
    this.buried = false;
    this.landed = 0;
    this.brushing.reset();
    this.furn.reset();
    this.descent.placed();
    this.offSeat = null; this.offRail = null; this.left.y = Infinity;
    this.guide?.reset();
  }

  floorAt(x: number, top: number, z: number, depth: number, mask = this.mask & ~GROUP.ped): Floor | null {
    this.ray.origin = { x, y: top, z };
    this.ray.dir = DOWN;
    const hit = this.physics.world.castRayAndGetNormal(this.ray, depth, true, NO_SENSORS, this.filter(mask), this.collider, undefined, this.pred);
    if (!hit || hit.timeOfImpact <= 0) return null;
    return { y: top - hit.timeOfImpact, ny: Math.abs(hit.normal.y), collider: hit.collider };
  }

  free(x: number, y: number, z: number, mask = this.mask) {
    return !this.physics.world.intersectionWithShape({ x, y: y + LIFT + 0.08, z }, ID, this.roomy, NO_SENSORS, this.filter(mask), this.collider, undefined, this.pred);
  }

  sweep(from: V3, dir: V3, dist: number, shape: RAPIER.Shape, mask: number, exclude?: RAPIER.RigidBody, pred?: (c: RAPIER.Collider) => boolean) {
    const hit = this.physics.world.castShape(from, ID, dir, shape, 0, dist, false, NO_SENSORS, groups(GROUP.all, mask & GROUP.prop ? mask | GROUP.resting : mask), this.collider, exclude, !this.underground ? pred : pred ? (c) => this.skipTerrain(c) && pred(c) : this.skipTerrain);
    return hit ? hit.time_of_impact : dist;
  }

  clearLine(a: V3, b: V3, mask = this.mask & ~GROUP.ped) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
    if (d < 1e-4) return true;
    this.ray.origin = a;
    this.ray.dir = { x: dx / d, y: dy / d, z: dz / d };
    return !this.physics.world.castRay(this.ray, d, true, NO_SENSORS, this.filter(mask), this.collider, undefined, this.pred);
  }

  findSpot(x: number, y: number, z: number, o: { min?: number; max?: number; up?: number; down?: number; line?: boolean; allowGhost?: boolean; accept?: (x: number, y: number, z: number) => boolean; start?: number } = {}): V3 | null {
    const { min = 0, max = 6, up = 0.6, down = 1.2 } = o;
    const tryAt = (px: number, pz: number): V3 | null => {
      const f = this.floorAt(px, y + up, pz, up + down);
      let fy: number;
      if (f && memberOf(f.collider, GROUP.resting)) return null;
      if (f && f.ny >= MIN_FLOOR_NY) fy = f.y;
      else if (!f && o.allowGhost && this.ghost) fy = this.ghost.y;
      else return null;
      if (!this.free(px, fy, pz)) return null;
      if (o.line && !this.clearLine({ x, y: y + 1, z }, { x: px, y: fy + 1, z: pz })) return null;
      if (o.accept && !o.accept(px, fy, pz)) return null;
      return { x: px, y: fy, z: pz };
    };
    if (min <= 0) { const s = tryAt(x, z); if (s) return s; }
    for (let r = Math.max(min, 0.35); r <= max + 1e-6; r += r < 3 ? 0.4 : r < 12 ? 1 : 2.5) {
      const n = Math.max(8, Math.min(32, Math.round((r * Math.PI * 2) / Math.max(0.5, r * 0.3))));
      for (let i = 0; i < n; i++) {
        const k = i % 2 ? (i + 1) / 2 : -i / 2, a = (o.start ?? 0) + (k / n) * Math.PI * 2;
        const s = tryAt(x - Math.sin(a) * r, z - Math.cos(a) * r);
        if (s) return s;
      }
    }
    return null;
  }

  peopleNear(r: number) {
    const out: V3[] = [], f = this.feet;
    this.physics.world.intersectionsWithShape({ x: f.x, y: f.y + 1, z: f.z }, ID, new RAPIER.Ball(r), (c) => { if (memberOf(c, GROUP.ped)) out.push(c.translation()); return true; },
      NO_SENSORS, groups(GROUP.all, GROUP.ped), this.collider);
    return out;
  }

  private onGhost(x: number, y: number, z: number) {
    const g = this.ghost;
    return !!g && x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ && y >= g.y - 0.3;
  }

  private depenetrate() {
    const f = this.feet;
    let moved = false;
    for (let iter = 0; iter < 2; iter++) {
      const c = { x: f.x, y: f.y + LIFT - this.duck.drop, z: f.z };
      let px = 0, py = 0, pz = 0, hit = false;
      this.physics.world.intersectionsWithShape(c, ID, this.capsule, (col) => {
        const k = col.contactShape(this.capsule, c, ID, 0);
        if (!k || k.distance > -0.01) return true;
        const d = Math.min(-k.distance + SKIN * 0.5, 0.5);
        px += k.normal1.x * d; pz += k.normal1.z * d;
        if (k.normal1.y > 0.5) py = Math.max(py, k.normal1.y * d);
        hit = true;
        return true;
      }, NO_SENSORS, this.filter(), this.collider, undefined, this.pred);
      if (!hit) break;
      f.x += px; f.y += py; f.z += pz;
      moved = true;
      this.buried = iter === 1;
    }
    if (!moved) this.buried = false;
    return moved;
  }

  private sync() {
    this.rigid.setTranslation({ x: this.feet.x, y: this.feet.y + LIFT, z: this.feet.z }, false);
    this.physics.world.propagateModifiedBodyPositionsToColliders();
  }

  private move(dx: number, dy: number, dz: number) {
    this.shove.compute(dx, dy, dz, this.filter(this.underground && openTerrain.has(this.physics) ? this.mask & ~GROUP.ground : this.mask), this.pred);
    return this.cc.computedMovement(this.out);
  }

  private groundGap(x: number, y: number, z: number, depth: number) {
    const r = RADIUS, from = 0.3;
    const hit = this.physics.world.castShape({ x, y: y + SKIN + from + r, z }, ID, DOWN, this.probe, 0, from + depth, false, NO_SENSORS, this.filter(this.mask & ~GROUP.ped), this.collider, undefined, this.pred);
    if (!hit) return null;
    if (this.ledges.on && !this.grounded) {
      const w = hit.witness1, f = this.floorAt(x, y + 0.1, z, 0.15);
      if ((!f || f.y < w.y - 0.1) && this.railTops.top(w.x, w.y, w.z, 0.1)) return null;
    }
    return { gap: hit.time_of_impact - from, ny: hit.normal1.y, collider: hit.collider };
  }
  get railTops() { return (this.rails ??= new RailTops(this.physics, this.collider)); }

  private tryStep(dx: number, dz: number, max = this.duck.step): V3 | null {
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) return null;
    const f = this.feet, dir = { x: dx / len, y: 0, z: dz / len }, mask = this.mask & ~GROUP.ped;
    const c = { x: f.x, y: f.y + LIFT - this.duck.drop, z: f.z };
    const rise = this.sweep(c, UP, max, this.capsule, mask);
    if (rise < 0.08) return null;
    const raised = { x: c.x, y: c.y + rise, z: c.z };
    const ahead = Math.max(len, 0.12);
    if (this.sweep(raised, dir, ahead, this.capsule, this.mask) < ahead - 1e-3) return null;
    const look = RADIUS + 0.08;
    const top = this.floorAt(f.x + dir.x * look, f.y + rise + 0.02, f.z + dir.z * look, rise);
    if (!top || top.ny < MIN_FLOOR_NY || top.y - f.y < 0.03 || top.collider.parent()?.isDynamic() || this.seats.bars(top.collider, f.y)) return null;
    const nx = f.x + dir.x * len, nz = f.z + dir.z * len;
    const drop = this.sweep({ x: nx, y: raised.y, z: nz }, DOWN, rise, this.capsule, mask);
    const ny = f.y + rise - drop + SKIN;
    if (this.ledges.refuses(f, dx, ny - f.y, dz)) return null;
    return { x: nx, y: Math.min(Math.max(ny, f.y), f.y + rise), z: nz };
  }

  private tryRamp(dx: number, dz: number): V3 | null {
    const len = Math.hypot(dx, dz), f = this.feet, ux = dx / len, uz = dz / len;
    const at = (d: number) => this.floorAt(f.x + ux * d, f.y + 1.6, f.z + uz * d, 1.6, GROUP.static | GROUP.ground);
    const near = at(RADIUS + 0.15), far = at(RADIUS + 1.15);
    if (!near || !far || far.collider !== near.collider || memberOf(near.collider, GROUP.vehicle)) return null;
    const kind = this.physics.tagOf(near.collider)?.kind;
    if (kind !== 'building' && kind !== 'landmark' && kind !== 'stairs' && kind !== 'ramp') return null;
    const up = far.y - near.y;
    if (near.ny > 0.995 || near.ny < MIN_FLOOR_NY || up < 0.15 || up > 1.1) return null;
    return near.y - f.y < RAMP_LIP ? this.tryStep(dx, dz, RAMP_LIP + 0.1) : null;
  }

  private roundCorner(dx: number, dz: number): V3 | null {
    const len = Math.hypot(dx, dz), f = this.feet, dir = { x: dx / len, y: 0, z: dz / len };
    const c = { x: f.x, y: f.y + LIFT + STEP_UP * 0.5 + 0.05, z: f.z };
    for (const off of [0.1, 0.2, 0.32]) for (const s of [this.side, -this.side]) {
      const lat = { x: -dir.z * s, y: 0, z: dir.x * s };
      if (this.sweep(c, lat, off, this.seats.reach(this.torso), this.mask) < off - 1e-3) continue;
      if (this.sweep({ x: c.x + lat.x * off, y: c.y, z: c.z + lat.z * off }, dir, 0.6, this.seats.reach(this.torso), this.mask) < 0.6 - 1e-3) continue;
      this.side = s;
      const k = len * 0.8 / Math.SQRT2;
      const m = this.move((lat.x + dir.x * 0.6) * k * 1.2, 0, (lat.z + dir.z * 0.6) * k * 1.2);
      return { x: m.x, y: m.y, z: m.z };
    }
    return null;
  }

  private wallBonus(want: number, got: number) {
    const share = got / want;
    if (share < 0.25 || share > 0.97) return 0;
    let wall = false;
    for (let i = 0, n = this.cc.numComputedCollisions(); i < n; i++) {
      const c = this.cc.computedCollision(i);
      if (!c || Math.abs(c.normal1.y) > 0.5) continue;
      if (c.collider && (memberOf(c.collider, GROUP.ped) || c.collider.parent())) return 0;
      wall = true;
    }
    return wall ? (Math.sqrt(share) / share - 1) * Math.min(1, (share - 0.25) / 0.2) : 0;
  }

  carry(p: V3) {
    Object.assign(this.feet, p);
    this.grounded = false;
    this.floor = null;
    this.landed = 0;
    this.buried = false;
    this.rigid.setNextKinematicTranslation({ x: p.x, y: p.y + LIFT, z: p.z });
  }

  jump(speed: number) {
    this.vel.y = speed;
    this.grounded = false;
    this.floor = null;
  }

  step(dt: number) {
    if (this.descent.step(dt)) return;
    if (walkWay(this.physics, this, dt)) return;
    const f = this.feet, v = this.vel;
    this.landed = 0;
    const rows = this.ghost || v.y > 0 ? undefined : seatKeep.get(this.physics);
    if (rows && (this.grounded || this.sidle.on || rows.gap?.(f.x, f.y, f.z))) {
      rows.hurry?.(f);
      if (this.sidle.step(rows, f, v.x, v.z, dt)) {
        this.offSeat = null;
        this.grounded = true;
        v.y = 0;
        this.stood = f.y;
        this.floor = this.floorAt(f.x, f.y + 0.1, f.z, 0.3)?.collider ?? this.floor;
        this.rigid.setNextKinematicTranslation({ x: f.x, y: f.y + LIFT, z: f.z });
        return;
      }
    } else if (this.sidle.on) this.sidle.reset();
    if (this.depenetrate()) this.sync();
    const wasGrounded = this.grounded;
    if (this.airMode === wasGrounded) this.setAir(!wasGrounded);
    let dx = v.x * dt, dz = v.z * dt;
    if (this.thicket?.hold(f, dx, dz) && wasGrounded && !this.underground) { dx = this.thicket.dx; dz = this.thicket.dz; }
    const want = Math.hypot(dx, dz), bend = this.brushing.step(f, dx, dz, dt, this.brush && wasGrounded && !this.underground && !this.guided);
    const outdoors = this.brush; this.brush = false;
    if (bend) { const k = 1 / Math.sqrt(1 + bend * bend), x0 = dx; dx = (dx - dz * bend) * k; dz = (dz + x0 * bend) * k; }
    if (this.guided) { this.guided = false; if (this.guide && wasGrounded) { this.guide.underground = this.underground; this.guide.step(f, dx, dz, dt); dx = this.guide.dx; dz = this.guide.dz; } }
    const fk = this.furn.before(this.physics, f, dx, dz, dt, wasGrounded, !!this.ghost); dx = fk.x; dz = fk.z;
    if (wasGrounded) this.stood = f.y;
    const L = want > 1e-4 && !this.ghost ? ledges.get(this.physics) : undefined;
    let held = false;
    if (L) { const s = (this.ledge ??= new LedgeStop(this.physics, this.collider)); s.step(L, f, this.stood, dx, dz, this.underground); held = s.dx !== dx || s.dz !== dz; dx = s.dx; dz = s.dz; }
    if (wasGrounded) this.seats.hold(f, dx, dz, !this.underground, this.duck.step, 0.12);
    const keep = this.ghost ? undefined : seatKeep.get(this.physics);
    keep?.hurry?.(f);
    const perched = !!keep?.holds(f.x, f.y, f.z);
    const x0 = f.x, y0 = f.y, z0 = f.z;
    if (keep && perched) {
      if (!this.offSeat || --this.offFor <= 0) { this.offSeat = keep.off(f.x, f.y, f.z); this.offFor = 10; }
    } else if (this.offSeat && (!keep || (this.grounded && !keep.hangs?.(f.x, f.y, f.z)))) this.offSeat = null;
    else if (keep && !this.offSeat && this.grounded && want < 1e-4 && keep.hangs?.(f.x, f.y, f.z)) this.offSeat = keep.off(f.x, f.y, f.z);
    if (keep && this.offSeat) { dx = this.offSeat.x * OFF_SEAT * dt; dz = this.offSeat.z * OFF_SEAT * dt; }
    else if (keep && ontoSeat(keep, f, dx, 0, dz)) {
      if (!ontoSeat(keep, f, dx, 0, 0)) dz = 0;
      else if (!ontoSeat(keep, f, 0, 0, dz)) dx = 0;
      else dx = dz = 0;
    }
    const indoors = this.ledges.on && !this.ghost;
    if (indoors && this.offRail) { dx = this.offRail.x * OFF_SEAT * dt; dz = this.offRail.z * OFF_SEAT * dt; }
    else if (indoors && !wasGrounded) {
      const r = this.railTops.ahead(f, dx, dz, this.stood);
      if (r) { const n = dx * r.nx + dz * r.nz; dx -= n * r.nx; dz -= n * r.nz; }
    }
    let dy = 0;
    if (!wasGrounded && this.gravity !== null) {
      const y0 = v.y; v.y = Math.max(v.y - this.gravity * dt, -TERMINAL); dy = (y0 + v.y) * 0.5 * dt;
    } else if (!wasGrounded) { v.y = Math.max(v.y - GRAVITY * dt, -TERMINAL); dy = v.y * dt; }

    const m0 = this.move(dx, dy, dz), m = !wasGrounded && this.gravity !== null ? airSlide(this.physics, this.collider, f, dx, dy, dz, m0, this.pred) : m0;
    let mx = m.x, my = m.y, mz = m.z;
    let grounded = this.cc.computedGrounded();
    const got = Math.hypot(mx, mz), bonus = this.glide && wasGrounded && want > 1e-4 ? this.wallBonus(want, got) : 0;
    let stepped = false;
    const over = this.glide && wasGrounded && !this.underground && !held ? stepOver(this.physics, this.collider, this.cc, f, dx, dz, m) : null;
    if (over && !this.ledges.refuses(f, over.x, over.y, over.z)) { mx = over.x; my = over.y; mz = over.z; grounded = stepped = true; }
    if (this.glide && wasGrounded && want > 1e-4 && !held && got < want * 0.92 && got >= want * 0.6) {
      const s = this.tryStep(dx, dz);
      if (s) { mx = s.x - f.x; my = s.y - f.y; mz = s.z - f.z; grounded = stepped = true; }
    }

    if (wasGrounded && want > 1e-4 && !held && Math.hypot(mx, mz) < want * 0.6) {
      const s = this.tryStep(dx, dz) ?? (this.duck.low ? null : this.tryRamp(dx, dz));
      if (s) { mx = s.x - f.x; my = s.y - f.y; mz = s.z - f.z; grounded = stepped = true; }
      else if (this.assist && !this.duck.low) {
        const r = this.roundCorner(dx, dz);
        if (r && Math.hypot(r.x, r.z) > Math.hypot(mx, mz)) { mx = r.x; my = r.y; mz = r.z; stepped = true; }
      }
    }
    if (bonus > 0 && !stepped) {
      const e = this.move(mx * (1 + bonus), dy, mz * (1 + bonus)), len = Math.hypot(e.x, e.z);
      if (len > got) { const k = Math.min(1, want / len); mx = e.x * k; my = e.y; mz = e.z * k; grounded = this.cc.computedGrounded(); }
    }
    const blocked = wasGrounded && want > 1e-4 ? Math.max(0, 1 - Math.hypot(mx, mz) / want) : 0;
    if (this.glide && wasGrounded && grounded && !stepped && !this.underground) { const e = unperch(this.physics, this.collider, f, dx, dz, mx, my, mz); mx = e.x; my = e.y; mz = e.z; }
    if (!wasGrounded && v.y > 0 && my < dy * 0.5) v.y = 0;
    const jog = outdoors && wasGrounded && !this.underground ? roundJog(this.physics, this.collider, f, v.x * dt, v.z * dt, mx, my, mz, dt) : null;
    if (jog) { mx = jog.x; my = jog.y; mz = jog.z; grounded = true; }
    if (L && this.ledge!.strays(f, mx, mz)) { mx = mz = 0; if (wasGrounded) { my = 0; grounded = true; } }
    const fm = this.furn.after(mx, my, mz, dy, dt, wasGrounded, grounded, (a, b, c) => this.move(a, b, c), () => this.cc.computedGrounded()); mx = fm.x; my = fm.y; mz = fm.z; grounded = fm.grounded;
    if (!wasGrounded && my > Math.max(dy, 0) + 0.02) my = Math.max(dy, 0);

    if (keep && perched && Math.hypot(mx, mz) < OFF_SEAT * dt * 0.3) this.offFor = 0;
    if (keep && !perched && (ontoSeat(keep, f, mx, my, mz) || keep.holds(x0 + mx, y0 + my, z0 + mz))) {
      if (!ontoSeat(keep, f, mx, my, 0)) mz = 0;
      else if (!ontoSeat(keep, f, 0, my, mz)) mx = 0;
      else mx = mz = 0;
      if (keep.holds(x0, y0 + my, z0)) {
        if (my > 0) { my = 0; v.y = Math.min(v.y, 0); }
        else if (my < 0) {
          const off = keep.off(x0, y0 + my, z0);
          if (off) { const e = this.move(off.x * OFF_SEAT * dt, my, off.z * OFF_SEAT * dt); mx = e.x; my = e.y; mz = e.z; grounded = this.cc.computedGrounded(); this.offSeat = off; this.offFor = 10; }
        }
      } else if (my < 0 && !wasGrounded) {
        const e = this.move(mx, dy, mz);
        if (!keep.holds(x0 + e.x, y0 + e.y, z0 + e.z)) { mx = e.x; my = e.y; mz = e.z; grounded = this.cc.computedGrounded(); }
      }
      if (my > 0 && !wasGrounded && !mx && !mz) grounded = false;
    }
    if (indoors && !wasGrounded && !this.offRail && (mx || mz)) {
      const r = this.railTops.ahead(f, mx, mz, this.stood);
      if (r) {
        const n = mx * r.nx + mz * r.nz;
        mx -= n * r.nx; mz -= n * r.nz;
        if (my < 0) { const e = this.move(mx, dy, mz); mx = e.x; my = e.y; mz = e.z; grounded = this.cc.computedGrounded(); }
        else if (my > Math.max(dy, 0)) { my = Math.max(dy, 0); grounded = false; }
      }
    }
    f.x += mx; f.y += my; f.z += mz;

    if (v.y <= 0) {
      const g = this.groundGap(f.x, f.y, f.z, 0.12);
      if (g) {
        this.floor = g.collider;
        if (wasGrounded && !stepped && my > 0.001 && my < 0.03 && bonus <= 0 && g.collider === this.physics.ground && g.ny > 0.95) {
          const under = this.floorAt(f.x, f.y + 0.05, f.z, 0.1), gap = under ? f.y - under.y : 0;
          if (under?.collider === g.collider && gap > 0.0005 && gap < my + 0.003) f.y -= Math.min(gap, my);
        }
        if (g.ny >= MIN_FLOOR_NY - 0.1 && g.gap < 0.04) grounded = true;
        else if (!wasGrounded && g.ny < MIN_FLOOR_NY - 0.1) grounded = false;
      } else if (!wasGrounded) grounded = false;
      if (this.ghost) {
        if (grounded && g && Math.abs(f.y - this.ghost.y) < 0.5) this.ghost = null;
        else if (this.onGhost(f.x, f.y, f.z) && f.y <= this.ghost.y + 0.02) { f.y = this.ghost.y; grounded = true; this.floor = null; }
      }
    } else grounded = false;

    if (!grounded && wasGrounded && !this.ghost && want > 1e-4) {
      const g = this.groundGap(f.x, f.y, f.z, SNAP + 0.05);
      if (g && g.gap > 0 && g.ny >= MIN_FLOOR_NY && !g.collider.parent()) { f.y -= g.gap; grounded = true; this.floor = g.collider; }
    }
    if (this.soak && wasGrounded && blocked > 0.5) {
      const floor = Math.min(want / dt, 1.6), kept = Math.max(Math.hypot(mx, mz) / dt, floor), sp = want / dt;
      const k = Math.max(kept / sp, 1 - 25 * dt / sp);
      v.x *= k; v.z *= k;
    }

    if (this.gravity !== null) grounded = wedged(this.collider, f, grounded, dy, dt);
    if (indoors && grounded) {
      const r = this.railTops.under(f.x, f.y, f.z);
      if (r) { this.offRail = this.railTops.off(r, this.left.y < f.y - 0.4 && Math.hypot(this.left.x - f.x, this.left.z - f.z) < 3 ? this.left : null); grounded = false; }
      else { this.offRail = null; this.left.x = f.x; this.left.y = f.y; this.left.z = f.z; }
    } else if (!indoors) this.offRail = null;
    if (grounded) {
      if (!wasGrounded) this.landed = Math.max(-v.y, 0.01);
      v.y = 0;
    } else {
      this.floor = null;
      if (!wasGrounded && dy < 0 && my > dy * 0.5) v.y = Math.max(v.y, my / dt - 2);
    }
    this.grounded = grounded;
    this.rigid.setNextKinematicTranslation({ x: f.x, y: f.y + LIFT, z: f.z });
  }
}

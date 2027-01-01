import { approach, clamp, follow, ramp } from '../../drive/tune.ts';
import { halfTrack, type Spec } from '../../specs.ts';
import type { Car } from '../../vehicle.ts';
import { CORNERS, type Blow } from '../api.ts';
import { isHeavy } from '../kinds.ts';
import { heavyStrength, rearEngine, tellHeavy } from '../smoke/heavy.ts';
import { SLOT, type Drawn, type Stage, type Wreck } from '../state.ts';
import { Feel } from './feel.ts';
import { coarseWheels, packCorner, SAG } from './pack.ts';
import { gather, hubX, hubZ, reach, strength } from './rules.ts';
import type { Sparks } from './sparks.ts';

interface Rig {
  readonly w: Wreck;
  readonly feel: Feel;
  readonly burst: Float32Array;
  readonly bend: Float32Array;
  readonly flat: Float32Array;
  p: number; r: number; h: number;
  clock: number;
}

const PULL = 0.6, BRAKE_PULL = 0.5;
const DUAL_DROP = 0.65;
const BENT = 0.3, BURST = 0.35;

export const sagOf = (b: number) => ramp(b, 0.12, 0.6);

export function onAir(v: Car, i: number) {
  const m = v.spec.mass ?? 1500;
  if (v.kind === 'bus') return m >= 7000;
  return m >= 7000 && i >= 2;
}

export const heavyBend = (a: number, i: number) => ramp(a, 0.4, 0.9) * (i < 2 ? 0.95 : 0.8);

export function heavyShare(s: Spec, b: Pick<Blow, 'x' | 'y' | 'z' | 'nx' | 'nz' | 'spread' | 'amount'>, i: number) {
  const k = reach(s, b, i);
  return i < 2 && b.nz < -0.5 && b.spread > 0.8 ? Math.min(1, k * 1.35) : k;
}

export function heavyBursts(i: number, a: number, share: number, had: number, mine: boolean) {
  if (share < 0.75) return false;
  const need = (mine ? 0.84 : 0.76) + (i < 2 ? 0.08 : -0.04);
  return a >= need || (had >= 0.45 && a >= need - 0.16);
}

export function heavyEngineReach(v: Car, b: Pick<Blow, 'z' | 'nz'>) {
  const s = v.spec, hl = s.l / 2, way = rearEngine(v.kind, s.l, v.seat?.z ?? s.seat?.[2] ?? -hl) ? 1 : -1, n = b.nz * way;
  if (n > 0.5) return 1;
  if (n < -0.5) return 0.6;
  return 0.6 + 0.3 * ramp(b.z * way, hl - 5, hl - 1.5);
}

export const dieselPower = (e: number) => 1 - 0.45 * e * (0.7 + 0.3 * e);
export const dieselTop = (e: number) => 1 - 0.4 * e * (0.7 + 0.3 * e);

export class HeavyFeel extends Feel {
  readonly v: Car;
  axle = 0; dual = 0; steerFlat = 0; air = 0; engine = 0;
  readonly sag = new Float32Array(4);
  readonly shown = new Float32Array(4);
  own = false;
  heat = 0;
  tug = 0;
  shred = 0; hiss = 0; hissAt = 0;
  seenKey = NaN;
  settled = false;

  private steady0 = 0; private under0 = 0; private shimmy = 0; private thump = 0; private wallow = 0; private roll0 = 0;
  private pw = 1; private tp = 1; private gr = 1; private br = 1;
  private taken = 0; private foot = 0; private turn = 0; private slow = 0; private labor = 0;
  private due = 2; private gap = 0; private dice: number;
  rock = 0; rockV = 0; nod = 0; nodV = 0;

  constructor(v: Car) { super(v.id); this.v = v; this.dice = (Math.abs(v.id) * 2246822519) >>> 0 || 7; }

  private next() { this.dice = (Math.imul(this.dice, 1664525) + 1013904223) >>> 0; return this.dice / 4294967296; }

  override set(wheels: ArrayLike<number>, tyres: ArrayLike<number>, engine: number, ill: number, k = 1) {
    this.own = false;
    return super.set(wheels, tyres, engine, ill, k);
  }

  reckon(wheels: ArrayLike<number>, tyres: ArrayLike<number>, engine: number, ill: number) {


    this.own = true;
    let lean = 0, under = 0, brakes = 0, rearBend = 0, air = 0;
    const axle = Math.max(wheels[0], wheels[1]);
    for (let i = 0; i < 4; i++) {
      const b = wheels[i], t = tyres[i], side = i & 1 ? -1 : 1, g = this.sag[i] = this.sagAt(b, i);
      air = Math.max(air, g);
      if (i < 2) {
        lean += side * (1.15 * b + 1.2 * t + 0.2 * g);
        under += side * (0.9 * b + 1.1 * t + 0.3 * g);
        brakes += 0.1 * b + 0.1 * t;
      } else {
        lean += side * (0.45 * b + 0.4 * t + 0.15 * g);
        under += side * (0.5 * b + 0.5 * t + 0.3 * g);
        brakes += 0.06 * b + 0.04 * t;
        rearBend = Math.max(rearBend, b);
      }
    }
    if (axle > 0 && Math.abs(wheels[0] - wheels[1]) < 0.1) lean += (this.v.id & 1 ? 1 : -1) * 0.35 * axle;
    this.axle = axle; this.air = air; this.engine = engine;
    this.steerFlat = Math.max(tyres[0], tyres[1]); this.dual = Math.max(tyres[2], tyres[3]);
    const flats = tyres[0] + tyres[1], duals = tyres[2] + tyres[3];
    this.steady0 = PULL * clamp(lean, -1.3, 1.3);
    this.under0 = BRAKE_PULL * clamp(under, -1.3, 1.3);
    this.shimmy = 0.22 * ramp(axle, 0.25, 0.9);
    this.thump = 0.16 * Math.max(this.dual, 0.6 * this.steerFlat);
    this.wallow = 0.2 * ramp(air, 0.3, 1);
    this.roll0 = 0.7 * Math.min(flats, 2) + 0.35 * Math.min(duals, 2) + 0.3 * axle + 0.1 * rearBend;
    this.gr = 1 - Math.min(0.16, 0.06 * axle + 0.04 * rearBend + 0.07 * flats + 0.03 * duals + 0.05 * air);
    this.br = 1 - Math.min(0.22, brakes + 0.06 * air);
    this.pw = Math.max(0.5, dieselPower(engine) * (1 - 0.04 * Math.min(flats + 0.5 * duals, 2.5)));
    this.tp = Math.max(0.5, dieselTop(engine) * (1 - 0.14 * Math.min(flats, 2) - 0.06 * Math.min(duals, 2)));
    this.ill = ill;
    return axle + rearBend + flats + duals + engine > 0.001;
  }

  sagAt(b: number, i: number) { return onAir(this.v, i) ? sagOf(b) : 0.45 * sagOf(b); }

  override step(dt: number, v: number, gas: number, braking: number, most: number) {
    if (!this.own) { super.step(dt, v, gas, braking, most); return; }
    this.taken = approach(this.taken, 1, dt * 1.5);
    this.foot = follow(this.foot, braking, 8, dt);
    const sp = Math.abs(v), on = this.taken;
    this.turn = (this.turn + (dt * Math.min(sp, 9)) / Math.max(0.3, this.v.spec.r ?? 0.48)) % (Math.PI * 200);
    this.slow = (this.slow + dt * 2.2) % (Math.PI * 200);
    const fast = ramp(v, 10, 22);
    const shake = this.shimmy * fast * Math.sin(this.turn) + this.thump * ramp(v, 3, 10) * Math.sin(this.turn) + this.wallow * fast * Math.sin(this.slow);
    this.tug = follow(this.tug, 0, 1.6, dt);
    this.lean = (this.steady0 + this.under0 * this.foot + shake) * on + this.tug;
    this.pull = this.lean / Math.max(4, most) / 0.12;
    this.drag = this.roll0 * (0.3 + Math.min(sp, 40) * 0.045) * on;
    this.grip = 1 + (this.gr - 1) * on; this.brake = 1 + (this.br - 1) * on;

    const e = this.engine, hard = gas > 0.6 && e > 0.2;
    this.heat = approach(this.heat, hard ? 1 : 0, dt * (hard ? 0.12 : 0.2));
    this.labor = (this.labor + dt * 3.1) % (Math.PI * 200);
    if (this.ill > 0 && gas > 0.5 && v > 3 && (this.due -= dt) <= 0) {
      this.due = 5 - 2.5 * this.ill + this.next() * 1.5;
      this.gap = 0.25 + 0.3 * this.ill;
      this.coughs++;
    }
    this.gap -= dt;
    this.cough = approach(this.cough, this.gap > 0 && this.ill > 0 ? 0.5 + 0.4 * this.ill : 0, dt * (this.gap > 0 ? 6 : 2.5));
    const surge = 1 - 0.06 * ramp(e, 0.4, 1) * (0.5 + 0.5 * Math.sin(this.labor));
    this.power = Math.max(0.2, this.pw * (1 - 0.12 * e * this.heat) * surge * (1 - 0.6 * this.cough));
    this.top = this.tp * (1 - 0.06 * e * this.heat);
  }
}

export const feelFor = (v: Car): Feel => (isHeavy(v) ? new HeavyFeel(v) : new Feel(v.id));
export const heavyOf = (L: { feel: Feel }) => (L.feel instanceof HeavyFeel ? L.feel : null);

export function heavyHit(L: Rig, H: HeavyFeel, b: Blow, mine: boolean, most: number, stage: Stage) {
  const w = L.w, v = w.car, s: Spec = v.spec, a = heavyStrength(s, strength(b));
  let burst = 0;
  for (let i = 0; i < 4; i++) if (L.burst[i] > 0) burst++;
  const axle = Math.max(w.wheels[0], w.wheels[1]);
  for (let i = 0; i < 4; i++) {
    const share = heavyShare(s, b, i);
    if (share <= 0.05) continue;
    const had = w.wheels[i];
    w.wheels[i] = gather(had, heavyBend(a * share, i));
    if (onAir(v, i) && sagOf(had) < BURST && sagOf(w.wheels[i]) >= BURST && !w.own.restoring) {
      tellHeavy(stage, w, `air:${CORNERS[i]}`);
      H.hiss = 2.5; H.hissAt = i;
    }
    if (burst < most && w.tyres[i] < 1 && heavyBursts(i, a, share, had, mine)) {
      burst++; w.tyres[i] = L.burst[i] = 1; w.rev++;
      if (!w.own.restoring) {
        stage.tell(v, `tyre:${CORNERS[i]}`, 'broken');
        H.tug = (i & 1 ? -1 : 1) * (i < 2 ? 0.7 : 0.3);
        blowout(stage, v, i);
      }
    }
  }
  if (axle < BENT && Math.max(w.wheels[0], w.wheels[1]) >= BENT) tellHeavy(stage, w, 'axle:front');
}

const spot = { x: 0, y: 0, z: 0 }, way = { x: 0, y: 0, z: 0 };
function beside(v: Car, i: number, out: number, y: number, back = 0) {
  const s = v.spec, side = i & 1 ? 1 : -1, x = hubX(s, i) + side * out, z = hubZ(s, i) + back, c = Math.cos(v.yaw), n = Math.sin(v.yaw);
  spot.x = v.position.x + x * c + z * n; spot.y = v.position.y + y; spot.z = v.position.z - x * n + z * c;
  way.x = side * c; way.y = 0.4; way.z = -side * n;
}

function blowout(stage: Stage, v: Car, i: number) {
  const fx = stage.ctx.services.fx;
  if (!fx?.burst) return;
  beside(v, i, 0.2, 0.4);
  fx.burst('dust', { ...spot }, { count: 8, scale: 1.1, dir: { ...way }, radius: 0.3 });
  fx.burst('debris', { ...spot }, { count: 6, scale: 1.2, dir: { ...way }, color: '#151515' });
}

export function heavyFrame(L: Rig, H: HeavyFeel, dt: number, stage: Stage) {
  const w = L.w, v = w.car;
  let key = 0;
  for (let i = 0; i < 4; i++) key += w.wheels[i] * (i + 1.3);
  if (key !== H.seenKey) {
    H.seenKey = key;
    for (let i = 0; i < 4; i++) H.sag[i] = H.sagAt(w.wheels[i], i);
  }
  if (!H.settled) {
    H.settled = true;
    const last = w.blows[w.blows.length - 1];
    if (w.own.restoring || (last && (stage.ctx.time ?? 0) - last.time > 10)) H.shown.set(H.sag);
  }
  for (let i = 0; i < 4; i++) {
    const to = H.sag[i];
    H.shown[i] = to > H.shown[i] ? approach(H.shown[i], to, dt * (onAir(v, i) ? 0.3 : 3)) : approach(H.shown[i], to, dt * 1.5);
  }
  if (H.hiss > 0) {
    H.hiss -= dt;
    const fx = stage.ctx.services.fx;
    if (fx?.burst && Math.floor(H.hiss * 5) !== Math.floor((H.hiss + dt) * 5)) {
      beside(v, H.hissAt, 0.1, 0.35);
      fx.burst('steam', { ...spot }, { count: 1, scale: 0.45, dir: { ...way }, radius: 0.1 });
    }
  }
  const soft = Math.max(H.shown[0], H.shown[1], H.shown[2], H.shown[3]);
  if (soft > 0.01 && dt > 0) {
    const sp = v.speed ?? 0, h = Math.min(dt, 0.05);
    const lat = clamp((v.yawRate ?? 0) * sp, -8, 8), lon = clamp(v.accel ?? 0, -8, 8);
    const wantR = -lat * 0.004 * soft, wantP = lon * 0.0016 * soft;
    H.rockV += ((wantR - H.rock) * 30 - H.rockV * 2.6) * h; H.rock = clamp(H.rock + H.rockV * h, -0.03, 0.03);
    H.nodV += ((wantP - H.nod) * 30 - H.nodV * 2.6) * h; H.nod = clamp(H.nod + H.nodV * h, -0.012, 0.012);
  } else H.rock = H.rockV = H.nod = H.nodV = 0;
}

function dropAt(L: Rig, H: HeavyFeel, i: number, r: number) {
  return r * SAG * L.flat[i] * (i < 2 ? 1 : DUAL_DROP) + r * 0.26 * H.shown[i];
}

export function heavyPose(L: Rig, H: HeavyFeel) {
  const v = L.w.car, s = v.spec, r = v.model?.wheelR ?? s.r;
  const d0 = dropAt(L, H, 0, r), d1 = dropAt(L, H, 1, r), d2 = dropAt(L, H, 2, r), d3 = dropAt(L, H, 3, r);
  const sum = d0 + d1 + d2 + d3;
  if (sum < 1e-4) return;
  const x = halfTrack(s), zf = hubZ(s, 0), zr = hubZ(s, 2), wb = Math.max(2, zr - zf);
  let roll = ((d0 + d2 - d1 - d3) / (4 * x)) * 1.7, pitch = ((d2 + d3 - d0 - d1) / (2 * wb)) * 1.6;
  roll = clamp(roll, -0.065, 0.065); pitch = clamp(pitch, -0.03, 0.03);
  let heave = -Math.min(0.14, (sum / 4) * 1.5) + ((zf + zr) / 2) * pitch;
  const sp = Math.abs(v.speed ?? 0), front = Math.max(L.flat[0], L.flat[1]), rear = Math.max(L.flat[2], L.flat[3]);
  if (front + rear > 0.3 && sp > 2 && v.chassis?.grounded !== 0) {
    const ph = (L.clock * Math.min(sp, 14)) / r, slap = Math.max(0, Math.sin(ph)) ** 4 * ramp(sp, 2, 7);
    const side = L.flat[0] + L.flat[2] >= L.flat[1] + L.flat[3] ? 1 : -1;
    roll += side * 0.006 * slap * Math.max(front, rear);
    pitch += (rear > front ? 1 : -1) * 0.012 * slap * Math.max(front, rear) / wb;
    heave -= 0.008 * slap;
  }
  L.r = roll + H.rock; L.p = pitch + H.nod; L.h = heave;
  v.pitch += L.p; v.roll += L.r; v.heave += L.h;
}

export function heavyPack(L: Rig, H: HeavyFeel, f: Drawn, dt: number, sparks: Sparks, stage: Stage) {
  const w = L.w, v = w.car, s = v.spec, sp = Math.abs(v.speed ?? 0), o = SLOT.limp * 4;
  const fast = ramp(sp, 6, 20), B = L.bend, F = L.flat;
  const coarse = F[0] + F[1] + F[2] + F[3] > 0 && coarseWheels(f.parts);
  for (let i = 0; i < 4; i++) {
    const b = i < 2 ? Math.max(B[i], 0.45 * B[i ^ 1]) : B[i] * 0.8;
    const t = i < 2 ? F[i] : F[i] * DUAL_DROP;
    const swing = fast > 0 && b + t > 0.15 ? fast * Math.sin(L.clock * (i < 2 ? 24 : 16) + i * 1.7) : 0;
    w.data[o + i] = packCorner(0.8 * Math.sqrt(b), t, swing, coarse);
  }
  if (sp <= 5 || f.dist >= 60 || dt <= 0) return;
  const fx = stage.ctx.services.fx, c = v.chassis;
  if (!fx?.emit || v.depth > 0 || (v.surf ?? 1) < 0.95 || (c && (c.grounded < 2 || c.water > 0))) return;
  const e = f.base.elements, sign = v.speed < 0 ? -1 : 1;
  const vx = c ? c.preVel.x : -e[8] * v.speed, vz = c ? c.preVel.z : -e[10] * v.speed;
  H.shred -= dt * ramp(sp, 4, 14);
  for (let i = 0; i < 4; i++) {
    if (F[i] < 0.6) continue;
    const side = i & 1 ? 1 : -1, x = hubX(s, i) + side * s.tw * 0.4, z = hubZ(s, i) + sign * s.r * 0.5;
    const X = e[12] + e[0] * x + e[8] * z, Y = e[13] + e[1] * x + e[9] * z, Z = e[14] + e[2] * x + e[10] * z;
    if (i < 2) {
      const fit = 0.7 + 0.3 * Math.sin(L.clock * 15 + i) * Math.sin(L.clock * 5.3 + i * 2);
      const k = ramp(sp, 4, 14) * ramp(F[i], 0.6, 0.9) * fit;
      if (k >= 0.05) sparks.throw(fx, L, i, X, Y + 0.06, Z, vx, vz, e[0] * side, e[2] * side, k);
    } else if (H.shred <= 0) {
      H.shred = 0.35 + 0.25 * ((L.clock * 7.31) % 1);
      const at = { x: X, y: Y + 0.3, z: Z }, velocity = { x: vx * 0.6, y: 0.5, z: vz * 0.6 };
      fx.burst('smoke', at, { count: 2, scale: 0.5, color: '#8a8a8c', velocity, radius: 0.2 });
      if ((L.clock * 3.7) % 1 < 0.3) fx.burst('debris', at, { count: 1, scale: 1.3, color: '#151515', velocity });
    }
  }
}

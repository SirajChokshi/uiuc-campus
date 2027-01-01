import { awayFrom } from './topple.ts';
import { ANKLE, CHEST, KNEE, DIVE_GRAVITY, FORE, GRAVITY, J_ELBOW, J_HIP, J_KNEE, J_NECK, J_SHOULDER, PARTS, PELVIS, SHIN, SKULL, THIGH, UPPER, type Doll, type Surround } from './doll.ts';

export type Style = 'dive' | 'flung' | 'trip' | 'drop' | 'slump';
export interface Steer {
  style: Style;
  most: number; least: number;
  brake: number;
  seed?: number;
  struck?: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Blow { speed: number; against: 'floor' | 'wall' | 'hull'; first: boolean; x: number; y: number; z: number }

let falls = 0;
function dice(seed: number) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const REFLEX = 0.3;

export class Fall {
  t = 0;
  down = -1;
  landed = false;
  still = 0;
  rest = false;
  slide = 0;
  touching = false;
  blow: Blow | null = null;
  readonly d: Doll;
  lead: { x: number; z: number; vx: number; vz: number; k: number } | null = null;
  slow = 0;
  private o: Steer;
  private t0 = 0;
  private quiet = 1;
  private since = 1;
  private rnd: () => number;
  private flinch = 9;
  private urge = new Float64Array(10);
  private give = 0; private tipX = 0; private tipZ = 0; private aloft = false;
  private giveBy = [1, 1];
  private tone = 0;
  private launched = false;
  private way = new Float64Array(2);
  private footed = 0; private hardest = 0;

  constructor(d: Doll, o: Steer) {
    this.d = d; this.o = o;
    this.rnd = dice(o.seed ?? ++falls * 7919 + Math.floor(d.c[0] * 131 + d.c[2] * 17));
  }
  private r(a: number, b: number) { return a + (b - a) * this.rnd(); }
  get limit() { return this.o.most; }
  resume(t: number) { this.t = this.t0 = t; this.d.roll(0, 0, 0, 0); this.d.slacken(); }

  private launch(S: Surround) {
    this.launched = true;
    this.d.clear(S);
    const d = this.d, st = this.o.style, [vx, vy, vz] = d.vel, sp = Math.hypot(vx, vz), all = Math.hypot(vx, vy, vz);
    const L = d.low;
    if (st === 'slump' || st === 'drop' || st === 'trip') {
      const first = this.rnd() < 0.5 ? 0 : 1;
      this.giveBy[first] = 1; this.giveBy[1 - first] = this.r(0.3, 0.75);
      let lx: number, lz: number;
      if (sp > 0.8) { const k = this.r(-0.6, 0.6); lx = (vx / sp) * Math.cos(k) - (vz / sp) * Math.sin(k); lz = (vz / sp) * Math.cos(k) + (vx / sp) * Math.sin(k); }
      else {
        const f = this.rnd() < 0.45 ? 1 : -1, s = this.r(-0.8, 0.8);
        lx = -L[6] * f + L[0] * s; lz = -L[8] * f + L[2] * s;
        const l = Math.hypot(lx, lz) || 1; lx /= l; lz /= l;
      }
      this.tipX = lx; this.tipZ = lz;
      if (st === 'drop' && d.c[1] - S.gy[0] >= 1.6) {
        for (let i = UPPER; i < PARTS; i++) { const j = i < THIGH ? 0.9 : 0.5; d.kick(i, this.r(-j, j), this.r(-0.3, 0.2) * j, this.r(-j, j)); }
        d.balance(vx, vy, vz);
        this.aloft = true;
        return;
      }
      if (st === 'drop' && vy > -4) d.push(0, -4 - vy, 0);
      this.buckle();
      if (st === 'trip') this.reflex();
      return;
    }
    if (st === 'dive' && this.t0 > 0 && sp > 2) {
      const air = (vy + Math.sqrt(vy * vy + 2 * DIVE_GRAVITY * Math.max(0, d.c[1] - S.gy[0] - 0.3))) / DIVE_GRAVITY;
      const ax = vz / sp, az = -vx / sp, w = d.spin[0] * ax + d.spin[2] * az;
      const most = this.r(0.3, 1.1) / Math.max(0.4, air), cut = w > most ? most - w : 0;
      if (cut < 0) d.twist(ax * cut, 0, az * cut);
    }
    const jit = clamp(all * 0.12, 0.5, 1.6);
    for (let i = UPPER; i < PARTS; i++) {
      const lag = this.r(0.05, 0.25) * ((i >= FORE && i < THIGH) || i >= SHIN ? 1.3 : 0.8), k = Math.min(lag, 3 / (all || 1));
      d.kick(i, -vx * k + this.r(-jit, jit), -vy * k + this.r(-jit, jit), -vz * k + this.r(-jit, jit));
    }
    d.kick(SKULL, -vx * 0.08, -vy * 0.08, -vz * 0.08);
    d.balance(vx, vy, vz);
    this.reflex();
  }

  private buckle() {
    const d = this.d, L = d.low, st = this.o.style, lx = this.tipX, lz = this.tipZ;
    this.give = st === 'trip' ? 0.12 : 0.2;
    this.tone = st === 'slump' ? 1 : st === 'drop' ? 0.5 : 0.4;
    const g0 = st === 'drop' ? 1.6 : st === 'trip' ? 0.6 : 0.8;
    for (let i = 0; i < 2; i++) {
      const g = this.giveBy[i] * g0;
      d.kick(THIGH + i, -L[6] * g, 0, -L[8] * g);
      d.kick(SHIN + i, -L[6] * g * 0.3, 0, -L[8] * g * 0.3);
    }
    if (!this.o.struck || st === 'drop') {
      const tip = st === 'slump' ? this.r(0.6, 1) : st === 'drop' ? this.r(1.6, 2.2) : 0.3;
      d.kick(PELVIS, L[6] * g0 * 0.5, 0, L[8] * g0 * 0.5);
      d.kick(CHEST, lx * tip, 0, lz * tip); d.kick(SKULL, lx * tip * 0.5, 0, lz * tip * 0.5);
    }
    d.refresh();
  }

  private reflex() {
    const d = this.d, H = d.high, [vx, vy, vz] = d.vel;
    const wx = vx, wy = vy - 4, wz = vz, l = Math.hypot(wx, wy, wz) || 1;
    const x = (wx * H[0] + wy * H[1] + wz * H[2]) / l, y = (wx * H[3] + wy * H[4] + wz * H[5]) / l, z = (wx * H[6] + wy * H[7] + wz * H[8]) / l;
    this.urge.fill(0);
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1, u = this.r(60, 160);
      d.aim(J_SHOULDER + i, x + k * this.r(0.3, 0.8), y + this.r(-0.4, 0.4), Math.min(0.2, z) - 0.3, u);
      d.bend(J_ELBOW + i, this.r(0.3, 1.1), u);
      this.urge[J_SHOULDER + i] = this.urge[J_ELBOW + i] = u;
      if (this.o.style !== 'trip') { const g = this.r(40, 120); d.bend(J_KNEE + i, this.r(0.4, 1.3), g); this.urge[J_KNEE + i] = g; }
    }
    d.aim(J_NECK, this.r(-0.2, 0.2), 1, -0.5, 150); this.urge[J_NECK] = 150;
    this.flinch = 0;
  }

  private owed = 0;
  private slideGrip(sp: number) {
    const fast = clamp((sp - 1) / 2, 0, 1), share = clamp((this.o.brake * 0.7) / (0.62 * GRAVITY), 0.5, 1);
    return 1 + (share - 1) * fast;
  }

  step(dt: number, S: Surround) {
    this.blow = null;
    if (this.rest || !(dt > 0)) return;
    const d = this.d, o = this.o, st = o.style;
    if (!this.launched) this.launch(S);
    this.t += dt; this.quiet += dt;
    if (this.landed) this.down += dt;
    const vx = d.vel[0], vy = d.vel[1], vz = d.vel[2], sp = Math.hypot(vx, vz);
    const late = this.t / o.most, left = o.most - this.t;
    d.carry(0, 0, 0);

    if (this.flinch < REFLEX) {
      this.flinch += dt;
      const k = Math.max(0, 1 - this.flinch / REFLEX) * (this.landed ? 0.5 : 1);
      for (let i = 0; i < 10; i++) d.joints[i].drive = this.urge[i] * k;
    }
    if (this.aloft && d.touch.any) { this.aloft = false; this.buckle(); }
    if (this.give > 0) {
      this.give -= dt;
      for (let i = 0; i < 2; i++) d.bend(J_KNEE + i, 1.6, this.give > 0 && d.bent(J_KNEE + i) < 1.2 ? 50 * this.giveBy[i] : 0);
    }

    if (this.tone > 0) {
      this.tone = this.landed ? 0 : Math.max(0, this.tone - dt * 1.8);
      for (let i = 0; i < 2; i++) {
        const k = this.tone * (1.3 - this.giveBy[i] * 0.6);
        d.joints[J_KNEE + i].hold = 120 * k; d.joints[J_HIP + i].hold = 50 * k;
      }
    }
    d.gravity = st === 'dive' && !this.landed ? DIVE_GRAVITY : GRAVITY;
    d.calm = 0; d.rub = 0; d.tether = this.landed ? 120 : 250; d.bite = sp > 3 ? 0.6 : 1e9;
    const H = d.high, propped = this.landed && this.down > 0.15 && Math.abs(H[4]) > (this.down > 0.6 ? 0.4 : 0.5) && sp < 2.5;
    let raised = false;
    if (this.landed && this.down > 0.25 && sp < 2.5 && !propped) for (let i = 0; i < 2; i++) {
      const X = d.x, k = (KNEE + i) * 3, a = (ANKLE + i) * 3, g = Math.max(S.gy[KNEE + i], d.c[1] - 0.25 * d.scale);
      const hk = X[k + 1] - g, ha = X[a + 1] - g;
      if (hk < 0.36 * d.scale && ha < 0.4 * d.scale) continue;
      raised = true;
      let lx = X[k] - X[i * 3], lz = X[k + 2] - X[i * 3 + 2];
      const side = i ? 1 : -1;
      lx += d.low[0] * side * 0.2 - d.low[3] * 0.2; lz += d.low[2] * side * 0.2 - d.low[5] * 0.2;
      const l = Math.hypot(lx, lz) || 1, acc = (8 * dt) / l;
      d.kick(THIGH + i, lx * acc, -3 * dt, lz * acc); d.kick(SHIN + i, lx * acc, -3 * dt, lz * acc);
    }
    d.slip = propped ? 0.15 : 1;
    if (!this.landed) {
      d.damp = this.aloft ? 3 : 1; d.grip = this.slideGrip(sp);
      if (this.slow > 0 && sp > 3) { const k = Math.min(sp - 3, this.slow * dt) / sp; d.push(-vx * k, 0, -vz * k); }
    } else {
      const slowNow = propped || raised ? 0 : clamp(1.5 - sp, 0, 1.5) / 1.5;
      d.damp = this.touching ? 2 + slowNow * 4 : 1.5;
      d.grip = this.slideGrip(sp);
      if (propped) {
        let lx = H[3], lz = H[5], l = Math.hypot(lx, lz);
        if (H[4] < 0) { lx = -lx; lz = -lz; }
        if (l < 0.15) { const own = this.tipX !== 0 || this.tipZ !== 0; lx = own ? this.tipX : H[6]; lz = own ? this.tipZ : H[8]; l = Math.hypot(lx, lz) || 1; }
        this.way[0] = lx; this.way[1] = lz;
        if (this.down > 0.3 && awayFrom(S, d.c[0], d.c[1], d.c[2], this.way)) { lx = this.way[0]; lz = this.way[1]; l = 0.7; }
        const a = (16 * (Math.abs(H[4]) - 0.25) * dt) / l;
        d.kick(CHEST, lx * a, 0, lz * a); d.kick(SKULL, lx * a, 0, lz * a); d.kick(PELVIS, -lx * a * 0.5, 0, -lz * a * 0.5);
      }
      if (this.touching) {
        this.owed = clamp(this.owed + o.brake * 1.12 * dt, -3, 1.5);
        const pay = Math.min(sp, Math.max(0, this.owed), o.brake * 2 * dt), dec = pay / (sp || 1);
        this.owed -= pay;
        d.drag(-vx * dec, -vz * dec, sp > 2.5 ? 0.5 : 0);
        d.rub = slowNow * 1.5;
        d.joints[0].ease = 40 + slowNow * 80;
        d.calm = slowNow * clamp((this.down - 0.25) * 4, 0, 3);
        if (late > 0.6) d.carry(0, 0, (late - 0.6) * 14);
        if (left < 0.3 && !((propped || raised) && left > 0.1)) d.calm += (0.3 - Math.max(0, left)) * 30;
      } else if (late > 0.8) d.carry(0, 0, 4);
    }
    const L = this.lead;
    if (L) d.carry(L.vx + (L.x - d.c[0]) * 6, L.vz + (L.z - d.c[2]) * 6, L.k);

    const had = Math.hypot(d.vel[0], d.vel[2]);
    d.step(dt, S);
    const T = d.touch;
    if (this.landed) this.owed -= had - Math.hypot(d.vel[0], d.vel[2]);
    if (T.trunk || (this.landed && T.any)) this.since = 0; else this.since += dt;
    this.touching = this.since < 0.12;
    const wait = st === 'trip' ? 0.35 : st === 'dive' ? this.t0 + 0.6 : st === 'slump' ? 0.7 : st === 'drop' ? 0.4 : 0.45;
    if (T.any && !this.landed) { this.footed += dt; this.hardest = Math.max(this.hardest, -vy); }
    const struck = !this.landed && (T.trunk || (T.any && this.t > wait && (st !== 'drop' || this.footed > 0.4)));
    if (struck) { this.landed = true; this.down = 0; this.since = 0; this.touching = true; }
    const lost = Math.hypot(vx - d.vel[0], vy - d.vel[1], vz - d.vel[2]);
    const force = Math.max(lost, T.hit * 0.8);
    if (struck || (this.landed && T.trunk && force > 2.6 && this.quiet > 0.28)) {
      this.quiet = 0;
      const i = T.at * 3;
      this.blow = { speed: Math.max(force, struck ? Math.max(Math.abs(vy), st === 'drop' ? this.hardest : 0) : 0), against: T.against, first: struck, x: d.x[i], y: d.x[i + 1], z: d.x[i + 2] };
    }
    const now = Math.hypot(d.vel[0], d.vel[2]);
    this.slide = this.landed && this.touching ? now : 0;
    const moving = Math.hypot(d.vel[0], d.vel[1], d.vel[2]) + Math.hypot(d.spin[0], d.spin[1], d.spin[2]) * 0.25;
    this.still = this.landed && this.touching && !propped && !raised && moving < 0.45 && d.stir < 1.1 ? this.still + dt : 0;
    if ((this.still > 0.12 && this.t >= o.least && this.down > 0.3) || (this.t >= o.most - 1e-6 && (this.touching || this.t > o.most + 2.5))) this.rest = true;
    if (!Number.isFinite(d.c[0] + d.c[1] + d.c[2] + moving)) this.rest = true;
  }
}

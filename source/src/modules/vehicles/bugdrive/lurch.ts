import { Vector3 } from 'three';
import { RAPIER, STEP, type Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Chassis } from '../chassis.ts';
import { springsOf } from '../drive3c/springs.ts';
import { giveOf } from '../durable/rules.ts';
import { clamp, type Moving, type Slab } from '../impact/boxes.ts';
import { isRace } from '../impact/glance.ts';
import type { Blow } from '../impact/index.ts';
import { wallHit } from '../impact/touch.ts';
import { HEAVY } from '../impact/weight.ts';
import { halfTrack } from '../specs.ts';
import type { Car } from '../vehicle.ts';

const DEG = Math.PI / 180;
export const LASTS = 1.8;

export function lurchFor(jolt: number) {
  const x = Math.max(0, jolt - 1);
  return 1 - Math.exp(-x / 8);
}

export function swingAt(t: number, rise: number, fall: number, back: number) {
  if (t <= 0 || t >= LASTS) return 0;
  if (t < rise) { const u = 1 - t / rise; return 1 - u * u; }
  const u = (t - rise) / fall, fade = clamp((LASTS - t) / 0.4, 0, 1);
  return Math.exp(Math.log(back) * u / 2) * Math.cos((u * Math.PI) / 2) * fade;
}

const across = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(s.fx * az - s.fz * ax);
const rightOf = (s: Slab, x: number, z: number) => clamp(((z - s.z) * s.fx - (x - s.x) * s.fz) / s.hw, -1, 1);

export function heldJolt(me: Moving, them: Moving, nx: number, nz: number) {
  const rx = me.vx - them.vx, rz = me.vz - them.vz, rel = Math.hypot(rx, rz);
  if (rel < 1) return 0;
  const ux = rx / rel, uz = rz / rel, dx = them.x - me.x, dz = them.z - me.z;
  if (dx * ux + dz * uz <= 0) return 0;
  const aside = Math.abs(dz * ux - dx * uz) / (across(me, -uz, ux) + across(them, -uz, ux));
  const square = clamp((-(ux * nx + uz * nz) - 0.4) / 0.3, 0, 1);
  return ((rel * them.mass) / (me.mass + them.mass)) * 0.9 * Math.max(0, 1 - 0.6 * aside) * square;
}

interface Lurch {
  v: Car; c: Chassis; pitch: number; roll: number; size: number;
  rise: number; fall: number; back: number; t: number;
  fromP: number; fromR: number;
  arm: number; track: number; mostP: number; mostR: number;
  rest: Vector3; axis: Vector3 | null;
  p: number; r: number; h: number;
}

const f = new Vector3(), up = new Vector3(), side = new Vector3(), spin = { x: 0, y: 0, z: 0 };

function shown(peak: number, s: number, kick: number, hold: number, most: number) {
  const d = Math.sign(peak), k = kick * d;
  const fix = k < 0 ? Math.min(-k, most * 0.3) * hold : 0;
  return peak * s + d * fix;
}

function reach(now: number, want: number, most: number, over: boolean) {
  const d = Math.sign(want), w = Math.abs(want), along = now * d;
  if (!d || along >= w) return 0;
  if (!over) return d * (w - Math.max(0, along)) * clamp(1 + along / 0.02, 0, 1);
  return d * Math.min(w - along, Math.max(0, most - along));
}

export class Lurches {
  private live = new Map<Car, Lurch>();
  private ctx: Ctx; private p: Physics;
  constructor(ctx: Ctx) { this.ctx = ctx; this.p = ctx.physics; }

  get any() { return this.live.size > 0; }

  meet(B: Blow | null, v: Car, o: Car | undefined, other: RAPIER.Collider, px: number, pz: number) {
    if (B) this.pair(B);
    else if (!o) this.wall(v, other, px, pz);
  }

  private pair(B: Blow) {
    if (!B.shared) return;
    const first = B.v.driver === 'player', me = first ? B.v : B.o, them = first ? B.o : B.v;
    if (me.driver !== 'player' || (them as Vehicle).giveWay || isRace(this.ctx.services.activities?.active?.kind)) return;
    const M = first ? B.a : B.b, O = first ? B.b : B.a, s = first ? 1 : -1;
    let mine = first ? B.dva : B.dvb, theirs = first ? B.dvb : B.dva;
    let nx = B.at.nx * s, nz = B.at.nz * s;
    const whole = B.shear ? 0 : heldJolt(M, O, nx, nz);
    if (whole > mine) {
      const k = clamp(1 - mine / whole, 0, 1), rx = O.vx - M.vx, rz = O.vz - M.vz, l = Math.hypot(rx, rz) || 1;
      nx += (rx / l - nx) * k; nz += (rz / l - nz) * k;
      const n = Math.hypot(nx, nz) || 1; nx /= n; nz /= n;
      mine = whole; theirs = Math.max(theirs, (whole * M.mass) / O.mass);
    }
    this.start(me, mine, nx, nz, rightOf(M, B.at.x, B.at.z));
    this.start(them, theirs, -nx, -nz, rightOf(O, B.at.x, B.at.z));
  }

  private wall(v: Car, other: RAPIER.Collider, px: number, pz: number) {
    const dv = Math.hypot(px, pz);
    if (v.driver !== 'player' || dv < 2.5 || !v.chassis || !other.isValid() || other.parent()?.isDynamic()) return;
    if (isRace(this.ctx.services.activities?.active?.kind)) return;
    const kind = this.p.tagOf(other)?.kind, T = RAPIER.ShapeType, t = other.shapeType();
    const box = t === T.Cuboid || t === T.RoundCuboid ? other.halfExtents() : null;
    const thin = t === T.Cylinder || t === T.Capsule ? other.radius() < 0.11 : !!box && Math.max(box.x, box.z) < 0.11;
    const give = giveOf(kind, thin && kind !== 'signal');
    if (give !== 'solid' && give !== 'sturdy') return;
    const I = wallHit(this.p, v, other, dv, px, pz);
    if (I.stuff === 'hedge') return;
    const pre = v.chassis.preVel, into = Math.max(0, -(pre.x * I.nx + pre.z * I.nz));
    this.start(v, Math.min(dv, into) * (give === 'sturdy' ? 0.4 : 0.55), I.nx, I.nz, 0);
  }

  private start(v: Car, jolt: number, nx: number, nz: number, off: number) {
    const c = v.chassis, s = v.spec;
    if (!c || s.two || v.trailer || s.mass > HEAVY || v.depth || c.water || v.owner === 'activities') return;
    const a = lurchFor(jolt);
    if (a < 0.08) return;
    up.set(0, 1, 0).applyQuaternion(v.curQ);
    if (up.y < 0.8) return;
    const old = this.live.get(v);
    if (old && old.c === c && old.t < 0.6 && a < old.size * 1.15) return;
    if (!old && this.live.size >= 8) return;
    let fromP = 0, fromR = 0;
    if (old) {
      if (old.c === c) { const q = swingAt(old.t, old.rise, old.fall, old.back); fromP = old.pitch * q; fromR = old.roll * q; }
      this.drop(v);
    }
    f.set(0, 0, -1).applyQuaternion(v.curQ);
    const l = Math.hypot(f.x, f.z) || 1, fx = f.x / l, fz = f.z / l;
    const ahead = nx * fx + nz * fz, right = nz * fx - nx * fz;
    const k = springsOf(s), A = s.axles, arm = (A[A.length - 1] - A[0]) / 2, track = halfTrack(s);
    const soft = clamp(0.6 + 0.4 * (k.roll / (3.1 * DEG)), 0.82, 1.12), slow = 11.5 / k.w;
    const mostP = k.maxPitch * 1.3, mostR = k.maxRoll * 1.25;

    const pitch = ahead * Math.min(mostP, 4.8 * DEG * soft * a);
    const roll = clamp(right - 0.4 * off * Math.abs(ahead), -1, 1) * Math.min(mostR, 7 * DEG * soft * a);
    if (!this.live.size) this.p.afterStep.add(this.step);
    const L: Lurch = {
      v, c, pitch, roll, size: a, rise: (0.07 + 0.06 * a) * slow, fall: (0.2 + 0.2 * a) * slow, back: clamp(0.75 - k.damp, 0.12, 0.35), t: 0,
      fromP, fromR, arm, track, mostP, mostR, rest: old && old.c === c && old.t < 0.6 ? old.rest : new Vector3(0, 1, 0).applyQuaternion(v.prevQ ?? v.curQ), axis: this.ctx.services.activities?.active ? null : new Vector3(-nz, 0, nx), p: 0, r: 0, h: 0,
    };
    this.live.set(v, L);
    if (L.axis) this.steady(L);
  }

  private step = (dt: number) => {
    for (const L of this.live.values()) {
      L.t += dt;
      if (L.axis && L.t < 0.35 && L.v.chassis === L.c && L.c.body.isValid()) this.steady(L);
    }
  };

  private steady(L: Lurch) {
    const b = L.c.body, A = L.axis!;
    up.set(0, 1, 0).applyQuaternion(L.v.curQ);
    if (up.y < 0.9 || L.c.state.airTime > 0.3) return;
    const lean = side.crossVectors(L.rest, up).dot(A);
    const w = b.angvel(), k = w.x * A.x + w.z * A.z + Math.max(0, lean) * 10;
    if (k >= 0) return;
    spin.x = w.x - k * A.x; spin.y = w.y; spin.z = w.z - k * A.z;
    b.setAngvel(spin, false);
  }

  drop(v: Car) {
    const L = this.live.get(v);
    if (!L) return;
    this.unpose(L); this.live.delete(v);
    if (!this.live.size) this.p.afterStep.delete(this.step);
  }

  private unpose(L: Lurch) { L.v.pitch -= L.p; L.v.roll -= L.r; L.v.heave -= L.h; L.p = L.r = L.h = 0; }
  bare() { for (const L of this.live.values()) this.unpose(L); }

  pose() {
    for (const L of this.live.values()) {
      const v = L.v;
      if (!v.alive || v.chassis !== L.c || L.t > LASTS) { this.drop(v); continue; }
      this.unpose(L);
      const t = Math.max(L.t - (1 - this.p.alpha) * STEP, STEP), s = swingAt(t, L.rise, L.fall, L.back), left = Math.max(0, 1 - t / L.rise);
      const q = v.object.quaternion;
      up.set(0, 1, 0).applyQuaternion(q);
      const level = clamp((up.y - 0.6) / 0.25, 0, 1), over = s > 0;
      let wp = L.pitch * s, wr = L.roll * s;
      if (over) {
        const hold = Math.min(1, t / 0.05) * clamp((L.rise + L.fall - t) / (L.fall * 0.6), 0, 1) * clamp(L.size * 2.5, 0, 1);
        f.set(0, 0, -1).applyQuaternion(q); side.set(1, 0, 0).applyQuaternion(q);
        wp = shown(L.pitch, s, f.dot(L.rest), hold * Math.min(1, Math.abs(L.pitch) / (1.5 * DEG)), L.mostP);
        wr = shown(L.roll, s, side.dot(L.rest), hold * Math.min(1, Math.abs(L.roll) / (2 * DEG)), L.mostR);
      }
      L.p = reach(v.pitch, (wp + L.fromP * left) * level, L.mostP, over);
      L.r = reach(v.roll, (wr + L.fromR * left) * level, L.mostR, over);
      if (over) {
        const rise = Math.abs(L.p) * L.arm + Math.abs(L.r) * L.track * 0.7;
        L.h = Math.max(rise * 0.6, rise * 1.2 - 0.045);
      }
      v.pitch += L.p; v.roll += L.r; v.heave += L.h;
    }
  }
}

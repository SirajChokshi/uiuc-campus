import { Vector3 } from 'three';
import { GROUP, STEP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Chassis } from '../chassis.ts';
import { feelFor, MOST_REBOUND, type Feel } from '../durable/feel.ts';
import type { Car } from '../vehicle.ts';
import { clamp, type Slab } from './boxes.ts';
import { Tangles } from '../bugdrive/tangle.ts';
import { isRace } from './glance.ts';
import type { Blow } from './index.ts';
import { slabOf, wallHit } from './touch.ts';
import { arc, HEAVY, heaviness, heavyRecoil, kickFor, kickShape, rock, ROCK, recoilFor, wreckDrag, type Recoil } from './weight.ts';

const DOWN = { x: 0, y: -1, z: 0 }, G = 9.81, FLOOR = GROUP.ground | GROUP.static;
const up = new Vector3(), view = new Vector3(), fwd = new Vector3(), aim = new Vector3(), turn = new Vector3(), spin = { x: 0, y: 0, z: 0 }, from = { x: 0, y: 0, z: 0 }, grade = new Vector3();

interface Heave {
  v: Car; c: Chassis; R: Recoil; j: number;
  tip: number; dip: number; hop: number; cant: number;
  lx: number; lz: number;
  back: number; bx: number; bz: number;
  drag: number; until: number;
  rest: Vector3; gap: number; arm: number; track: number;
  t: number; down: boolean; mine: boolean;
  feel: Feel | null;
  x: number; z: number;
  p: number; r: number; h: number;
}

interface Heft {
  j: number;
  nx: number; nz: number;
  side: number;
  k: number;
  moves: boolean; rebounds: boolean;
  drag: number;
}

const fits = (v: Car) => !v.spec.two && !v.trailer && v.spec.mass <= HEAVY && v.owner !== 'activities';
const bulky = (v: Car) => !v.spec.two && !v.trailer && v.spec.mass > HEAVY && v.owner !== 'activities';
const armOf = (v: Car) => { const A = v.spec.axles; return (A[A.length - 1] - A[0]) / 2; };
const loose = (v: Car) => !(v as Vehicle).giveWay && !v.spec.two && !v.spec.emergency && v.owner !== 'police' && v.owner !== 'activities' && v.owner !== 'transit';
const off = (x: Slab, o: Slab) => ((o.z - x.z) * x.fx - (o.x - x.x) * x.fz) / x.hw;
const lean = (v: Car, off: number) => (Math.abs(off) > 0.1 ? Math.sign(off) : v.id % 2 ? 1 : -1);

export class Heaves {
  private live = new Map<Car, Heave>();
  private p: Physics;
  private ctx: Ctx;
  private tangles: Tangles;
  constructor(ctx: Ctx) { this.ctx = ctx; this.p = ctx.physics; this.tangles = new Tangles(ctx); }

  get any() { return this.live.size > 0; }
  dragOn(v: Vehicle) {
    const H = this.live.get(v as Car), left = H ? H.until - H.t : 0;
    if (!H || !(H.drag > 0) || left <= 0 || !H.c.body.isValid()) return 0;
    const l = H.c.body.linvel(), s = Math.hypot(l.x, l.z), cut = H.drag * left;
    return cut >= s ? H.drag : (s * s) / (2 * (s * left - (cut * left) / 2 + ((s - cut) * (s - cut)) / 6));
  }

  private floor(x: number, y: number, z: number) {
    from.x = x; from.y = y + 0.6; from.z = z;
    let hit = this.p.raycast(from, DOWN, 2, FLOOR);
    if (!hit || hit.dist <= 0.001 || hit.normal.y <= 0.8) hit = this.p.raycast(from, DOWN, 2, GROUP.ground);
    if (!hit) return NaN;
    grade.set(hit.normal.x, hit.normal.y, hit.normal.z);
    return hit.point.y;
  }

  private start(v: Car, R: Recoil, o: Heft) {
    const c = v.chassis, b = v.body;
    if (!c || !b?.isValid() || c.water || v.depth) return;
    const old = this.live.get(v);
    if (old && old.c === c && old.t < Math.max(1, old.until) && o.j < old.j * 1.25) return;
    if (old) this.drop(v);
    if (this.live.size >= 6) for (const [car, H] of this.live) if (!H.c.body.isValid() || car.chassis !== H.c) this.drop(car);
    if (this.live.size >= 8) return;
    fwd.set(0, 0, -1).applyQuaternion(v.curQ); up.set(0, 1, 0).applyQuaternion(v.curQ);
    if (up.y < 0.95) return;
    const s = v.spec, A = s.axles, arm = (A[A.length - 1] - A[0]) / 2, heavy = s.mass > HEAVY, reach = o.k * (heavy ? 1 : Math.min(1, 1.7 / Math.max(1, arm)));
    const l = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / l, fz = fwd.z / l;
    const lz = o.nx * fx + o.nz * fz, lx = o.nx * fz - o.nz * fx;
    const gap = v.cur.y - this.floor(v.cur.x, v.cur.y, v.cur.z), moves = o.moves && Math.abs(gap) < 0.3;
    const now = b.linvel(), pace = Math.hypot(now.x, now.z), mine = v.driver === 'player';
    const H: Heave = {
      v, c, R, j: o.j, tip: moves && o.j > 16 ? R.tip * reach : 0, dip: R.dip * Math.min(1.1, o.k) * (heavy ? 1 : Math.min(1, 1.9 / Math.max(1, arm))), hop: R.hop * reach, cant: R.cant * reach * o.side,
      lx, lz, back: o.moves && o.rebounds ? Math.max(now.x * o.nx + now.z * o.nz, R.back * o.k) : 0, bx: o.nx, bz: o.nz,
      drag: o.drag, until: o.drag ? Math.min(2.5, pace / o.drag + (mine ? 0.8 : 0.3)) : 0,
      rest: up.clone(), gap, arm, track: s.w / 2 - 0.15, t: 0, down: false, mine, feel: feelFor(v), x: v.cur.x, z: v.cur.z, p: 0, r: 0, h: 0,
    };
    if (H.feel) { H.back = Math.min(MOST_REBOUND, H.back * H.feel.rebound); H.until = Math.min(H.until, H.feel.hold); }
    const keep = 1 - 0.6 * clamp(H.dip / 0.06, 0, 1);
    v.pitchV *= keep; v.heaveV *= keep;
    this.live.set(v, H);
  }

  kicked = 0; private kickedAt = -9;
  private tell(weight: number, nx: number, nz: number) {
    const { camera, time, services } = this.ctx;
    if (time - this.kickedAt < 0.8 && weight < this.kicked * 1.5) return;
    this.kicked = weight; this.kickedAt = time;
    const d = camera.getWorldDirection(view), l = Math.hypot(d.x, d.z) || 1, fx = d.x / l, fz = d.z / l;
    services.player.cameraAccent?.(kickShape(weight, -(nx * fx + nz * fz), nx * fz - nz * fx));
  }

  wall(v: Car, other: RAPIER.Collider, dv: number, pvx: number, pvz: number) {
    if (v.driver !== 'player' || !(fits(v) || bulky(v)) || !v.chassis || !other.isValid()) return;
    const heavy = v.spec.mass > HEAVY, R = heavy ? heavyRecoil(dv, v.spec.mass, armOf(v)) : recoilFor(dv), busy = this.ctx.services.activities?.active;
    if (!R || isRace(busy?.kind)) return;
    const I = wallHit(this.p, v, other, dv, pvx, pvz), s = slabOf(v);
    if (I.glancing || I.kind === 'ground' || I.stuff === 'hedge' || other.parent()?.isDynamic()) return;
    const l = v.body!.linvel(), pre = Math.hypot(v.chassis.preVel.x, v.chassis.preVel.z) || 1;
    const going = Math.abs(l.x * -I.nz + l.z * I.nx) / pre, square = clamp(1.3 - going * 2, 0, 1);
    const F = feelFor(v), k = (I.stuff === 'fence' ? 0.5 : I.stuff === 'hollow' ? 0.75 : 1) * (0.5 + 0.5 * square) * (F ? F.motion : 1);
    if (k <= 0.05) return;
    this.tell(kickFor(dv) * k * (heavy ? 0.8 : 1), I.nx, I.nz);
    this.start(v, R, { j: dv, nx: I.nx, nz: I.nz, side: lean(v, off(s, { ...s, x: s.x - I.nx, z: s.z - I.nz })), k, moves: !busy, rebounds: square > 0.5 && I.stuff !== 'fence', drag: 0 });
  }

  pair(B: Blow) {
    if (this.tangles.meet(B, this)) return;
    const first = B.v.driver === 'player', me = first ? B.v : B.o, them = first ? B.o : B.v;
    const busy = this.ctx.services.activities?.active;
    if (me.driver === 'player' && bulky(me)) {
      if (!loose(them) || isRace(busy?.kind)) return;
      const s = first ? 1 : -1, j = first ? B.dva : B.dvb, R = heavyRecoil(j, me.spec.mass, armOf(me)), k = feelFor(me)?.motion ?? 1;
      if (!R || k <= 0.05) return;
      const nx = B.at.nx * s, nz = B.at.nz * s;
      this.tell(kickFor(j) * k * 0.8, nx, nz);
      this.start(me, R, { j, nx, nz, side: lean(me, first ? off(B.a, B.b) : off(B.b, B.a)), k: 0.9 * k, moves: !busy, rebounds: false, drag: 0 });
      return;
    }
    if (me.driver !== 'player' || !fits(me) || !loose(them) || isRace(busy?.kind)) return;
    const closing = B.e.closing, mine = first ? B.dva : B.dvb, theirs = first ? B.dvb : B.dva, s = first ? 1 : -1;
    const heavy = heaviness(closing, Math.max(mine, theirs));
    if (Math.max(mine, theirs) < 5) return;
    const j = Math.min(closing, mine + (closing - mine) * 0.6), R = recoilFor(j);
    if (!R) return;
    const M = first ? B.a : B.b, O = first ? B.b : B.a, nx = B.at.nx * s, nz = B.at.nz * s, k = feelFor(me)?.motion ?? 1;
    if (k > 0.05) this.tell(kickFor(j) * k, nx, nz);
    const square = Math.abs(M.fx * nx + M.fz * nz) > 0.8 && Math.abs(O.fx * nx + O.fz * nz) > 0.8;
    const held = !busy && heavy > 0 && them.chassis && them.body ? them.body.linvel() : null;
    const drag = held ? wreckDrag(Math.hypot(held.x, held.z), heavy) : 0;
    const into = -(M.vx * nx + M.vz * nz) > 12 && Math.abs(M.fx * nx + M.fz * nz) > 0.8;
    const share = into && drag ? clamp(2 - 1.6 * Math.abs(off(M, O)), 0.35, 1) : 0;
    if (k > 0.05) this.start(me, R, { j, nx, nz, side: lean(me, off(M, O)), k: 0.9 * k, moves: !busy, rebounds: false, drag: drag * share * k });
    if (!fits(them)) return;
    const jo = Math.min(closing, theirs + (closing - theirs) * 0.6), Q = recoilFor(jo);
    if (!Q) return;
    const aside = off(O, M), side = lean(them, aside);
    this.start(them, Q, { j: jo, nx: -nx, nz: -nz, side, k: 0.9, moves: !busy, rebounds: false, drag });
    if (drag && square && them.body) {
      const w = them.body.angvel(), want = 0.6 * Math.min(1.7, heavy);
      if (Math.abs(w.y) < want) {
        const way = Math.abs(w.y) > 0.08 ? Math.sign(w.y) : side * Math.sign(-(O.fx * nx + O.fz * nz));
        them.body.setAngvel({ x: w.x, y: way * want, z: w.z }, true);
      }
    }
  }

  snag(me: Car, them: Car, drag: number) {
    const H = this.live.get(me), O = this.live.get(them);
    if (!H || H.t > 0) return;
    const d = O && O.t === 0 ? Math.min(drag, O.drag) * (H.feel ? H.feel.motion : 1) : 0;
    if (d <= Math.max(1, H.drag)) return;
    const l = H.c.body.linvel();
    H.drag = d; H.until = Math.min(2.5, Math.hypot(l.x, l.z) / d + 0.8, H.feel ? H.feel.hold : 2.5);
  }

  drop(v: Car) {
    if (this.tangles.any) this.tangles.drop(v);
    const H = this.live.get(v);
    if (!H) return;
    this.unpose(H);
    this.live.delete(v);
  }

  plant(v: Car) { const H = this.live.get(v); if (H) H.back = H.tip = 0; }

  release(v: Car) { const H = this.live.get(v); if (H) H.until = Math.min(H.until, H.t); }

  step(v: Car, c: Chassis, px: number, pz: number, dt: number) {
    const H = this.live.get(v);
    if (!H || H.c !== c) return;
    if (Math.abs(v.cur.x - H.x) + Math.abs(v.cur.z - H.z) > 3) { this.drop(v); return; }
    H.x = v.cur.x; H.z = v.cur.z;
    const b = c.body, post = c.preVel;
    H.t += dt;
    const s = H.tip > 0 ? arc(H.t, H.R.rise, H.R.fall) : -1;
    let moved = false;
    const drives = !!H.feel && v.driver === 'player' && H.t > H.feel.push && v.ctl.throttle > 0.2;
    if (drives) { H.back = 0; H.until = 0; }
    if (H.back > 0) {
      const got = post.x * H.bx + post.z * H.bz;
      if (H.t > dt * 1.5) H.back = Math.max(0, Math.min(px * H.bx + pz * H.bz, H.back) - H.R.slow * dt);
      post.x += H.bx * (H.back - got); post.z += H.bz * (H.back - got);
      moved = true;
    } else if (H.drag > 0 && H.t < H.until && (s >= 0 || c.state.airTime < 0.4)) {
      if (H.mine && v.driver === 'player' && H.t > 0.5 && (v.ctl.throttle < -0.2 || (px * px + pz * pz < 0.25 && v.ctl.throttle < 0.2))) H.until = 0;
      const sp = Math.hypot(px, pz), now = Math.hypot(post.x, post.z), next = Math.min(H.mine && v.ctl.throttle <= 0 ? now : Infinity, Math.max(0, sp - H.drag * dt));
      const ux = H.mine && now > 0.1 ? post.x / now : px / (sp || 1), uz = H.mine && now > 0.1 ? post.z / now : pz / (sp || 1);
      post.x = ux * next; post.z = uz * next;
      c.slip = Math.max(c.slip, Math.min(7, sp * 0.6));
      moved = true;
    }
    if (s >= 0) {
      up.set(0, 1, 0).applyQuaternion(v.curQ); fwd.set(0, 0, -1).applyQuaternion(v.curQ);
      const floor = this.floor(v.cur.x, v.cur.y, v.cur.z), above = v.cur.y - H.gap - floor;
      if (up.y < 0.9 || !(above < 1.1 && above > -0.45)) H.tip = 0;
      else {
        if (px * px + pz * pz > 36 && grade.y > 0.97) H.rest.lerp(grade, Math.min(1, dt * 3)).normalize();
        const l = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / l, fz = fwd.z / l, a = H.tip * s, slope = Math.tan(a);
        const z = H.lz, sx = clamp(H.lx * 0.5 + (H.cant / H.tip) * Math.abs(z), -0.6, 0.6);
        aim.copy(H.rest); aim.x += (-fz * sx - fx * z) * slope; aim.z += (fx * sx - fz * z) * slope;
        turn.crossVectors(up, aim.normalize()).multiplyScalar(0.6 / dt);
        if (turn.length() > 4) turn.setLength(4);
        spin.x = turn.x; spin.y = b.angvel().y; spin.z = turn.z;
        b.setAngvel(spin, false); c.touch?.preSpin.set(spin.x, spin.y, spin.z);
        const want = (H.arm * Math.abs(z) * 0.9 + H.track * Math.abs(sx)) * Math.sin(a) + H.hop * s;
        post.y = clamp(((want - above) * 0.6) / dt, -5, 5) + G * dt;
        if (H.t + dt >= H.R.rise + H.R.fall + 0.28) post.y = 0;
        moved = true;
        if (!H.down && H.t >= H.R.rise + H.R.fall) {
          H.down = true;
          if (H.tip > 0.06) c.knock(clamp(H.tip * 4.5, 0.3, 1), H.lz * 0.05, 0);
        }
      }
    }
    if (H.tip > 0 && H.t < H.R.rise + H.R.fall + 0.8) c.landed = 0;
    if (moved) b.setLinvel(post, false);
  }

  private unpose(H: Heave) {
    const v = H.v;
    v.pitch -= H.p; v.roll -= H.r; v.heave -= H.h;
    H.p = H.r = H.h = 0;
  }

  bare() { for (const H of this.live.values()) this.unpose(H); }

  pose() {
    for (const H of this.live.values()) {
      const R = H.R, v = H.v;
      if (!v.alive || v.chassis !== H.c || H.t > Math.max(H.until, R.rise + R.fall + ROCK + 0.1)) this.drop(v);
      else this.tilt(H);
    }
  }

  private tilt(H: Heave) {
    const v = H.v, R = H.R;
    const s = rock(Math.max(H.t - (1 - this.p.alpha) * STEP, STEP), R.rise, R.fall), a = H.dip * s;
    const w = clamp(1.5 * s, 0, 0.85) * clamp(H.dip / 0.06, 0.3, 1);
    H.p = H.lz * a - v.pitch * w;
    H.r = clamp((-H.lx * 0.6 - H.cant / Math.max(0.02, H.dip) * Math.abs(H.lz)) * a, -0.07, 0.07) - v.roll * w;
    const rise = Math.abs(H.lz * a) * H.arm + Math.abs(H.r) * H.track * 0.5;
    H.h = (a > 0 ? Math.max(rise * 0.6, rise - 0.045) : -Math.min(0.04, rise * 0.8)) - v.heave * w;
    v.pitch += H.p; v.roll += H.r; v.heave += H.h;
  }
}

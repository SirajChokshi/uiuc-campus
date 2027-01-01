import type { XZ } from '../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import { clamp, dist, Path, type Obstacles } from './nav.ts';
import { fend, grazes } from './npolice/contact.ts';
import { foresee } from './npolice/foresight.ts';
import { Hull } from './npolice/walls.ts';
import { Turnabout } from './people-cruiser/turnabout.ts';

export interface Body {
  x: number; z: number; vx: number; vz: number;
  hw: number; hl: number; yaw: number;
  stop?: boolean;
  peer?: boolean;
  gap?: number;
}

export interface DriveGoal {
  speed: number;
  stopShort: number;
  urgent: boolean;
  lane?: number;
  pace?: number;
  left?: number;
  right?: number;
  accel?: number;
  grip?: number;
  squeeze?: number;
  turnabout?: boolean;
}

const WHEELBASE = 3, LOCK = Math.tan(0.58);

interface Lane { gap: number; lat: number; ext: number; v: number; b: Body; queue: boolean }

export class Driver {
  x: number; z: number; yaw: number; speed = 0;
  path: Path | null = null;
  s = 0;
  offroad = false;
  onRoad = false;
  stuck = 0;
  arrived = false;
  steer = 0;
  nimble = 1;
  bite = 15;
  private dodge = 0;
  private dodgeTo = 0;
  private dodgeHold = 0;
  private reverse = 0;
  private reverseSteer = 0;
  private slow = 0;
  private tries = 0;
  private tryX = 0;
  private tryZ = 0;
  private queued = 0;
  private shoveX = 0;
  private shoveZ = 0;
  private obs: Obstacles;
  private hull: Hull;
  private room = (x: number, z: number) => !this.hull.blocks(this, x, z);
  private turn = new Turnabout();
  private solid = (x: number, z: number) => this.hull.blocks(this, x, z) || (!this.obs.free(x, z, this.hw * 0.8, true) && this.obs.free(this.x, this.z, this.hw * 0.8, true));
  hw: number; hl: number;
  probe?: (dx: number, dz: number, len: number) => boolean;

  constructor(obs: Obstacles, x: number, z: number, yaw: number, hw = 1, hl = 2.4) {
    this.obs = obs; this.hull = new Hull(obs); this.x = x; this.z = z; this.yaw = yaw; this.hw = hw; this.hl = hl;
  }

  setPath(pts: XZ[], offroad = false) {
    const old = this.path && this.offsetPoint(this.dodgeTo), keep = this.dodgeHold;
    this.path = pts.length > 1 ? new Path(pts) : null;
    this.s = this.path ? this.path.project(this.x, this.z, 0, 30).s : 0;
    this.offroad = offroad;
    this.arrived = false;
    if (!this.path) return;
    this.dodge = this.dodgeTo = clamp(this.lateral(), -9, 9);
    this.dodgeHold = 0;
    if (old && keep > 0) {
      const q = this.path.at(this.path.project(old[0], old[1], this.s, 30).s), l = -(old[0] - q.x) * q.dz + (old[1] - q.z) * q.dx;
      if (Math.abs(l) < 9) { this.dodgeTo = l; this.dodgeHold = keep; }
    }
  }

  recover() { this.stuck = 0; this.tries = 0; this.slow = 0; this.queued = 0; }

  private get jammed() { return this.queued > 1.5; }

  get remaining() { return this.path ? this.path.len - this.s : 0; }

  shove(vx: number, vz: number) { this.shoveX = vx; this.shoveZ = vz; this.speed *= 0.5; }
  get shoved() { return Math.abs(this.shoveX) + Math.abs(this.shoveZ) > 0.3; }

  steerAt(dt: number, x: number, z: number, want: number, accel: number, decel = 9, limit = 1) {
    this.reverse = 0; this.arrived = false; this.stuck = 0; this.slow = 0; this.turn.stop();
    const err = wrapAngle(yawFromDir(x - this.x, z - this.z) - this.yaw), L = Math.max(3, dist(this.x, this.z, x, z));
    const desired = clamp((2 * Math.sin(err) * WHEELBASE) / L / LOCK, -limit, limit);
    this.steer = approach(this.steer, desired, dt * 3 * this.nimble);
    this.speed = approach(this.speed, Math.max(0, want), (want > this.speed ? accel : decel) * dt);
    this.dodgeHold = 0;
    this.move(dt);
  }

  resume() {
    this.recover();
    const pr = this.path?.project(this.x, this.z, 0, this.path.len);
    if (!this.path || !pr || pr.d > 10 || this.path.len - pr.s < 5) { this.setPath([]); return; }
    this.s = pr.s;
    this.dodge = this.dodgeTo = this.lateral(); this.dodgeHold = 0.5;
  }

  halt(dt: number, decel = 10) {
    this.turn.stop();
    this.speed = approach(this.speed, 0, decel * dt);
    this.move(dt);
  }

  update(dt: number, goal: DriveGoal, bodies: Body[]) {
    const path = this.path;
    if (!path || dt <= 0) { this.halt(dt); return; }
    const pr = path.project(this.x, this.z, this.s, 40 + Math.abs(this.speed));
    this.s = pr.s > this.s || this.s - pr.s > 0.5 ? pr.s : this.s;
    const left = path.len - this.s - goal.stopShort;

    if (this.turn.on && (this.reverse > 0 || this.shoved)) this.turn.stop(1);
    if (this.reverse <= 0 && !this.shoved && (goal.turnabout || this.turn.on)) {
      const bx = this.x, bz = this.z, byaw = this.yaw, was = this.turn.on;
      if (this.turn.step(this, dt, goal, left, bodies, this.solid)) {
        this.arrived = false; this.slow = 0;
        this.move(dt);
        if (fend(this, bx, bz, byaw, bodies, dt, this.room)) this.stuck += dt;
        return;
      }
      if (was) { this.dodge = this.dodgeTo = clamp(this.lateral(), -9, 9); this.dodgeHold = 0.6; }
    }
    if (this.reverse > 0) {
      this.reverse -= dt;
      this.dodge = approach(this.dodge, this.dodgeTo, dt * 8);
      this.steer = approach(this.steer, this.reverseSteer, dt * 5);
      this.speed = approach(this.speed, this.reverse < 0.3 ? 0 : -4.5, 10 * dt);
      if (this.blockedBehind(bodies)) { this.reverse = 0; this.speed = 0; }
      const bx = this.x, bz = this.z, byaw = this.yaw;
      this.move(dt);
      if (fend(this, bx, bz, byaw, bodies, dt, this.room)) this.reverse = 0;
      if (this.tries > 0) this.stuck += dt;
      return;
    }
    let pace = goal.pace ?? 0;
    if (pace >= 3 && this.s > path.len - 0.5) { const e = path.at(path.len); if ((this.x - e.x) * e.dx + (this.z - e.z) * e.dz > 6 + pace * 0.4) pace = 0; }
    if (left < 1.2 && pace < 3) { this.arrived = true; this.stuck = 0; this.slow = 0; this.steer = approach(this.steer, 0, dt * 2); this.halt(dt); return; }
    this.arrived = false;

    const here = this.lateral(path), shifting = Math.abs(this.dodgeTo - here) > 1.2;
    const look = shifting && this.speed < 10 ? 5 : clamp(4.5 + Math.abs(this.speed) * 0.6, 4.5, 18);
    const tgt = path.at(this.s + look);
    let want = goal.speed;
    const brake = goal.urgent ? 7 : 4.5;
    want = Math.min(want, left < 0 && pace >= 3 ? Math.max(0, pace + left * 0.8) : Math.sqrt(pace * pace + 2 * brake * Math.max(0, left - 0.5)) + (pace >= 3 ? 0 : 1.5));

    const grip = goal.grip ?? (goal.urgent ? 10 : 4.5);
    for (let d = 4; d <= 20 + this.speed * this.speed / (2 * brake) + 10; d += 6) {
      if (this.s + d > path.len) break;
      const a = path.at(this.s + d - 8), b = path.at(this.s + d + 8);
      const ang = Math.acos(clamp(a.dx * b.dx + a.dz * b.dz, -1, 1));
      if (ang < 0.12) continue;
      const v = Math.max(5, Math.sqrt((grip * 16) / ang));
      want = Math.min(want, Math.sqrt(v * v + 2 * brake * Math.max(0, d - 6)));
    }

    const [fx, fz] = yawForward(this.yaw), rx = -fz, rz = fx;
    const range = Math.min(60, 20 + Math.max(0, this.speed) * 2.2);
    const minL = goal.left ?? -6.5, maxL = goal.right ?? 6.5;
    let limit = Infinity, hard = false;
    const cap = (gap: number, v: number, isHard: boolean) => {
      const f = gap > 0.05 ? v + Math.sqrt(2 * 6.5 * gap) : Math.max(0, v + gap * 2);
      if (f < limit) { limit = f; hard = isHard; }
    };
    const lanes: Lane[] = [], sweep: { b: Body; k: number }[] = [];
    let facing = false;
    for (const b of bodies) {
      const ox = b.x - this.x, oz = b.z - this.z, along = ox * fx + oz * fz, side = ox * rx + oz * rz;
      if (along < -b.hl - 12 || along > range + b.hl + (b.stop || b.vx * fx + b.vz * fz < -2 ? 40 : 0)) continue;
      if (Math.abs(side) > 14 + b.hl) continue;
      const q = path.project(b.x, b.z, this.s - 8, range + 50), c0 = path.at(q.s);
      const [bx, bz] = yawForward(b.yaw);
      const c = Math.abs(bx * c0.dx + bz * c0.dz), sn = Math.sqrt(Math.max(0, 1 - c * c));
      const ext = b.hw * c + b.hl * sn + this.hw + (goal.urgent ? 0.3 : 0.5), len = b.hl * c + b.hw * sn;
      const lat = -(b.x - c0.x) * c0.dz + (b.z - c0.z) * c0.dx, ahead = q.s - this.s;
      const v = b.vx * c0.dx + b.vz * c0.dz, gap = ahead - len - this.hl;
      const oncoming = !!b.stop && goal.urgent && v < -4;
      if (oncoming && ahead > 0 && Math.abs(lat - here) < 8) facing = true;
      const queue = !!b.peer && !this.jammed && c > 0.7 && (bx * c0.dx + bz * c0.dz) > 0;
      if (ahead > -len - 4 && gap < range + (v < -2 ? 40 : 0) && q.d < 15) lanes.push({ gap, lat, ext, v, queue, b: oncoming ? { ...b, stop: false } : b });
      if (along <= 0 || oncoming) { if (oncoming && along > 0) sweep.push({ b, k: 6 }); continue; }
      const reach = b.stop ? range : Math.min(range, 5 + Math.max(0, this.speed) * 0.8);
      if (Math.abs(side) > this.hw + b.hl + 1 + reach * 0.7) continue;
      if (along - b.hl - this.hl > reach) continue;
      if (!b.stop && goal.urgent) { sweep.push({ b, k: reach }); continue; }
      for (let k = 0.5; k <= reach; k += k < 6 ? 1 : 3) {
        if (!overlap(this.x + fx * k, this.z + fz * k, fx, fz, this.hw + 0.1, this.hl, b)) continue;
        cap(k - (b.gap ?? 2), Math.max(0, b.vx * fx + b.vz * fz), !!b.stop);
        break;
      }
    }

    const room = (lat: number, back = this.hl) => {
      let best: Lane | null = null;
      for (const l of lanes) if (l.gap > -back && Math.abs(l.lat - lat) < l.ext && (!best || l.gap < best.gap)) best = l;
      return best;
    };
    const base = goal.lane ?? 0, slowV = Math.max(want * 0.8, goal.speed * 0.5);
    if (this.dodgeHold <= 0) this.dodgeTo = clamp(base, Math.min(minL, base), Math.max(maxL, base));
    const inLane = room(this.dodgeTo);
    const blocks = (l: Lane | null): l is Lane => !!l && !l.b.stop && !l.queue && l.v < slowV;
    const obstructed = blocks(inLane);
    if (goal.urgent && obstructed) {
      const reachAhead = Math.max(inLane.gap + this.hl * 2, 8), m = path.at(this.s + reachAhead);
      const opts = [base, this.dodgeTo, minL, maxL, 0];
      for (const l of lanes) if (l.gap < inLane.gap + 20 && blocks(l)) for (const k of [-1, 1]) opts.push(l.lat + k * (l.ext + 0.15), l.lat + k * (l.ext + 0.6));
      for (let o = minL + 1; o < maxL; o += 1) opts.push(o);
      let bestLat = this.dodgeTo, bestScore = -Infinity, bestFree = 0;
      const search = (spill: number) => {
        for (const off of opts) {
          const out = Math.max(0, minL - off, off - maxL);
          if (out > spill + 0.01) continue;
          let l: Lane | null = null;
          for (const o of lanes) if (o.gap > -(this.hl * 2 + 3) && Math.abs(o.lat - off) < o.ext && blocks(o) && (!l || o.gap < l.gap)) l = o;
          const free = l ? Math.min(range, Math.max(0, ((l.gap - (l.v < -2 ? 8 : 0)) / Math.max(3, Math.max(this.speed, 8) - l.v)) * 10)) : range;
          const score = free - Math.abs(off - base) * 1.2 - Math.abs(off - here) * 1.5 - (off === this.dodgeTo ? 0 : 4) - out * 5 + (off > here ? 0.3 : 0);
          if (score <= bestScore) continue;
          if (Math.abs(off - here) > 1 && lanes.some((o) => o !== inLane && o.gap < 2 && o.gap > -this.hl * 2 - 4 && Math.abs(o.lat - here) > o.ext * 0.6 && (o.lat - here) * (off - here) > 0 && Math.abs(o.lat - here) < Math.abs(off - here) + o.ext)) continue;
          if ((out > 0.7 || this.offroad) && off !== base && off !== this.dodgeTo) {
            const cx = m.x - m.dz * off, cz = m.z + m.dx * off, cl = dist(this.x, this.z, cx, cz) || 1;
            if (!this.obs.clear(this.x, this.z, cx, cz, this.hw, true) || this.hull.blocks(this, cx, cz) || this.probe?.((cx - this.x) / cl, (cz - this.z) / cl, cl)) continue;
          }
          bestScore = score; bestLat = off; bestFree = free;
        }
      };
      const squeeze = goal.squeeze ?? 2.5;
      search(0.5);
      if (bestFree < Math.min(range, 15) && squeeze > 0 && (this.tries > 0 || inLane.gap < 25)) {
        opts.length = 0;
        opts.push(minL - squeeze, maxL + squeeze, minL - squeeze / 2, maxL + squeeze / 2, inLane.lat - inLane.ext - 0.2, inLane.lat + inLane.ext + 0.2);
        search(squeeze);
      }
      this.dodgeTo = bestLat; this.dodgeHold = 1.5;
    } else if (this.dodgeTo !== base || this.dodgeHold > 0) {
      const l = room(base, this.hl * 2 + 6);
      this.dodgeHold = !l || l.b.stop || l.v > slowV || l.gap > 30 ? this.dodgeHold - dt : Math.max(this.dodgeHold, 0.5);
      if (this.dodgeTo < minL - 1 || this.dodgeTo > maxL + 1) this.dodgeHold -= dt;
    }

    const curv = facing ? 0 : (this.steer * LOCK) / WHEELBASE, bend = this.speed < 12 ? curv : 0;
    for (const { b, k: far } of sweep) {
      for (let k = 0.5; k <= far; k += k < 6 ? 0.75 : 3) {
        const [ax, az] = yawForward(this.yaw + bend * k), [mx, mz] = yawForward(this.yaw + (bend * k) / 2);
        if (!overlap(this.x + mx * k, this.z + mz * k, ax, az, this.hw + 0.05, this.hl, b)) continue;
        if (k < 3 && grazes(this, this.x + mx * k, this.z + mz * k, this.yaw + bend * k, b)) continue;
        cap(k - 0.4, Math.max(0, b.vx * fx + b.vz * fz), false);
        break;
      }
    }
    const now = room(this.dodgeTo);
    if (now && (now.gap > -1 || (!goal.urgent && Math.abs(here - now.lat) < now.ext))) {
      cap(now.v < -2 && !now.b.stop ? (now.gap - 6) * 0.6 : now.gap - (now.b.stop || !goal.urgent || now.queue ? now.b.gap ?? 2 : Math.abs(now.v) > 2 ? 4 : 6), Math.max(0, now.v), !!now.b.stop || now.queue);
    }
    const fore = goal.urgent ? foresee(this, here, this.dodgeTo, minL, maxL, bodies) : null;
    if (fore) {
      if (fore.to !== null) { this.dodgeTo = fore.to; this.dodgeHold = Math.max(this.dodgeHold, 1); }
      cap(0, fore.cap, false);
    }
    if (facing) want = Math.min(want, 8);
    want = Math.min(want, limit);

    const rate = this.speed > 12 ? Math.max(3, this.speed * 0.35) : 7;
    this.dodge = approach(this.dodge, this.dodgeTo, dt * rate);

    const tx = tgt.x - tgt.dz * this.dodge, tz = tgt.z + tgt.dx * this.dodge;
    let err = wrapAngle(yawFromDir(tx - this.x, tz - this.z) - this.yaw);

    if (Math.abs(err) > 2.2 && this.speed < 5 && left > 6 && !this.blockedBehind(bodies)) {
      const need = 9, [sx, sz] = yawForward(this.yaw + Math.sign(err) * 1.2);
      if (!this.obs.clear(this.x, this.z, this.x + sx * need, this.z + sz * need, this.hw, true) || this.hull.blocks(this, this.x + sx * need, this.z + sz * need) || bodies.some((b) => dist(b.x, b.z, this.x + sx * 6, this.z + sz * 6) < 4)) {
        this.reverse = 1.5; this.reverseSteer = -Math.sign(err); return;
      }
    }
    if (Math.abs(err) > 0.5) want = Math.min(want, Math.max(5, 18 - Math.abs(err) * 9));

    const wild = (this.offroad && !this.onRoad) || Math.abs(here - this.dodge) > 6;
    const skirt = this.hull.avoid(this, err, dt, wild || Math.abs(here - this.dodge) > 3);
    if (skirt) { err = skirt.err; if (skirt.cap < limit) { limit = skirt.cap; hard = false; } want = Math.min(want, skirt.cap); }
    else if (wild) {
      const probe = this.hl + 3 + Math.max(0, this.speed) * 0.5;
      const freeAt = (a: number) => { const [dx, dz] = yawForward(this.yaw + a); return this.obs.clear(this.x, this.z, this.x + dx * probe, this.z + dz * probe, this.hw * 0.8) && !this.probe?.(dx, dz, probe); };
      if (!freeAt(clamp(err, -0.5, 0.5) * 0.6)) {
        const pref = err >= 0 ? 1 : -1;
        const alt = [0.5, -0.5, 1, -1].map((a) => a * pref).find(freeAt);
        if (alt !== undefined) err = alt;
        else want = 0;
      }
    }

    const L = Math.max(3, dist(this.x, this.z, tx, tz));
    const desired = Math.abs(err) > 1.2 ? Math.sign(err) : clamp((2 * Math.sin(err) * WHEELBASE) / L / LOCK, -1, 1);
    this.steer = approach(this.steer, desired, dt * (this.speed > 10 ? 1.8 : 4));
    const acc = goal.accel ?? (goal.urgent ? 7 : 3.5);
    const dv = want - this.speed;
    this.speed = approach(this.speed, want, (dv > 0 ? acc * clamp(dv / 3, 0.35, 1) : limit < this.speed - 2 ? 14 : goal.urgent ? 9 : 6) * dt);

    const px = this.x, pz = this.z, pyaw = this.yaw;
    this.move(dt);
    if (wild && this.hitsWall(px, pz)) { this.x = px; this.z = pz; this.speed = 0; }
    if (fend(this, px, pz, pyaw, bodies, dt, this.room) && limit > 1) { limit = 0; hard = false; want = 0; }

    if (pace >= 3 && left < 2 && limit > 2) { this.slow = 0; return; }
    const waiting = limit < 1.6 && want < 1;
    const boxed = waiting && !hard && goal.urgent;
    if (this.tries && dist(this.x, this.z, this.tryX, this.tryZ) > 14) { this.tries = 0; this.stuck = 0; }
    if (goal.urgent && Math.abs(this.speed) >= 1 && Math.abs(this.speed) < 2.5 && limit < 3 && !hard) this.stuck += dt;
    if (Math.abs(this.speed) < 1) { this.slow += dt; this.stuck += boxed || !waiting ? dt : hard ? 0 : dt * 0.3; }
    else { this.slow = 0; if (!this.tries) this.stuck = Math.max(0, this.stuck - dt * 0.5); }
    if (waiting && hard && now?.queue) { this.queued += dt; this.stuck += dt * 0.5; } else if (this.speed > 3) this.queued = 0;
    if (this.slow > (boxed ? 0.5 + this.tries : waiting ? 8 : 1.2) && !(waiting && hard) && (this.tries < 2 || this.slow > 8)) {
      this.slow = 0;
      if (!this.tries) { this.tryX = this.x; this.tryZ = this.z; }
      this.tries++;
      const shift = this.dodgeTo - here;
      this.reverse = boxed ? 2 : 1.3;
      this.dodgeHold = 4;
      this.reverseSteer = Math.abs(shift) > 1 ? Math.sign(shift) * 0.4 : Math.abs(err) > 0.1 ? -Math.sign(err) : 1;
    }
  }

  private offsetPoint(l: number): XZ | null {
    if (!this.path) return null;
    const q = this.path.at(this.s + 10);
    return [q.x - q.dz * l, q.z + q.dx * l];
  }

  lateral(path = this.path!) { const q = path.at(this.s); return -(this.x - q.x) * q.dz + (this.z - q.z) * q.dx; }

  private hitsWall(px: number, pz: number) {
    const [fx, fz] = yawForward(this.yaw), k = this.speed >= 0 ? this.hl : -this.hl;
    return this.obs.crosses(px, pz, this.x + fx * k, this.z + fz * k, false) && !this.obs.crosses(px, pz, px + fx * k, pz + fz * k, false);
  }

  private blockedBehind(bodies: Body[]) {
    const [fx, fz] = yawForward(this.yaw);
    if (this.obs.crosses(this.x, this.z, this.x - fx * (this.hl + 1.5), this.z - fz * (this.hl + 1.5), false) || this.hull.blocks(this, this.x - fx * (this.hl + 1.5), this.z - fz * (this.hl + 1.5))) return true;
    return bodies.some((b) => overlap(this.x - fx * 1.2, this.z - fz * 1.2, fx, fz, this.hw, this.hl, b));
  }

  private move(dt: number) {
    if (this.shoved) {
      const nx = this.x + this.shoveX * dt, nz = this.z + this.shoveZ * dt, f = Math.exp(-dt * 5);
      if (this.obs.free(nx, nz, 1.5)) { this.x = nx; this.z = nz; }
      this.shoveX *= f; this.shoveZ *= f;
    }
    const v = this.speed;
    if (Math.abs(v) < 1e-3) return;
    const maxRate = this.bite / Math.max(4, Math.abs(v)), px = this.x, pz = this.z, pyaw = this.yaw;
    this.yaw = wrapAngle(this.yaw + clamp(v * this.steer * (this.turn.curl || LOCK / WHEELBASE), -maxRate, maxRate) * dt);
    const [fx, fz] = yawForward(this.yaw);
    this.x += fx * v * dt; this.z += fz * v * dt;
    this.hull.settle(this, px, pz, pyaw, dt);
  }
}

export const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export function overlap(x: number, z: number, fx: number, fz: number, hw: number, hl: number, b: Body) {
  const dx = b.x - x, dz = b.z - z;
  if (dx * dx + dz * dz > (hl + b.hl + hw + b.hw) ** 2) return false;
  const [gx, gz] = yawForward(b.yaw);
  for (const [ax, az] of [[fx, fz], [-fz, fx], [gx, gz], [-gz, gx]]) {
    const ra = hl * Math.abs(ax * fx + az * fz) + hw * Math.abs(az * fx - ax * fz);
    const rb = b.hl * Math.abs(ax * gx + az * gz) + b.hw * Math.abs(az * gx - ax * gz);
    if (Math.abs(dx * ax + dz * az) > ra + rb) return false;
  }
  return true;
}

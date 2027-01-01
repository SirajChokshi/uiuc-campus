
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { GROUP, groups, RAPIER } from '../core/physics.ts';
import { Follow, railed } from '../modules/propphys/move-green/resting.ts';
import type { Vehicle } from '../modules/vehicles/api.ts';
import type { Carried, Host } from './things-loose.ts';

export interface Item { key: string; kind: string; x: number; y: number; z: number; yaw: number; w: number; h: number; d: number }
interface Rect { x: number; z: number; ux: number; uz: number; hw: number; hd: number }
const rect = (x: number, z: number, yaw: number, w: number, d: number): Rect => ({ x, z, ux: Math.cos(yaw), uz: -Math.sin(yaw), hw: w / 2, hd: d / 2 });
function overlap(a: Rect, b: Rect) {
  const dx = b.x - a.x, dz = b.z - a.z, c = Math.abs(a.ux * b.ux + a.uz * b.uz), s = Math.abs(a.ux * b.uz - a.uz * b.ux);
  return Math.abs(dx * a.ux + dz * a.uz) < a.hw + b.hw * c + b.hd * s && Math.abs(dz * a.ux - dx * a.uz) < a.hd + b.hw * s + b.hd * c
    && Math.abs(dx * b.ux + dz * b.uz) < b.hw + a.hw * c + a.hd * s && Math.abs(dz * b.ux - dx * b.uz) < b.hd + a.hw * s + a.hd * c;
}

interface Give {
  take: number; lift: number; bounce: number; drag: number;
  fall: 'tip' | 'roll' | 'slide' | 'fell';
  sound: string;
    from?: number;
}

const GIVE: Record<string, Give> = {
  cart: { take: 0.7, lift: 0.16, bounce: 0.3, drag: 9, fall: 'tip', sound: 'impact_plastic' },
  litter_bin: { take: 0.65, lift: 0.12, bounce: 0.25, drag: 10, fall: 'tip', sound: 'hit_hollow' },
  crates: { take: 0.7, lift: 0.16, bounce: 0.3, drag: 9, fall: 'roll', sound: 'impact_plastic' },
  boxes: { take: 0.75, lift: 0.22, bounce: 0.2, drag: 10, fall: 'roll', sound: 'impact_soft' },
  cone: { take: 0.8, lift: 0.25, bounce: 0.35, drag: 8, fall: 'tip', sound: 'impact_plastic' },
  trashbags: { take: 0.7, lift: 0.08, bounce: 0.05, drag: 11, fall: 'slide', sound: 'impact_soft' },
  kegs: { take: 0.6, lift: 0.06, bounce: 0.2, drag: 9, fall: 'slide', sound: 'impact_metal' },
  sign: { take: 0, lift: 0, bounce: 0, drag: 20, fall: 'fell', sound: 'hit_pole', from: 2.5 },
  pedestal: { take: 0, lift: 0, bounce: 0, drag: 20, fall: 'fell', sound: 'impact_plastic', from: 2.5 },
};

const REST = 20, NEAR = 35, FAR = 150, MOST = 16;
const REACH = 60;
const WALLS = GROUP.static, WALKERS = groups(GROUP.player, GROUP.prop);
const UP = new Vector3(0, 1, 0);
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new Vector3(x, y, z));

const a = new Vector3(), b = new Vector3(), dq = new Quaternion(), goal = new Quaternion(), m4 = new Matrix4();
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const dice = (x: number, z: number) => { const f = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return f - Math.floor(f); };

interface Piece {
  it: Item; give: Give; look: Carried;
  c: Vector3; h: Vector3; vel: Vector3; q: Quaternion; spin: Vector3;
  lift: number; floor: number;
  age: number; still: boolean; heard: number; r: number;
  held: RAPIER.Collider[];
}

interface Hull { v: Vehicle; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; top: number; vx: number; vz: number; speed: number }

export class Scatter {
  private host: Host;
  private near: Item[] = [];
  private down = new Map<string, Piece>();
  private hulls: Hull[] = [];
  private clock = 0;
  private check = 0;
  private resting: Follow<Piece>;
  knocked = 0;

  constructor(host: Host) {
    this.host = host;
    this.resting = new Follow(host.physics, (p) => (p.held.length && p.look.view ? p.h : null));
  }

  get count() { return this.down.size; }

  around(items: readonly Item[]) {
    this.near = items.filter((it) => GIVE[it.kind] && (this.down.has(it.key) || this.host.drawn(it.key)));
    for (const p of this.down.values()) this.hold(p);
  }

  step(dt: number, x: number, z: number) {
    if (!(dt > 0)) return;
    this.clock += dt;
    if (!this.near.length && !this.down.size) return;
    this.gather(x, z);
    for (const H of this.hulls) {
      if (H.speed < 0.4 || H.v.kinematic) continue;
      const reach = H.hl + 2 + H.speed * dt;
      for (const it of this.near) {
        if (Math.abs(it.x - H.x) > reach || Math.abs(it.z - H.z) > reach || Math.abs(it.y - H.y) > 1.5 || this.down.has(it.key)) continue;
        const give = GIVE[it.kind], v = it;
        if (H.speed < (give.from ?? 0)) continue;
        const lead = H.speed * dt;
        if (!overlap(rect(it.x, it.z, it.yaw, v.w * 0.9, v.d * 0.9), rect(H.x + (H.vx / H.speed) * lead, H.z + (H.vz / H.speed) * lead, H.v.yaw, H.hw * 2, H.hl * 2))) continue;
        this.knock(it, H.vx, H.vz, H.speed, this.across(H, it.x, it.z), H.v);
      }
    }
    if (!this.down.size) return;
    this.check -= dt;
    const look = this.check <= 0;
    if (look) this.check = 0.5;
    let over = this.down.size - MOST;
    for (const p of this.down.values()) {
      p.age += dt;
      for (const H of this.hulls) this.shove(p, H);
      if (!p.still) this.move(p, dt);
      this.resting.track(p);
      if (!look) continue;
      const d = Math.min(Math.hypot(p.it.x - x, p.it.z - z), Math.hypot(p.c.x - x, p.c.z - z)), crowded = over-- > 0;
      if (d > FAR) { this.back(p); continue; }
      if ((p.age < REST && !crowded) || d < (crowded ? 12 : NEAR)) continue;
      if (!this.host.seen(p.it.x, p.it.y + 0.5, p.it.z) && !this.host.seen(p.c.x, p.c.y, p.c.z)) this.back(p);
    }
    this.resting.settle();
  }

  private gather(x: number, z: number) {
    let n = 0;
    for (const v of this.host.vehicles()) {
      const body = v.body, p = v.position;
      const rail = this.down.size && Math.abs(p.x - x) <= REACH && Math.abs(p.z - z) <= REACH ? railed(v) : null;
      if (rail) {
        const H = (this.hulls[n++] ??= {} as Hull);
        H.v = v; H.x = p.x; H.y = p.y; H.z = p.z; H.fx = -Math.sin(v.yaw); H.fz = -Math.cos(v.yaw);
        H.hw = v.size.x / 2; H.hl = v.size.z / 2; H.top = v.size.y; H.vx = rail.x; H.vz = rail.z; H.speed = Math.abs(v.speed);
        continue;
      }
      if (!body || v.kinematic || Math.abs(p.x - x) > REACH || Math.abs(p.z - z) > REACH) continue;
      const two = v.kind === 'bike' || v.kind === 'scooter';
      if (two && v.driver !== 'player') continue;
      if (!body.isValid() || !body.isDynamic()) continue;
      const l = body.linvel(), speed = Math.hypot(l.x, l.z);
      if (speed < 0.4 && !this.down.size) continue;
      const H = (this.hulls[n] ??= {} as Hull);
      n++;
      H.v = v; H.x = p.x; H.y = p.y; H.z = p.z; H.fx = -Math.sin(v.yaw); H.fz = -Math.cos(v.yaw);
      H.hw = two ? 0.3 : v.size.x / 2; H.hl = v.size.z / 2; H.top = v.size.y; H.vx = l.x; H.vz = l.z; H.speed = speed;
    }
    this.hulls.length = n;
  }

  private across(H: Hull, x: number, z: number) { return (x - H.x) * -H.fz + (z - H.z) * H.fx; }

  private knock(it: Item, vx: number, vz: number, speed: number, off: number, by: Vehicle | null) {
    const look = this.host.carry(it.key, it.x, it.y, it.z, it.yaw);
    if (!look) return;
    this.knocked++;
    const v = it, give = GIVE[it.kind]!, r1 = dice(it.x, it.z), r2 = dice(it.z, it.x);
    const h = new Vector3(Math.max(0.08, v.w * 0.45), Math.max(0.1, v.h / 2), Math.max(0.06, v.d * 0.45));
    const p: Piece = {
      it, give, look, h, c: new Vector3(it.x, it.y + h.y, it.z), vel: new Vector3(), q: new Quaternion().setFromAxisAngle(UP, it.yaw), spin: new Vector3(),
      lift: clamp(it.y - this.host.groundY(it.x, it.z, it.y + 0.5), -0.3, 0.3), floor: it.y, age: 0, still: false, heard: this.clock, r: (h.x + h.z) / 2, held: [],
    };
    this.down.set(it.key, p);
    this.hold(p);
    const dx = vx / speed, dz = vz / speed;
    const side = Math.abs(off) > 0.1 ? Math.sign(off) : r1 < 0.5 ? -1 : 1;
    const s = by && vx * -Math.sin(by.yaw) + vz * -Math.cos(by.yaw) < 0 ? -side : side;
    if (give.fall === 'fell') {
      const k = clamp(speed * 0.5, 2.5, 7);
      p.spin.set(dz * k, 0, -dx * k);
    } else {
      const go = Math.min(10, Math.max(1.2, speed * give.take)), out = Math.min(5, go * (0.4 + 0.25 * r2)) + 0.8;
      p.vel.set(dx * go - dz * s * out, speed > 4 ? Math.min(2.2, speed * give.lift * 0.7) : 0, dz * go + dx * s * out);
      const k = give.fall === 'slide' ? 0 : clamp(2.5 + speed * 0.45, 2.5, 11);
      p.spin.set(dz * k, (r1 - 0.5) * (2 + speed * 0.4), -dx * k);
    }
    const loud = clamp(speed / 14, 0.25, 1);
    this.host.sound(give.sound, p.c, 0.3 + 0.5 * loud);
    if (by && speed > 5) this.host.shake(by, 0.04 + 0.08 * loud);
  }

  private hold(p: Piece) {
    const { it } = p, id = it.key.split('#')[0], ph = this.host.physics;
    ph.world.intersectionsWithShape({ x: it.x, y: it.y + 0.4, z: it.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(0.1), (c) => {
      if (ph.tagOf(c)?.id === id && c.isEnabled()) p.held.push(c);
      return true;
    }, undefined, WALKERS);
    for (const c of p.held) if (c.isValid()) c.setEnabled(false);
  }

  private back(p: Piece) {
    this.resting.drop(p);
    for (const c of p.held) if (c.isValid()) c.setEnabled(true);
    p.look.restore();
    this.down.delete(p.it.key);
  }

  private half(p: Piece) {
    const e = m4.makeRotationFromQuaternion(p.q).elements;
    return Math.abs(e[1]) * p.h.x + Math.abs(e[5]) * p.h.y + Math.abs(e[9]) * p.h.z;
  }

  private room(p: Piece, dx: number, dz: number, far: number) {
    const pad = Math.min(p.r, 0.3);
    a.set(p.c.x, Math.max(p.c.y, p.floor + 0.45), p.c.z); b.set(dx, 0, dz);
    const hit = this.host.physics.raycast(a, b, far + pad, WALLS);
    return hit ? { free: Math.max(0, hit.dist - pad), nx: hit.normal.x, nz: hit.normal.z } : null;
  }

  private shove(p: Piece, H: Hull) {
    if (p.give.fall === 'fell') return;
    const ox = p.c.x - H.x, oz = p.c.z - H.z;
    if (Math.abs(ox) > H.hl + 2 || Math.abs(oz) > H.hl + 2 || p.c.y - p.r > H.y + H.top || p.c.y < H.y - 1.5) return;
    const rx = -H.fz, rz = H.fx, along = ox * H.fx + oz * H.fz, across = ox * rx + oz * rz;
    const inA = H.hl + p.r - Math.abs(along), inC = H.hw + p.r - Math.abs(across);
    if (inA <= 0 || inC <= 0) return;
    const sa = along < 0 ? -1 : 1, sc = across < 0 ? -1 : 1;
    const ways: [number, number, number, boolean][] = [[rx * sc, rz * sc, inC, false], [H.fx * sa, H.fz * sa, inA, true]];
    if (inA < inC * 0.4) ways.reverse();
    ways.push([-rx * sc, -rz * sc, 2 * (H.hw + p.r) - inC, false]);
    for (const [nx, nz, deep, end] of ways) {
      if (this.room(p, nx, nz, deep)) continue;
      const go = Math.min(deep, 0.5);
      p.c.x += nx * go; p.c.z += nz * go;
      const push = H.vx * nx + H.vz * nz, want = Math.max(0, push) * 1.05 + (H.speed > 0.4 ? 0.8 + H.speed * 0.12 : 0.3), lack = want - (p.vel.x * nx + p.vel.z * nz);
      if (lack > 0) {
        p.vel.x += nx * lack; p.vel.z += nz * lack;
        if (end) { const slip = Math.min(6, 1 + H.speed * 0.6) - (p.vel.x * rx + p.vel.z * rz) * sc; if (slip > 0) { p.vel.x += rx * sc * slip; p.vel.z += rz * sc * slip; } }
        if (p.give.fall !== 'slide' && lack > 2) p.spin.set(nz * 3, p.spin.y, -nx * 3);
        if (lack > 3 && this.clock - p.heard > 0.6) { p.heard = this.clock; this.host.sound(p.give.sound, p.c, clamp(lack / 16, 0.2, 0.6)); }
      }
      p.still = false;
      return;
    }
  }

  private move(p: Piece, dt: number) {
    const { c, vel, spin, give } = p;
    if (give.fall === 'fell') {
      const k = spin.length();
      p.q.premultiply(dq.setFromAxisAngle(a.copy(spin).divideScalar(k || 1), k * dt));
      spin.multiplyScalar(1 + 2.5 * dt);
      b.copy(UP).applyQuaternion(p.q);
      if (b.y < 0.06) { p.q.premultiply(dq.setFromUnitVectors(b, a.set(b.x, 0.06, b.z).normalize())); p.still = true; }
      b.copy(UP).applyQuaternion(p.q);
      c.set(p.it.x, p.it.y + 0.05, p.it.z).addScaledVector(b, p.h.y);
      this.pose(p);
      return;
    }
    vel.y -= 9.8 * dt;
    const sp = Math.hypot(vel.x, vel.z);
    if (sp > 1e-3) {
      const dx = vel.x / sp, dz = vel.z / sp, far = sp * dt, wall = this.room(p, dx, dz, far);
      if (wall) {
        c.x += dx * wall.free; c.z += dz * wall.free;
        const n = Math.hypot(wall.nx, wall.nz) || 1, nx = wall.nx / n, nz = wall.nz / n, into = vel.x * nx + vel.z * nz;
        if (into < 0) { vel.x -= (1.3 * into) * nx; vel.z -= (1.3 * into) * nz; } else { vel.x *= -0.3; vel.z *= -0.3; }
      } else { c.x += vel.x * dt; c.z += vel.z * dt; }
      if (sp > 3) for (const it of this.near) {
        if (Math.abs(it.x - c.x) > 0.7 || Math.abs(it.z - c.z) > 0.7 || this.down.has(it.key) || GIVE[it.kind]!.fall === 'fell') continue;
        this.knock(it, vel.x, vel.z, sp * 0.8, 0, null);
        vel.x *= 0.7; vel.z *= 0.7;
        break;
      }
    }
    c.y += vel.y * dt;
    const w = spin.length();
    if (w > 1e-3) p.q.premultiply(dq.setFromAxisAngle(a.copy(spin).divideScalar(w), w * dt)).normalize();
    const g = this.host.groundY(c.x, c.z, p.floor + 0.6) + p.lift;
    if (Math.abs(g - p.floor) < 0.8) p.floor = g;
    const low = p.floor + this.half(p);
    if (c.y <= low + 0.01) {
      c.y = low;
      if (vel.y < 0) {
        vel.y = vel.y < -2 ? -vel.y * give.bounce : 0;
        if (vel.y > 0) { spin.multiplyScalar(0.6); vel.x *= 0.8; vel.z *= 0.8; }
      }
      const now = Math.hypot(vel.x, vel.z), keep = now > 0 ? Math.max(0, now - give.drag * dt) / now : 0;
      vel.x *= keep; vel.z *= keep;
      if (now * keep < 3) {
        spin.multiplyScalar(Math.max(0, 1 - 8 * dt));
        this.rest(p);
        p.q.slerp(goal, Math.min(1, 9 * dt));
        c.y = p.floor + this.half(p);
        if (now * keep < 0.05 && p.q.angleTo(goal) < 0.02) { p.q.copy(goal); c.y = p.floor + this.half(p); vel.set(0, 0, 0); spin.set(0, 0, 0); p.still = true; }
      } else spin.multiplyScalar(1 - 1.5 * dt);
    } else { vel.x *= 1 - 0.8 * dt; vel.z *= 1 - 0.8 * dt; }
    this.pose(p);
  }

  private rest(p: Piece) {
    let best = AXES[2], top = -2;
    for (let i = 0; i < 6; i++) {
      if (p.give.fall === 'slide' && i !== 2) continue;
      if (p.give.fall === 'tip' && (i === 2 || i === 3)) continue;
      const y = a.copy(AXES[i]).applyQuaternion(p.q).y;
      if (y > top) { top = y; best = AXES[i]; }
    }
    a.copy(best).applyQuaternion(p.q);
    goal.setFromUnitVectors(a, UP).multiply(p.q);
  }

  private pose(p: Piece) {
    const o = p.look.view;
    if (!o) return;
    o.quaternion.copy(p.q);
    o.position.copy(p.c).sub(a.set(0, p.h.y, 0).applyQuaternion(p.q));
  }
}

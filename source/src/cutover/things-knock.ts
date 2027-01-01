
import * as THREE from 'three/webgpu';
import { GROUP, type RAPIER } from '../core/physics.ts';
import { Follow, railed } from '../modules/propphys/move-green/resting.ts';
import type { Vehicle } from '../modules/vehicles/api.ts';
import { MORE_KNOCKS } from './carry-rules.ts';
import type { Carried, Host } from './things-loose.ts';

interface Give {
  from: number; take: number; lift: number; drag: number;
  tips: boolean;
  sound: string;
}
const g = (from: number, take: number, lift: number, drag: number, tips: boolean, sound: string): Give => ({ from, take, lift, drag, tips, sound });
const GIVE: Record<string, Give> = {
  sandwich_board: g(1, 0.8, 0.14, 9, true, 'impact_wood'),
  trash_can: g(1.5, 0.7, 0.1, 9, true, 'hit_hollow'),
  patio_heater: g(2, 0.65, 0.08, 10, true, 'impact_metal'),
  display_rack: g(2, 0.6, 0.06, 10, true, 'impact_wood'),
  bench: g(3, 0.55, 0.05, 11, false, 'impact_wood'),
  patio_set: g(2, 0.65, 0.06, 10, false, 'impact_metal'),
  patio_set_umbrella: g(2, 0.6, 0.05, 10, false, 'impact_metal'),
  picnic_table: g(3, 0.55, 0.04, 11, false, 'impact_wood'),
  ...MORE_KNOCKS,
};

const REST = 20, NEAR = 35, FAR = 150, MOST = 12, REACH = 60;
const UP = new THREE.Vector3(0, 1, 0), SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
const a = new THREE.Vector3(), b = new THREE.Vector3(), dq = new THREE.Quaternion(), goal = new THREE.Quaternion(), m4 = new THREE.Matrix4();
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export interface Fixture { key: string; type: string; material?: string; id: string; x: number; y: number; z: number; yaw: number; half: number[]; origin: number[]; colliders: number[][] }
interface Stood {
  s: Fixture; give: Give; cols: RAPIER.Collider[];
  x: number; z: number; h: THREE.Vector3; r: number; down: boolean;
}
interface Piece { of: Stood; look: Carried; c: THREE.Vector3; vel: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3; off: THREE.Vector3; rise: number; floor: number; age: number; still: boolean }
interface Hull { x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; vx: number; vz: number; speed: number }

export class Knocks {
  private host: Host;
  private all = new Map<string, Stood>();
  private down: Piece[] = [];
  private hulls: Hull[] = [];
  private check = 0;
  private resting: Follow<Piece>;
  private shown: (o: Fixture) => boolean;
  knocked = 0;

  constructor(host: Host, shown: (o: Fixture) => boolean) {
    this.host = host; this.shown = shown;
    this.resting = new Follow(host.physics, (p) => (p.of.s.type === 'sandwich_board' || p.of.s.type === 'patio_heater' ? null : p.of.h));
    host.physics.beforeStep.add(this.step);
  }

  get count() { return this.down.length; }

  around(list: readonly Fixture[]) {
    const keep = new Set<string>();
    for (const s of list) {
      const give = GIVE[s.type];
      if (!give || (!this.all.get(s.key)?.down && !this.host.drawn(s.key))) continue;
      keep.add(s.key);
      if (this.all.has(s.key)) continue;
      const h = new THREE.Vector3(s.half[0], s.half[1], s.half[2]);
      this.all.set(s.key, { s, give, cols: [], x: s.x, z: s.z, h, r: Math.min(0.8, (h.x + h.z) / 2), down: false });
    }
    for (const [k, o] of this.all) if (!keep.has(k) && !o.down) this.all.delete(k);
  }

  private bind(o: Stood) {
    if (o.cols.length && o.cols.every((c) => c.isValid())) return o.cols.every((c) => c.isEnabled());
    const have = this.host.colliders(o.s.id);
    o.cols = [];
    for (const [x, y, z] of o.s.colliders) {
      const hit = have.find((c) => { const t = c.translation(); return Math.abs(t.x - x) < 0.02 && Math.abs(t.z - z) < 0.02 && Math.abs(t.y - y) < 0.02; });
      if (!hit) { o.cols = []; return false; }
      o.cols.push(hit);
    }
    return o.cols.every((c) => c.isEnabled());
  }

  private step = (dt: number) => {
    const eye = this.host.eye();
    let n = 0;
    for (const v of this.host.vehicles()) {
      const body = v.body, p = v.position;
      const rail = this.down.length && Math.abs(p.x - eye.x) <= REACH && Math.abs(p.z - eye.z) <= REACH ? railed(v) : null;
      if (rail) {
        const H = (this.hulls[n++] ??= {} as Hull);
        H.x = p.x; H.y = p.y; H.z = p.z; H.fx = -Math.sin(v.yaw); H.fz = -Math.cos(v.yaw); H.hw = v.size.x / 2; H.hl = v.size.z / 2; H.vx = rail.x; H.vz = rail.z; H.speed = Math.abs(v.speed);
        continue;
      }
      if (!body || v.kinematic || v.kind === 'bike' || v.kind === 'scooter' || Math.abs(p.x - eye.x) > REACH || Math.abs(p.z - eye.z) > REACH) continue;
      if (!body.isValid() || !body.isDynamic()) continue;
      const l = body.linvel(), speed = Math.hypot(l.x, l.z);
      if (speed < 1 && !this.down.length) continue;
      const H = (this.hulls[n] ??= {} as Hull);
      n++;
      H.x = p.x; H.y = p.y; H.z = p.z; H.fx = -Math.sin(v.yaw); H.fz = -Math.cos(v.yaw); H.hw = v.size.x / 2; H.hl = v.size.z / 2; H.vx = l.x; H.vz = l.z; H.speed = speed;
      if (speed < 1) continue;
      const lead = speed * dt * 2 + 0.15, cx = H.x + (l.x / speed) * lead, cz = H.z + (l.z / speed) * lead, reach = H.hl + 3 + lead;
      for (const o of this.all.values()) {
        if (o.down || Math.abs(o.x - cx) > reach || Math.abs(o.z - cz) > reach || speed < o.give.from || Math.abs(o.s.y - H.y) > 1.5) continue;
        const dx = o.x - cx, dz = o.z - cz, along = dx * H.fx + dz * H.fz, across = dz * H.fx - dx * H.fz;
        const co = Math.cos(o.s.yaw), si = Math.sin(o.s.yaw), k = Math.abs(si * H.fx + co * H.fz), m = Math.abs(co * H.fx - si * H.fz);
        if (Math.abs(along) > H.hl + o.h.z * k + o.h.x * m + 0.05 || Math.abs(across) > H.hw + o.h.x * k + o.h.z * m + 0.05) continue;
        if ((o.x - H.x) * l.x + (o.z - H.z) * l.z < 0) continue;
        this.knock(o, H, (l.x * H.fx + l.z * H.fz < 0 ? -1 : 1) * across, v);
      }
    }
    this.hulls.length = n;
    if (!this.down.length) return;
    for (const p of this.down) {
      p.age += dt;
      for (const H of this.hulls) this.shove(p, H);
      if (!p.still) this.move(p, dt);
      this.resting.track(p, p.still && !!p.look.view?.visible);
    }
    this.resting.settle();
    if ((this.check -= dt) > 0) return;
    this.check = 0.5;
    let over = this.down.length - MOST;
    for (const p of [...this.down]) {
      const { of, c } = p, crowded = over-- > 0;
      for (const k of of.cols) if (k.isValid()) k.setEnabled(false);
      if (p.look.view) p.look.view.visible = this.shown(of.s);
      const d = Math.min(Math.hypot(of.x - eye.x, of.z - eye.z), Math.hypot(c.x - eye.x, c.z - eye.z));
      if (d > FAR) { this.back(p); continue; }
      if ((p.age < REST && !crowded) || d < (crowded ? 12 : NEAR)) continue;
      if (!this.host.seen(of.x, of.s.y + 0.5, of.z) && !this.host.seen(c.x, c.y, c.z)) this.back(p);
    }
  };

  private knock(o: Stood, H: Hull, off: number, by: Vehicle) {
    if (!this.bind(o) || !this.shown(o.s)) return;
    const look = this.host.carry(o.s.key, o.s.origin[0], o.s.origin[1], o.s.origin[2], o.s.yaw);
    if (!look) return;
    this.knocked++;
    o.down = true;
    for (const c of o.cols) c.setEnabled(false);
    const q = new THREE.Quaternion().setFromAxisAngle(UP, o.s.yaw), c = new THREE.Vector3(o.x, o.s.y + o.h.y, o.z);
    const p: Piece = { of: o, look, c, q, vel: new THREE.Vector3(), spin: new THREE.Vector3(),
      off: new THREE.Vector3(o.s.origin[0], o.s.origin[1], o.s.origin[2]).sub(c).applyQuaternion(dq.copy(q).invert()),
      rise: clamp(o.s.y - this.host.groundY(o.x, o.z, o.s.y + 0.5), -0.3, 0.6), floor: o.s.y, age: 0, still: false };
    const f = Math.sin(o.x * 12.9898 + o.z * 78.233) * 43758.5453, r = f - Math.floor(f);
    const dx = H.vx / H.speed, dz = H.vz / H.speed, side = Math.abs(off) > 0.1 ? Math.sign(off) : r < 0.5 ? -1 : 1;
    const go = Math.min(10, Math.max(1.5, H.speed * o.give.take)), out = Math.min(5, go * (0.4 + 0.25 * r)) + 0.8;
    p.vel.set(dx * go - dz * side * out, H.speed > 4 ? Math.min(2, H.speed * o.give.lift) : 0, dz * go + dx * side * out);
    const k = o.give.tips ? clamp(3 + H.speed * 0.4, 3, 10) : 0;
    p.spin.set(dz * k, side * -(1 + H.speed * 0.25), -dx * k);
    this.down.push(p);
    this.pose(p);
    const loud = clamp(H.speed / 14, 0.25, 1);
    this.host.sound(o.s.material === 'metal' ? 'impact_metal' : o.s.material === 'wood' ? 'impact_wood' : o.give.sound, c, 0.35 + 0.5 * loud);
    if (H.speed > 5) this.host.shake(by, 0.06 + 0.1 * loud);
  }

  private back(p: Piece) {
    this.down.splice(this.down.indexOf(p), 1);
    this.resting.drop(p);
    p.of.down = false;
    p.look.restore();
    for (const c of p.of.cols) if (c.isValid()) c.setEnabled(true);
  }

  private half(p: Piece) {
    const e = m4.makeRotationFromQuaternion(p.q).elements, h = p.of.h;
    return Math.abs(e[1]) * h.x + Math.abs(e[5]) * h.y + Math.abs(e[9]) * h.z;
  }

  private room(p: Piece, dx: number, dz: number, far: number) {
    const pad = Math.min(p.of.r, 0.35);
    a.set(p.c.x, Math.max(p.c.y, p.floor + 0.45), p.c.z); b.set(dx, 0, dz);
    const hit = this.host.physics.raycast(a, b, far + pad, GROUP.static);
    return hit ? { free: Math.max(0, hit.dist - pad), nx: hit.normal.x, nz: hit.normal.z } : null;
  }

  private shove(p: Piece, H: Hull) {
    const ox = p.c.x - H.x, oz = p.c.z - H.z, r = p.of.r;
    if (Math.abs(ox) > H.hl + 2 || Math.abs(oz) > H.hl + 2 || Math.abs(p.floor - H.y) > 1.5) return;
    const rx = -H.fz, rz = H.fx, along = ox * H.fx + oz * H.fz, across = ox * rx + oz * rz;
    const inA = H.hl + r - Math.abs(along), inC = H.hw + r - Math.abs(across);
    if (inA <= 0 || inC <= 0) return;
    const sa = along < 0 ? -1 : 1, sc = across < 0 ? -1 : 1;
    const ways: [number, number, number, boolean][] = [[rx * sc, rz * sc, inC, false], [H.fx * sa, H.fz * sa, inA, true]];
    if (inA < inC * 0.4) ways.reverse();
    ways.push([-rx * sc, -rz * sc, 2 * (H.hw + r) - inC, false]);
    for (const [nx, nz, deep, end] of ways) {
      if (this.room(p, nx, nz, deep)) continue;
      const go = Math.min(deep, 0.5);
      p.c.x += nx * go; p.c.z += nz * go;
      const lack = Math.max(0, H.vx * nx + H.vz * nz) * 1.05 + (H.speed > 0.4 ? 0.8 + H.speed * 0.1 : 0.3) - (p.vel.x * nx + p.vel.z * nz);
      if (lack > 0) {
        p.vel.x += nx * lack; p.vel.z += nz * lack;
        if (end) { const slip = Math.min(6, 1 + H.speed * 0.6) - (p.vel.x * rx + p.vel.z * rz) * sc; if (slip > 0) { p.vel.x += rx * sc * slip; p.vel.z += rz * sc * slip; } }
      }
      p.still = false;
      return;
    }
  }

  private move(p: Piece, dt: number) {
    const { c, vel, spin, of } = p;
    vel.y -= 9.8 * dt;
    const sp = Math.hypot(vel.x, vel.z);
    if (sp > 1e-3) {
      const dx = vel.x / sp, dz = vel.z / sp, wall = this.room(p, dx, dz, sp * dt);
      if (wall) {
        c.x += dx * wall.free; c.z += dz * wall.free;
        const n = Math.hypot(wall.nx, wall.nz) || 1, nx = wall.nx / n, nz = wall.nz / n, into = vel.x * nx + vel.z * nz;
        if (into < 0) { vel.x -= 1.25 * into * nx; vel.z -= 1.25 * into * nz; } else { vel.x *= -0.25; vel.z *= -0.25; }
      } else { c.x += vel.x * dt; c.z += vel.z * dt; }
    }
    c.y += vel.y * dt;
    const w = spin.length();
    if (w > 1e-3) p.q.premultiply(dq.setFromAxisAngle(a.copy(spin).divideScalar(w), w * dt)).normalize();
    const gy = this.host.groundY(c.x, c.z, p.floor + 0.6) + p.rise;
    if (Math.abs(gy - p.floor) < 0.8) p.floor = gy;
    const low = p.floor + this.half(p);
    if (c.y <= low + 0.01) {
      c.y = low;
      if (vel.y < 0) vel.y = vel.y < -2.5 ? -vel.y * 0.2 : 0;
      const now = Math.hypot(vel.x, vel.z), keep = now > 0 ? Math.max(0, now - of.give.drag * dt) / now : 0;
      vel.x *= keep; vel.z *= keep;
      if (now * keep < 3) {
        spin.multiplyScalar(Math.max(0, 1 - 8 * dt));
        let best = UP, top = -2;
        if (of.give.tips) for (const s of SIDES) { const y = a.copy(s).applyQuaternion(p.q).y; if (y > top) { top = y; best = s; } }
        goal.setFromUnitVectors(a.copy(best).applyQuaternion(p.q), UP).multiply(p.q);
        p.q.slerp(goal, Math.min(1, 9 * dt));
        if (now * keep < 0.05 && p.q.angleTo(goal) < 0.02) { p.q.copy(goal); vel.set(0, 0, 0); spin.set(0, 0, 0); p.still = true; }
        c.y = p.floor + this.half(p);
      } else spin.multiplyScalar(1 - 2 * dt);
    }
    this.pose(p);
  }

  private pose(p: Piece) {
    const v = p.look.view;
    if (!v) return;
    v.quaternion.copy(p.q);
    v.position.copy(p.off).applyQuaternion(p.q).add(p.c);
  }
}

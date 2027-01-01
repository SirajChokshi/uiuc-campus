
import * as THREE from 'three/webgpu';
import type { XZ } from '../core/data.ts';
import { GROUP, RAPIER, groups, type Physics } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import type { ActivitiesService } from '../modules/activities/api.ts';
import type {} from '../modules/audio/api.ts';
import type { Vehicle } from '../modules/vehicles/api.ts';
import { hider, propKey } from './hide.ts';

export interface Goal { x: number; y: number; z: number; yaw: number; w: number; h: number; top: number; depth: number; hockey: boolean; back: number; walls: { x: number; z: number }[]; key?: string; box?: number[] }
export interface Fixture { kind: string; at: XZ; x: number; y: number; z: number; key?: string; frame?: number[]; box?: number[] }
const NET = 'net_fence';

const HEAVY = 600;
export const SHIFT = 0.8, TOPPLE = 7;
const DRAG = 6;
const MASS = 180, SMALL = 70;
const GRIP = 7;
const REST = 20, NEAR = 45, FAR = 260;

const PROBE = groups(GROUP.all, GROUP.static), BODIES = groups(GROUP.all, GROUP.vehicle | GROUP.player);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(1, 0, 0), AZ = new THREE.Vector3(0, 0, 1);

export interface Field {
  ground(x: number, z: number): number;
  striker(): Vehicle | null;
  take(g: Goal): { view: THREE.Object3D; free(): void };
  hit?(g: Goal, speed: number, x: number, z: number): void;
  landed?(g: Goal, x: number, z: number): void;
  seen?(x: number, y: number, z: number): boolean;
}

interface Roll { axis: THREE.Vector3; sign: number;   deep: boolean; pts: [number, number][]; rest: number; pivot: number;   reach: number }

export interface Loose {
  g: Goal; mass: number; cols: RAPIER.Collider[];
  view: THREE.Object3D; free(): void;
  x: number; y: number; z: number; yaw: number;
  vx: number; vz: number; spin: number;
  roll: Roll | null; tilt: number; rate: number;
  dragged: number; age: number; still: boolean; pinned: boolean;
  was: THREE.Vector3; wasQ: THREE.Quaternion; now: THREE.Vector3; nowQ: THREE.Quaternion;
}

export function rollOf(g: Goal, deep: boolean, dir: number): Roll {
  const hw = g.w / 2, mid = -g.depth / 2;
  const pts: [number, number][] = deep
    ? [[-mid, 0], [-g.depth - mid, 0], [-g.top - mid, g.h], [-mid, g.h]].map(([z, y]) => [z * dir, y])
    : [[-hw, 0], [hw, 0], [hw, g.h], [-hw, g.h]];
  const cu = deep ? -mid * 0.3 * dir : 0, cy = g.h * 0.55;
  const pivot = Math.max(...pts.filter((p) => p[1] === 0).map((p) => p[0]));
  let a = 0, at: [number, number] = [pivot, 0];
  for (let n = 0; n < 4; n++) {
    let next = at, turn = Infinity;
    for (const p of pts) {
      const du = p[0] - at[0], dy = p[1] - at[1];
      if (Math.hypot(du, dy) < 0.05) continue;
      let t = Math.atan2(dy, du) - a;
      while (t <= 1e-3) t += Math.PI * 2;
      if (t < turn) { turn = t; next = p; }
    }
    a += turn;
    const along = (cu - at[0]) * Math.cos(a) + (cy - at[1]) * Math.sin(a);
    if (along < Math.hypot(next[0] - at[0], next[1] - at[1]) || a > 3) break;
    at = next;
  }
  const r = { axis: deep ? AX : AZ, sign: deep ? dir : -dir, deep, pts, rest: a, pivot, reach: 0 };
  const [shift] = seat(r, a);
  r.reach = shift + Math.max(...pts.map(([u, y]) => u * Math.cos(a) + y * Math.sin(a)));
  return r;
}

function seat(r: Roll, a: number): [number, number] {
  const c = Math.cos(a), s = Math.sin(a);
  let low = Infinity;
  for (const [u, y] of r.pts) low = Math.min(low, y * c - u * s);
  return [r.pivot * (1 - c), -low];
}

interface Car { b: RAPIER.RigidBody; x: number; y: number; z: number; c: number; s: number; hw: number; hl: number; vx: number; vz: number; speed: number }

export class Goals {
  private ph: Physics; private f: Field; private all: Goal[];
  loose: Loose[] = [];
  private owed = 0; private rate = 0;
  private car = {} as Car;
  private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private v3 = new THREE.Vector3();
  private probe = new RAPIER.Ball(0.05);

  constructor(ph: Physics, all: Goal[], f: Field) {
    this.ph = ph; this.all = all; this.f = f;
    if (all.length) ph.beforeStep.add(this.before);
  }

  private read(): Car | null {
    const v = this.f.striker(), b = v?.body;
    if (!v || !b || !b.isValid() || !b.isDynamic() || b.mass() < HEAVY) return null;
    const k = this.car, t = b.translation(), l = b.linvel();
    this.v3.set(0, 0, 1).applyQuaternion(this.q.copy(b.rotation()));
    const n = Math.hypot(this.v3.x, this.v3.z) || 1;
    k.b = b; k.x = t.x; k.y = t.y; k.z = t.z; k.s = this.v3.x / n; k.c = this.v3.z / n;
    k.hw = v.size.x / 2; k.hl = v.size.z / 2; k.vx = l.x; k.vz = l.z; k.speed = Math.hypot(l.x, l.z);
    return k;
  }

  private touch = { x: 0, z: 0 };
  private clear(g: Goal, x: number, z: number, yaw: number, k: Car, dx: number, dz: number, ahead: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = g.w / 2, d = g.back;
    const ex = dx * k.c - dz * k.s, ez = dx * k.s + dz * k.c, W = k.hw + 0.08, L = k.hl + 0.08;
    let most = 0, sx = 0, sz = 0, n = 0;
    for (let w = 0; w < 3; w++) {
      const x0 = w === 2 ? hw : -hw, x1 = w === 1 ? -hw : hw, z0 = w === 0 ? -d : 0, steps = Math.ceil((w === 0 ? g.w : d) / 0.3);
      for (let i = 0; i <= steps; i++) {
        const lx = x0 + ((x1 - x0) * i) / steps, lz = z0 + ((-d - z0) * i) / steps;
        const px = x + lx * c + lz * s, pz = z - lx * s + lz * c, rx = px - k.x, rz = pz - k.z;
        const a = rx * k.c - rz * k.s, b = rx * k.s + rz * k.c;
        let t0 = -Infinity, t1 = Infinity;
        if (Math.abs(ex) > 1e-6) { const p = (-W - a) / ex, q = (W - a) / ex; t0 = Math.min(p, q); t1 = Math.max(p, q); } else if (Math.abs(a) > W) continue;
        if (Math.abs(ez) > 1e-6) { const p = (-L - b) / ez, q = (L - b) / ez; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } else if (Math.abs(b) > L) continue;
        if (t0 > t1 || t0 > 0 || t1 < -ahead) continue;
        most = Math.max(most, t1 + ahead + 1e-3);
        sx += px; sz += pz; n++;
      }
    }
    if (n) { this.touch.x = sx / n; this.touch.z = sz / n; }
    return most;
  }

  private walls(g: Goal) {
    const out: RAPIER.Collider[] = [];
    for (const w of g.walls) this.ph.world.intersectionsWithShape({ x: w.x, y: g.y + 1, z: w.z }, { x: 0, y: 0, z: 0, w: 1 }, this.probe, (c) => {
      const t = this.ph.tagOf(c);
      if (t && !t.id && (t.kind === NET || t.kind === 'prop') && !c.parent()) {
        const p = c.translation();
        if (Math.abs(p.x - w.x) < 0.05 && Math.abs(p.z - w.z) < 0.05 && !out.includes(c)) out.push(c);
      }
      return true;
    }, undefined, PROBE);
    return out;
  }

  private before = (dt: number) => {
    const k = this.read();
    if (!k) this.owed = 0;
    else {
      if (this.owed > 0) {
        const take = Math.min(this.owed, this.rate * dt);
        this.owed = k.speed < 0.3 ? 0 : this.owed - take;
        this.slow(k, take);
      }
      if (k.speed > SHIFT) for (const g of this.all) {
        if (Math.abs(g.x - k.x) > 14 || Math.abs(g.z - k.z) > 14 || Math.abs(g.y - k.y) > 2.5 || this.loose.some((l) => l.g === g)) continue;
        const dx = k.vx / k.speed, dz = k.vz / k.speed;
        if (this.clear(g, g.x, g.z, g.yaw, k, dx, dz, k.speed * dt * 2 + 0.15) > 0) this.strike(g, k, dx, dz);
      }
    }
    for (const l of this.loose) this.step(l, k, dt);
  };

  private slow(k: Car, by: number) {
    if (k.speed < 0.05 || by <= 0) return;
    const f = Math.max(0, 1 - by / k.speed), l = k.b.linvel();
    k.vx *= f; k.vz *= f; k.speed *= f;
    k.b.setLinvel({ x: k.vx, y: l.y, z: k.vz }, true);
  }

  private strike(g: Goal, k: Car, dx: number, dz: number) {
    const cols = this.walls(g);
    if (!cols.length) return;
    for (const c of cols) c.setEnabled(false);
    const { view, free } = this.f.take(g), mass = g.hockey ? SMALL : MASS * (g.w / 7.32), speed = k.speed;
    const c = Math.cos(g.yaw), s = Math.sin(g.yaw), x = g.x - (s * g.depth) / 2, z = g.z - (c * g.depth) / 2;
    const l: Loose = { g, mass, cols, view, free, x, y: g.y, z, yaw: g.yaw, vx: 0, vz: 0, spin: 0, roll: null, tilt: 0, rate: 0, dragged: 0, age: 0, still: false, pinned: false,
      was: new THREE.Vector3(), wasQ: new THREE.Quaternion(), now: new THREE.Vector3(), nowQ: new THREE.Quaternion() };
    this.pose(l); l.was.copy(l.now); l.wasQ.copy(l.nowQ);
    view.position.copy(l.now); view.quaternion.copy(l.nowQ);
    this.loose.push(l);
    const share = mass / (mass + k.b.mass()), loss = speed * Math.min(0.3, share * 1.6);
    this.owed += loss; this.rate = this.owed / 0.25;
    const go = speed - loss;
    l.vx = dx * go; l.vz = dz * go;
    l.spin = this.twist(l, dx, dz) * Math.min(speed, 14) * 0.35;
    if (speed >= TOPPLE * (g.hockey ? 0.7 : 1)) this.tip(l, dx, dz, speed);
    this.f.hit?.(g, speed, this.touch.x, this.touch.z);
  }

  private twist(l: Loose, dx: number, dz: number) {
    const rx = this.touch.x - l.x, rz = this.touch.z - l.z;
    return clamp((rz * dx - rx * dz) / (l.g.w / 2), -1, 1);
  }

  private tip(l: Loose, dx: number, dz: number, speed: number) {
    const c = Math.cos(l.yaw), s = Math.sin(l.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c;
    const deep = Math.abs(lz) > 0.45;
    l.roll = rollOf(l.g, deep, (deep ? lz : lx) < 0 ? -1 : 1);
    l.rate = clamp(speed * 0.28, 1.6, 4.5) * (deep ? 1 : 0.8);
  }

  private step(l: Loose, k: Car | null, dt: number) {
    l.age += dt;
    const upright = !l.roll || l.tilt < 0.6;
    let pushed = false;
    if (k && upright && !l.pinned && k.speed > 0.2 && Math.abs(k.x - l.x) < 14 && Math.abs(k.z - l.z) < 14) {
      const dx = k.vx / k.speed, dz = k.vz / k.speed, c = Math.cos(l.yaw), s = Math.sin(l.yaw), h = l.g.depth / 2;
      const by = this.clear(l.g, l.x + s * h, l.z + c * h, l.yaw, k, dx, dz, k.speed * dt);
      if (by > 0) {
        pushed = true;
        const m = Math.min(by, 0.5 + k.speed * dt);
        l.x += dx * m; l.z += dz * m;
        const have = l.vx * dx + l.vz * dz;
        if (have < k.speed) { l.vx += dx * (k.speed - have); l.vz += dz * (k.speed - have); }
        this.slow(k, GRIP * (l.mass / k.b.mass()) * 2.5 * dt);
        if (!l.roll) {
          l.dragged += k.speed * dt;
          l.spin += (this.twist(l, dx, dz) * k.speed * 0.3 - l.spin) * Math.min(1, dt * 4);
          if (l.dragged > DRAG || k.speed >= TOPPLE * 1.2) this.tip(l, dx, dz, k.speed);
        }
      }
    }
    if (l.still && !pushed) return;
    l.still = false;
    l.was.copy(l.now); l.wasQ.copy(l.nowQ);
    const sp = Math.hypot(l.vx, l.vz);
    if (sp > 0.01) {
      const go = sp * dt;
      if (this.blocked(l, l.vx / sp, l.vz / sp, go)) {
        if (!l.roll) this.tip(l, l.vx / sp, l.vz / sp, sp);
        l.vx = l.vz = 0; l.spin = 0; l.pinned = true;
      } else {
        l.x += l.vx * dt; l.z += l.vz * dt;
        const f = Math.max(0, 1 - (GRIP * dt) / sp);
        l.vx *= f; l.vz *= f;
      }
    } else l.vx = l.vz = 0;
    l.yaw += l.spin * dt;
    l.spin *= Math.max(0, 1 - 2.5 * dt);
    if (l.roll && l.tilt < l.roll.rest) {
      l.rate += 5 * dt;
      l.tilt += l.rate * dt;
      if (l.tilt >= l.roll.rest) {
        l.tilt = l.roll.rest;
        if (l.rate > 2) { this.f.landed?.(l.g, l.x, l.z); l.tilt -= 0.01; l.rate = -l.rate * 0.18; }
        l.vx *= 0.7; l.vz *= 0.7;
      }
    }
    l.y += (this.f.ground(l.x, l.z) + 0.02 - l.y) * Math.min(1, dt * 10);
    this.pose(l);
    if (!pushed && sp < 0.05 && Math.abs(l.spin) < 0.02 && (!l.roll || l.tilt >= l.roll.rest)) { l.still = true; l.spin = 0; l.was.copy(l.now); l.wasQ.copy(l.nowQ); }
  }

  private blocked(l: Loose, dx: number, dz: number, go: number) {
    const c = Math.cos(l.yaw), s = Math.sin(l.yaw), hw = l.g.w / 2, hd = l.g.depth / 2;
    const along = Math.abs(dx * c - dz * s), across = Math.abs(dx * s + dz * c);
    const reach = Math.max(along * hw + across * hd, l.roll?.reach ?? 0), wide = (across * hw + along * hd) * 0.9;
    for (const f of [-1, -0.5, 0, 0.5, 1]) {
      const o = { x: l.x - dz * wide * f, y: l.y + 0.7, z: l.z + dx * wide * f };
      const hit = this.ph.raycast(o, { x: dx, y: 0, z: dz }, reach + go, GROUP.static);
      if (hit && hit.dist > 0.05 && hit.collider.isEnabled()) return true;
    }
    return false;
  }

  private pose(l: Loose) {
    const c = Math.cos(l.yaw), s = Math.sin(l.yaw);
    let lx = 0, ly = 0, lz = 0;
    l.nowQ.setFromAxisAngle(UP, l.yaw);
    if (l.roll) {
      const [u, y] = seat(l.roll, l.tilt), d = l.roll.deep ? l.roll.sign : -l.roll.sign;
      if (l.roll.deep) lz = u * d; else lx = u * d;
      ly = y;
      l.nowQ.multiply(this.q2.setFromAxisAngle(l.roll.axis, l.tilt * l.roll.sign));
    }
    this.v3.set(0, 0, l.g.depth / 2).applyQuaternion(l.nowQ);
    l.now.set(l.x + lx * c + lz * s, l.y + ly, l.z - lx * s + lz * c).add(this.v3);
  }

  restore(l: Loose) {
    const i = this.loose.indexOf(l);
    if (i < 0) return;
    this.loose.splice(i, 1);
    for (const c of l.cols) if (c.isValid()) c.setEnabled(true);
    l.free();
  }

  update(x: number, z: number) {
    if (!this.all.length) return;
    this.ph.beforeStep.delete(this.before); this.ph.beforeStep.add(this.before);
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i], g = l.g, a = this.ph.alpha;
      l.view.position.lerpVectors(l.was, l.now, a); l.view.quaternion.slerpQuaternions(l.wasQ, l.nowQ, a);
      const home = Math.hypot(g.x - x, g.z - z), d = Math.min(home, Math.hypot(l.x - x, l.z - z));
      if (d > FAR) { this.restore(l); continue; }
      if (home < 100 && l.cols.some((c) => !c.isValid())) for (const c of (l.cols = this.walls(g))) c.setEnabled(false);
      if (l.age < REST || d < NEAR || this.f.seen?.(g.x, g.y + 1, g.z) || this.f.seen?.(l.x, l.y + 1, l.z)) continue;
      let taken = false;
      this.ph.world.intersectionsWithShape({ x: g.x, y: g.y + 1, z: g.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(g.w / 2 + 0.5), () => !(taken = true), undefined, BODIES);
      if (!taken) this.restore(l);
    }
  }
}

export function looseGoals(ctx: Ctx, list: Goal[], ground: (x: number, z: number) => number, seen: (x: number, y: number, z: number) => boolean) {
  const S = ctx.services;
  return new Goals(ctx.physics, list, {
    ground,
    striker: () => (S.player?.mode === 'drive' ? S.player.vehicle : null),
    take: (g) => {
      const l = g.key ? hider()?.carry(propKey({ id: g.key }), g) : null;
      return { view: l?.view ?? new THREE.Object3D(), free: () => l?.restore() };
    },
    hit: (g, speed, x, z) => {
      const k = Math.min(1, speed / 18), at = { x, y: g.y + 1, z };
      S.audio?.play('hit_fence', { at, volume: 0.3 + 0.5 * k });
      if (speed > TOPPLE) S.audio?.play('hit_pole', { at, volume: 0.2 + 0.4 * k });
      S.player?.shake(0.05 + 0.15 * k);
    },
    landed: (g, x, z) => S.audio?.play('hit_hollow', { at: { x, y: g.y + 0.3, z }, volume: 0.35 }),
    seen,
  });
}

const far = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function watchFixtures(ph: Physics, list: Fixture[], show?: (f: Fixture, hidden: boolean) => void) {
  let now = -1, held: RAPIER.Collider | null = null;
  const probe = new RAPIER.Ball(0.05);
  return (games: Pick<ActivitiesService, 'active' | 'objective'> | undefined) => {
    const a = games?.active;
    let k = a ? list.findIndex((q) => q.kind === a.kind && far(q.at, a.at) < 60) : -1;
    const o = games?.objective, to = o?.target;
    if (k >= 0 && k !== now && (!o || (to && far(to, a!.at) < 0.01))) k = -1;
    if (k !== now) {
      if (held?.isValid()) held.setEnabled(true);
      if (now >= 0) show?.(list[now], false);
      if (k >= 0) show?.(list[k], true);
      held = null; now = k;
    }
    if (now < 0 || held?.isValid()) return;
    held = null;
    const f = list[now];
    ph.world.intersectionsWithShape({ x: f.x, y: f.y, z: f.z }, { x: 0, y: 0, z: 0, w: 1 }, probe, (c) => {
      const t = ph.tagOf(c), p = c.translation();
      if (t?.kind === 'prop' && !t.id && Math.hypot(p.x - f.x, p.z - f.z) < 0.1) { held = c; return false; }
      return true;
    }, undefined, PROBE);
    (held as RAPIER.Collider | null)?.setEnabled(false);
  };
}

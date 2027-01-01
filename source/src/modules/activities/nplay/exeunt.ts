import * as THREE from 'three/webgpu';
import { partEncounter } from '../companions/encounters.ts';
import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { departLater } from '../entry-thief/rejoin.ts';
import { dist, Path } from '../graph.ts';
import type { PackHost } from '../packs.ts';
import { add, fwd, keepOff, reachable, runOut, walkable, type Rng } from '../packs/encounters/layout.ts';
import { xz, type Person, type Rover, type Stage } from '../packs/encounters/stage.ts';
import { straightLeg } from '../../pedestrians/people-pop/onward.ts';
import { kit } from '../plan.ts';
import { FAR, visible } from '../play-world/encounters/cover.ts';

const isBike = (k: string) => k === 'bike' || k === 'scooter';
const lent = (p: Person) => (p as Person & { lent?: (() => void) | null }).lent ?? null;

const look = new THREE.Vector3(), inv = new THREE.Quaternion();
export function inSight(host: PackHost, p: { x: number; y: number; z: number }, far: number, size = 1) {
  const cam = host.ctx.camera, e = cam.position;
  if (host.indoors) return false;
  look.set(p.x - e.x, p.y + 1 - e.y, p.z - e.z);
  const d = look.length();
  if (d > far) return false;
  if (d < 5 + size) return true;
  look.applyQuaternion(inv.copy(cam.quaternion).invert());
  const depth = -look.z;
  if (depth < -size) return false;
  const up = Math.tan((cam.fov * Math.PI) / 360) * Math.max(depth, 0.5), pad = size + 1 + depth * 0.15;
  if (Math.abs(look.x) > up * cam.aspect + pad || Math.abs(look.y) > up + pad) return false;
  return d < 25 || host.sites.clearLine([e.x, e.z], [p.x, p.z]) || host.sites.clearLine([e.x + 3, e.z], [p.x, p.z]);
}

export function depart(st: Stage, p: Person, rng: Rng, speed = 1.5) {
  partEncounter(p);
  if (!st.people.includes(p) || lent(p) || departLater(p, () => depart(st, p, rng, speed))) return;
  if (st.world && (st.world.stays.has(p) || st.world.release(p))) return;
  const { sites, here } = st.host, from: XZ = [p.pos[0], p.pos[1]], a = kit.yawTo(here, from) + (rng() - 0.5) * 1.2;
  p.play('idle').face = null;
  if (p.actor) { p.goTo(sites.nearby(from, 40, 70, a), speed); return; }
  const raw = runOut(sites.graph('bike'), from, { len: 160, min: 30, dir: fwd(a), rng, away: here });
  const path = raw && walkable(sites, raw), next = path?.points[1]?.at;
  if (path && next && path.length > 20 && reachable(sites, from, next)) { p.follow(keepOff(sites, path, from), speed); return; }
  const to = [0, 1.1, -1.1, 2.2, -2.2].map((t) => add(from, fwd(a + t), 25)).find((q) => reachable(sites, from, q)) ?? straightLeg(sites, from, a);
  if (to) p.goTo(to, speed); else p.stop();
}

export function driveOff(st: Stage, r: Rover, rng: Rng, speed: number) {
  const two = isBike(r.v.kind);
  r.accel = 3; r.want = speed; r.stopAt = r.path.length;
  if (r.path.length - r.s > 80) return true;
  const at = xz(r.v), path = runOut(st.host.sites.graph(two ? 'bike' : 'legal'), at, { len: 350, min: 60, dir: fwd(r.v.yaw), rng, strict: true, wiggle: 0, centre: true });
  if (!path || path.project(at, 0, 40).d > 15) { if (r.path.length - r.s < 5) r.want = 0; return false; }
  r.reroute(two ? new Path([{ at, width: 3 }, ...path.points.filter((_q, i) => path.s[i] > 8)]) : path);
  r.laneTo = two ? 0 : Math.min(3, path.points[0].width / 4);
  return true;
}

export function yieldTo(want: number, v: Pick<Vehicle, 'yaw' | 'size'>, dx: number, dz: number, mine = 0) {
  const F = fwd(v.yaw), ahead = dx * F[0] + dz * F[1] - v.size.z / 2 - mine;
  return ahead > -1 && Math.abs(dx * F[1] - dz * F[0]) < v.size.x / 2 + 1.2 ? Math.min(want, Math.max(0, ahead - 3)) : want;
}

export class Exeunt {
  st: Stage;
  private rng: Rng;
  private hold: number;
  private stays: boolean;
  private age = 0;
  private check = 0;
  private sent = false;
  private again = 0;
  private pace = new Map<Rover, number>();

  constructor(st: Stage, rng: Rng, hold: number, stays = false) {
    this.st = st; this.rng = rng; this.hold = hold; this.stays = stays;
    if (hold <= 0) { st.strike(stays); this.go(); this.sweep(); }
  }

  private sees(p: Person) { return !p.hidden && (this.st.world ? visible(this.st.host, p.pos, 1, 0.1, FAR * 0.75) : inSight(this.st.host, p.position, p.actor ? 100 : 90)); }
  private seesCar(v: Vehicle) { return v.driver === 'player' || v === this.st.ctx.services.player.vehicle || (this.st.world ? visible(this.st.host, xz(v), v.size.z / 2, 0.1, FAR) : inSight(this.st.host, v.position, isBike(v.kind) ? 110 : 200, v.size.z / 2)); }

  private sweep() {
    const { st } = this;
    for (const p of [...st.people]) if (!this.sees(p)) st.drop(p);
    for (const v of [...st.cars]) if (!st.alive(v) || !this.seesCar(v)) { if (st.alive(v)) st.ctx.services.traffic?.release(v); st.removeCar(v); }
    if (!st.people.length && !st.cars.length && this.age > 0.4) st.clear();
  }

  private send(r: Rover, speed: number) { driveOff(this.st, r, this.rng, speed); this.pace.set(r, r.want); }

  private go() {
    const { st } = this;
    this.sent = true;
    if (!this.stays) { st.hush(); for (const v of st.cars) v.indicator = null; }
    let n = 0;
    for (const p of st.people) {
      if (!this.sees(p)) continue;
      if (this.hold <= 0) lent(p)?.();
      if (lent(p)) continue;
      if (p.actor?.vehicle) { p.alight(); continue; }
      if (this.hold > 0 && p.moving) continue;
      if (p.moving && p.path && p.cruise > 4 && p.path.length - p.s > 40) { p.stopAt = p.path.length; continue; }
      p.stop();
      if (n++ === 0 && this.hold <= 0) p.gesture('shrug');
      if (this.stays || st.world?.stays.has(p)) continue;
      p.play('idle');
      st.after(this.hold > 0 ? 0 : 0.8, () => depart(st, p, this.rng));
    }
    for (const p of st.people) if (p.moving) p.onArrive = undefined;
    for (const r of [...st.rovers]) if (this.seesCar(r.v)) this.send(r, isBike(r.v.kind) ? 6 : 10);
  }

  update(dt: number) {
    const { st } = this, me = st.ctx.services.player;
    for (const r of st.rovers) {
      const pace = this.pace.get(r) ?? (this.hold > 0 && !this.sent ? r.want : 0);
      if (pace > 0) { this.pace.set(r, pace); r.want = yieldTo(pace, r.v, me.position.x - r.v.position.x, me.position.z - r.v.position.z, me.vehicle ? me.vehicle.size.z / 2 : 0); }
    }
    st.update(dt);
    this.age += dt;
    if (!this.sent && this.age >= this.hold) this.go();
    if ((this.check -= dt) <= 0 && this.age > 0.4) { this.check = 0.4; this.sweep(); }
    if (!this.sent) return !st.gone;
    if (!st.gone && (this.again += dt) > 3) {
      this.again = 0;
      if (!this.stays) for (const p of st.people) if (!p.moving && !p.actor?.vehicle && dist(p.pos, st.host.here) < (st.world ? FAR : 90)) depart(st, p, this.rng);
      if (this.age < 120) {
        for (const r of st.rovers) { const pace = this.pace.get(r) ?? 0; if (r.arrived && pace > 0) this.send(r, pace); }
      }
    }
    return !st.gone;
  }
}

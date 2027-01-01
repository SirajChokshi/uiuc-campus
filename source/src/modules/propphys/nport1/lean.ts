import { Quaternion, Vector3 } from 'three';
import { GROUP, RAPIER, groups, type Physics } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Breakable, Breakables } from '../../world/api.ts';
import type { PropProfile } from '../api.ts';

const PROBE = groups(GROUP.all, GROUP.static);
const EVERY = 0.1, REACH = 0.25;
const STOUT = new Set(['hydrant', 'fountain', 'lamp']);

export function patience(p: PropProfile) {
  if (p.fixing === 'solid') return Infinity;
  if (p.fixing === 'loose') return p.mass <= 40 ? 0 : 0.3;
  if (STOUT.has(p.family)) return Infinity;
  return Math.min(1.5, 0.5 + p.mass / 100);
}

export function pushSpeed(p: PropProfile, M: number) {
  const first = p.bands?.[0];
  if (p.fixing === 'loose') return Math.max(0.8, (first?.speed ?? p.minSpeed ?? 0.5) * 1.3 + 0.1);
  return Math.sqrt((2 * (first?.energy ?? p.threshold)) / M) * 1.02 + 0.05;
}

type Driven = Vehicle & { ctl?: { throttle: number } };
export interface Leaning {
  profile(b: Breakable): PropProfile | undefined;
  push(b: Breakable, v: Vehicle, dx: number, dz: number, speed: number): void;
}

export class Lean {
  private ph: Physics; private set: Breakables; private to: Leaning;
  private wait = 0; private held = new Map<Breakable, number>();
  private found: Breakable[] = [];
  private boxes = new WeakMap<Vehicle, RAPIER.Cuboid>();
  private q = new Quaternion(); private f = new Vector3();
  constructor(ph: Physics, set: Breakables, to: Leaning) { this.ph = ph; this.set = set; this.to = to; }

  private meet = (c: RAPIER.Collider) => {
    const p = this.set.of(c);
    if (p && !this.found.includes(p)) this.found.push(p);
    return true;
  };

  step = (v: Vehicle, dt: number) => {
    const gas = (v as Driven).ctl?.throttle ?? v.throttle ?? 0;
    if (Math.abs(gas) < 0.2) { if (this.held.size) this.held.clear(); this.wait = 0; return; }
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const b = v.body;
    if (!b || !v.size) return;
    const t = b.translation(), rot = b.rotation(), k = Math.sign(gas);
    this.f.set(0, 0, -1).applyQuaternion(this.q.copy(rot));
    const n = Math.hypot(this.f.x, this.f.z) || 1, dx = (this.f.x / n) * k, dz = (this.f.z / n) * k;
    let box = this.boxes.get(v);
    if (!box) this.boxes.set(v, (box = new RAPIER.Cuboid(v.size.x / 2, 0.5, v.size.z / 2 + REACH / 2)));
    this.found.length = 0;
    this.ph.world.intersectionsWithShape({ x: t.x + (dx * REACH) / 2, y: t.y + 0.8, z: t.z + (dz * REACH) / 2 }, rot, box, this.meet, undefined, PROBE);
    for (const p of this.held.keys()) if (!this.found.includes(p)) this.held.delete(p);
    for (const p of this.found) {
      if ((p.x - t.x) * dx + (p.z - t.z) * dz < v.size.z / 4) continue;
      const profile = this.to.profile(p);
      if (!profile) continue;
      const need = patience(profile);
      if (need === Infinity) continue;
      const time = this.held.get(p) ?? 0;
      if (time < need) { this.held.set(p, time + EVERY); continue; }
      this.held.delete(p);
      this.to.push(p, v, dx, dz, pushSpeed(profile, Math.max(500, b.mass() || 1400)));
    }
  };
}

import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { groundAt } from '../../packs/encounters/stage.ts';
import type { Keep, QuestSet } from '../api.ts';
import { questWorld } from '../index.ts';
import { noticed, placeKey } from './scene.ts';

export interface Pin { o: THREE.Object3D; v: THREE.Vector3 | null; y: number; t: number; home?: XZ; down?: boolean }

const LIE = 0.22;

export function tumble(host: PackHost, b: Pin, dt: number) {
  const p = b.o.position, v = b.v;
  if (!v || b.down) return false;
  b.t += dt; v.y -= 16 * dt;
  const nx = p.x + v.x * dt, nz = p.z + v.z * dt;
  if (host.sites.blocked?.([nx, nz], 0.2)) { v.x *= -0.3; v.z *= -0.3; } else { p.x = nx; p.z = nz; }
  p.y += v.y * dt;
  b.o.rotation.x += dt * 9; b.o.rotation.z += dt * 5;
  if (v.y < 0 && p.y < b.y + 3) b.y = groundAt(host.ctx, p.x, p.z, b.y + 1);
  if (p.y < b.y + LIE && v.y < 0) {
    p.y = b.y + LIE; v.y *= -0.4; v.x *= 0.6; v.z *= 0.6;
    if (v.y < 1.2 || b.t > 4) {
      b.down = true;
      b.o.rotation.set(Math.PI / 2 - 0.2, b.o.rotation.y + b.t * 3, 0, 'YXZ');
      return false;
    }
  }
  return true;
}

export function strike(b: Pin, car: Vehicle, rng: () => number) {
  const k = Math.min(Math.abs(car.speed), 22) * Math.sign(car.speed), sp = (rng() - 0.5) * 8;
  b.v = b.o.position.clone().set(-Math.sin(car.yaw) * k * 1.1 + Math.cos(car.yaw) * sp, 5 + rng() * 4, -Math.cos(car.yaw) * k * 1.1 - Math.sin(car.yaw) * sp);
}

export function standUp(host: PackHost, b: Pin) {
  if (!b.home) return;
  b.y = groundAt(host.ctx, b.home[0], b.home[1]);
  b.o.position.set(b.home[0], b.y, b.home[1]);
  b.o.rotation.set(0, 0, 0, 'XYZ');
  b.v = null; b.t = 0; b.down = false;
}

interface Rack { pins: Pin[]; at: XZ; up: boolean; hidden: number; age: number; look: number }

let spare = 0;
const where = (b: Pin): XZ => [b.o.position.x, b.o.position.z];
const watched = (host: PackHost, q: Rack) => q.pins.some((b) => noticed(host, where(b), 1, 160));

export function rackNear(host: PackHost, at: XZ, r = 80): XZ | null {
  for (const s of questWorld(host.ctx).sets) {
    if (s.held || !s.key.startsWith('road:cones:')) continue;
    const q = s.get<Rack>('cones');
    if (q && dist(q.at, at) < r && !watched(host, q)) return q.at;
  }
  return null;
}

export const quiet = (host: PackHost, at: XZ) => dist(host.here, at) > 200 || !noticed(host, at, 3);

export function rack(host: PackHost, at: XZ, make: () => Pin[]) {
  const w = questWorld(host.ctx), key = placeKey('cones', at), old = w.find(key), was = old?.get<Rack>('cones');
  const busy = !!was && (old!.held || (was.pins.some((b) => b.v) && watched(host, was)));
  const opts = { key: busy ? `${key}#${++spare}` : key, area: { at, r: 6 }, layout: 'six', own: true };
  const set: QuestSet = w.take(opts);
  const show = (q: Rack) => { q.up = true; for (const b of q.pins) set.root.add(b.o); };
  const k: Keep<Rack> = {
    at: (q) => q.at, size: 8, after: 'stay', blocks: false,
    build: () => ({ pins: make(), at, up: false, hidden: 0, age: 0, look: 0 }),
    reuse: (q) => { for (const b of q.pins) standUp(host, b); q.hidden = q.age = 0; },
    drop: (q) => { for (const b of q.pins) b.o.removeFromParent(); q.up = false; },
    idle: (q, dt) => {
      for (const b of q.pins) if (b.v && !b.down) tumble(host, b, dt);
      q.age += dt;
      if ((q.look -= dt) > 0) return;
      q.look = 0.4;
      q.hidden = watched(host, q) ? 0 : q.hidden + 0.4;
      if (q.age > 2 && q.hidden > (dist(host.here, q.at) < 60 ? 3 : 0.5)) set.release('cones', 'now');
    },
  };
  const q = set.keep('cones', k);
  if (!q.up && quiet(host, at)) show(q);
  return {
    pins: q.pins,
    get up() { return q.up; },
    tend() { if (!q.up && set.get('cones') === q && (quiet(host, at) || dist(host.here, at) < 140)) show(q); },
    hold() { if (!set.held && w.find(opts.key) === set) { w.take(opts); set.keep('cones', k); } },
    done() { if (!q.up) set.release('cones', 'now'); set.done(); },
  };
}
export type Cones = ReturnType<typeof rack>;

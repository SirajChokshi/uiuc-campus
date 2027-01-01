import { yawFromDir } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';
import type { Obstacles } from '../obstacles.ts';

const BEHIND = 1.15, WIDE = 0.25;
const SLIDE = 0.3;
const TURNS = [0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2];

interface Around { obs: Obstacles; crowd: { vehicles: readonly Vehicle[] } }

type Open = (ax: number, az: number, bx: number, bz: number) => boolean;

export function outdoors(sim: Around, x: number, y: number, z: number): Open {
  const o = sim.obs, cars: Vehicle[] = [];
  for (const v of sim.crowd.vehicles) if (v.position && Math.abs(v.position.x - x) < 9 && Math.abs(v.position.z - z) < 9 && Math.abs(v.position.y - y) < 2.5 && Math.abs(v.speed || 0) < 1) cars.push(v);
  const car = (px: number, pz: number) => cars.some((v) => {
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), ox = px - v.position.x, oz = pz - v.position.z;
    return Math.abs(ox * fx + oz * fz) < (v.size?.z || 4.5) / 2 + WIDE && Math.abs(oz * fx - ox * fz) < (v.size?.x || 1.9) / 2 + WIDE;
  });
  if (o.buildingAt(x, z) || o.inWater(x, z)) return () => true;
  const seated = o.hits(x, z, WIDE);
  return (ax, az, bx, bz) => {
    if (o.crossesWall(ax, az, bx, bz)) return false;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3));
    for (let i = 1; i <= n; i++) {
      const px = ax + ((bx - ax) * i) / n, pz = az + ((bz - az) * i) / n;
      if (seated && (px - x) ** 2 + (pz - z) ** 2 < 0.5) continue;
      if (!o.free(px, pz, WIDE) || car(px, pz)) return false;
    }
    return true;
  };
}

function reach(open: Open, x: number, z: number, dx: number, dz: number, most: number) {
  if (open(x, z, x + dx * most, z + dz * most)) return most;
  let got = 0;
  for (let s = 0.3; s < most; s += 0.3) { if (!open(x + dx * got, z + dz * got, x + dx * s, z + dz * s)) break; got = s; }
  return got;
}

export function turnFall(a: Agent, open: Open) {
  const v = a.velocity, { x, z } = a.position, sp = Math.hypot(v.x, v.z);
  if (sp < 1e-3) return;
  const ux = v.x / sp, uz = v.z / sp, want = sp * SLIDE + BEHIND;
  let most = reach(open, x, z, ux, uz, want), dx = ux, dz = uz;
  if (most >= want) return;
  if (most < BEHIND + 0.3) for (const t of TURNS) {
    const c = Math.cos(t), s = Math.sin(t), tx = ux * c - uz * s, tz = ux * s + uz * c, r = reach(open, x, z, tx, tz, want);
    if (r > most + 0.3) { most = r; dx = tx; dz = tz; }
    if (most >= BEHIND + 0.6) break;
  }
  const k = Math.min(sp, Math.max(0, most - BEHIND) / SLIDE);
  v.x = dx * k; v.z = dz * k;
  a.face = a.yaw = yawFromDir(-dx, -dz);
}

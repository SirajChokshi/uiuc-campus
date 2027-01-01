import { yawForward } from '../../../core/geo.ts';

interface Box { x: number; z: number; vx: number; vz: number; hw: number; hl: number; yaw: number; stop?: boolean; peer?: boolean }
interface Car { x: number; z: number; yaw: number; speed: number; hw: number; hl: number }

export function sink(x: number, z: number, yaw: number, hw: number, hl: number, b: Box, out?: { x: number; z: number }) {
  const dx = b.x - x, dz = b.z - z, R = hl + b.hl + hw + b.hw;
  if (dx * dx + dz * dz > R * R) return 0;
  const [fx, fz] = yawForward(yaw), [gx, gz] = yawForward(b.yaw);
  let depth = Infinity, ox = 0, oz = 0;
  for (let i = 0; i < 4; i++) {
    const ax = i === 0 ? fx : i === 1 ? -fz : i === 2 ? gx : -gz, az = i === 0 ? fz : i === 1 ? fx : i === 2 ? gz : gx;
    const ra = hl * Math.abs(ax * fx + az * fz) + hw * Math.abs(az * fx - ax * fz);
    const rb = b.hl * Math.abs(ax * gx + az * gz) + b.hw * Math.abs(az * gx - ax * gz);
    const s = dx * ax + dz * az, o = ra + rb - Math.abs(s);
    if (o <= 0) return 0;
    if (o < depth) { depth = o; const k = s > 0 ? -1 : 1; ox = ax * k; oz = az * k; }
  }
  if (out) { out.x = ox; out.z = oz; }
  return depth;
}

const push = { x: 0, z: 0 };
const GIVE = 0.12;

export function fend(c: Car, px: number, pz: number, pyaw: number, bodies: readonly Box[], dt: number, free?: (x: number, z: number) => boolean) {
  let held = false;
  const hw = c.hw - GIVE, hl = c.hl - GIVE;
  for (const b of bodies) {
    if (b.stop || b.peer || b.hl < 1) continue;
    const now = sink(c.x, c.z, c.yaw, hw, hl, b, push);
    if (now <= 0) continue;
    let nx = push.x, nz = push.z, depth = now;
    const was = sink(px, pz, pyaw, hw, hl, b, push);
    if (now > was + 1e-4) {
      const [fx, fz] = yawForward(pyaw), dir = c.speed < 0 ? -1 : 1;
      const step = Math.hypot(c.x - px, c.z - pz);
      let tx = -nz, tz = nx;
      if (tx * fx * dir + tz * fz * dir < 0) { tx = -tx; tz = -tz; }
      const along = (tx * fx + tz * fz) * dir;
      const sx = px + tx * step * along, sz = pz + tz * step * along;
      if (sink(c.x, c.z, pyaw, hw, hl, b) <= was + 1e-4) c.yaw = pyaw;
      else if (along > 0.6 && sink(sx, sz, pyaw, hw, hl, b) <= was + 1e-4 && (!free || free(sx, sz))) {
        c.x = sx; c.z = sz; c.yaw = pyaw; c.speed *= Math.exp(-dt * 2);
      } else if (c.speed > 6 && glance(c, px, pz, pyaw, b, bodies, free)) {
      } else {
        c.x = px; c.z = pz; c.yaw = pyaw;
        c.speed = dir * Math.min(Math.abs(c.speed), Math.max(0, (b.vx * fx + b.vz * fz) * dir));
        held = true;
      }
      depth = sink(c.x, c.z, c.yaw, hw, hl, b, push);
      nx = push.x; nz = push.z;
    }
    if (depth > 0.02) {
      const k = Math.min(depth, 2.5 * dt), ex = c.x + nx * k, ez = c.z + nz * k;
      if (!free || free(ex, ez)) { c.x = ex; c.z = ez; }
    }
  }
  return held;
}

export function grazes(c: Car, x: number, z: number, yaw: number, b: Box) {
  if (b.stop || b.peer || b.hl < 1 || c.speed > 8) return false;
  return sink(x, z, yaw, c.hw - GIVE, c.hl - GIVE, b) <= sink(c.x, c.z, c.yaw, c.hw - GIVE, c.hl - GIVE, b);
}

function glance(c: Car, px: number, pz: number, pyaw: number, b: Box, bodies: readonly Box[], free?: (x: number, z: number) => boolean) {
  const hw = c.hw - GIVE, hl = c.hl - GIVE, [fx, fz] = yawForward(pyaw);
  const side = -(b.x - px) * fz + (b.z - pz) * fx, k = side > 0 ? -1 : 1;
  const step = Math.hypot(c.x - px, c.z - pz);
  for (const f of [1, 0.6]) {
    for (let o = 0.1; o <= 0.75; o += 0.13) {
      const x = px + fx * step * f - fz * o * k, z = pz + fz * step * f + fx * o * k;
      if (sink(x, z, pyaw, hw, hl, b) > 0) continue;
      if (free && !free(x, z)) return false;
      if (bodies.some((q) => q !== b && !q.stop && q.hl >= 1 && sink(x, z, pyaw, hw, hl, q) > 0)) return false;
      c.x = x; c.z = z; c.yaw = pyaw;
      c.speed *= f < 1 ? 0.9 : 0.97 - o * 0.15;
      return true;
    }
  }
  return false;
}

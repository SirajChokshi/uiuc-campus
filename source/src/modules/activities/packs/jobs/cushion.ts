import type { Vehicle } from '../../../vehicles/api.ts';

export const CUSHION = 9;

export interface Box { x: number; z: number; fx: number; fz: number; hw: number; hl: number; vx: number; vz: number }

export function clearance(a: Box, b: Box) {
  const dx = b.x - a.x, dz = b.z - a.z;
  let gap = -Infinity, nx = 1, nz = 0;
  for (const [ax, az] of [[a.fx, a.fz], [-a.fz, a.fx], [b.fx, b.fz], [-b.fz, b.fx]]) {
    const reach = Math.abs(ax * a.fx + az * a.fz) * a.hl + Math.abs(az * a.fx - ax * a.fz) * a.hw + Math.abs(ax * b.fx + az * b.fz) * b.hl + Math.abs(az * b.fx - ax * b.fz) * b.hw;
    const d = dx * ax + dz * az, g = Math.abs(d) - reach;
    if (g > gap) { gap = g; const s = d < 0 ? -1 : 1; nx = ax * s; nz = az * s; }
  }
  return { gap, nx, nz };
}

export function meeting(a: Box, b: Box, dt: number) {
  const c = clearance(a, b), closing = (a.vx - b.vx) * c.nx + (a.vz - b.vz) * c.nz, near = c.gap < 0.4;
  if (!near) {
    if (closing <= 1.5 || c.gap > closing * (dt + 0.08) + 0.6) return null;
    const t = c.gap / closing + 0.06, wide = { ...a, hw: a.hw + 0.4, x: a.x + (a.vx - b.vx) * t, z: a.z + (a.vz - b.vz) * t };
    if (clearance(wide, b).gap > 0.4) return null;
  }
  return { nx: c.nx, nz: c.nz, closing };
}

export function soften(b: Box, nx: number, nz: number, closing: number) {
  const excess = Math.max(0, closing - CUSHION), fore = nx * b.fx + nz * b.fz;
  const room = Math.max(0, (fore > 0.5 ? 32 : 14) - (b.vx * nx + b.vz * nz));
  const give = Math.min(room, excess * 0.7), take = excess - give;
  return { ax: -nx * take, az: -nz * take, bx: nx * give, bz: nz * give };
}

const live = (v: Vehicle) => (v.body?.isValid() && v.body.isDynamic() ? v.body : null);

function boxOf(v: Vehicle): Box {
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), body = live(v), u = body?.linvel();
  const p = body ? body.translation() : v.position;
  return { x: p.x, z: p.z, fx, fz, hw: v.size.x / 2, hl: v.size.z / 2, vx: u ? u.x : fx * v.speed, vz: u ? u.z : fz * v.speed };
}

const push = (body: NonNullable<Vehicle['body']>, x: number, z: number) => { const u = body.linvel(); body.setLinvel({ x: u.x + x, y: u.y, z: u.z + z }, true); };

function follow(v: Vehicle) {
  const b = v.body;
  if (!v.kinematic || !b?.isValid() || b.isDynamic()) return;
  const p = v.position;
  b.setTranslation(p, true); b.setRotation(v.object.quaternion, true);
  b.setNextKinematicTranslation(p); b.setNextKinematicRotation(v.object.quaternion);
}

export class Cushion {
  private contact = -1; private back = 0; private loose = false;

  step(chaser: Vehicle, other: Vehicle, dt: number, loosen: () => void): number {
    if (other.kinematic) {
      if (this.loose) this.back = 0.4;
      if (this.back > 0) { this.back -= dt; follow(other); }
    }
    this.loose = !other.kinematic;
    const A = chaser.position, B = other.position, me = live(chaser);
    if (this.contact >= 0) this.contact += dt;
    if (!me || Math.abs(A.x - B.x) > 20 || Math.abs(A.z - B.z) > 20 || Math.abs(A.y - B.y) > 2.5) return 0;
    const a = boxOf(chaser), b = boxOf(other), m = meeting(a, b, dt);
    if (!m) { if (this.contact > 1) this.contact = -1; return 0; }
    const pace = a.vx * a.fx + a.vz * a.fz, behind = m.nx * a.fx + m.nz * a.fz > 0.5;
    let them = live(other);
    if (!them) {
      if (m.closing <= 1.5 && pace < 4) return 0;
      loosen(); them = live(other); this.loose = !!them;
    }
    let blow = 0;
    let closing = m.closing;
    if (m.closing > CUSHION) {
      const s = soften(b, m.nx, m.nz, m.closing);
      if (them) { push(them, s.bx, s.bz); push(me, s.ax, s.az); } else push(me, s.ax - s.bx, s.az - s.bz);
      blow = m.closing;
      closing = CUSHION;
    }
    if (this.contact < 0 && them && behind && pace > 8 && closing > -1) {
      const k = closing + 3, on = m.nx * b.fx + m.nz * b.fz > 0.6 ? 0.5 : 0;
      push(them, m.nx * k * on, m.nz * k * on); push(me, -m.nx * k * (1 - on), -m.nz * k * (1 - on));
      this.contact = 0; closing = -3; blow = Math.max(m.closing, 4);
    }
    if (them && this.contact > 0.6 && behind && pace > 8 && closing > -2) {
      const part = Math.min(2 + closing, 20 * dt);
      push(me, -m.nx * part, -m.nz * part);
    }
    return blow;
  }
}

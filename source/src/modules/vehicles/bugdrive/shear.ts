import { Quaternion, Vector3 } from 'three';
import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import { clamp, type Exchange, type Moving, type Slab } from '../impact/boxes.ts';
import type { Car } from '../vehicle.ts';

const FROM = 0.5, TO = 1.0;
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;

const reach = (s: Slab, ax: number, az: number) => s.hl * Math.abs(s.fx * ax + s.fz * az) + s.hw * Math.abs(-s.fz * ax + s.fx * az);

export interface Shear {
  k: number;
  tx: number; tz: number; nx: number; nz: number;
  mine: number;
}

function shear(m: Moving, o: Moving, e: Exchange, first: boolean): { S: Shear; e: Exchange } | null {
  const rvx = m.vx - o.vx, rvz = m.vz - o.vz, rel = Math.hypot(rvx, rvz);
  if (rel < 5 || e.closing < rel * 0.8 || Math.hypot(m.vx, m.vz) < rel * 0.6) return null;
  const tx = rvx / rel, tz = rvz / rel;
  if (Math.abs(m.fx * tx + m.fz * tz) < 0.95) return null;
  const lie = Math.abs(o.fx * tx + o.fz * tz);
  if (lie < 0.95 && lie > 0.3) return null;
  const dx = o.x - m.x, dz = o.z - m.z, s = -tz * dx + tx * dz > 0 ? -1 : 1, nx = -tz * s, nz = tx * s;
  if (dx * tx + dz * tz < m.hl * 0.8) return null;
  const gap = reach(m, nx, nz) + reach(o, nx, nz) + dx * nx + dz * nz;
  if (gap >= TO) return null;
  const k = clamp((gap - FROM) / (TO - FROM), 0, 1);
  const full = Math.hypot(first ? e.ax : e.bx, first ? e.az : e.bz) || 1, low = Math.min(1, (0.23 * rel) / full), f = low + (1 - low) * k;
  const mine = clamp(o.mass / (m.mass + o.mass), 0.3, 0.8), part = 3 * clamp((1 - k) * 2.5, 0, 1);
  const mx = nx * part * mine * 2, mz = nz * part * mine * 2, ox = -nx * part * (1 - mine) * 2, oz = -nz * part * (1 - mine) * 2;
  const [ax, az, bx, bz] = first ? [mx, mz, ox, oz] : [ox, oz, mx, mz];
  const turn = f;
  return {
    S: { k, tx, tz, nx, nz, mine },
    e: { closing: e.closing, ax: e.ax * f + ax, az: e.az * f + az, bx: e.bx * f + bx, bz: e.bz * f + bz, aspin: e.aspin * (first ? f : turn), bspin: e.bspin * (first ? turn : f) },
  };
}

export function shearOf(v: Car, o: Car, a: Moving, b: Moving, e: Exchange) {
  const first = v.driver === 'player', them = first ? o : v;
  if ((!first && o.driver !== 'player') || v.trailer || o.trailer || them.owner === 'activities' || them.spec.mass < 800 || (first ? v : o).spec.mass < 800) return null;
  return first ? shear(a, b, e, true) : shear(b, a, e, false);
}

const fwd = new Vector3(), q = new Quaternion(), at = { x: 0, y: 0, z: 0 }, from = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
function slab(v: Car): Slab {
  const p = v.body!.translation();
  fwd.set(0, 0, -1).applyQuaternion(q.copy(v.body!.rotation()));
  const l = Math.hypot(fwd.x, fwd.z) || 1;
  return { x: p.x, z: p.z, fx: fwd.x / l, fz: fwd.z / l, hw: v.spec.w / 2, hl: v.spec.l / 2 };
}

export class Shearing {
  private p: Physics;
  private live: { S: Shear; me: Car; o: Car; left: number; pace: number } | null = null;
  constructor(p: Physics) { this.p = p; }

  start(S: Shear, me: Car, o: Car) {
    const l = me.body!.linvel();
    this.live = { S, me, o, left: 0.3, pace: l.x * S.tx + l.z * S.tz };
  }
  drop(v: Car) { if (this.live && (this.live.me === v || this.live.o === v)) this.live = null; }

  private move(v: Car, nx: number, nz: number, by: number) {
    const b = v.body!, p = b.translation();
    from.x = p.x; from.y = p.y + 0.7; from.z = p.z; dir.x = nx; dir.z = nz;
    if (this.p.raycast(from, dir, reach(slab(v), nx, nz) + 0.3, SOLID, b)) return false;
    at.x = p.x + nx * by; at.y = p.y; at.z = p.z + nz * by;
    b.setTranslation(at, true);
    return true;
  }

  private blocked = false;
  private hull!: RAPIER.Collider;
  private other!: RAPIER.RigidBody;
  private look = (c: RAPIER.Collider) => {
    if (this.blocked || !((c.collisionGroups() >>> 16) & SOLID) || c.parent() === this.other) return;
    this.p.world.contactPair(this.hull, c, (m) => { if (m.numContacts() && Math.abs(m.normal().y) < 0.6) this.blocked = true; });
  };

  step(v: Car, dt: number) {
    const L = this.live;
    if (!L || L.me !== v) return;
    const { S, me, o } = L;
    if ((L.left -= dt) <= 0 || S.k > 0.9 || !o.alive || !o.chassis || !o.body?.isValid() || me.driver !== 'player') { this.live = null; return; }
    const a = slab(me), b = slab(o), dx = b.x - a.x, dz = b.z - a.z;
    const gap = reach(a, S.nx, S.nz) + reach(b, S.nx, S.nz) + dx * S.nx + dz * S.nz + 0.05;
    if (gap <= 0 || gap > TO + 0.6 || dx * S.tx + dz * S.tz < 0) { this.live = null; return; }
    this.blocked = false; this.hull = me.body!.collider(0); this.other = o.body;
    this.p.world.contactPairsWith(this.hull, this.look);
    if (this.blocked) { this.live = null; return; }
    const by = Math.min(gap, 0.14);
    const moved = this.move(o, -S.nx, -S.nz, by * (1 - S.mine));
    this.move(me, S.nx, S.nz, moved ? by * S.mine : by);
    const c = me.body!, l = c.linvel(), more = L.pace - (l.x * S.tx + l.z * S.tz);
    if (more > 0) { at.x = l.x + S.tx * more; at.y = l.y; at.z = l.z + S.tz * more; c.setLinvel(at, true); }
    L.pace -= 4 * dt;
  }
}

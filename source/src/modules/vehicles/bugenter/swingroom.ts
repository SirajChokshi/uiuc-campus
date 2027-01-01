import { GROUP, type Physics, type V3 } from '../../../core/physics.ts';
import { layoutFor, type DoorPlan } from '../dooranim/layout.ts';
import type { Car } from '../vehicle.ts';

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const GAP = 0.1;
const STEP = 0.15;
const CRACK = 0.06;

export function swingRoom(physics: Physics | undefined, v: Car, d: DoorPlan): number {
  const full = Math.abs(d.angle), len = d.z1 - d.hz;
  if (!physics?.raycast || d.slide || !(full > 0) || !(len > 0.2)) return 1;
  const q = v.object.quaternion;
  if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.8) return 1;
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), own = v.body?.isValid() ? v.body : undefined;
  const ox = d.side * c, oz = -d.side * s, bx = s, bz = c;
  const hx = v.position.x + d.hx * c + d.hz * s, hz = v.position.z - d.hx * s + d.hz * c;
  const reach = len + GAP, wide = len * Math.sin(Math.min(full, Math.PI / 2)) + GAP;
  const from: V3 = { x: 0, y: 0, z: 0 }, dir: V3 = { x: 0, y: 0, z: 0 };
  let most = full;

  const cast = (o: number, a: number, o2: number, a2: number) => {
    const l = Math.hypot(o2 - o, a2 - a);
    from.x = hx + ox * o + bx * a; from.z = hz + oz * o + bz * a;
    dir.x = (ox * (o2 - o) + bx * (a2 - a)) / l; dir.z = (oz * (o2 - o) + bz * (a2 - a)) / l;
    const hit = physics.raycast(from, dir, l, SOLID, own);
    if (!hit || hit.dist <= 0 || hit.normal.y > 0.7) return;
    const po = o + ((o2 - o) * hit.dist) / l, pa = a + ((a2 - a) * hit.dist) / l, r = Math.hypot(po, pa);
    if (r > reach) return;
    most = Math.min(most, Math.atan2(po, pa) - Math.asin(Math.min(1, GAP / Math.max(r, GAP))));
  };

  const low = Math.max(0.7, d.seat[1] + 0.15);
  for (const h of [low, low + 0.3]) {
    from.y = v.position.y + h;
    for (let a = len; a > 0.2; a -= STEP) cast(0, a, Math.min(wide, Math.sqrt(reach * reach - a * a)), a);
    for (const r of [len * 0.6, len]) {
      const n = 3;
      for (let i = 0; i < n && (full * i) / n < most; i++) {
        const t0 = (full * i) / n, t1 = (full * (i + 1)) / n;
        cast(r * Math.sin(t0), r * Math.cos(t0), r * Math.sin(t1), r * Math.cos(t1));
      }
    }
  }
  return most >= full ? 1 : Math.max(CRACK, most / full);
}

const CRAMPED = 0.5, ROOMY = 0.75;

export function roomierSide(physics: Physics | undefined, v: Car): number {
  if (!physics?.raycast || !v.model || v.spec.l >= 7 || Math.abs(v.speed) > 3) return 0;
  const L = layoutFor(v.model, v.kind), side = Math.sign(v.object.getObjectByName('anchor_exit')?.position.x ?? 0) || -1;
  const own = L.doors.find((d) => !d.row && d.side === side), far = L.doors.find((d) => !d.row && d.side === -side);
  if (!own || !far || v.seat.x * side < 0.2) return 0;
  if (swingRoom(physics, v, own) >= CRAMPED || swingRoom(physics, v, far) < ROOMY) return 0;
  const cabin = v.cabin;
  if (cabin) for (const { seat } of cabin.claimed) if (seat && !seat.rear && seat.at.x * side < 0) return 0;
  return -side;
}

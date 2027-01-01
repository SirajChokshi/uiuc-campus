import { GROUP, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import { clamp } from '../roadlife/rules.ts';
import { frame, spot } from '../roadlife/state.ts';

const CHEST = 1.2, KNEE = 0.65;
const ROUND_POST = [0.6], ROUND_LOW = [0.8, 1.6];
const AMBIENT = new Set(['vehicles', 'traffic', 'garage']);

interface Ride { position: V3; yaw: number; owner: string; spec: { w: number; l: number; two?: boolean } }

export function wayIn(ph: Pick<Physics, 'raycast'>, p: V3, v: Ride) {
  const hw = v.spec.w / 2, hl = v.spec.l / 2;
  const near = (q: V3) => { const [lx, lz] = frame(v, q.x, q.z); return spot(v, clamp(lx, -hw, hw), 0, clamp(lz, -hl, hl)); };
  const to = near(p), ex = to.x - p.x, ez = to.z - p.z, e = Math.hypot(ex, ez);
  if (e <= 0.3) return true;
  const ray = (a: V3, b: V3, y: number, mask: number) => {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    return d < 0.05 ? null : ph.raycast({ x: a.x, y, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d, mask);
  };
  const high = ray(p, to, p.y + CHEST, GROUP.static);
  if (high && high.dist <= 0) return true;
  const low = !high;
  if (low && (v.spec.two || !AMBIENT.has(v.owner) || Math.abs(v.position.y - p.y) > 0.5)) return true;
  const y = low ? Math.max(p.y, v.position.y) + KNEE : p.y + CHEST, mask = low ? GROUP.static | GROUP.prop : GROUP.static;
  const hit = high ?? ray(p, to, y, mask);
  if (!hit || hit.dist <= 0) return true;
  if (high && high.collider.shapeType() !== RAPIER.ShapeType.Cylinder) return false;
  const knee = Math.max(p.y, v.position.y) + KNEE, chest = p.y + CHEST, any = GROUP.static | GROUP.prop;
  const open = (a: V3, b: V3) => !ray(a, b, knee, any) && !ray(a, b, chest, GROUP.static);
  for (const k of low ? ROUND_LOW : ROUND_POST) for (const s of [k, -k]) {
    const out = { x: p.x - (ez / e) * s, y: p.y, z: p.z + (ex / e) * s };
    if (open(p, out) && open(out, near(out))) return true;
  }
  return false;
}

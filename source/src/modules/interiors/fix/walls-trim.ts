import type { XZ } from '../../../core/data.ts';
import { TrimFace, type ArchRole, type Trim } from '../arch.ts';
import { HALF, type Plan, type PRoom, type Wall } from '../plan.ts';

const away = (w: Wall, p: XZ): XZ => (w.a === p ? [w.dx, w.dz] : [-w.dx, -w.dz]);
const inner = (w: Wall) => w.left >= 0 && w.right >= 0;

export function runsOn(plan: Plan, w: Wall, p: XZ, i: number): boolean {
  if (!inner(w)) return false;
  const u = away(w, p);
  return plan.rooms[i].walls.some((o) => {
    if (o === w || (o.a !== p && o.b !== p) || !inner(o)) return false;
    const v = away(o, p);
    return u[0] * v[0] + u[1] * v[1] < -0.995;
  });
}

class JoinedFace extends TrimFace {
  private len: number; private lo: boolean; private hi: boolean;
  constructor(t: Trim, r: PRoom, w: Wall, yaw: number, zf: number, sg: number, lo: boolean, hi: boolean) {
    super(t, r, w.a[0], w.a[1], yaw, zf, sg);
    this.len = w.len; this.lo = lo; this.hi = hi;
  }
  override run(role: ArchRole, a: number, b: number, y: number, o: { hang?: boolean; tall?: number; max?: number } = {}) {
    const a1 = this.lo && Math.abs(a - HALF) < 1e-6 ? 0 : a, b1 = this.hi && Math.abs(b - (this.len - HALF)) < 1e-6 ? this.len : b;
    return super.run(role, a1, b1, y, o) ?? (a1 !== a || b1 !== b ? super.run(role, a, b, y, o) : null);
  }
}

export function trimFace(plan: Plan, t: Trim, r: PRoom, w: Wall, yaw: number, zf: number, sg: number): TrimFace {
  const lo = runsOn(plan, w, w.a, r.i), hi = runsOn(plan, w, w.b, r.i);
  return lo || hi ? new JoinedFace(t, r, w, yaw, zf, sg, lo, hi) : new TrimFace(t, r, w.a[0], w.a[1], yaw, zf, sg);
}

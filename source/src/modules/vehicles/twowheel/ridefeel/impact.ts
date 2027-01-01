interface Blow { x: number; z: number; dx: number; dz: number }

export function impactOf(force: number, mx: number, mz: number, o?: Blow) {
  const closing = Math.hypot(mx - (o?.x ?? 0), mz - (o?.z ?? 0));
  return Math.max(Math.min(closing, force * (o ? 1.8 : 1.2)), force * 0.7);
}

export function rammedBy(mx: number, mz: number, o: Blow) {
  const d = Math.hypot(o.dx, o.dz) || 1, theirs = -(o.x * o.dx + o.z * o.dz) / d, ours = (mx * o.dx + mz * o.dz) / d;
  return theirs > 3 && theirs > ours;
}

type P2 = { x: number; z: number };
interface Leaf { motion: string; side: string; hinge: P2; center: P2; length: number }
interface Doored { doors?: { near(x: number, z: number): Leaf | null } }

const ROOM = 0.3;
const MOST = 0.7;
const HOLD = 0.2, HOME = 0.55;

const NONE: Readonly<P2> = { x: 0, z: 0 };

export function clearOfSwing(v: Doored, seat: P2, at: P2): Readonly<P2> {
  const d = v.doors?.near(seat.x, seat.z);
  if (!d || d.motion !== 'swing') return NONE;
  const side = d.side === 'right' ? 1 : -1;
  if (at.x * side <= 0) return NONE;
  const reach = d.center.z + d.length / 2 - d.hinge.z, need = reach + ROOM;
  const out = (at.x - d.hinge.x) * side, back = at.z - d.hinge.z;
  if (reach <= 0 || Math.hypot(out, back) >= need) return NONE;
  const o = Math.min(0.15, need - Math.hypot(out, back)), b = Math.sqrt(Math.max(0, need * need - (out + o) ** 2)) - back;
  const k = Math.min(1, MOST / Math.hypot(o, b));
  return { x: side * o * k, z: b * k };
}

export function aside(seated: number) {
  const t = Math.min(1, Math.max(0, (seated - HOLD) / (HOME - HOLD)));
  return 1 - t * t * (3 - 2 * t);
}

export function standClear(v: Doored, o: readonly number[], e: [number, number]) {
  const by = clearOfSwing(v, { x: o[0], z: o[2] }, { x: e[0], z: e[1] });
  e[0] += by.x; e[1] += by.z;
}

export function stepAside(at: P2, end: { lx: number; lz: number }, stood: P2 | null | undefined, u: number) {
  if (!stood) return;
  const by = aside(1 - u);
  at.x += (end.lx - at.x - Math.sign(end.lx - at.x) * Math.abs(stood.x)) * by; at.z += (end.lz - at.z - stood.z) * by;
}

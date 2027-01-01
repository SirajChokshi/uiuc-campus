interface Roads { roadAt(x: number, z: number, margin?: number): { dx: number; dz: number } | undefined }
interface Leader { x: number; z: number; hx: number; hz: number }

export function inLane(net: Roads, t: Leader, x: number, z: number) {
  const s = net.roadAt(x, z, 0.4);
  return !!s && Math.abs(s.dx * t.hx + s.dz * t.hz) > 0.6 && !net.roadAt(t.x, t.z);
}

export const leftInRoad = (net: Roads, t: { x: number; z: number }, p: { x: number; z: number }) => !!net.roadAt(p.x, p.z) && !net.roadAt(t.x, t.z);

export function offLane(net: Roads, t: Leader, k: number, back: number, nth: number): [number, number][] {
  if (!inLane(net, t, t.x - t.hx * back - t.hz * k, t.z - t.hz * back + t.hx * k)) return [];
  const side = Math.abs(k), b = Math.min(back, 0);
  return [[1.1, b - 1.6], [-side - 1.1 - nth * 1.1, back + 0.8], [-side * 0.9, back - 2.6], [-side, back + 2.8], [1.1, 2.4 + nth * 1.3]];
}


interface P3 { x: number; y: number; z: number }

export const homeSeat = { on: false, at: { x: 0, y: 0, z: 0 }, yaw: 0, look: { x: 0, y: 0, z: 0 } };
export const carrier = { ready: false };

export function carryHomeSeat(at: P3, yaw: number, look: P3) {
  if (!carrier.ready) return false;
  const s = homeSeat;
  s.on = true; s.yaw = yaw;
  s.at.x = at.x; s.at.y = at.y; s.at.z = at.z;
  s.look.x = look.x; s.look.y = look.y; s.look.z = look.z;
  return true;
}

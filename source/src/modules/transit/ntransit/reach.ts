import { SHELTER_DEPTH, type ShelterSpot, type Site } from '../layout.ts';

const INSIDE = 3;
const SPREAD = 80;

const spot = { x: 0, z: 0 };

function off(b: ShelterSpot, x: number, z: number) {
  const rx = x - b.sx, rz = z - b.sz, hu = b.shelter / 2, hv = SHELTER_DEPTH / 2;
  const u = rx * b.sdx + rz * b.sdz, v = rz * b.sdx - rx * b.sdz;
  const cu = Math.max(-hu, Math.min(hu, u)), cv = Math.max(-hv, Math.min(hv, v));
  spot.x = b.sx + b.sdx * cu - b.sdz * cv; spot.z = b.sz + b.sdz * cu + b.sdx * cv;
  return Math.hypot(u - cu, v - cv);
}

function measure(s: Site, x: number, z: number) {
  let d = Math.hypot(s.x - x, s.z - z), px = s.x, pz = s.z;
  if (s.shelter > 0 && d > INSIDE && d < SPREAD) {
    for (let k = -1; k < s.more.length; k++) {
      const b = k < 0 ? s : s.more[k];
      if (!(b.shelter > 0)) continue;
      const e = off(b, x, z) + INSIDE;
      if (e < d) { d = e; px = spot.x; pz = spot.z; }
    }
  }
  spot.x = px; spot.z = pz;
  return d;
}

export const stopGap = (s: Site, x: number, z: number) => measure(s, x, z);

export function stopPoint(s: Site | null, x: number, z: number) {
  if (!s) return { x: 0, z: 0 };
  measure(s, x, z);
  return { x: spot.x, z: spot.z };
}

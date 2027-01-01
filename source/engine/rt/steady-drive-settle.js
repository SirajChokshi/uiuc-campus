

const ARRIVED = 20, AWAY = 10;

export const steadyDriveOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadydrive') !== '0';

export function settleLeave(on = steadyDriveOn()) {
  let sx = 0, sz = 0, px = 0, pz = 0, pt = 0, armed = false, driven = 0, near = 0;
  return {
    begin(x, z) { sx = x; sz = z; armed = false; driven = 0; },
    left(x, z, t) {
      if (!on) return false;
      const d = Math.hypot(x - sx, z - sz);
      if (!armed) {
        if (d < ARRIVED) { armed = true; driven = 0; near = d; px = x; pz = z; pt = t; }
        return false;
      }
      const dt = t - pt, s = Math.hypot(x - px, z - pz);
      if (s > 2.5 && s > 90 * Math.max(dt, 1 / 60)) { driven = 0; near = d; }
      else if (s > 0.01) driven += s;
      if (d < near) near = d;
      px = x; pz = z; pt = t;
      return driven > AWAY && d - near > AWAY;
    },
  };
}

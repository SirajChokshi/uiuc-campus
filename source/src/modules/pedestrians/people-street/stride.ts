
interface Runner { position: { x: number; z: number }; speed: number }
interface Shown { vx: number; vz: number; want: number; share: number }
const shown = new WeakMap<Runner, Shown>();

export function strideOf(c: Runner, nx: number, nz: number, dt: number) {
  if (dt <= 0) return c.speed;
  let s = shown.get(c);
  if (!s) shown.set(c, (s = { vx: 0, vz: 0, want: 0, share: 1 }));
  const vx = (nx - c.position.x) / dt, vz = (nz - c.position.z) / dt, k = Math.min(1, dt * 6);
  s.vx += (vx - s.vx) * k; s.vz += (vz - s.vz) * k; s.want += (c.speed - s.want) * k;
  const now = c.speed > 0.4 && s.want > 0.1 ? Math.min(1, Math.hypot(vx, vz) / c.speed, Math.hypot(s.vx, s.vz) / s.want) : 1;
  s.share += (now - s.share) * Math.min(1, dt * (now < s.share ? 6 : 10));
  return s.share > 0.6 ? c.speed : s.share < 0.25 ? 0 : c.speed * s.share;
}

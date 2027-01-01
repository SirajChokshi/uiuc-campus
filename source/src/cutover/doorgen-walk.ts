
import type { Any } from './api.ts';

const BEYOND = 3, ASIDE = 10;

export const walkStats = { joined: 0, dropped: 0, carved: 0 };

const off = (a: { x: number; z: number }, b: { x: number; z: number }, x: number, z: number) => {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz, k = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l)) : 0;
  return Math.hypot(x - a.x - dx * k, z - a.z - dz * k);
};

export function strayed(d: Any, x: number, z: number) {
  const w = d.way, h = d.in;
  if (w.guide?.out && w.guide?.in) {
    const end = (l: Any) => ({ x: l.x + l.nx * l.len, z: l.z + l.nz * l.len });
    return Math.min(off(w.guide.out, end(w.guide.out), x, z), off(w.guide.in, end(w.guide.in), x, z)) > BEYOND + Math.max(Math.abs(w.guide.out.lean || 0), Math.abs(w.guide.in.lean || 0));
  }
  const dx = x - h.x, dz = z - h.z, t = dx * h.nx + dz * h.nz;
  return t > w.out + BEYOND || t < -w.in - BEYOND || Math.abs(dz * h.nx - dx * h.nz) > ASIDE;
}

export function joinWalk(W: Any, carve: ((c: Any) => unknown) | null): boolean {
  if (!W || W.doorgenWalk || typeof W.follow !== 'function' || typeof W.close !== 'function' || typeof W.admit !== 'function') return !!W?.doorgenWalk;
  W.doorgenWalk = true;
  const follow = W.follow, admit = W.admit;
  W.follow = function (this: Any, dt: number) {
    const d = this.now, f = this.ctx?.services?.player?.body?.feet;
    if (d?.way?.held && f && !this.busy && !this.lane?.taken && strayed(d, f.x, f.z)) {
      walkStats.dropped++;
      d.way.held = false; this.close();
      return;
    }
    return follow.call(this, dt);
  };
  if (carve) W.admit = function (this: Any, h: Any) {
    const ok = admit.call(this, h);
    if (ok && h?.R && h.f && h.st) {
      walkStats.carved++;
      Promise.resolve(carve({ building: h.R.b, level: h.f.level, floorY: h.st.y, height: h.st.plan?.height, interior: h.R.L })).catch(() => {});
    }
    return ok;
  };
  walkStats.joined++;
  return true;
}

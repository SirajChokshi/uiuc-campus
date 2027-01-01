import { clamp } from '../util.ts';

export function swing(h: { hx: number; hz: number }, x: number, z: number, max: number) {
  const cur = Math.atan2(h.hz, h.hx);
  let d = Math.atan2(z, x) - cur;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const a = cur + clamp(d, -max, max);
  h.hx = Math.cos(a); h.hz = Math.sin(a);
}

export function slot(n: number, gap: number, speed: number, player: boolean, indoors: boolean, out: { side: number; back: number }) {
  const pair = Math.floor(n / 2) % 3, outer = n % 2;
  if (indoors) { out.side = 0.8 - outer * 0.5; out.back = 1.3 + (n % 4) * 1.1; return out; }
  if (gap > 6) { out.side = 1.2 + outer * 1.4; out.back = gap * 0.95 + pair * 1.8; return out; }
  out.side = clamp(gap * 0.85, 1.5, 3.2) + outer * 1.2 + pair * 0.5;
  const lead = player ? -clamp(0.5 + (speed - 1.2) * 0.35, 0.7, 2.2) : gap * 0.2;
  out.back = lead + outer * 0.9 + pair * 2.4;
  return out;
}

interface Motion { x: number; z: number; vx: number; vz: number }

const V = { x: 0, z: 0 };
export function pursue(t: Motion, me: Motion, sx: number, sz: number, top: number, dx: number, dz: number, pushX = 0, pushZ = 0) {
  const ex = sx - me.x, ez = sz - me.z, sp = Math.hypot(t.vx, t.vz), ahead = ex * dx + ez * dz;
  const lat = ez * dx - ex * dz, drift = me.vz * dx - me.vx * dz;
  if (ahead > 6) {
    const d = Math.hypot(ex, ez), v = Math.min(top, sp + ahead * 1.5);
    V.x = (ex / d) * v + pushX; V.z = (ez / d) * v + pushZ;
    return V;
  }
  let f = sp + ahead * (ahead > 0 ? 1.7 : 1.1);
  if (ahead < 0 && ahead > -2.5) f = Math.max(f, sp * 0.5);
  f = clamp(f, 0, top);
  const room = clamp(f * 0.6, 0.9, 3);
  let l = clamp(lat * 1.6 - drift * 0.4, -room, room);
  const rx = me.x - t.x, rz = me.z - t.z, ra = rx * dx + rz * dz, rl = rz * dx - rx * dz, gap = Math.hypot(rx, rz);
  if (gap < 1.3 && gap > 1e-3) {
    const k = (1.3 - gap) * 2.5, out = Math.abs(rl) < 0.15 ? (lat < 0 ? -1 : 1) : Math.sign(rl);
    l = out * Math.max(out * l, 0) + out * k;
    if (ra < -0.5 && Math.abs(rl) < 0.6) f = Math.min(f, sp);
  }
  V.x = dx * f - dz * l + pushX; V.z = dz * f + dx * l + pushZ;
  const m = Math.hypot(V.x, V.z);
  if (m > top) { V.x *= top / m; V.z *= top / m; }
  return V;
}

export function arrange(members: readonly { at: number }[], places: { flank: number; n: number }[]) {
  const m = members.length;
  const idx = members.map((_, i) => i).sort((i, j) => members[i].at - members[j].at);
  let right = Math.floor(m / 2);
  if (m % 2) {
    const mid = members[idx[Math.floor(m / 2)]].at;
    if (mid > 0) right++;
  }
  const left = m - right;
  for (let k = 0; k < m; k++) {
    const pl = (places[idx[k]] ??= { flank: 1, n: 0 });
    pl.flank = k < left ? -1 : 1;
    pl.n = k < left ? left - 1 - k : k - left;
  }
  return places;
}

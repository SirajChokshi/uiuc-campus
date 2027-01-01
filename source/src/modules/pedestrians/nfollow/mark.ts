interface Leader { x: number; z: number; vx: number; vz: number }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const V = { x: 0, z: 0 };

export function holdMark(me: { x: number; z: number }, mx: number, mz: number, tvx: number, tvz: number, top: number, lead: Leader) {
  const sp = Math.hypot(tvx, tvz), hx = tvx / (sp || 1), hz = tvz / (sp || 1);
  const ex = mx - me.x, ez = mz - me.z, ahead = ex * hx + ez * hz, lat = ez * hx - ex * hz;
  let f = sp + ahead * (ahead > 0 ? 1.7 : 1.1);
  if (ahead < 0 && ahead > -2.5) f = Math.max(f, sp * 0.5);
  f = clamp(f, 0, top);
  const room = clamp(f * 0.6, 1, 3.2);
  let l = clamp(lat * 1.8, -room, room);
  const rx = me.x - lead.x, rz = me.z - lead.z, ra = rx * hx + rz * hz, rl = rz * hx - rx * hz;
  if (ra > -3 && ra < 1 && Math.abs(rl) < 1.4) {
    const markSide = (mz - lead.z) * hx - (mx - lead.x) * hz;
    const out = Math.abs(rl) > 0.5 ? Math.sign(rl) : markSide < 0 ? -1 : 1;
    const want = (1.4 - out * rl) * 2.5;
    if (out * l < want) l = out * want;
    if (ra < -0.4 && Math.abs(rl) < 0.8) f = Math.min(f, Math.hypot(lead.vx, lead.vz) * 0.9);
  }
  V.x = hx * f - hz * l; V.z = hz * f + hx * l;
  const m = Math.hypot(V.x, V.z);
  if (m > top) { V.x *= top / m; V.z *= top / m; }
  return V;
}

export function reach(lead: { x: number; z: number }, mx: number, mz: number, fits: (x: number, z: number) => boolean) {
  const d = Math.hypot(mx - lead.x, mz - lead.z);
  for (const k of [1, 0.75, 0.55]) {
    if (k < 1 && d * k < 1.3) break;
    if (fits(lead.x + (mx - lead.x) * k, lead.z + (mz - lead.z) * k)) return k;
  }
  return 1;
}

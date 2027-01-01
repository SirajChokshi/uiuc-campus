import { clamp } from './model.ts';

export interface Hull { x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; top: number; vx: number; vz: number }

export interface Meeting {
  nx: number; nz: number;
  depth: number;
  ahead: number; across: number;
  px: number; pz: number;
}

export const meeting = (): Meeting => ({ nx: 0, nz: 0, depth: 0, ahead: 0, across: 0, px: 0, pz: 0 });

export function meet(h: Hull, x: number, z: number, r: number, lead: number, m: Meeting) {
  const dx = x - h.x, dz = z - h.z;
  const rx = -h.fz, rz = h.fx, f = dx * h.fx + dz * h.fz, s = dx * rx + dz * rz;
  m.ahead = f; m.across = s;
  let ef = f, es = s;
  if (lead > 0) {
    const sp = Math.hypot(h.vx, h.vz);
    if (sp > 0.01) {
      const uf = (h.vx * h.fx + h.vz * h.fz) / sp, us = (h.vx * rx + h.vz * rz) / sp;
      const gap = Math.max(0, Math.abs(f) - h.hl, Math.abs(s) - h.hw);
      const back = Math.min(lead, gap);
      if ((Math.abs(f) > h.hl && f * uf > 0) || (Math.abs(s) > h.hw && s * us > 0)) { ef -= uf * back; es -= us * back; }
    }
  }
  const cf = clamp(ef, -h.hl, h.hl), cs = clamp(es, -h.hw, h.hw);
  let nf = ef - cf, ns = es - cs;
  const d = Math.hypot(nf, ns);
  if (d > r) return false;
  if (d > 1e-4) { nf /= d; ns /= d; m.depth = r - d; }
  else {
    const front = h.hl - Math.abs(ef), flank = (h.hw - Math.abs(es)) * 0.8;
    if (front < flank) { nf = Math.sign(ef) || 1; ns = 0; m.depth = front + r; }
    else { nf = 0; ns = Math.sign(es) || 1; m.depth = h.hw - Math.abs(es) + r; }
  }
  m.nx = h.fx * nf + rx * ns; m.nz = h.fz * nf + rz * ns;
  const qf = clamp(ef + (d > 1e-4 ? 0 : nf * h.hl), -h.hl, h.hl), qs = clamp(es + (d > 1e-4 ? 0 : ns * h.hw), -h.hw, h.hw);
  m.px = h.x + h.fx * qf + rx * qs; m.pz = h.z + h.fz * qf + rz * qs;
  return true;
}

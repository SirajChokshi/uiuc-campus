import { yawFromDir } from '../../../core/geo.ts';
import type { BuildingShell } from '../../buildings/api.ts';
import type { Perch } from './flock.ts';

const FROM = -1.2, STEP = 0.08, PROBES = 34, MID = 0.07;

type Shell = Pick<BuildingShell, 'vertices' | 'stride' | 'index' | 'start' | 'end'>;

function profile(s: Shell, x: number, z: number, nx: number, nz: number, floor: number) {
  const V = s.vertices, S = s.stride, I = s.index, top = new Float32Array(PROBES * 2).fill(-Infinity), level = new Uint8Array(PROBES * 2);
  const inward = (u: number, w: number) => -((u - x) * nx + (w - z) * nz), across = (u: number, w: number) => (w - z) * nx - (u - x) * nz;
  const far = FROM + PROBES * STEP;
  for (let k = s.start; k < s.end; k += 3) {
    const a = I[k] * S, b = I[k + 1] * S, c = I[k + 2] * S;
    if (V[a + 1] < floor) continue;
    const ca = across(V[a], V[a + 2]), cb = across(V[b], V[b + 2]), cc = across(V[c], V[c + 2]);
    if ((ca > MID && cb > MID && cc > MID) || (ca < -MID && cb < -MID && cc < -MID)) continue;
    const da = inward(V[a], V[a + 2]), db = inward(V[b], V[b + 2]), dc = inward(V[c], V[c + 2]);
    const lo = Math.max(FROM, Math.min(da, db, dc)), hi = Math.min(far, Math.max(da, db, dc));
    if (lo > hi) continue;
    const area = (db - da) * (cc - ca) - (dc - da) * (cb - ca);
    if (Math.abs(area) < 1e-6) continue;
    const hb = V[b + 1] - V[a + 1], hc = V[c + 1] - V[a + 1];
    const even = Math.hypot(hb * (cc - ca) - hc * (cb - ca), (db - da) * hc - (dc - da) * hb) < Math.abs(area) * 0.2 ? 1 : 0;
    for (let i = Math.max(0, Math.ceil((lo - FROM) / STEP)); i < PROBES && FROM + i * STEP <= hi; i++) for (let j = 0; j < 2; j++) {
      const d = FROM + i * STEP - da, e = (j ? MID : -MID) - ca;
      const u = (d * (cc - ca) - (dc - da) * e) / area, v = ((db - da) * e - d * (cb - ca)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = V[a + 1] + hb * u + hc * v, o = i * 2 + j;
      if (y > top[o]) { top[o] = y; level[o] = even; }
    }
  }
  return { top, level };
}

export function coping(s: Shell, x: number, z: number, nx: number, nz: number, floor: number): Perch | null {
  const { top, level } = profile(s, x, z, nx, nz, floor);
  const at = (i: number) => Math.max(top[i * 2], top[i * 2 + 1]);
  let first = 0;
  while (first < PROBES && at(first) < floor) first++;
  if (first === 0) return null;
  let best = -1, ahead = at(first);
  for (let i = first + 1; i < Math.min(PROBES - 1, first + 14); i++) {
    ahead = Math.max(ahead, at(i - 1));
    const y = at(i);
    if (ahead > y + 0.05 || (best >= 0 && y < at(best) + 0.1)) continue;
    let ok = true;
    for (let o = (i - 1) * 2; o < (i + 2) * 2 && ok; o++) ok = level[o] === 1 && Math.abs(top[o] - y) < 0.04;
    for (let k = i + 2; k < Math.min(PROBES, i + 6) && ok; k++) ok = at(k) < y + 0.3;
    if (ok) best = i;
  }
  if (best < 0) return null;
  const d = FROM + (best + 0.5) * STEP;
  return { x: x - nx * d, y: at(best), z: z - nz * d, yaw: yawFromDir(nx, nz) };
}

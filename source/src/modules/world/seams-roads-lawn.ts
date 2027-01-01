import { hwAt, isShared } from './layout.ts';
import { CROWN, type CurbPlan } from './realism/curbs-plan.ts';
import { L } from './surfaces.ts';
import { cellKey } from './util.ts';

interface Spot { x: number; z: number; yaw: number; sx: number; sy: number; sz: number }
const TILE = 8, NONE: readonly Spot[] = [];
const MOST = 0.85;

function poured(plan: CurbPlan, x: number, z: number, nx: number, nz: number) {
  for (let o = 0.05; o < MOST; o += 0.15) {
    const px = x + nx * (CROWN + o), pz = z + nz * (CROWN + o);
    if (plan.inside(px, pz)) return 0;
    const u = plan.under(px, pz);
    if (!u.hard) continue;
    if (o < 0.1) return 0;
    return (u.layer === L.sidewalk || u.layer === L.concrete) && (!u.st || u.st.e.cls === 'walk') ? o : 0;
  }
  return 0;
}

export function pouredBehind(plan: CurbPlan) {
  const lay = plan.lay, tiles = new Map<number, readonly Spot[]>();
  const make = (i: number, j: number): readonly Spot[] => {
    const out: Spot[] = [], x0 = i * TILE, z0 = j * TILE, R = 14;
    const look = (x: number, z: number, nx: number, nz: number, len: number) => {
      if (x < x0 || x >= x0 + TILE || z < z0 || z >= z0 + TILE) return;
      const gap = poured(plan, x, z, nx, nz);
      if (!gap) return;
      const w = CROWN + gap + 0.3;
      out.push({ x: x + (nx * w) / 2, z: z + (nz * w) / 2, yaw: Math.atan2(-nx, -nz), sx: len + 0.4, sy: 0, sz: w });
    };
    for (const { st, k } of lay.cover.box(x0 - R, z0 - R, x0 + TILE + R, z0 + TILE + R)) {
      const e = st.e, V = e.line;
      if (e.cls !== 'drive' || st.prof) continue;
      const a = Math.max(V.s[k], st.end[0].trim), b = Math.min(V.s[k + 1], V.len - st.end[1].trim);
      if (b - a < 0.05) continue;
      const n = Math.ceil(b - a), len = (b - a) / n;
      for (const si of [0, 1]) {
        const sd = st.side[si], d = si ? 1 : -1;
        if (!sd.curb || sd.walk || sd.verge) continue;
        for (let m = 0; m < n; m++) {
          const s = a + (m + 0.5) * len, [x, z, dx, dz] = V.at(s), h = hwAt(st, s) * d;
          if (!isShared(st, s, si)) look(x - dz * h, z + dx * h, -dz * d, dx * d, len);
        }
      }
    }
    for (const jn of lay.jGrid.box(x0 - R, z0 - R, x0 + TILE + R, z0 + TILE + R)) {
      if (jn.y !== undefined) continue;
      for (const c of jn.corners) {
        if (!c.sa.curb || !c.sb.curb || c.sa.walk || c.sb.walk || c.sa.verge || c.sb.verge || c.line.len < 0.5) continue;
        const n = Math.ceil(c.line.len), len = c.line.len / n;
        for (let m = 0; m < n; m++) { const [x, z, dx, dz] = c.line.at((m + 0.5) * len); look(x, z, dz, -dx, len); }
      }
    }
    return out.length ? out : NONE;
  };
  return (x: number, z: number, r: number): readonly Spot[] => {
    let out: Spot[] | null = null;
    for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) {
      const key = cellKey(i, j);
      let l = tiles.get(key);
      if (!l) tiles.set(key, (l = make(i, j)));
      if (l.length) (out ??= []).push(...l);
    }
    return out ?? NONE;
  };
}

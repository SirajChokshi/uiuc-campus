import { ROAD_Y, laneAt, type Junction, type Street } from './layout.ts';
import { Mesh, type MeshData } from './mesh.ts';
import type { Model } from './model.ts';
import { L } from './surfaces.ts';
import { clamp, hashStr, rng } from './util.ts';

export const DECALS = ['decal_road_patch', 'decal_road_crack', 'decal_oil_stain', 'decal_manhole'] as const;
export type DecalSizes = ([number, number] | null)[];
const PATCH = 0, CRACK = 1, OIL = 2, MANHOLE = 3;

export function scatterDecals(M: Model, sizes: DecalSizes, cx: number, cz: number, r: number): MeshData | null {
  const m = new Mesh(M.t);
  m.tol = 0.015;
  const near = (x: number, z: number) => (x - cx) ** 2 + (z - cz) ** 2 < r * r;
  const quad = (k: number, x: number, z: number, dx: number, dz: number, w: number, l: number, lift: number) => {
    if (!near(x, z)) return;
    m.use(k, 0xffffff, 1, 0);
    const P = (a: number, b: number) => [x - dz * (a - 0.5) * w + dx * (b - 0.5) * l, z + dx * (a - 0.5) * w + dz * (b - 0.5) * l, a, b, lift + k * 0.001];
    m.drape([P(0, 0), P(1, 0), P(1, 1), P(0, 1)]);
  };
  const lift = ROAD_Y + 0.008;

  const street = (st: Street) => {
    const e = st.e;
    if (e.cls !== 'drive' || st.prof || st.inLot || st.s.layer !== L.asphalt || e.hw < 2) return;
    const R = rng(hashStr(e.road.id) + 77), lo = st.end[0].trim + 2, hi = e.line.len - st.end[1].trim - 2;
    const n = st.nF + st.nB, left = e.oneway ? st.mid - (n * st.laneW) / 2 : st.mid - st.nB * st.laneW;
    const lane = () => left + (Math.floor(R() * n) + 0.5) * st.laneW;
    const on = (k: number, s: number, o: number, turn: number, kw = 1, kl = 1) => {
      const size = sizes[k];
      if (!size || st.cross.some((c) => Math.abs(c.s - s) < c.w + 1)) return;
      const w = Math.min(size[0] * kw, e.hw * 1.4), off = clamp(o, -e.hw + 0.5 + w / 2, e.hw - 0.5 - w / 2);
      const [x, z, dx, dz] = e.line.at(s), c = Math.cos(turn), sn = Math.sin(turn);
      quad(k, x - dz * off, z + dx * off, dx * c - dz * sn, dz * c + dx * sn, w, size[1] * kl, lift);
    };
    for (let s = lo + R() * 40; s < hi - 2; s += 35 + R() * 60) on(PATCH, s, lane() + (R() - 0.5), (R() < 0.5 ? Math.PI : 0), 0.5 + R() * 0.5, 0.6 + R() * 1.4);
    for (let s = lo + R() * 20; s < hi - 2; s += 14 + R() * 30) {
      const across = R() < 0.4;
      on(CRACK, s, (R() * 2 - 1) * e.hw, (across ? Math.PI / 2 : 0) + (R() - 0.5) * 0.5 + (R() < 0.5 ? Math.PI : 0), across ? 0.5 : 1, 0.8 + R() * 0.8);
    }
    for (let s = lo + 5 + R() * 60; s < hi; s += 60 + R() * 70) on(MANHOLE, s, lane(), R() * 6.28);
    for (const k of [0, 1]) {
      const en = st.end[k], cnt = k ? st.nF : st.nB;
      if (en.ctl === 'none') continue;
      for (let i = 0; i < cnt; i++) for (let q = 0; q < 3; q++) {
        const d = Math.max(en.stop, en.trim) + 3 + q * 6.5 + R(), s = k ? e.line.len - d : d;
        if (R() < 0.6 && s > lo && s < hi) on(OIL, s, e.oneway ? left + (i + 0.5) * st.laneW : laneAt(st, k ? 1 : -1, i), R() * 6.28, 0.6 + R() * 0.5, 0.8 + R() * 0.8);
      }
    }
    for (const i of [0, 1]) if (st.park[i]) for (let s = lo + 8; s < hi - 8; s += 7) if (R() < 0.3) on(OIL, s, (i ? 1 : -1) * (e.hw - 1.3), R() * 6.28, 0.7, 0.8);
  };
  const junction = (j: Junction) => {
    const size = sizes[MANHOLE];
    if (!size || j.y !== undefined || j.s.layer !== L.asphalt || !j.arms.some((a) => a.st.e.rank > 1)) return;
    const R = rng(hashStr(j.n.id) + 5);
    if (R() < 0.7) { const a = R() * 6.28; quad(MANHOLE, j.n.x + (R() - 0.5) * 3, j.n.z + (R() - 0.5) * 3, Math.cos(a), Math.sin(a), size[0], size[1], lift); }
  };

  const cover = sizes[MANHOLE];
  if (cover) for (const [x, z] of M.covers) if (near(x, z)) quad(MANHOLE, x, z, 1, 0, cover[0], cover[1], M.ground(x, z, -1e9).y - M.t.at(x, z) + 0.008);
  for (const h of M.g.near(cx, cz, r, (e) => e.cls === 'drive')) street(M.L.streets[h.e.i]);
  for (const j of M.L.jGrid.near(cx, cz, r)) if (!j.fill) junction(j);
  const oil = sizes[OIL];
  if (oil) for (const z of M.zones.grid.near(cx, cz, r)) {
    if (z.a.kind !== 'parking') continue;
    const R = rng(hashStr(z.a.id) + 3);
    for (const s of M.F.stalls(z)) {
      const u = R(), v = R(), a = s.yaw + (v - 0.5);
      if (u < 0.35) quad(OIL, s.x - Math.sin(s.yaw) * (v - 0.2), s.z - Math.cos(s.yaw) * (v - 0.2), -Math.sin(a), -Math.cos(a), oil[0] * (0.6 + v * 0.5), oil[1] * (0.8 + v * 0.6), z.lift + 0.006);
    }
  }
  return m.data();
}

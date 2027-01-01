
import type { Prop, XZ } from '../../core/data.ts';
import type { Known } from './grounds.ts';
import type { Model } from './model.ts';
import { SECURITY } from './realism/trails-security.ts';

const BUILDING = 'osm:way/138260136';
const box = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

const W = -1333.5, E = -1227, N = 1288.2, S = 1431.8, NW = -1256.4, NE = -1247.4, LEAF = 4.3;
const Z0 = 1413.6, Z1 = 1417.8, X0 = -1255.4, X1 = -1220.6, PAD = -1238.4;

function row(a: XZ, b: XZ): XZ[] {
  const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.8);
  return Array.from({ length: n + 1 }, (_, i): XZ => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
}

export const NCSA_GROUNDS = {
  building: BUILDING,
  at: [-1232, 1415.6] as XZ,
  walk: [[X0, 1413], [-1245.3, 1413], [-1245.3, 1400.6], [PAD, 1400.6], [PAD, Z0], [X1, Z0], [X1, Z1], [X0, Z1]] as XZ[],
  fence: [
    [[-1244.8, 1400], [E, 1400], [E, N], [NE, N], [NE, N + LEAF]],
    [[-1256.8, 1413.6], [-1256.8, S], [W, S], [W, N], [NW, N], [NW, N + LEAF]],
  ] as XZ[][],
  site: box(W - 2, N - 1, X1, S + 1.5),
  height: 2.4,
  gate: [[NW, N], [NE, N]] as XZ[],
  bollards: [...row([-1254.4, Z1 - 0.35], [-1222, Z1 - 0.35]), ...row([PAD - 0.5, Z0 + 0.35], [-1222.7, Z0 + 0.35]), ...row([PAD - 0.5, 1405.4], [PAD - 0.5, Z0 + 0.35]).slice(0, -1)],
};

export const NCSA_GROUND: Known[] = [
  { building: BUILDING, at: NCSA_GROUNDS.at, ground: [{ surface: 'sidewalk', border: 0, polygon: NCSA_GROUNDS.walk }] },
  { building: BUILDING, at: [-1251.3, 1297], ground: [{ surface: 'concrete', border: 0, polygon: box(-1257.4, 1287.5, -1245.3, 1305.2) }] },
];

export const NCSA_FENCES: (Prop & { building: string })[] = NCSA_GROUNDS.fence.map((points, i) => ({
  building: BUILDING, id: `known:fence:ncsa:${i}`, kind: 'fence', at: points[0], points, height: NCSA_GROUNDS.height, tags: { fence_type: SECURITY },
}));

const STALE = ['osm:way/563118938', 'osm:way/563118940'];
export function buryNcsaWalks(M: Model) {
  if (!M.patches.some((q) => q.id === `${BUILDING}#0`)) return;
  for (const st of M.L.streets) if (st.e.cls === 'walk' && st.vis?.length && STALE.includes(st.e.road.id.split('#')[0])) st.vis = [];
}

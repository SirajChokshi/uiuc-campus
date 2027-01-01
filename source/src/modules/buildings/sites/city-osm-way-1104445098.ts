
import { SURF, mixc, shade, type Door, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const GRAVEL = 0x9c9486, WORN = 0x857c6e, EDGE = 0x7d7566;
const C: XZ = [889.35, 2323.55];
const BARN: XZ[] = [[879.7, 2306.4], [898.6, 2306.1], [899, 2340.8], [880.1, 2341]];
const ROAD: XZ[] = [[857.1, 2294.5], [869.4, 2292.8], [878.8, 2289.4], [887.7, 2284.7], [891.9, 2282.1], [896, 2279.1]];
const EDGE_PTS: XZ[] = [
  [867.5, 2289], [871, 2288], [874, 2286.6], [877, 2286.15], [884, 2286.2], [891, 2286.2], [896.5, 2286.4], [901.5, 2288],
  [905.6, 2291.5], [908, 2299], [909, 2312], [909.4, 2330], [908.8, 2338.5], [906.4, 2343.8], [901.5, 2347.6], [894, 2349],
  [885, 2348.8], [878.6, 2347.6], [874.2, 2344.8], [871.6, 2340.4], [870.6, 2334], [870.2, 2322], [869.6, 2312], [868.8, 2305.5],
  [867.8, 2301.5], [866.4, 2299], [864.6, 2296.8], [863.8, 2293.8], [864.8, 2290.8],
];
function rounded(p: XZ[]): XZ[] {
  const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [mix(a, b, 0.25), mix(a, b, 0.75)]; });
}
const YARD = rounded(EDGE_PTS);

const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
function hit(ring: XZ[], dx: number, dz: number) {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], ex = b[0] - a[0], ez = b[1] - a[1], den = cross(dx, dz, ex, ez);
    if (Math.abs(den) < 1e-9) continue;
    const ax = a[0] - C[0], az = a[1] - C[1], t = cross(ax, az, ex, ez) / den, u = cross(ax, az, dx, dz) / den;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t);
  }
  return best;
}
function toRoad(x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i + 1 < ROAD.length; i++) {
    const [ax, az] = ROAD[i], ex = ROAD[i + 1][0] - ax, ez = ROAD[i + 1][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

const overRoad = (x: number, z: number) => Math.max(0, Math.min(1, (9 - toRoad(x, z)) / 4.5));

const spokes: number[][] = [];
function spokesFor(lod: number) {
  if (spokes[lod]) return spokes[lod];
  const ang = (p: XZ) => Math.atan2(p[1] - C[1], p[0] - C[0]);
  const ring = lod === 0 ? YARD : EDGE_PTS.filter((_, i) => (lod === 1 ? i % 2 === 0 || i === 3 || i === 27 : i % 3 === 0));
  const keys = [...BARN, ...ring].map(ang).sort((a, b) => a - b).filter((a, i, l) => i === 0 || a - l[i - 1] > 0.012), out: number[] = [], step = [0.1, 0.4, 9][lod];
  keys.forEach((a, i) => {
    const b = i + 1 < keys.length ? keys[i + 1] : keys[0] + Math.PI * 2, n = Math.ceil((b - a) / step);
    for (let j = 0; j < n; j++) out.push(a + ((b - a) * j) / n);
  });
  return (spokes[lod] = out);
}

const noise = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 0.37 + z * 0.21) + 0.25 * Math.sin(z * 0.53 - x * 0.29 + 1.3);

function top(k: MassSite, x: number, z: number) {
  const g = k.groundY(x, z), r = [1.6, 3, 0][k.lod];
  const high = r ? Math.max(g, k.groundY(x + r, z), k.groundY(x - r, z), k.groundY(x, z + r), k.groundY(x, z - r)) : g;
  const lift = Math.min(high - g, 0.08) + [0.1, 0.2, 0.3][k.lod], over = overRoad(x, z);
  return g + lift + ([0.28, 0.55, 0.3][k.lod] - lift) * over;
}

function yard(k: MassSite) {
  const m = k.m, lod = k.lod, A = spokesFor(lod), R = [9, 4, 2][lod];
  m.paint({ s: SURF.gravel, c: GRAVEL });
  const first = m.nv;
  for (const a of A) {
    const dx = Math.cos(a), dz = Math.sin(a), r0 = hit(BARN, dx, dz) - 0.3, r1 = hit(YARD, dx, dz);
    const join = C[0] + dx * r1 > 874 && toRoad(C[0] + dx * r1, C[1] + dz * r1) < 4.2, rim = lod === 2 ? 0 : join ? 0.5 : lod ? 1 : 1.4;
    for (let j = 0; j < R; j++) {
      const last = j === R - 1, inner = r1 - rim;
      const r = last ? r1 : lod === 2 ? r0 : lod === 1 ? r0 + ((inner - r0) * j) / 2 : j === R - 2 ? inner : r0 + ((inner - 3 - r0) * j) / (R - 3);
      const x = C[0] + dx * r, z = C[1] + dz * r, edge = last && !join && lod < 2;
      m.col = edge ? EDGE : lod === 2 ? GRAVEL : shade(mixc(GRAVEL, WORN, noise(x, z) * 0.8), 1 - 0.07 * overRoad(x, z));
      m.v(x, last ? k.groundY(x, z) + (lod === 2 ? 0.1 : join ? 0 : -0.06) : top(k, x, z), z, 0, 1, 0, x, -z);
    }
  }
  for (let i = 0; i < A.length; i++) for (let j = 0; j < R - 1; j++) {
    const p = first + i * R + j, q = first + ((i + 1) % A.length) * R + j;
    m.q(p, q, q + 1, p + 1);
  }
}

function door(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise;
  if (d.leaf !== 'overhead') return;
  const n = 6;
  m.paint({ s: SURF.plain, c: shade(d.color, 0.72) });
  for (let i = 1; i < n; i++) m.wall(e, a, b, y + (d.h * i) / n - 0.02, y + (d.h * i) / n + 0.02, a, 0, 0.115);
  m.paint({ s: SURF.plain, c: 0x3a3b3b }).wall(e, a, b, y - 0.1, y + 0.12, a, 0, 0.115);
}

function trim(k: MassSite) {
  const m = k.m, st = k.detail.style, T: Surf = st.trim;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.len < 5) continue;
    m.paint(T);
    for (const [s0, s1] of [[-0.04, 0.16], [e.len - 0.16, e.len + 0.04]]) {
      if (k.lod) m.wall(e, s0, s1, k.mass.foot, k.mass.y1, s0, 0, 0.04);
      else m.relief(e, s0, s1, k.mass.foot, k.mass.y1, 0.04, true);
    }
  }
  const ridge = k.detail.roof.ridges[0];
  if (ridge) {
    const [p, q] = ridge, L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, ux = (q[0] - p[0]) / L, uz = (q[2] - p[2]) / L;
    const P = (o: P3, along: number, side: number, up: number): P3 => [o[0] + ux * along - uz * side, o[1] + up, o[2] + uz * along + ux * side];
    m.paint({ s: SURF.metal, c: shade(st.roof.c, 0.82) });
    for (const s of [-1, 1]) m.faceTo([P(p, -0.35, 0, 0.05), P(q, 0.35, 0, 0.05), P(q, 0.35, s * 0.22, -0.04), P(p, -0.35, s * 0.22, -0.04)], 0, 1, 0);
  }
  if (k.lod === 0) for (const d of k.doors) door(k, d);
}

export default {
  id: 'osm:way/1104445098',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    yard(k);
    if (k.lod < 2) trim(k);
  },
} satisfies Site;

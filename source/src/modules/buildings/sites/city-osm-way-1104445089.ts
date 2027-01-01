import { SURF, mixc, shade, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TRIM: Surf = { s: SURF.plain, c: 0xc9ccca };
const STEEL: Surf = { s: SURF.metal, c: 0x9ea2a4 };
const GRIT = 0x9a9083, DIRT = 0x7f7262, TURF = 0x7a765c, CONC = 0xa8a398;
const BIN: [number, number] = [611, 2142.6];

const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const grit = (x: number, z: number) => {
  const rut = Math.max(0, 1 - Math.abs(Math.abs(x - 595.5) - 1.1) / 0.9);
  return shade(mixc(GRIT, DIRT, clamp((noise(x / 8, z / 8) - 0.4) * 1.4) * 0.5 + rut * 0.25), 0.95 + noise(x / 3, z / 3) * 0.1);
};
const conc = (x: number, z: number) => shade(CONC, 0.94 + noise(x / 2.5, z / 2.5) * 0.1);

type Row = [number, number, number];
const LANE: [number, number][] = [[585, 2132.3], [630, 2132.3], [634, 2140], [637, 2152], [638, 2166], [638, 2183], [624, 2185], [610, 2187], [590, 2188.5]];
function toLane(x: number, z: number) {
  let d = 1e9;
  for (let i = 1; i < LANE.length; i++) {
    const [ax, az] = LANE[i - 1], [bx, bz] = LANE[i], ux = bx - ax, uz = bz - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz));
    d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t));
  }
  return d;
}
function strip(k: MassSite, rows: Row[], tone: (x: number, z: number) => number, fade = false, surf: number = SURF.gravel, lift = 0.09) {
  const m = k.m, step = [2, 6, 60][k.lod], s0 = m.nv;
  const nx = Math.max(1, Math.round(Math.max(...rows.map((r) => r[2] - r[1])) / step));
  const R: Row[] = [rows[0]];
  for (let r = 1; r < rows.length; r++) {
    const a = rows[r - 1], b = rows[r], n = Math.max(1, Math.ceil((b[0] - a[0]) / step));
    for (let i = 1; i <= n; i++) R.push([0, 1, 2].map((q) => a[q] + ((b[q] - a[q]) * i) / n) as Row);
  }
  const nz = R.length - 1;
  R.forEach(([z, w, e]) => {
    for (let i = 0; i <= nx; i++) {
      let x = w + ((e - w) * i) / nx, h = surf === SURF.gravel ? lift * clamp((toLane(x, z) - 0.6) / 2.2) : lift, c = tone(x, z);
      if (fade && i === 0 && k.lod < 2) { x += 0.3 + noise(x * 0.35, z * 0.35) * 1.1; h = -0.01; c = mixc(c, TURF, 0.45); }
      m.paint({ s: surf, c });
      m.v(x, k.groundY(x, z) + h, z, 0, 1, 0, x, z);
    }
  });
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = s0 + j * (nx + 1) + i, b = a + nx + 1; m.q(a, b, b + 1, a + 1); }
}
const box2 = (x0: number, z0: number, x1: number, z1: number): Row[] => [[z0, x0, x1], [z1, x0, x1]];

function yard(k: MassSite) {
  strip(k, [[2132.5, 622.2, 632], [2140, 622.2, 634], [2150.4, 622.2, 636.5]], grit);
  strip(k, [[2150.4, 633.5, 636.5], [2165.5, 633.5, 638], [2165.6, 630.2, 638], [2169, 630.2, 638], [2173, 628.5, 638], [2178, 623, 638], [2181.5, 614, 638], [2182.2, 599.5, 638], [2188.5, 599.5, 638]], grit);
  strip(k, [[2132.5, 592, 599.5], [2178, 591.6, 599.5], [2181, 591.5, 601.5], [2182.2, 591.5, 606], [2188.5, 591.5, 606]], (x, z) => mixc(grit(x, z), DIRT, 0.25), true);
  strip(k, box2(600.5, 2162.8, 606.5, 2167.8), conc, false, SURF.concrete, 0.12);
  if (k.lod < 2) strip(k, box2(609.3, 2141, 612.7, 2144.6), conc, false, SURF.concrete, 0.12);
}

function bin(k: MassSite) {
  const m = k.m, [x, z] = BIN, y = k.groundY(x, z), n = [12, 8, 6][k.lod];
  m.paint({ s: 0, c: 0xb8bcbe }).cyl(x, y + 1.7, z, 1.2, 1.2, 1.9, n, false);
  m.paint({ s: 0, c: 0xcdd0d1 }).cyl(x, y + 3.6, z, 1.25, 0.2, 0.7, n);
  m.paint({ s: 0, c: 0x9a9ea0 }).cyl(x, y + 0.6, z, 0.2, 1.2, 1.1, n, false);
  if (k.lod === 2) return;
  m.paint({ s: 0, c: 0x6d7072 });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; m.box(x + Math.cos(a) * 1.1, y - 0.2, z + Math.sin(a) * 1.1, 0.1, 1.95, 0.1, 1, 0, 3); }
  if (k.lod) return;
  m.paint({ s: 0, c: 0xa2a6a8 });
  for (const h of [2.3, 2.95]) m.cyl(x, y + h, z, 1.22, 1.22, 0.05, n, false);
  m.paint({ s: 0, c: 0x8a8e90 }).beam([x + 0.2, y + 0.8, z + 0.2], [613.8, y + 2.6, 2143.4], 0.14);
}

function trim(k: MassSite) {
  const m = k.m, R = k.detail.roof;
  m.paint(TRIM);
  for (const q of R.eaves) {
    if (q.inner) continue;
    const [a, b, c, d] = q.q, nx = (c[0] + d[0] - a[0] - b[0]) / 2, nz = (c[2] + d[2] - a[2] - b[2]) / 2;
    const dn = (p: P3): P3 => [p[0] + nx * 0.06, p[1] - 0.2, p[2] + nz * 0.06], up = (p: P3): P3 => [p[0] + nx * 0.06, p[1] + 0.02, p[2] + nz * 0.06];
    m.faceTo([up(d), up(c), dn(c), dn(d)], nx, 0, nz);
  }
  if (k.lod) return;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const r of w.runs) {
      if (r.hide > k.model.base + 0.5) continue;
      if (r.s0 < 0.05) m.relief(e, 0, 0.14, k.mass.foot - 0.3, R.eave, 0.04, true);
      if (r.s1 > e.len - 0.05) m.relief(e, e.len - 0.14, e.len, k.mass.foot - 0.3, R.eave, 0.04, true);
    }
  }
}

export default {
  id: 'osm:way/1104445089',
  draw(k) {
    const m = k.m, R = k.detail.roof, p = k.mass.part;
    if (p === 0) { yard(k); bin(k); }
    if (k.lod === 2) return;
    if (p !== 4) trim(k);
    if (p === 0) {
      const P = (x: number, z: number, o = 0.06): P3 => [x, R.heightAt(x, z) + o, z];
      m.paint(TRIM).faceTo([P(617.6, 2156.4), P(619.8, 2156.4), P(619.8, 2159.6), P(617.6, 2159.6)], 0, 1, 0);
      m.paint({ s: SURF.plain, c: 0x5d6266 }).faceTo([P(617.75, 2156.55, 0.1), P(619.65, 2156.55, 0.1), P(619.65, 2159.45, 0.1), P(617.75, 2159.45, 0.1)], 0, 1, 0);
    }
    if (p === 3) {
      for (const [x, z] of [[618.6, 2139.5], [618.6, 2147.5], [620.8, 2143]]) {
        const h = R.heightAt(x, z);
        m.paint(STEEL).cyl(x, h - 0.4, z, 0.18, 0.18, 1.1, 6, false);
        m.cyl(x, h + 0.7, z, 0.32, 0.05, 0.2, 6);
      }
    }
  },
  collide(k) {
    if (k.mass.part === 0) k.m.cyl(BIN[0], k.groundY(BIN[0], BIN[1]) - 0.3, BIN[1], 1.15, 1.15, 4, 6);
  },
} satisfies Site;

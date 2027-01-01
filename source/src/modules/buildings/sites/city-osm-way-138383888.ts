import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const FASCIA: Surf = { s: SURF.metal_corrugated, c: 0x4a4441 };
const RIB: Surf = { s: SURF.metal, c: 0x3a3533 };
const CAP: Surf = { s: SURF.metal, c: 0x423d3a };
const SOFFIT: Surf = { s: SURF.plain, c: 0x6a645e };
const DECK: Surf = { s: SURF.membrane, c: 0xcfd4d8 };
const PAVE: Surf = { s: SURF.concrete, c: 0xaaa69e };
const LOW = 3.0, OUT = 0.45, DEEP = 3.4, PIER = 1.3, X0 = -1410.2, X1 = -1400.2, Z = 2322.1, BACK = 2329.8;
const L = X0 - OUT, R = X1 + OUT, F = Z - DEEP;

const quad = (x0: number, z0: number, x1: number, z1: number, y: number): P3[] => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];

function ribs(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  if (k.lod > 0) return;
  k.m.paint(RIB);
  const n = Math.round((s1 - s0) / 0.5);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.m.ebox(e, s - 0.025, s + 0.025, y0 + 0.04, y1 - 0.04, o, o + 0.04, 3); }
}

function ext(e: Edge, s: number) {
  const [x, , z] = at(e, s, 0, 0);
  return Math.abs(z - BACK) < 0.1 && (Math.abs(x - X0) < 0.1 || Math.abs(x - X1) < 0.1) ? 0 : OUT;
}

function fascia(k: MassSite, e: Edge) {
  const y0 = k.model.base + LOW, y1 = k.top + 0.03;
  k.m.paint(FASCIA).ebox(e, -ext(e, 0), e.len + ext(e, e.len), y0, y1, 0, OUT, k.lod ? 1 : 0);
  ribs(k, e, 0, e.len, y0, y1, OUT);
}

function piers(k: MassSite) {
  const y = k.model.base, top = k.top + 0.25, z = F + PIER / 2 - 0.12;
  for (const x of [L + PIER / 2 - 0.12, R - PIER / 2 + 0.12]) {
    k.m.paint(k.detail.style.wall).box(x, y - 0.5, z, PIER, top - y + 0.5, PIER);
    if (k.lod < 2 && !k.col) k.m.paint(CAP).box(x, top, z, PIER + 0.08, 0.08, PIER + 0.08);
  }
}

function canopy(k: MassSite) {
  const b = k.m, y0 = k.model.base + LOW, y1 = k.top + 0.03, cx = (X0 + X1) / 2;
  b.paint(FASCIA).box(cx, y0, (F + Z) / 2, R - L, y1 - y0, DEEP, 1, 0, k.lod === 2 ? 0 : 3);
  piers(k);
  if (k.lod === 2) return;
  b.paint(SOFFIT).faceTo(quad(L, F, R, Z, y0), 0, -1, 0);
  b.paint(CAP).faceTo(quad(L, F, R, Z - OUT, y1), 0, 1, 0);
  b.paint(DECK).faceTo(quad(X0, F + 0.45, X1, Z + 0.6, y1 + 0.01), 0, 1, 0);
  const front = edgeAB([R, F], [L, F]), west = edgeAB([L, F], [L, Z - OUT]), east = edgeAB([R, Z - OUT], [R, F]);
  ribs(k, front, PIER, front.len - PIER, y0, y1, 0);
  ribs(k, west, PIER, west.len + 0.3, y0, y1, 0);
  ribs(k, east, -0.3, east.len - PIER, y0, y1, 0);
  const G = (x: number, z: number, h = 0.07): P3 => [x, k.groundY(x, z) + h, z], f = F - 0.3;
  b.paint(PAVE).faceTo([G(L, f), G(R, f), G(R, Z), G(L, Z)], 0, 1, 0);
  b.faceTo([G(L, f, -0.5), G(R, f, -0.5), G(R, f), G(L, f)], 0, 0, -1);
  for (const [x, d] of [[L, -1], [R, 1]]) b.faceTo([G(x, f, -0.5), G(x, Z, -0.5), G(x, Z), G(x, f)], d, 0, 0);
  if (k.lod > 0) return;
  b.paint({ s: SURF.lamp, c: 0xfff0d8 });
  for (const x of [cx - 2.5, cx + 2.5]) b.faceTo(quad(x - 0.2, F + 1.5, x + 0.2, F + 1.9, y0 - 0.02), 0, -1, 0);
  k.signs.push({ text: 'Illinois Fire Service Institute', p: at(front, front.len / 2, (y0 + y1) / 2, 0.08), nx: 0, nz: -1, w: 7.4, h: 0.7, fg: 0xf0ece2, bg: CAP.c, serif: false, lit: true });
}

export default {
  id: 'osm:way/138383888',
  keepCorrections: true,
  style(st) { st.trimGiven = false; },
  draw(k) {
    for (const w of k.detail.walls) if (!(w.e.nz < -0.9 && w.e.a[1] < Z + 1)) fascia(k, w.e);
    canopy(k);
  },
  collide: piers,
} satisfies Site;

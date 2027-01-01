import { SURF, at, edgeAB, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const GALV: Surf = { s: SURF.metal, c: 0xb4b6b4 };
const UNIT: Surf = { s: SURF.plain, c: 0xc8c8c2 };
const DARK: Surf = { s: SURF.plain, c: 0x3a3c3e };
const ALU: Surf = { s: SURF.metal, c: 0xa9a8a2 };

function fascia(k: MassSite) {
  const slab = k.detail.roof.slab;
  if (!slab || k.lod === 2) return;
  const { m, lod } = k, { y0, y1 } = slab, c = slab.side.c;
  const lite: Surf = { s: SURF.plain, c: shade(c, 1.12) }, dark: Surf = { s: SURF.plain, c: shade(c, 0.78) };
  for (const { q } of slab.strips) {
    const e = edgeAB(q[3], q[2]), L = e.len;
    if (L < 0.5) continue;
    const top = y1 - 0.12;
    m.paint({ s: SURF.plain, c: 0x8f867a });
    if (lod) m.wall(e, 0, L, top, y1 + 0.03, 0, 0, 0.1); else m.ebox(e, 0, L, top, y1 + 0.03, -0.15, 0.1);
    const n = Math.max(1, Math.round(L / (lod ? 0.7 : 0.35))), step = L / n;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * step;
      if (lod) { m.paint(dark).wall(e, s - 0.07, s + 0.07, y0, top, 0, 0, 0.04); continue; }
      m.paint(lite).wall(e, s - 0.05, s + 0.05, y0, top, 0, 0, 0.06);
      m.paint(dark);
      for (const d of [-1, 1]) { const x = s + d * 0.05; m.faceTo([at(e, x, y0, 0), at(e, x, y0, 0.06), at(e, x, top, 0.06), at(e, x, top, 0)], e.tx * d, 0, e.tz * d); }
    }
  }
}

function glazing(k: MassSite) {
  if (k.lod > 0) return;
  const { m } = k;
  m.paint(ALU);
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.pattern !== 'curtain') continue;
    const e: Edge = w.e, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
    for (const r of w.runs) {
      if (r.hide > y0) continue;
      const a = Math.max(p.a, r.s0), b = Math.min(p.a + p.n * p.bw, r.s1);
      if (b - a < 0.3) continue;
      const doors = k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.12, o.s + o.w / 2 + 0.12]).sort((u, v) => u[0] - v[0]);
      for (let i = 0; i <= p.n; i++) {
        const s = p.a + i * p.bw;
        if (s < a - 0.01 || s > b + 0.01 || doors.some(([u, v]) => s > u && s < v)) continue;
        m.relief(e, s - 0.04, s + 0.04, y0, y1, 0.07, true);
      }
      let s = a;
      for (const [u, v] of [...doors, [b, b]]) {
        const end = Math.min(b, u);
        if (end - s > 0.1) { m.relief(e, s, end, y0 + 0.5, y0 + 0.58, 0.07, true); m.relief(e, s, end, y0 - 0.03, y0 + 0.05, 0.07, true); }
        s = Math.max(s, v);
      }
      m.relief(e, a, b, y1 - 0.04, y1 + 0.04, 0.07, true);
    }
  }
}

function plant(k: MassSite) {
  const { m, lod } = k, y = k.mass.y1;
  const box = (x0: number, z0: number, x1: number, z1: number, h0: number, h1: number) => m.box((x0 + x1) / 2, y + h0, (z0 + z1) / 2, x1 - x0, h1 - h0, z1 - z0, 1, 0, h0 > 0 && !lod ? 0 : 1);
  m.paint(UNIT); box(-1212.8, 2450.8, -1211.2, 2458, 0, 2.1);
  m.paint(GALV);
  box(-1228.4, 2453.2, -1214, 2454, 0.5, 1.4);
  if (lod === 2) return;
  box(-1228.4, 2454, -1227.6, 2460.5, 0.5, 1.4);
  box(-1227.6, 2459.7, -1223.5, 2460.5, 0.5, 1.4);
  box(-1214.8, 2454, -1214, 2459.5, 0.5, 1.4);
  box(-1214, 2455.8, -1212.8, 2456.6, 0.6, 1.5);
  box(-1211.2, 2452.3, -1210.4, 2453.7, 0.3, 1.2);
  m.paint(UNIT);
  for (const [x, z, w, d, h] of [[-1225.4, 2455.4, 1.1, 1.1, 0.9], [-1223.8, 2455.8, 1.2, 1.0, 0.8], [-1221.9, 2456.2, 1.0, 2.8, 1.1], [-1218.6, 2455.6, 1.2, 1.0, 0.8], [-1217.2, 2456, 1.2, 1.0, 0.9], [-1215.8, 2455.8, 1.0, 1.0, 0.8], [-1218.4, 2459.8, 1.3, 1.3, 1.1], [-1221.2, 2465.9, 0.9, 0.9, 0.8], [-1220.4, 2465, 0.9, 0.9, 0.8], [-1221, 2436.5, 1.2, 1.2, 0.8]]) box(x - w / 2, z - d / 2, x + w / 2, z + d / 2, 0, h);
  m.paint(GALV);
  for (let i = 0; i < 4; i++) m.cyl(-1217 + i * 1.2, y, 2462.6, 0.16, 0.16, 2.4, lod ? 4 : 8);
  if (lod) return;
  m.cyl(-1226, y, 2452, 0.18, 0.18, 2.4, 8);
  box(-1225.4, 2458.3, -1215.5, 2458.6, 0.3, 0.6);
  for (const x of [-1225.3, -1219.2, -1215.7]) box(x - 0.12, 2456.4, x + 0.12, 2458.4, 0.3, 0.55);
  m.paint(DARK);
  for (let x = -1227; x < -1215; x += 3) box(x - 0.05, 2453.3, x + 0.05, 2453.9, 0, 0.5);
  for (const z of [2456, 2458.5]) { box(-1228.3, z, -1227.7, z + 0.1, 0, 0.5); box(-1214.7, z, -1214.1, z + 0.1, 0, 0.5); }
  m.paint({ s: SURF.louver, c: 0x77797a });
  box(-1211.22, 2454.2, -1211.17, 2457.4, 0.4, 1.7); box(-1212.83, 2451.2, -1212.78, 2455.2, 0.4, 1.7);
  m.paint({ s: SURF.plain, c: 0x8a6a5a }); box(-1225.4, 2450.3, -1222.8, 2453, 0, 0.25);
}

export default {
  id: 'osm:relation/18948947',
  keepCorrections: true,
  draw(k) {
    fascia(k);
    if (k.mass.part === 0) plant(k); else glazing(k);
  },
} satisfies Site;

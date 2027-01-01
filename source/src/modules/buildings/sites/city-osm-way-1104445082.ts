import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const HAY: [number, number, number][] = [[0, 1, 0], [0, -1, 0]];
const VENTS: number[] = [0.14, 0.38, 0.62, 0.86];
const DORMERS: number[] = [0.26, 0.5, 0.74];
const SLIDE: [number, number, number, number, number][] = [[0, 1, 643.6, 2045.1, -2.3]];
const APRON: [number, number, number, number, number][] = [];
const HAYW = 3.0, DROP = 0.05;

const ROOF = 0x827d76;
const WHITE: Surf = { s: SURF.plain, c: 0xe9e8e1 };
const OPEN: Surf = { s: SURF.plain, c: 0x3e3a36 };
const LEAF: Surf = { s: SURF.plain, c: 0xb9bec0 };
const IRON: Surf = { s: SURF.plain, c: 0x3b3936 };
const GLASS: Surf = { s: SURF.glass, c: 0x3a4148 };
const STONE: Surf = { s: SURF.concrete, c: 0xbdb6a8 };
const SLAB: Surf = { s: SURF.concrete, c: 0xa8a49b };
const PATINA: Surf = { s: SURF.plain, c: 0x7fb8a4 };
const PATINA2: Surf = { s: SURF.plain, c: 0x6f9a8a };

const facing = (e: Edge, d: readonly number[]) => e.nx * d[0] + e.nz * d[1] > 0.8;
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const fromLeft = (e: Edge, t: number) => (e.tx * e.nz - e.tz * e.nx > 0 ? t : 1 - t) * e.len;
const right = (e: Edge) => (e.tx * e.nz - e.tz * e.nx > 0 ? 1 : -1);
const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const slab = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod === 0 ? k.m.relief(e, s0, s1, y0, y1, o) : quad(k.m, e, s0, s1, y0, y1, o));
const bar = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod === 0 ? k.m.relief(e, s0, s1, y0, y1, o, true) : quad(k.m, e, s0, s1, y0, y1, o));

function disc(m: MeshBuf, e: Edge, s: number, y: number, r: number, o: number, n: number) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push(at(e, s + Math.cos(a) * r, y + Math.sin(a) * r, o)); }
  m.faceTo(p, e.nx, 0, e.nz);
}

function track(k: MassSite, e: Edge, c: number, w: number, y: number, reach: number) {
  if (k.lod === 2) return;
  const a = Math.max(0.2, c - w / 2 - reach), b = Math.min(e.len - 0.2, c + w / 2 + reach);
  k.m.paint(IRON); bar(k, e, a, b, y, y + 0.08, 0.16);
  if (k.lod === 0) for (const d of [-0.35, -0.15, 0.15, 0.35]) quad(k.m, e, c + d * w - 0.03, c + d * w + 0.03, y - 0.22, y + 0.1, 0.17);
}

function leaves(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, rows: number) {
  const m = k.m, s0 = c - w / 2, s1 = c + w / 2;
  if (k.lod === 2) { m.paint(WHITE); quad(m, e, s0, s1, y0, y1, 0.08); return; }
  m.paint(LEAF); slab(k, e, s0, s1, y0, y1, 0.06);
  m.paint(WHITE);
  const t = 0.15;
  bar2(k, e, s0 - 0.1, s0 + t, y0, y1 + 0.12); bar2(k, e, s1 - t, s1 + 0.1, y0, y1 + 0.12);
  bar2(k, e, c - t, c + t, y0, y1);
  for (let i = 0; i <= rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; bar2(k, e, s0 + t, s1 - t, Math.max(y0, y - 0.1), Math.min(y1 + 0.12, y + 0.14)); }
  m.paint({ s: 0, c: 0x8a8a86 }); quad(m, e, c - 0.02, c + 0.02, y0, y1, 0.13);
  if (k.close) {
    m.paint({ s: 0, c: shade(LEAF.c, 0.82) });
    for (let x = s0 + 0.36; x < s1 - 0.25; x += 0.32) if (Math.abs(x - c) > 0.22) quad(m, e, x - 0.012, x + 0.012, y0, y1, 0.075);
  }
}
function bar2(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number) { bar(k, e, s0, s1, y0, y1, 0.11); }

function vent(k: MassSite, x: number, y: number, z: number) {
  y += 0.15;
  const m = k.m, n = [8, 6, 5][k.lod];
  if (k.lod === 2) { m.paint(PATINA).cyl(x, y - 0.4, z, 0.8, 0.72, 1.1, n, false); m.cyl(x, y + 0.7, z, 1.0, 0.3, 0.42, n); return; }
  m.paint(PATINA2).cyl(x, y - 0.75, z, 0.9, 0.72, 1.13, n, false);
  m.paint({ s: 0, c: 0x3f524b }).cyl(x, y + 0.38, z, 0.66, 0.66, 0.3, n, false);
  m.paint(PATINA);
  if (k.lod === 0) {
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; m.box(x + Math.cos(a) * 0.68, y + 0.38, z + Math.sin(a) * 0.68, 0.14, 0.31, 0.14, 1, 0, 3); }
    m.cyl(x, y + 0.64, z, 1.02, 0.92, 0.12, n, false);
    m.cyl(x, y + 0.76, z, 0.92, 0.62, 0.24, n, false);
    m.cyl(x, y + 1.0, z, 0.62, 0.12, 0.14, n);
  } else m.cyl(x, y + 0.66, z, 1.02, 0.35, 0.46, n);
}

function dormer(k: MassSite, e: Edge, s: number, back: number) {
  const m = k.m, R = k.detail.roof, f = at(e, s, 0, -back), y = R.heightAt(f[0], f[2]) - 0.05;
  const hw = 0.72, H = 1.1, G = 0.55, L = 2.6;
  const P = (u: number, h: number, o: number) => at(e, s + u, y + h, -back + o);
  m.paint(WHITE).faceTo([P(-hw, 0, 0), P(hw, 0, 0), P(hw, H, 0), P(0, H + G, 0), P(-hw, H, 0)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) m.faceTo([P(d * hw, -0.1, 0), P(d * hw, H, -L), P(d * hw, H, 0)], e.tx * d, 0, e.tz * d);
  m.paint({ s: 0, c: shade(ROOF, 0.95) });
  for (const d of [-1, 1]) m.faceTo([P(0, H + G + 0.05, 0.15), P(d * (hw + 0.12), H - 0.05, 0.15), P(d * (hw + 0.12), H - 0.05, -L), P(0, H + G + 0.05, -L)], 0, 1, 0);
  if (k.lod === 2) return;
  m.paint(GLASS); quad(m, e, s - 0.42, s + 0.42, y + 0.28, y + 0.98, -back + 0.03);
  if (k.lod === 0) {
    m.paint(WHITE);
    quad(m, e, s - 0.03, s + 0.03, y + 0.28, y + 0.98, -back + 0.05);
    quad(m, e, s - 0.42, s + 0.42, y + 0.6, y + 0.66, -back + 0.05);
  }
}

function gableEnd(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, R = k.detail.roof, H = R.top - R.eave, hw = e.len / 2, c = hw;
  const prof: [number, number][] = [[-hw, 0], [-hw * 0.6, 0.65 * H], [0, H], [hw * 0.6, 0.65 * H], [hw, 0]];
  const out = 0.28;
  if (k.lod < 2) {
    for (let i = 0; i < 4; i++) {
      const [a, ha] = prof[i], [b, hb] = prof[i + 1];
      const P = (s: number, h: number, o: number) => at(e, c + s, R.eave + h, o);
      m.paint(k.detail.style.roof).faceTo([P(a, ha, 0), P(b, hb, 0), P(b, hb, out), P(a, ha, out)], 0, 1, 0);
      m.paint(WHITE).faceTo([P(a, ha, out), P(b, hb, out), P(b, hb - 0.2, out), P(a, ha - 0.2, out)], e.nx, 0, e.nz);
      if (k.lod === 0) m.faceTo([P(a, ha - 0.2, 0), P(b, hb - 0.2, 0), P(b, hb - 0.2, out), P(a, ha - 0.2, out)], 0, -1, 0);
    }
  }
  const hay = HAY.find((d) => facing(e, d));
  if (!hay) return;
  const y0 = R.eave - DROP, y1 = R.eave + H - 1.35;
  leaves(k, e, c, HAYW, y0, y1, 3);
  track(k, e, c, HAYW, y1 + 0.16, 0.05);
  if (k.lod === 2) return;
  m.paint(STONE); slab(k, e, c - HAYW / 2 - 0.18, c + HAYW / 2 + 0.18, y0 - 0.14, y0, 0.16);
  if (hay[2] === 1) {
    const s = c + right(e) * (HAYW / 2 + 0.55), y = y1 - 0.75, n = k.lod ? 8 : 14;
    m.paint(WHITE); disc(m, e, s, y, 0.52, 0.05, n);
    m.paint(IRON); disc(m, e, s, y, 0.42, 0.08, n);
    if (k.lod === 0) { m.paint({ s: 0, c: 0x8d8c88 }); for (const d of [-0.2, -0.07, 0.07, 0.2]) quad(m, e, s - 0.34, s + 0.34, y + d - 0.02, y + d + 0.02, 0.1); }
  }
}

function eave(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.detail.roof.eave, out = 0.38, ext = 0.3;
  if (k.lod === 2) return;
  const P = (s: number, h: number, o: number) => at(e, s, y + h, o);
  m.paint(k.detail.style.roof).faceTo([P(-ext, 0.3, -0.2), P(e.len + ext, 0.3, -0.2), P(e.len + ext, -0.05, out), P(-ext, -0.05, out)], e.nx, 1, e.nz);
  m.paint(WHITE).wall(e, -ext, e.len + ext, y - 0.2, y - 0.05, 0, 0, out);
  m.paint({ s: 0, c: shade(WHITE.c, 0.85) }).faceTo([P(-ext, -0.2, 0), P(e.len + ext, -0.2, 0), P(e.len + ext, -0.2, out), P(-ext, -0.2, out)], 0, -1, 0);
  m.paint(WHITE);
  if (k.lod === 0) for (const [s, d] of [[-ext, -1], [e.len + ext, 1]]) m.faceTo([P(s, -0.2, 0), P(s, -0.2, out), P(s, -0.05, out), P(s, 0.3, 0)], e.tx * d, 0, e.tz * d);
  for (const r of w.runs) if (r.hide < y - 0.5) bar(k, e, r.s0, r.s1, y - 0.42, y - 0.2, 0.05);
}

function slides(k: MassSite, w: Wall) {
  const e = w.e, base = k.model.base;
  for (const d of SLIDE) if (facing(e, d)) {
    const c = along(e, d[2], d[3]);
    if (c < 0 || c > e.len) continue;
    if (d[4] < 0) {
      const hw = -d[4] / 2, y0 = base + 0.1, y1 = base + 2.55, r = right(e);
      k.m.paint(OPEN); slab(k, e, c - hw, c + hw, y0, y1, 0.04);
      if (k.lod < 2) {
        k.m.paint(WHITE);
        for (const q of [c - hw - 0.07, c + hw + 0.07]) bar(k, e, q - 0.08, q + 0.08, y0, y1 + 0.14, 0.09);
        bar(k, e, c - hw, c + hw, y1, y1 + 0.14, 0.09);
        const l = c + r * (hw + 0.1), l0 = Math.min(l, l + r * 0.75), l1 = l0 + 0.75;
        k.m.paint(LEAF); k.lod ? quad(k.m, e, l0, l1, y0 + 0.05, y1, 0.12) : k.m.ebox(e, l0, l1, y0 + 0.05, y1, 0.1, 0.14);
        k.m.paint(WHITE);
        for (const q of [l0 + 0.07, l1 - 0.07]) quad(k.m, e, q - 0.07, q + 0.07, y0 + 0.05, y1, 0.155);
        for (const y of [y0 + 0.12, (y0 + y1) / 2, y1 - 0.07]) quad(k.m, e, l0, l1, y - 0.07, y + 0.07, 0.155);
      }
      track(k, e, c, -d[4], base + 2.74, 0.8);
      continue;
    }
    leaves(k, e, c, d[4], base + 0.1, base + 2.55, 2);
    track(k, e, c, d[4], base + 2.72, d[4] * 0.45);
  }
  for (const d of D.doorsOn(k, w)) {
    const top = D.entrance(k, d, { kind: 'casing', head: 'none', width: 0.16, d: 0.1, color: WHITE }) ?? d.ground + d.rise + d.h + 0.16;
    track(k, e, d.s, d.w, Math.min(top + 0.02, k.detail.roof.eave - DROP - 0.27), d.w * 0.4);
  }
}

function apron(k: MassSite, e: Edge) {
  if (k.lod === 2) return;
  for (const a of APRON) if (facing(e, a)) {
    const p = fromLeft(e, a[2]), q = fromLeft(e, a[3]), s0 = Math.min(p, q), s1 = Math.max(p, q), n = Math.max(1, Math.round((s1 - s0) / 6));
    const G = (s: number, o: number): P3 => { const v = at(e, s, 0, o); v[1] = k.groundY(v[0], v[2]) + 0.07; return v; };
    for (let i = 0; i < n; i++) {
      const u = s0 + ((s1 - s0) * i) / n, v = s0 + ((s1 - s0) * (i + 1)) / n;
      k.m.paint(i % 2 ? SLAB : { s: SLAB.s, c: shade(SLAB.c, 0.95) }).faceTo([G(u, 0), G(v, 0), G(v, a[4]), G(u, a[4])], 0, 1, 0);
    }
  }
}

export default {
  id: 'osm:way/1104445082',
  style(st) { st.roof = { s: SURF.seam, c: ROOF }; },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', trim: true, noSign: true }); },
  draw(k) {
    D.budget(k, [2600, 500, 200]);
    const walls = D.outerWalls(k, { min: 1.5 });
    if (k.mass.part === 0) {
      const r = k.detail.roof.ridges[0];
      if (!r) return;
      const [A, B] = r[0][2] < r[1][2] ? r : [r[1], r[0]];
      const L = Math.hypot(B[0] - A[0], B[2] - A[2]), ux = (B[0] - A[0]) / L, uz = (B[2] - A[2]) / L;
      const X = (t: number) => A[0] + (B[0] - A[0]) * t, Z = (t: number) => A[2] + (B[2] - A[2]) * t;
      for (const t of VENTS) vent(k, X(t), A[1], Z(t));
      if (k.lod < 2) {
        const P = (t: number, o: number, h: number): P3 => [X(t) - uz * o, A[1] + h, Z(t) + ux * o];
        k.m.paint({ s: 0, c: shade(ROOF, 1.12) });
        for (const d of [-1, 1]) k.m.faceTo([P(0, 0, 0.06), P(1, 0, 0.06), P(1, d * 0.3, -0.12), P(0, d * 0.3, -0.12)], 0, 1, 0);
      }
      for (const w of k.detail.walls) {
        const e = w.e;
        if (Math.abs(e.nx * ux + e.nz * uz) > 0.8) gableEnd(k, w);
        else {
          eave(k, w);
          const hw = Math.abs((A[0] - e.a[0]) * e.nx + (A[2] - e.a[1]) * e.nz);
          for (const t of DORMERS) dormer(k, e, along(e, X(t), Z(t)), hw * 0.4 - 1.15);
        }
      }
    } else D.eaves(k, walls, { frieze: 0.16, color: WHITE });
    for (const w of walls) { slides(k, w); if (k.mass.part === 0) apron(k, w.e); }
    const wins = D.windows(k, walls);
    D.sill(k, wins, { kind: 'stone', h: 0.14, d: 0.12, ext: 0.1, color: STONE });
    D.head(k, wins, { kind: 'soldier', h: 0.22, d: 0.04, ext: 0.06, color: { s: k.detail.style.wall.s, c: shade(k.detail.style.wall.c, 0.78) } });
    if (k.lod === 0) D.casing(k, wins, { width: 0.09, d: 0.05, color: WHITE });
  },
} satisfies Site;

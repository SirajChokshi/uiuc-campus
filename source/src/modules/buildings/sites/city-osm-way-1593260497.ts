import { SURF, at, mixc, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WALL = 0xe4e1d8;
const ROOF = 0x7892aa;
const TRIM: Surf = { s: SURF.plain, c: 0xc9cccd };
const WHITE: Surf = { s: SURF.plain, c: 0xeeede8 };
const GUTTER: Surf = { s: SURF.plain, c: 0x8d9aa6 };
const FRAME: Surf = { s: SURF.plain, c: 0xdcdbd5 };
const CONCRETE: Surf = { s: SURF.concrete, c: 0xa9a59d };
const DARK: Surf = { s: SURF.plain, c: 0x4a4d50 };
const PANE = [0x86837b, 0x918d84, 0x9a958b, 0x7f7c75];

const BAYS = 4, LO = 4.55, HI = 5.62;

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const bar = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod ? quad(k, e, s0, s1, y0, y1, o) : k.m.relief(e, s0, s1, y0, y1, o));

function rib(k: MassSite, e: Edge, s: number, y0: number, y1: number) {
  const m = k.m, w = 0.035, d = 0.025;
  m.paint({ s: 0, c: shade(WALL, 1.04) }).faceTo([at(e, s - w, y0, 0.004), at(e, s, y0, d), at(e, s, y1, d), at(e, s - w, y1, 0.004)], e.nx - e.tx, 0, e.nz - e.tz);
  m.paint({ s: 0, c: shade(WALL, 0.95) }).faceTo([at(e, s, y0, d), at(e, s + w, y0, 0.004), at(e, s + w, y1, 0.004), at(e, s, y1, d)], e.nx + e.tx, 0, e.nz + e.tz);
}

function clerestory(k: MassSite, e: Edge) {
  const m = k.m, y0 = k.model.base + LO, y1 = k.model.base + HI, ym = (y0 + y1) / 2;
  const m0 = 0.35, step = (e.len - 2 * m0) / BAYS;
  for (let i = 0; i < BAYS; i++) {
    const a = m0 + i * step + 0.28, b = m0 + (i + 1) * step - 0.28;
    if (k.lod === 2) { m.paint({ s: 0, c: PANE[0] }); quad(k, e, a, b, y0, y1, 0.06); continue; }
    const cells = 4, cw = (b - a) / cells;
    for (let c = 0; c < cells; c++) {
      const tone = PANE[(c * 7 + i * 3) % 4], s0 = a + c * cw, s1 = s0 + cw;
      m.paint({ s: 0, c: mixc(tone, 0x5a5853, 0.3) }); quad(k, e, s0, s1, y0, ym, 0.04);
      m.paint({ s: 0, c: tone }); quad(k, e, s0, s1, ym, y1, 0.04);
      if (k.close) {
        m.paint({ s: 0, c: shade(tone, 0.9) });
        for (let s = s0 + 0.15; s < s1 - 0.1; s += 0.23) quad(k, e, s, s + 0.04, ym, y1, 0.046);
      }
    }
    m.paint(FRAME);
    bar(k, e, a - 0.08, b + 0.08, y0 - 0.1, y0 + 0.02, 0.13);
    bar(k, e, a - 0.08, b + 0.08, y1 - 0.02, y1 + 0.1, 0.12);
    bar(k, e, a, b, ym - 0.045, ym + 0.045, 0.1);
    for (let c = 0; c <= cells; c++) {
      const s = a + c * cw, t = c === 0 || c === cells ? 0.06 : 0.025;
      if (k.lod && c % 2 && c !== cells) continue;
      bar(k, e, s - t, s + t, y0, y1, 0.09);
    }
    if (k.lod === 0) { m.paint({ s: 0, c: shade(WALL, 0.78) }); quad(k, e, a - 0.08, b + 0.08, y0 - 0.16, y0 - 0.1, 0.05); }
  }
  m.paint({ s: 0, c: shade(WALL, 1.02) });
  if (k.lod < 2) for (let i = 1; i < BAYS; i++) { const s = m0 + i * step; bar(k, e, s - 0.2, s + 0.2, y0 - 0.1, k.top, 0.1); }
}

function siding(k: MassSite, e: Edge, long: boolean) {
  const m = k.m, base = k.model.base, R = k.detail.roof;
  const doors = k.doors.filter((d) => d.wall.e === e);
  const clear = (s: number) => doors.find((d) => Math.abs(d.s - s) < d.w / 2 + 0.25);
  if (k.lod === 0) {
    for (let s = 0.45; s < e.len - 0.3; s += 0.46) {
      const d = clear(s), y0 = d ? d.ground + d.rise + d.h + 0.3 : base + 0.38;
      let y1 = long ? base + LO - 0.16 : k.top;
      if (!long) y1 = Math.max(k.top, R.top - ((R.top - R.eave) * Math.abs(s - e.len / 2)) / (e.len / 2)) - 0.05;
      if (y1 > y0 + 0.3) rib(k, e, s, y0, y1);
    }
  }
  if (k.lod === 2) return;
  m.paint(TRIM);
  bar(k, e, 0, 0.16, base + 0.3, k.top, 0.07);
  bar(k, e, e.len - 0.16, e.len, base + 0.3, k.top, 0.07);
  let t = 0;
  for (const d of [...doors].sort((p, q) => p.s - q.s)) {
    if (d.s - d.w / 2 - 0.2 > t) bar(k, e, t, d.s - d.w / 2 - 0.2, base + 0.3, base + 0.38, 0.07);
    t = d.s + d.w / 2 + 0.2;
  }
  bar(k, e, t, e.len, base + 0.3, base + 0.38, 0.07);
  if (long) {
    const over = k.detail.style.overhang, y = R.eave - over * 0.28;
    m.paint(GUTTER);
    if (k.lod) quad(k, e, -over, e.len + over, y - 0.22, y - 0.02, over + 0.12);
    else m.ebox(e, -over, e.len + over, y - 0.22, y - 0.02, over, over + 0.16);
    for (const s of [0.45, e.len - 0.45]) {
      if (clear(s)) continue;
      bar(k, e, s - 0.06, s + 0.06, base + 0.25, y - 0.5, 0.16);
      if (k.lod === 0) {
        m.beam(at(e, s, y - 0.52, 0.1), at(e, s, y - 0.18, over + 0.08), 0.11);
        m.beam(at(e, s, base + 0.3, 0.1), at(e, s, base + 0.12, 0.4), 0.11);
      }
    }
  }
}

function entry(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, y = d.ground + d.rise, hw = d.w / 2;
  D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.12, d: 0.08, color: GUTTER });
  if (k.lod === 2) return;
  const g = (s: number, o: number): P3 => { const p = at(e, s, 0, o); p[1] = Math.max(k.groundY(p[0], p[2]), d.ground - 0.3) + 0.06; return p; };
  m.paint(CONCRETE).faceTo([g(d.s - hw - 0.6, 0), g(d.s + hw + 0.6, 0), g(d.s + hw + 0.6, 1.8), g(d.s - hw - 0.6, 1.8)], 0, 1, 0);
  m.paint(GUTTER);
  bar(k, e, d.s - hw - 0.16, d.s + hw + 0.16, y + d.h + 0.12, y + d.h + 0.2, 0.14);
  if (k.lod === 0) { m.paint(DARK); quad(k, e, d.s - hw, d.s + hw, y, y + 0.05, 0.06); }
}

function roof(k: MassSite) {
  const m = k.m, R = k.detail.roof, r = R.ridges[0];
  if (!r) return;
  const [A, B] = r[0][0] < r[1][0] ? r : [r[1], r[0]];
  const L = Math.hypot(B[0] - A[0], B[2] - A[2]), ux = (B[0] - A[0]) / L, uz = (B[2] - A[2]) / L, over = k.detail.style.overhang;
  const P = (s: number, o: number, h: number): P3 => [A[0] + ux * s - uz * o, R.top + h, A[2] + uz * s + ux * o];
  const x = A[0] + ux * L * 0.48, z = A[2] + uz * L * 0.48, y = R.top;
  const n = [12, 8, 6][k.lod];
  m.paint(WHITE).cyl(x, y - 0.3, z, 0.55, 0.5, 1.0, n, false);
  if (k.lod < 2) {
    m.paint(DARK).cyl(x, y + 0.7, z, 0.46, 0.46, 0.35, n, false);
    if (k.lod === 0) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; m.paint(WHITE).box(x + Math.cos(a) * 0.48, y + 0.7, z + Math.sin(a) * 0.48, 0.1, 0.36, 0.1, 1, 0, 3); }
  }
  m.paint(WHITE).cyl(x, y + (k.lod < 2 ? 1.02 : 0.7), z, 0.8, 0.12, 0.45, n);
  if (k.lod === 2) return;
  m.paint({ s: 0, c: shade(ROOF, 1.08) });
  for (const d of [-1, 1]) m.faceTo([P(-over, 0, 0.07), P(L + over, 0, 0.07), P(L + over, d * 0.35, -0.06), P(-over, d * 0.35, -0.06)], 0, 1, 0);
  if (k.lod) return;
  for (const f of R.faces) {
    const lo = f.filter((p) => p[1] < R.eave + 0.1), hi = f.filter((p) => p[1] > R.top - 0.1);
    if (lo.length !== 2 || hi.length !== 2) continue;
    const run = (p: P3) => (p[0] - A[0]) * ux + (p[2] - A[2]) * uz;
    lo.sort((p, q) => run(p) - run(q)); hi.sort((p, q) => run(p) - run(q));
    const lerp = (p: P3, q: P3, t: number, h: number): P3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + h, p[2] + (q[2] - p[2]) * t];
    const N = 50;
    for (let i = 1; i < N; i++) {
      const t = i / N, w = 0.05 / L;
      m.paint({ s: 0, c: shade(ROOF, 1.1) }).faceTo([lerp(lo[0], lo[1], t - w, 0.01), lerp(lo[0], lo[1], t, 0.06), lerp(hi[0], hi[1], t, 0.06), lerp(hi[0], hi[1], t - w, 0.01)], 0, 1, 0);
      m.paint({ s: 0, c: shade(ROOF, 0.86) }).faceTo([lerp(lo[0], lo[1], t, 0.06), lerp(lo[0], lo[1], t + w, 0.01), lerp(hi[0], hi[1], t + w, 0.01), lerp(hi[0], hi[1], t, 0.06)], 0, 1, 0);
    }
  }
}

export default {
  id: 'osm:way/1593260497',
  style(st) {
    st.roof = { s: SURF.seam, c: ROOF };
    st.trim = { s: SURF.plain, c: 0x8d9aa6 };
  },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', noSign: true }); },
  draw(k) {
    roof(k);
    for (const d of k.doors) entry(k, d);
    const walls = D.outerWalls(k);
    D.eaves(k, walls, { fascia: 0.24, frieze: 0.15, rakes: false, color: GUTTER, soffit: WHITE });
    for (const w of walls) {
      const long = Math.abs(w.e.nz) > 0.8;
      if (long) clerestory(k, w.e);
      siding(k, w.e, long);
    }
  },
} satisfies Site;

import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0ede6 };
const SOFT: Surf = { s: SURF.plain, c: 0xd9d5cc };
const STONE: Surf = { s: SURF.plain, c: 0xb9b5aa };
const IRON: Surf = { s: SURF.plain, c: 0x1f2022 };
const COPPER: Surf = { s: SURF.plain, c: 0x5f7f6e };
const GLASS: Surf = { s: SURF.glass, c: 0x3a444c };
const CONC: Surf = { s: SURF.concrete, c: 0xb4b0a6 };

function strip(k: MassSite, e: Edge, lo: [number, number][], hi: [number, number][], o0: number, o1: number) {
  const m = k.m, P = (p: [number, number], o: number): P3 => at(e, p[0], p[1], o);
  for (let i = 0; i < lo.length - 1; i++) {
    m.faceTo([P(lo[i], o1), P(lo[i + 1], o1), P(hi[i + 1], o1), P(hi[i], o1)], e.nx, 0, e.nz);
    m.faceTo([P(lo[i], o0), P(lo[i + 1], o0), P(hi[i + 1], o0), P(hi[i], o0)], -e.nx, 0, -e.nz);
    const ds = hi[i + 1][0] - hi[i][0], dy = hi[i + 1][1] - hi[i][1], sg = ds < 0 ? -1 : 1;
    m.faceTo([P(hi[i], o0), P(hi[i + 1], o0), P(hi[i + 1], o1), P(hi[i], o1)], -e.tx * dy * sg, ds * sg, -e.tz * dy * sg);
    if (k.lod === 0) m.faceTo([P(lo[i], o0), P(lo[i + 1], o0), P(lo[i + 1], o1), P(lo[i], o1)], e.tx * dy * sg, -ds * sg, e.tz * dy * sg);
  }
}

type Q = [number, number];
const flat = (k: MassSite, e: Edge, pts: Q[], o: number) => k.m.faceTo(pts.map((p) => at(e, p[0], p[1], o)), e.nx, 0, e.nz);
function arc(c: number, y: number, hw: number, rise: number, n: number): Q[] {
  const R = (hw * hw + rise * rise) / (2 * rise), out: Q[] = [];
  for (let i = 0; i <= n; i++) { const d = -hw + (2 * hw * i) / n; out.push([c + d, y + rise - R + Math.sqrt(Math.max(0, R * R - d * d))]); }
  return out;
}
const lift = (a: Q[], d: number): Q[] => a.map(([s, y]) => [s, y + d]);
function band(k: MassSite, e: Edge, lo: Q[], hi: Q[], o: number) {
  if (k.lod === 0) strip(k, e, lo, hi, 0, o);
  else for (let i = 0; i < lo.length - 1; i++) flat(k, e, [lo[i], lo[i + 1], hi[i + 1], hi[i]], o);
}
const board = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => {
  if (k.lod === 0) k.m.relief(e, a, b, y0, y1, o); else k.m.wall(e, a, b, y0, y1, 0, 0, o);
};

function segHead(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number) {
  const m = k.m, hw = w / 2, y1 = y0 + h, n = k.lod === 0 ? 6 : 3, t = 0.11;
  m.paint(WHITE);
  board(k, e, c - hw - t, c - hw, y0, y1 - 0.12, 0.07);
  board(k, e, c + hw, c + hw + t, y0, y1 - 0.12, 0.07);
  const lo = arc(c, y1 - 0.14, hw, 0.14, n);
  const head: Q[] = [[c - hw - t, y1 - 0.14], ...lo, [c + hw + t, y1 - 0.14]];
  band(k, e, head, lift(head, 0.22), 0.08);
  if (k.lod === 0) {
    const wall = k.detail.style.wall;
    m.paint({ s: wall.s, c: shade(wall.c, 0.9) });
    const b = arc(c, y1 + 0.08, hw + 0.2, 0.16, n);
    strip(k, e, b, lift(b, 0.2), 0, 0.04);
  }
}

function heads(k: MassSite, w: Wall) {
  const g = w.style.ground;
  if (!g || g.win.mode !== MODE.punched || !g.bays || k.lod === 2) return;
  const r = w.runs.find((q) => q.hide === -Infinity);
  if (!r) return;
  const L = r.s1 - r.s0, bw = Math.min((L - 0.2) / g.bays, g.bay), a = r.s0 + (L - bw * g.bays) / 2;
  for (let i = 0; i < g.bays; i++) {
    const c = a + (i + 0.5) * bw;
    if (k.doors.some((d) => d.wall === w && Math.abs(d.s - c) < 1.5)) continue;
    segHead(k, w.e, c, k.mass.y0 + g.win.sill, g.win.w, g.win.h);
  }
}

function portal(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, c = d.s, y = d.ground + d.rise, hw = d.w / 2, r = hw + 0.1, top = y + d.h + 0.4;
  m.paint(WHITE).wall(e, c - hw - 0.12, c + hw + 0.12, y + d.h, top, 0, 0, 0.1);
  if (k.lod < 2) k.pane(e, c - hw + 0.05, c + hw - 0.05, y + d.h + 0.14, top - 0.04, 0.12, { ...k.detail.style.win, frame: WHITE.c });
  if (k.lod === 0) {
    m.paint({ s: SURF.plain, c: 0x343437 });
    for (const sg of [-1, 1]) for (const [p, q] of [[0.25, 0.9], [1.1, 2.1]]) m.wall(e, c + sg * 0.27 - 0.18, c + sg * 0.27 + 0.18, y + p, y + q, 0, 0, 0.11);
    m.paint({ s: SURF.metal, c: 0xb09050 }).wall(e, c - 0.14, c + 0.14, y + 0.97, y + 1.03, 0, 0, 0.115);
  }
  m.paint(WHITE);
  for (const sg of [-1, 1]) {
    const a = c + sg * r, b = c + sg * (r + 0.22), l = Math.min(a, b), h = Math.max(a, b);
    m.relief(e, l, h, y - 0.1, top, 0.22);
    if (k.lod === 0) {
      m.relief(e, l - 0.03, h + 0.03, y - 0.1, y + 0.3, 0.26);
      m.relief(e, l - 0.04, h + 0.04, top - 0.22, top, 0.28);
    }
  }
  const W = r + 0.32, E = top + 0.36;
  m.relief(e, c - W, c + W, top, E - 0.12, 0.26);
  m.relief(e, c - W - 0.12, c + W + 0.12, E - 0.12, E, 0.38);
  const n = [8, 4, 2][k.lod], gap = 0.36, H = 0.55;
  for (const sg of [-1, 1]) {
    const lo: Q[] = [], hi: Q[] = [], foot: Q[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = c + sg * (W + 0.05 - t * (W + 0.05 - gap));
      const rise = H * (0.5 - 0.5 * Math.cos(Math.PI * t));
      lo.push([s, E + rise]); hi.push([s, E + rise + 0.13]); foot.push([s, E]);
    }
    m.paint(SOFT); strip(k, e, foot, lo, 0, 0.14);
    m.paint(WHITE); strip(k, e, lo, hi, 0, 0.32);
    if (k.lod < 2) m.ebox(e, c + sg * gap - 0.08, c + sg * gap + 0.08, E + H - 0.06, E + H + 0.12, 0.1, 0.34);
  }
  if (k.lod < 2) {
    const ring: Q[] = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ring.push([c + Math.cos(a) * 0.17, E + 0.32 + Math.sin(a) * 0.18]); }
    m.paint(WHITE); flat(k, e, ring, 0.16);
    m.relief(e, c - 0.12, c + 0.12, E, E + 0.16, 0.2);
  }
  if (k.lod < 2) {
    m.paint(CONC);
    const s = hw + 0.75, n2 = Math.ceil(d.rise / 0.17), land = Math.min(1.2, d.depth);
    for (let i = 0; i < n2; i++) m.ebox(e, c - s, c + s, d.ground - 1, y - (i * d.rise) / n2 - 0.01, i ? land + (i - 1) * 0.32 : 0, land + i * 0.32, 1);
  }
}

function rail(k: MassSite, e: Edge, a: Q, b: Q, y: number) {
  const m = k.m.paint(IRON), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  m.beam(at(e, a[0], y + 0.9, a[1]), at(e, b[0], y + 0.9, b[1]), 0.05);
  if (k.lod) return;
  m.beam(at(e, a[0], y + 0.12, a[1]), at(e, b[0], y + 0.12, b[1]), 0.04);
  const n = Math.round(len / 0.3);
  for (let i = 0; i <= n; i++) {
    const t = i / n, [x, , z] = at(e, a[0] + (b[0] - a[0]) * t, 0, a[1] + (b[1] - a[1]) * t);
    m.box(x, y, z, 0.035, 0.9, 0.035, 1, 0, 3);
  }
}

const TERR = { half: 4.2, out: 1.2 };

function terrace(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, c = d.s, y = d.ground + d.rise, g = d.w / 2 + 0.4, { half, out } = TERR;
  for (const [a, b] of [[c - half, c - g], [c + g, c + half]]) {
    m.paint(k.detail.style.wall).ebox(e, a, b, d.ground - 1, y - 0.08, 0, out, 3);
    m.paint(CONC).ebox(e, a - 0.03, b + 0.03, y - 0.1, y, 0, out + 0.03, 1);
  }
  m.paint(k.detail.style.wall).ebox(e, c - half, c - half + 0.4, d.ground - 1, y + 0.75, out, out + 2.0, 1);
}

function sideDoor(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, c = d.s, y = d.ground + d.rise, hw = d.w / 2, top = y + d.h + 0.1, n = k.lod === 0 ? 10 : 5;
  terrace(k, d);
  const inner = arc(c, top, hw, hw, n), outer = arc(c, top, hw + 0.14, hw + 0.14, n);
  m.paint(GLASS); flat(k, e, inner, 0.1);
  m.paint(WHITE);
  band(k, e, inner, outer, 0.2);
  for (const sg of [-1, 1]) board(k, e, Math.min(c + sg * hw, c + sg * (hw + 0.14)), Math.max(c + sg * hw, c + sg * (hw + 0.14)), y, top, 0.2);
  board(k, e, c - hw, c + hw, top - 0.12, top, 0.16);
  if (k.lod === 2) return;
  if (k.lod === 0) for (const a of [0.25, 0.5, 0.75]) m.beam(at(e, c, top, 0.12), at(e, c + Math.cos(a * Math.PI) * hw, top + Math.sin(a * Math.PI) * hw, 0.12), 0.04);
  const g = hw + 0.45, { half, out } = TERR;
  rail(k, e, [c - half + 0.1, out - 0.1], [c - g, out - 0.1], y);
  rail(k, e, [c + g, out - 0.1], [c + half - 0.1, out - 0.1], y);
  rail(k, e, [c + half - 0.1, 0.1], [c + half - 0.1, out - 0.1], y);
  const s0 = c - half;
  m.paint(STONE).ebox(e, s0 - 0.04, s0 + 0.44, y + 0.75, y + 0.83, out, out + 2.04, 0);
  if (k.lod === 0) {
    const f = edgeAB(pt2(e, s0, out + 2.0), pt2(e, s0, out));
    const face = (f.nx * e.tx + f.nz * e.tz) < 0 ? f : edgeAB(f.b, f.a);
    k.signs.push({ text: 'ΣN', p: at(face, 1.0, y + 0.35, 0.03), nx: face.nx, nz: face.nz, w: 1.2, h: 0.5, fg: 0x1e1e1e, bg: 0xeeeeea, serif: true, lit: false });
  }
}

function parapet(k: MassSite, e: Edge, y: number, rise: number) {
  const m = k.m, L = e.len, h = 0.45, up = (s: number) => y + rise * (1 - Math.abs(s - L / 2) / (L / 2));
  const wall = k.detail.style.wall;
  for (const [a, b] of [[0, L / 2], [L / 2, L]]) {
    m.paint(wall); strip(k, e, [[a, up(a) - 0.3], [b, up(b) - 0.3]], [[a, up(a) + h], [b, up(b) + h]], -0.4, 0.04);
    m.paint(STONE); strip(k, e, [[a, up(a) + h], [b, up(b) + h]], [[a, up(a) + h + 0.14], [b, up(b) + h + 0.14]], -0.46, 0.1);
  }
  for (const s of [0, L - 0.6]) {
    m.paint(wall).ebox(e, s, s + 0.6, y - 0.2, y + 1.2, -0.45, 0.06);
    if (k.lod < 2) m.paint(STONE).ebox(e, s - 0.05, s + 0.65, y + 1.2, y + 1.32, -0.5, 0.12);
  }
}

function lunette(k: MassSite, e: Edge, y: number) {
  const m = k.m, c = e.len / 2, n = k.lod === 0 ? 10 : 5;
  const fan = (r: number, o: number, dy: number) => {
    const p: P3[] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; p.push(at(e, c + Math.cos(a) * r, y + dy + Math.sin(a) * r, o)); }
    m.faceTo(p, e.nx, 0, e.nz);
  };
  m.paint(WHITE); fan(0.85, 0.03, 0);
  m.paint({ s: SURF.glass, c: 0x3a444c }); fan(0.7, 0.05, 0.08);
  if (k.lod === 0) {
    m.paint(WHITE);
    for (const a of [0.25, 0.5, 0.75]) m.beam(at(e, c, y + 0.08, 0.06), at(e, c + Math.cos(a * Math.PI) * 0.7, y + 0.08 + Math.sin(a * Math.PI) * 0.7, 0.06), 0.04);
  }
}

function frieze(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  const m = k.m.paint(WHITE);
  if (k.lod === 2) { m.wall(e, s0, s1, y - 1.05, y, 0, 0, 0.08); return; }
  m.relief(e, s0, s1, y - 1.0, y - 0.3, 0.06);
  m.relief(e, s0, s1, y - 1.08, y - 0.98, 0.12);
}

export default {
  id: 'osm:way/402039738',
  keepCorrections: true,
  style(st, { mass }) {
    if (mass.kind === 'chimney') return;
    st.bands = false;
    st.plinthH = 0;
  },
  draw(k) {
    const { m, mass, detail } = k, y = mass.y1;
    if (mass.kind === 'chimney') {
      const b = mass.box, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, w = b.maxX - b.minX, d = b.maxZ - b.minZ;
      m.paint({ s: detail.style.wall.s, c: shade(detail.style.wall.c, 0.9) }).box(cx, y - 0.4, cz, w + 0.16, 0.4, d + 0.16, 1, 0, 0);
      m.paint(STONE).box(cx, y, cz, w + 0.26, 0.22, d + 0.26, 1, 0, k.lod ? 1 : 0);
      return;
    }
    const rise = detail.roof.top - y;
    for (const w of detail.walls) {
      const e = w.e;
      if (mass.part === 0 && Math.abs(e.nx) > 0.5) {
        parapet(k, e, y, rise);
        heads(k, w);
        if (k.lod < 2) lunette(k, e, y + 2.6);
        const c = e.len / 2;
        m.paint(detail.style.wall).ebox(e, c - 1.6, c + 1.6, y + rise - 1.5, y + rise + 0.7, -0.9, 0.0, 1);
        if (k.lod < 2) m.paint(STONE).ebox(e, c - 1.6, c + 1.6, y + rise + 0.7, y + rise + 0.82, -0.95, 0.06, 0);
        continue;
      }
      if (mass.part > 0 && Math.abs(e.nz) > 0.5) {
        if (e.nz > 0 && w.runs.some((r) => r.clear > 1)) {
          const back = -3.1 - rise / 0.89 - 0.3, c = e.len / 2;
          for (const s of [0, e.len]) m.paint(detail.style.roof).faceTo([at(e, s, y, -3.0), at(e, c, y + rise, -3.0), at(e, c, y + rise, back), at(e, s, y, back)], 0, 1, 0);
          if (k.lod < 2) for (const s of [0, e.len]) m.paint(WHITE).beam(at(e, s, y, 0.1), at(e, c, y + rise, 0.1), 0.22);
        }
        continue;
      }
      heads(k, w);
      for (const r of w.runs) {
        if (r.clear < 1 && r.hide > y - 1.3) continue;
        frieze(k, e, r.s0, r.s1, y);
        if (k.lod === 0 && mass.part === 0 && e.nz < -0.5) for (const s of [0.35, e.len - 0.35]) {
          const [x, , z] = at(e, s, 0, 0.08);
          m.paint(COPPER).box(x, mass.y0, z, 0.14, y - 1.4 - mass.y0, 0.16, 1, 0, 3);
          m.relief(e, s - 0.2, s + 0.2, y - 1.45, y - 1.1, 0.3);
          m.relief(e, s - 0.24, s + 0.24, y - 1.15, y - 1.08, 0.34);
        }
      }
    }
    for (const d of k.doors) if (d.main) portal(k, d); else if (d.wall.e.nx < -0.5) sideDoor(k, d);
  },
  collide(k) {
    for (const d of k.doors) if (!d.main && d.wall.e.nx < -0.5) terrace(k, d);
  },
} satisfies Site;

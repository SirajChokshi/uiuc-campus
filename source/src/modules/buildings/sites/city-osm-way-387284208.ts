import { SURF, at, edgeAB, type Door, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

function arch(k: MassSite, o: Door, fill: Surf, ring: Surf, rw: number, d: number) {
  const m = k.m, e = o.wall.e, y0 = o.ground + o.rise, y = y0 + o.h, r = o.w / 2, n = k.lod ? 5 : 10, c = o.s;
  const P = (i: number, R: number, out: number) => at(e, c + Math.cos((i / n) * Math.PI) * R, y + Math.sin((i / n) * Math.PI) * R, out);
  m.paint(fill).faceTo(Array.from({ length: n + 1 }, (_, i) => P(i, r, 0.2)), e.nx, 0, e.nz);
  m.paint(ring);
  for (let i = 0; i < n; i++) {
    m.faceTo([P(i, r, d), P(i + 1, r, d), P(i + 1, r + rw, d), P(i, r + rw, d)], e.nx, 0, e.nz);
    const a = ((i + 0.5) / n) * Math.PI;
    m.faceTo([P(i, r + rw, 0), P(i + 1, r + rw, 0), P(i + 1, r + rw, d), P(i, r + rw, d)], e.tx * Math.cos(a), Math.sin(a), e.tz * Math.cos(a));
  }
  m.relief(e, c - r - rw, c - r, y0, y, d); m.relief(e, c + r, c + r + rw, y0, y, d);
}

function arcade(k: MassSite, e: Edge, n: number, pier: number, y0: number, spring: number, top: number, th: number, wall: Surf) {
  const m = k.m.paint(wall), w = (e.len - pier * (n + 1)) / n, r = w / 2, seg = k.lod ? 4 : 8;
  for (let i = 0; i <= n; i++) { const s = i * (w + pier); m.ebox(e, s, s + pier, y0, top, -th, 0, 3); }
  for (let i = 0; i < n; i++) {
    const c = pier + r + i * (w + pier);
    const P = (j: number) => { const a = Math.PI * (1 - j / seg); return [c + Math.cos(a) * r, spring + Math.sin(a) * r]; };
    for (let j = 0; j < seg; j++) {
      const [a, ya] = P(j), [b, yb] = P(j + 1);
      m.faceTo([at(e, a, ya, 0), at(e, b, yb, 0), at(e, b, top, 0), at(e, a, top, 0)], e.nx, 0, e.nz);
      m.faceTo([at(e, a, ya, -th), at(e, b, yb, -th), at(e, b, top, -th), at(e, a, top, -th)], -e.nx, 0, -e.nz);
      m.faceTo([at(e, a, ya, 0), at(e, b, yb, 0), at(e, b, yb, -th), at(e, a, ya, -th)], e.tx * (ya - yb), -(b - a), e.tz * (ya - yb));
    }
  }
}

function build(k: MassSite) {
  const white = { s: SURF.plain, c: 0xf2f0ea }, st = k.detail.style, m = k.m, y0 = k.model.base;
  const d = D.mainDoor(k);
  if (d) {
    const e = d.wall.e, y = d.ground + d.rise, c = d.s, t = y + d.h + 0.55;
    D.stoop(k, d, { width: 2.6, landing: 0.8, rails: 'none' });
    if (!k.col && k.lod < 2) {
      m.paint(white).relief(e, c - 1.15, c + 1.15, y + d.h, t, 0.12);
      arch(k, d, { s: SURF.glass, c: 0x3a4448 }, white, 0.16, 0.26);
      for (const sg of [-1, 1]) {
        const p = c + sg * 0.95;
        m.paint(white).relief(e, p - 0.22, p + 0.22, y, t, 0.3);
        m.relief(e, p - 0.27, p + 0.27, y, y + 0.3, 0.34);
        m.ebox(e, Math.min(c + sg * 0.55, c + sg * 1.4), Math.max(c + sg * 0.55, c + sg * 1.4), t - 0.05, t + 0.15, 0, 0.6);
        m.beam(at(e, c + sg * 1.4, t + 0.18, 0.55), at(e, c, t + 1.0, 0.55), 0.16);
        m.faceTo([at(e, c + sg * 1.3, t + 0.15, 0.45), at(e, c, t + 0.95, 0.45), at(e, c, t + 0.15, 0.45)], e.nx, 0, e.nz);
        m.paint(st.roof).faceTo([at(e, c + sg * 1.45, t + 0.25, 0), at(e, c + sg * 1.45, t + 0.25, 0.62), at(e, c, t + 1.1, 0.62), at(e, c, t + 1.1, 0)], e.tx * sg, 1.5, e.tz * sg);
      }
      m.paint(white).ebox(e, c - 0.6, c + 0.6, t, t + 0.15, 0, 0.45);
      for (const o of D.windows(k, d.wall)) {
        m.paint(st.wall).relief(e, o.s0 - 0.12, o.s1 + 0.12, o.y1, o.y1 + 0.28, 0.04);
        m.paint(white).relief(e, o.s - 0.11, o.s + 0.11, o.y1, o.y1 + 0.34, 0.08);
      }
    }
  }
  const X = 1100.58, D2 = 3.0, Z0 = 81.6, Z1 = 87.0, fl = y0 + 0.7, top = y0 + 3.9;
  const S = edgeAB([X, Z1], [X + D2, Z1]), E = edgeAB([X + D2, Z1], [X + D2, Z0]), N = edgeAB([X + D2, Z0], [X, Z0]);
  if (k.col) { m.ebox(S, 0, D2, y0 - 0.5, top, -5.4, 0); return; }
  m.paint(st.wall).ebox(S, -0.1, D2, y0 - 0.6, fl, -5.4, 0, 1);
  m.paint(white).ebox(S, -0.1, D2 + 0.15, top, top + 0.25, -5.55, 0.15);
  m.paint({ s: SURF.membrane, c: 0x5a5552 }).ebox(S, -0.1, D2 + 0.05, top + 0.25, top + 0.32, -5.45, 0.05, 1);
  if (k.lod === 2) { m.paint(st.wall).ebox(S, 0, D2, fl, top, -5.4, 0, 3); return; }
  arcade(k, S, 1, 0.5, fl, fl + 1.8, top, 0.4, st.wall);
  arcade(k, N, 1, 0.5, fl, fl + 1.8, top, 0.4, st.wall);
  arcade(k, E, 2, 0.5, fl, fl + 1.8, top, 0.4, st.wall);
  for (const f of [S, E, N]) m.paint(st.wall).ebox(f, 0, f.len, fl, fl + 0.6, -0.35, -0.03, 1);
}

export default {
  id: 'osm:way/387284208',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;

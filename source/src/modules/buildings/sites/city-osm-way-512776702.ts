import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2f2f0 };
const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0 - k.mass.y0, o);
const trim = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) => (k.lod === 0 && k.fine ? k.m.relief(e, a, b, y0, y1, d) : flat(k, e, a, b, y0, y1, d));

function enclosure(k: MassSite, solid = false) {
  const w = k.detail.walls.find((x) => x.e.nz > 0.9), side = k.detail.walls.find((x) => x.e.nx > 0.9);
  if (!w || !side) return;
  const { e } = w, m = k.m, L = e.len, y = k.mass.y1, base = k.model.base, deep = side.e.len + 0.05;
  const pk = L - 1.0, hi = base + 5.8, east = base + 5.15;
  const P = (s: number, h: number, o: number): P3 => at(e, s, h, o);
  m.paint(w.style.wall, 0, k.gr);
  m.wall(e, 0, pk, y, y, 0, y - base, 0, hi);
  m.wall(e, pk, L, y, hi, pk, y - base, 0, east);
  m.wall(side.e, 0, side.e.len, y, east, 0, y - base);
  const o = solid ? 0 : 0.3, t = solid ? 0 : 0.2;
  for (const [s0, h0, d] of [[0, y, -1], [L, east, 1]]) {
    const g = (hi - h0) / Math.abs(pk - s0), s = s0 + d * o, h = h0 - g * o;
    const A = P(s, h + t, o), B = P(pk, hi + t, o), C = P(pk, hi + t, -deep), D = P(s, h + t, -deep);
    m.paint(k.detail.style.roof).faceTo([A, B, C, D], e.tx * d, 1, e.tz * d);
    if (solid) continue;
    const a = P(s, h, o), b = P(pk, hi, o), c = P(pk, hi, -deep), dd = P(s, h, -deep);
    m.paint(WHITE).faceTo([a, b, B, A], e.nx, 0, e.nz);
    if (k.lod === 2) continue;
    m.faceTo([a, b, c, dd], -e.tx * d, -1, -e.tz * d);
    m.faceTo([a, dd, D, A], e.tx * d, 0, e.tz * d);
  }
}

function dropLamps(k: MassSite) {
  const m = k.m, f = m.f;
  for (const d of k.doors) {
    const e = d.wall.e, y = d.ground + d.rise + 1.8, [cx, , cz] = at(e, d.s + d.w / 2 + 0.45, y, (d.seat ?? 0) + 0.12);
    for (let i = m.ni - 3; i >= 0; i -= 3) {
      const v = m.idx[i], q = v * 10, sf = m.c[v * 4 + 3];
      if ((sf === SURF.lamp || sf === SURF.metal) && Math.abs(f[q] - cx) < 0.3 && Math.abs(f[q + 2] - cz) < 0.3 && f[q + 1] > y - 0.03 && f[q + 1] < y + 0.39) m.idx[i + 1] = m.idx[i + 2] = v;
    }
  }
}

export default {
  id: 'osm:way/512776702',
  keepCorrections: true,
  collide(k) { if (k.mass.part !== 0) enclosure(k, true); },
  draw(k) {
    const m = k.m, base = k.model.base, top = k.mass.y1;
    if (k.mass.part !== 0) { if (k.lod === 0) dropLamps(k); enclosure(k); }
    const shake = k.detail.gables?.find((g) => g.surf)?.surf ?? { s: SURF.shingle_wood, c: 0x625a54 };
    for (const w of k.detail.walls) {
      const { e } = w;
      if (k.mass.part !== 0) {
        if (k.lod === 0) for (const p of w.fit?.panels ?? []) if (p.depth < -0.5) {
          m.paint({ s: SURF.concrete, c: 0xa9a59c });
          m.ebox(e, Math.max(0, p.s0 - 0.2), Math.min(e.len, p.s1 + 0.2), base - 0.3, base + 0.08, 0, 1.0, 1);
        }
        continue;
      }
      if (k.lod === 2 && e.nx > 0) continue;
      for (const p of w.fit?.panels ?? []) {
        const win = p.win;
        if (!win) continue;
        for (let i = 0; i < p.n; i++) {
          const c = p.a + (i + 0.5) * p.bw, a = c - win.w / 2, b = c + win.w / 2, t = 0.12, foot = base + 0.2;
          m.paint(shake, 0, k.gr);
          let y = foot;
          for (let r = 0; r < p.rows; r++) {
            const y0 = p.base + r * win.floorH + win.sill;
            flat(k, e, a, b, y, y0, 0.05); y = y0 + win.h;
          }
          if (k.lod === 2) continue;
          flat(k, e, a, b, y, top, 0.05);
          m.paint(WHITE);
          trim(k, e, a - t, a, foot, top, 0.08); trim(k, e, b, b + t, foot, top, 0.08);
          for (let r = 0; r < p.rows; r++) {
            const y0 = p.base + r * win.floorH + win.sill;
            trim(k, e, a, b, y0 - 0.1, y0, 0.09); trim(k, e, a, b, y0 + win.h, y0 + win.h + 0.1, 0.08);
            if (k.lod === 0) flat(k, e, c - 0.06, c + 0.06, y0, y0 + win.h, 0.03);
          }
        }
      }
      if (k.lod === 0) {
        m.paint(WHITE);
        for (const r of w.runs) if (r.hide < base) {
          if (r.s0 < 0.01) trim(k, e, 0, 0.14, base + 0.25, top, 0.04);
          if (r.s1 > e.len - 0.01) trim(k, e, e.len - 0.14, e.len, base + 0.25, top, 0.04);
        }
        if (e.nz > 0.9) {
          const s = 6.2, y = base + 3.0;
          m.paint(WHITE); m.relief(e, s - 0.18, s + 0.18, y, y + 0.22, 0.16);
          m.paint({ s: SURF.lamp, c: 0xfff0d0 }); m.faceTo([at(e, s - 0.14, y - 0.01, 0.03), at(e, s + 0.14, y - 0.01, 0.03), at(e, s + 0.14, y - 0.01, 0.14), at(e, s - 0.14, y - 0.01, 0.14)], 0, -1, 0);
          flat(k, e, s - 0.14, s + 0.14, y + 0.03, y + 0.12, 0.17);
        }
      }
    }
  },
} satisfies Site;

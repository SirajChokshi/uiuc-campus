import { at, pt2, SURF, type Edge, type MassSite, type P3, type Site } from './_api.ts';


const STUCCO = { s: SURF.stucco, c: 0xe9e7e0 };
const WHITE = { s: SURF.plain, c: 0xf0eee8 };
const RED = { s: SURF.plain, c: 0x8a2c26 };
const CONC = { s: SURF.concrete, c: 0xa39d92 };
const DECK = { s: SURF.plain, c: 0x6a5a50 };
const DEEP = 2.2, TREAD = 0.3, HALF = 1.5, SIDEWALK = 9.9;

function cellar(k: MassSite, e: Edge, c: number) {
  const y = k.model.base + 0.3, w = 0.4, h = 0.5;
  k.m.paint(WHITE).wall(e, c - w - 0.06, c + w + 0.06, y - 0.06, y + h + 0.06, 0, 0, 0.03);
  k.pane(e, c - w, c + w, y, y + h, 0.045, { ...k.detail.style.win, frame: WHITE.c, cols: 3, rows: 1 });
}

function porch(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const m = k.m, e = o.wall.e, g = o.ground, y = g + o.rise, c = o.s;
  const a = c - HALF, b = c + HALF, l = c - 0.95, r = c + 0.95, n = 5, rise = o.rise / n, out = DEEP + (n - 1) * TREAD;
  const ceil = y + 2.35, eave = ceil + 0.25, po = DEEP - 0.25;
  const ramp: P3[] = [at(e, l, y, DEEP), at(e, r, y, DEEP), at(e, r, g, out + TREAD), at(e, l, g, out + TREAD)];
  const cheeks: [number, number][] = [[a, l], [r, b]];
  if (k.col) {
    m.ebox(e, a, b, g - 1, y, 0, DEEP, 1);
    m.faceTo(ramp, 0, 1, 0);
    for (const [u, v] of cheeks) { m.ebox(e, u, v, y, y + 0.95, 0, DEEP, 1); m.ebox(e, u + 0.05, v - 0.05, y, ceil, po - 0.22, po + 0.22, 3); m.ebox(e, u + 0.1, v - 0.1, g - 1, g + 0.7, DEEP, out, 1); }
    m.ebox(e, a, b, ceil, eave, 0, DEEP, 2);
    return;
  }
  const ov = 0.2, A = a - ov, B = b + ov, F = DEEP + ov, pk = eave + 0.4;
  const p0 = at(e, A, eave, 0), p1 = at(e, A, eave, F), p2 = at(e, B, eave, F), p3 = at(e, B, eave, 0), q0 = at(e, c - 0.4, pk, 0), q1 = at(e, c + 0.4, pk, 0);
  m.paint(k.detail.style.roof);
  m.faceTo([p1, p2, q1, q0], e.nx * 0.3, 1, e.nz * 0.3);
  m.faceTo([p0, p1, q0], -e.tx * 0.4, 1, -e.tz * 0.4);
  m.faceTo([p2, p3, q1], e.tx * 0.4, 1, e.tz * 0.4);
  m.paint(STUCCO).ebox(e, a, b, g - 1, y, 0, DEEP, 3);
  m.ebox(e, A, B, ceil, eave, 0, F, 2);
  for (const [u, v] of cheeks) {
    m.ebox(e, u + 0.05, v - 0.05, y, ceil, po - 0.22, po + 0.22, 3);
    if (k.lod < 2) m.ebox(e, u, v, y, y + 0.85, 0, po - 0.22, 1);
    else m.faceTo([at(e, u === a ? u : v, y, 0), at(e, u === a ? u : v, y, DEEP), at(e, u === a ? u : v, y + 0.85, DEEP), at(e, u === a ? u : v, y + 0.85, 0)], u === a ? -e.tx : e.tx, 0, u === a ? -e.tz : e.tz);
  }
  if (k.lod === 2) { m.paint(CONC).faceTo(ramp, 0, 1, 0); return; }
  m.paint(DECK).faceTo([at(e, l, y, 0), at(e, r, y, 0), at(e, r, y, DEEP), at(e, l, y, DEEP)], 0, 1, 0);
  m.paint(STUCCO);
  for (const [u, v] of cheeks) {
    const s0 = u + 0.12, s1 = v - 0.12, h0 = y + 0.5, h1 = g + 0.6, f = out + 0.05;
    m.faceTo([at(e, s0, g - 1, DEEP), at(e, s0, g - 1, f), at(e, s0, h1, f), at(e, s0, h0, DEEP)], -e.tx, 0, -e.tz);
    m.faceTo([at(e, s1, g - 1, DEEP), at(e, s1, g - 1, f), at(e, s1, h1, f), at(e, s1, h0, DEEP)], e.tx, 0, e.tz);
    m.faceTo([at(e, s0, h0, DEEP), at(e, s1, h0, DEEP), at(e, s1, h1, f), at(e, s0, h1, f)], 0, 1, 0);
    m.wall(e, s0, s1, g - 1, h1, 0, 0, f);
    if (!k.lod) {
      m.ebox(e, u - 0.04, v + 0.04, y + 0.85, y + 0.93, 0, po + 0.27);
      m.ebox(e, u, v, y, y + 0.85, po - 0.27, po + 0.27, 3);
      m.ebox(e, u + 0.01, v - 0.01, ceil - 0.14, ceil, po - 0.26, po + 0.26, 2);
    }
  }
  if (!k.lod) m.paint(WHITE).ebox(e, A - 0.04, B + 0.04, eave - 0.08, eave, 0, F + 0.04, 2);
  m.paint(CONC);
  for (let i = 1; i < n; i++) m.ebox(e, l - 0.12, r + 0.12, g - 1, y - i * rise, DEEP + (i - 1) * TREAD, DEEP + i * TREAD, 1);
  const G = (s: number, d: number): P3 => { const [x, z] = pt2(e, s, d); return [x, k.groundY(x, z) + 0.06, z]; };
  const seg = k.lod ? 1 : 5;
  for (let i = 0; i < seg; i++) {
    const u = out - 0.1 + ((SIDEWALK - out + 0.1) * i) / seg, v = out - 0.1 + ((SIDEWALK - out + 0.1) * (i + 1)) / seg;
    m.faceTo([G(c - 0.6, u), G(c + 0.6, u), G(c + 0.6, v), G(c - 0.6, v)], 0, 1, 0);
  }
  const d0 = c - o.w / 2, d1 = c + o.w / 2, dh = y + o.h;
  const bar = (u: number, v: number, lo: number, hi: number, d = 0.05) => (k.lod ? m.wall(e, u, v, lo, hi, 0, 0, d) : m.ebox(e, u, v, lo, hi, 0, d));
  m.paint(RED);
  bar(d0 - 0.42, d0 - 0.1, y, dh, 0.03); bar(d1 + 0.1, d1 + 0.42, y, dh, 0.03);
  m.paint(WHITE);
  bar(d0 - 0.54, d1 + 0.54, dh, dh + 0.14, 0.06);
  for (const [u, v] of [[d0 - 0.54, d0 - 0.42], [d0 - 0.1, d0], [d1, d1 + 0.1], [d1 + 0.42, d1 + 0.54]]) bar(u, v, y, dh);
  for (const p of o.wall.fit?.panels ?? []) {
    if (!p.win) continue;
    const gap = p.bw - p.win.w, s0 = p.a + gap / 2, s1 = p.a + p.n * p.bw - gap / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
    bar(s0 - 0.12, s1 + 0.12, y1, y1 + 0.13);
    bar(s0 - 0.16, s1 + 0.16, y0 - 0.1, y0, 0.08);
    bar(s0 - 0.12, s0, y0, y1); bar(s1, s1 + 0.12, y0, y1);
    for (let i = 1; i < p.n; i++) bar(p.a + i * p.bw - gap / 2 - 0.01, p.a + i * p.bw + gap / 2 + 0.01, y0, y1);
    for (let i = 0; i < p.n; i++) {
      const u = p.a + i * p.bw + gap / 2, mid = (y0 + y1) / 2;
      m.wall(e, u, u + p.win.w, mid - 0.04, mid + 0.04, 0, 0, 0.03);
      for (const j of [1, 2]) { const s = u + (p.win.w * j) / 3; m.wall(e, s - 0.02, s + 0.02, mid, y1, 0, 0, 0.03); }
      if (p.n === 3 && i !== 1) cellar(k, e, u + p.win.w / 2);
      m.paint(WHITE);
    }
    if (p.n === 2) { cellar(k, e, p.a + p.bw); m.paint(WHITE); }
  }
  m.paint(WHITE); bar(b, e.len, k.model.base + 1.0, k.model.base + 1.25, 0.04);
}

export default {
  id: 'osm:way/897350442',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((d) => d.main);
    if (o) model.terraces = [{ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 2, hd: 1 }];
  },
  draw: porch,
  collide: porch,
} satisfies Site;

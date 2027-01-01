import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const SLAT: Surf = { s: SURF.plain, c: 0xa0866c };
const RAIL: Surf = { s: SURF.plain, c: 0x7d6652 };
const SLAB: Surf = { s: SURF.concrete, c: 0xb9b4aa };
const SOFFIT: Surf = { s: SURF.plain, c: 0x4a3a30 };
const DIVIDER: Surf = { s: SURF.siding, c: 0x8c6a4c };
const BEAM: Surf = { s: SURF.plain, c: 0x5a4636 };
const JOINT: Surf = { s: SURF.plain, c: 0x8f8d87 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2b0 };

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)] as P3[], e.tx * d, 0, e.tz * d);

function railing(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  const { m, lod } = k, o = -0.08, top = y + 1.15;
  if (lod === 2) { m.paint(RAIL); quad(k, e, s0, s1, y, top, o); return; }
  m.paint(RAIL);
  if (lod === 0) for (const yy of [y + 0.2, top - 0.2]) m.ebox(e, s0, s1, yy, yy + 0.08, o - 0.1, o - 0.04);
  else for (const yy of [y + 0.2, top - 0.2]) quad(k, e, s0, s1, yy, yy + 0.1, o - 0.05);
  m.paint(SLAT);
  const step = lod === 0 ? 0.26 : 0.52, w = lod === 0 ? 0.15 : 0.3, n = Math.floor((s1 - s0) / step), pad = (s1 - s0 - n * step + step - w) / 2;
  for (let i = 0; i < n; i++) {
    const a = s0 + pad + i * step;
    quad(k, e, a, a + w, y - 0.12, top, o);
    if (lod === 0) {
      cheek(k, e, a, y - 0.12, top, o - 0.04, o, -1);
      cheek(k, e, a + w, y - 0.12, top, o - 0.04, o, 1);
    }
  }
}

function draw(k: MassSite) {
  const { m, lod } = k;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (p.depth > -1 || !p.win) continue;
    const e = w.e, back = p.depth, mid = (p.s0 + p.s1) / 2, fh = p.win.floorH;
    m.paint(DIVIDER);
    if (lod < 2) { cheek(k, e, p.s0 + 0.02, p.y0, p.y1, back, -0.02, 1); cheek(k, e, p.s1 - 0.02, p.y0, p.y1, back, -0.02, -1); }
    m.ebox(e, mid - 0.1, mid + 0.1, p.y0, p.y1, back, -0.02, 3);
    m.paint(SOFFIT);
    flat(k, e, p.s0, p.s1, p.y1 - 0.02, back, 0, -1);
    m.ebox(e, p.s0, p.s1, p.y1 - 0.25, p.y1, -0.12, 0.02);
    if (lod === 0) {
      m.paint(JOINT);
      for (let s = p.s0 + 0.6; s < p.s1; s += 1.3) {
        const run = w.runs.find((q) => q.s0 <= s && s <= q.s1);
        if (!run || run.hide > k.mass.y0 + 0.5 || w.fit!.portals.some((q) => s > q.s0 - 0.2 && s < q.s1 + 0.2) || k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < d.w / 2 + 0.3)) continue;
        quad(k, e, s - 0.02, s + 0.02, k.mass.y0, p.y0 - 0.3, 0.02);
      }
    }
    for (let r = 0; r < p.rows; r++) {
      const y = p.base + r * fh;
      if (r === 0) { m.paint(BEAM); m.ebox(e, p.s0, p.s1, y - 0.3, y + 0.05, -0.15, 0.03); }
      else { m.paint(SLAB); m.ebox(e, p.s0, p.s1, y - 0.2, y + 0.05, back, -0.1); }
      railing(k, e, p.s0, mid - 0.1, y + 0.05);
      railing(k, e, mid + 0.1, p.s1, y + 0.05);
      if (lod === 0) {
        m.paint(LAMP);
        for (const f of [0.25, 0.75]) { const s = p.s0 + (p.s1 - p.s0) * f; m.ebox(e, s - 0.1, s + 0.1, y + 1.6, y + 1.8, back, back + 0.1); }
      }
    }
  }
}

export default { id: 'osm:way/1433942352', draw } satisfies Site;

import { MODE, SURF, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const SILVER: Surf = { s: SURF.metal, c: 0xc9cdd0 };

function frame(k: MassSite, e: Edge, a: number, b: number, ext0: number, ext1: number) {
  const { m } = k, wall = k.detail.style.wall, y = k.mass.y1, t = -0.8, far = k.lod === 2;
  const box = (s0: number, s1: number, y0: number, y1: number, open = 0) => m.ebox(e, s0, s1, y + y0, y + y1, t, 0, open);
  m.paint(wall);
  box(a, b, 0, 1.0, 1);
  const pitch = (b - a) / 4;
  for (let i = 0; i <= 4; i++) {
    const end = i === 0 || i === 4, hw = end ? 0.8 : 0.4, c = Math.min(b - hw, Math.max(a + hw, a + i * pitch));
    box(c - hw, c + hw, 1.0, 3.3, 3);
    if (!far || end || i === 2) box(c - hw * 0.8, c + hw * 0.8, 4.3, 5.3, 3);
  }
  box(a - ext0, b + ext1, 3.3, 4.3);
  box(a, b, 5.3, 5.8);
}

function head(k: MassSite) {
  const { m } = k, wall = k.detail.style.wall, joint: Surf = { s: SURF.plain, c: shade(wall.c, 0.72) };
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nz < -0.9) frame(k, e, 2.8, e.len - 2.8, 2.8, 2.8);
    if (e.nx < -0.9) frame(k, e, 2.8, e.len - 2.4, 2.0, 0);
    if (k.lod === 2) continue;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      if (p.win.mode === MODE.punched) {
        const a = p.s0 - 0.6, b = p.s1 + 0.6;
        m.paint(joint);
        for (let r = 0; r <= p.rows; r++) { const y = p.base + r * p.win.floorH; m.wall(e, a, b, y - 0.05, y + 0.05, 0, 0, 0.02); }
        if (k.lod === 0) for (let i = 1; i < p.n; i++) { const s = p.a + i * p.bw; m.wall(e, s - 0.03, s + 0.03, p.y0, p.y1, 0, 0, 0.02); }
        m.paint(wall);
        if (p.s0 < 5) m.relief(e, a, a + 0.5, p.y0 - (w.fit!.portals.length ? -0.3 : 5), k.mass.y1, 0.12);
        m.relief(e, b - 0.5, b, p.y0 - (w.fit!.portals.length ? -0.3 : 5), k.mass.y1, 0.12);
      } else if (p.win.mode === MODE.curtain && k.lod === 0) {
        m.paint(SILVER);
        for (let r = 1; r <= p.rows; r++) { const y = p.base + r * p.win.floorH; m.relief(e, p.s0, p.s1, y - 0.12, y + 0.12, 0.06); }
        for (const s of [p.s0, p.s1 - 0.12]) m.relief(e, s, s + 0.12, p.y0, p.y1, 0.08);
      }
    }
  }
}

function wing(k: MassSite) {
  if (k.lod === 2) return;
  const { m } = k, wall = k.detail.style.wall;
  const w = k.detail.walls.find((q) => q.e.nx < -0.9 && q.e.len > 30);
  const p = w?.fit?.panels.find((q) => q.win && q.rows > 3 && !q.depth);
  if (!w || !p?.win) return;
  const e = w.e, top = k.mass.y1;
  m.paint(wall);
  m.relief(e, 0, p.s0, p.y0 - 0.6, top, 0.3); m.relief(e, p.s1, e.len, p.y0 - 0.6, top, 0.3);
  m.relief(e, p.s0, p.s1, p.y1, top, 0.3); m.relief(e, p.s0, p.s1, p.y0 - 0.6, p.y0, 0.3);
  const hole = w.fit!.panels.find((q) => q.depth < 0);
  if (hole) m.paint({ s: SURF.plain, c: 0x24272a }).wall(e, hole.s0, hole.s1, hole.y0, hole.y1, 0, 0, hole.depth + 0.05);
  if (k.lod) return;
  m.paint(SILVER);
  for (let i = 4; i < p.n; i += 4) {
    const s = p.a + i * p.bw;
    if (hole && s > hole.s0 - 0.2 && s < hole.s1 + 0.2) { m.relief(e, s - 0.08, s + 0.08, p.y0, hole.y0, 0.1); m.relief(e, s - 0.08, s + 0.08, hole.y1, p.y1, 0.1); }
    else m.relief(e, s - 0.08, s + 0.08, p.y0, p.y1, 0.1);
  }
}

export default {
  id: 'osm:way/554957800',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 0) head(k);
    else if (k.mass.part === 1) wing(k);
  },
} satisfies Site;

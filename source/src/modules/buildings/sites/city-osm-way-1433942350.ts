
import { SURF, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const CREAM: Surf = { s: SURF.terracotta, c: 0xdccba6 };
const POST: Surf = { s: SURF.plain, c: 0xc4c3bb };
const SEAM: Surf = { s: SURF.plain, c: 0x55575a };
const BASE = 1.4, TOOTH = 0.3;

function patch(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0.025) {
  k.m.wall(e, Math.max(0, s0), Math.min(e.len, s1), y0, y1, s0, y0 - k.mass.y0, o);
}

function quoin(k: MassSite, e: Edge, end: boolean, y0: number, y1: number) {
  const put = (w: number, a: number, b: number) => (end ? patch(k, e, e.len - w, e.len, a, b) : patch(k, e, 0, w, a, b));
  if (k.lod > 0) { put(0.4, y0, y1); return; }
  for (let y = y0, i = 0; y < y1 - 0.05; y += TOOTH, i++) put((i % 2 === 0) !== end ? 0.6 : 0.3, y, Math.min(y1, y + TOOTH));
}

function draw(k: MassSite) {
  const { m, mass: q } = k, ws = k.detail.walls.filter((w) => w.ring === 0);
  ws.forEach((w, i) => {
    const e = w.e, nx = ws[(i + 1) % ws.length];
    const outer = e.tx * nx.e.tz - e.tz * nx.e.tx < -0.3;
    if (outer && (k.lod < 2 || (e.len > 3 && nx.e.len > 3))) {
      m.paint(CREAM);
      
      if (e.len > 1) quoin(k, e, true, q.y0 + BASE, q.y1);
      if (nx.e.len > 1) quoin(k, nx.e, false, q.y0 + BASE, q.y1);
    }
    for (const p of w.fit?.panels ?? []) {
      if (!p.win || k.lod > 1) continue;
      const fh = p.win.floorH, mid = (p.s0 + p.s1) / 2;
      if (p.n > 1) {
        const o = p.depth + 0.02;
        if (k.lod === 0) {
          m.paint(SEAM);
          for (let r = 1; r < p.rows; r++) patch(k, e, p.s0, p.s1, p.base + r * fh + 0.3, p.base + r * fh + 0.36, o);
          m.paint(POST);
          m.ebox(e, mid - 0.07, mid + 0.07, p.y0, p.y1, p.depth, -0.02, 3);
        } else { m.paint(POST); patch(k, e, mid - 0.08, mid + 0.08, p.y0, p.y1, o); }
      } else {
        m.paint(CREAM);
        const hw = p.win.w / 2, f = 0.22, o = p.depth + 0.025;
        for (let r = 0; r < p.rows; r++) {
          const a = p.base + r * fh + p.win.sill, b = a + p.win.h;
          patch(k, e, mid - hw - f, mid + hw + f, a - f, a, o);
          patch(k, e, mid - hw - f, mid + hw + f, b, b + f, o);
          patch(k, e, mid - hw - f, mid - hw, a, b, o);
          patch(k, e, mid + hw, mid + hw + f, a, b, o);
        }
      }
    }
  });
}

export default { id: 'osm:way/1433942350', draw } satisfies Site;

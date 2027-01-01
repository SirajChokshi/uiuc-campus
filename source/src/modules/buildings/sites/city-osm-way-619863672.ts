import { SURF, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x1c1d1f };
const OPAQUE: Surf = { s: SURF.glass, c: 0x16181a };

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function grid(k: MassSite, e: Edge, s0: number, s1: number, cols: number, dark: number[]) {
  const { m, lod } = k, b = k.model.base, rows = [b + 0.05, b + 1.3, b + 2.75, b + 4.15], w = (s1 - s0) / cols;
  m.paint(OPAQUE);
  for (const i of dark) quad(m, e, s0 + i * w, s0 + (i + 1) * w, rows[0], rows[1], 0.05);
  if (lod > 1) return;
  m.paint(FRAME);
  const bar = (a: number, c: number, y0: number, y1: number) => (lod ? quad(m, e, a, c, y0, y1, 0.08) : m.relief(e, a, c, y0, y1, 0.09));
  for (let i = 0; i <= cols; i++) { const s = s0 + i * w; bar(s - 0.06, s + 0.06, rows[0], rows[3]); }
  for (const y of rows) bar(s0 - 0.06, s1 + 0.06, y - 0.06, y + 0.06);
  if (lod) return;
  for (let i = 0; i < cols * 3; i++) { const s = s0 + (i * w) / 3; if (i % 3) quad(m, e, s - 0.025, s + 0.025, rows[2], rows[3], 0.07); }
  quad(m, e, s0, s1, b + 3.43, b + 3.48, 0.07);
}

export default {
  id: 'osm:way/619863672',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 1) return;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (e.nz > 0.9 && e.len > 30) {
        grid(k, e, 30.9, 35.6, 3, [0, 2]);
        grid(k, e, 8.15, 11.05, 2, [0]);
        if (k.lod) continue;
        k.m.paint(FRAME);
        for (const s of [13.65, 15.95]) k.m.relief(e, s - 0.09, s + 0.09, k.model.base + 2.05, k.model.base + 2.4, 0.14);
      } else if (e.nx > 0.9 && e.a[1] > -997) {
        grid(k, e, 1.4, 4.6, 3, [0, 1, 2]);
      }
    }
  },
} satisfies Site;

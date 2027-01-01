import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const BLACK: Surf = { s: SURF.plain, c: 0x1a1a1c };
const WHITE: Surf = { s: SURF.plain, c: 0xf2f2ee };
const GREY: Surf = { s: SURF.plain, c: 0x8a8a8a };
const UNDER: Surf = { s: SURF.plain, c: 0x4a4a4c };

const DEPTH = 1.25, FALL = 0.6, FASCIA = 0.28;

function awning(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  const m = k.m, lip = y + FASCIA, top = lip + FALL;
  const slope = (a: number, b: number): P3[] => [at(e, a, top, 0), at(e, b, top, 0), at(e, b, lip, DEPTH), at(e, a, lip, DEPTH)];
  const front = (a: number, b: number): P3[] => [at(e, a, y, DEPTH), at(e, b, y, DEPTH), at(e, b, lip, DEPTH), at(e, a, lip, DEPTH)];
  if (k.lod === 2) {
    m.paint(GREY).faceTo(slope(s0, s1), e.nx, 1, e.nz);
    m.faceTo(front(s0, s1), e.nx, 0, e.nz);
    return;
  }
  let n = Math.max(3, Math.round((s1 - s0) / (k.lod === 0 ? 0.6 : 1.2)));
  if (n % 2 === 0) n++;
  const w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w;
    m.paint(i % 2 ? WHITE : BLACK).faceTo(slope(a, b), e.nx, 1, e.nz);
    m.faceTo(front(a, b), e.nx, 0, e.nz);
  }
  m.paint(BLACK);
  for (const [s, d] of [[s0, -1], [s1, 1]] as const) m.faceTo([at(e, s, top, 0), at(e, s, lip, DEPTH), at(e, s, y, DEPTH), at(e, s, y, 0)], e.tx * d, 0, e.tz * d);
  m.paint(UNDER).faceTo([at(e, s0, y, 0), at(e, s1, y, 0), at(e, s1, y, DEPTH), at(e, s0, y, DEPTH)], 0, -1, 0);
  m.faceTo(front(s0, s1).map(([x, h, z]): P3 => [x - e.nx * 0.02, h, z - e.nz * 0.02]), -e.nx, 0, -e.nz);
}

export default {
  id: 'osm:way/332091964',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const y = k.model.base + 2.75;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (w.ring || e.len < 8 || w.taken.length) continue;
      if (e.nz > 0.9) {
        awning(k, e, 0.3, e.len - 0.3, y);
      } else if (e.nx < -0.9) awning(k, e, 0.3, e.len - 0.3, y);
    }
  },
} satisfies Site;

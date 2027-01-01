import { SURF, at, type MassSite, type Site } from './_api.ts';

const WHITE = { s: SURF.plain, c: 0xf0efe9 };
const FAR = { s: SURF.plain, c: 0xc9c8c2 };
const SLAB = { s: SURF.plain, c: 0x8e8a82 };

function rails(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const b of w.fit?.balconies ?? []) {
      if (b.kind !== 'loggia' || b.rail !== 'none') continue;
      const { s0, s1, y } = b, o = -0.12;
      const strip = (a: number, c: number, lo: number, hi: number) =>
        m.faceTo([at(e, a, lo, o), at(e, c, lo, o), at(e, c, hi, o), at(e, a, hi, o)], e.nx, 0, e.nz);
      m.paint(SLAB);
      strip(s0, s1, y - 0.22, y);
      if (k.lod === 1 || !k.fine) {
        m.paint(FAR);
        strip(s0, s1, y + 0.08, y + 1.05);
        continue;
      }
      m.paint(WHITE);
      m.ebox(e, s0, s1, y + 0.98, y + 1.08, o - 0.06, o + 0.06);
      strip(s0, s1, y + 0.06, y + 0.18);
      const n = Math.round((s1 - s0) / 0.16), step = (s1 - s0) / n;
      for (let i = 0; i < n; i++) {
        const c = s0 + (i + 0.5) * step;
        strip(c - 0.045, c + 0.045, y + 0.18, y + 0.98);
      }
    }
  }
}

export default { id: 'osm:way/1275406727', keepCorrections: true, draw: rails } satisfies Site;

import { SURF, edgeAB, mixc, shade, type P3, type Site, type Surf } from './_api.ts';

const BACK: Surf = { s: SURF.plain, c: 0x1f1e1d };
const CAP: Surf = { s: SURF.metal, c: 0xb5afa8 };
const lerp = (a: P3, b: P3, t: number, up = 0.04): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up, a[2] + (b[2] - a[2]) * t];
const hash = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); };

export default {
  id: 'osm:way/1104445095',
  draw(k) {
    if (k.mass.part !== 0) return;
    const m = k.m, R = k.detail.roof, roof = k.detail.style.roof;
    for (const h of k.detail.hollows ?? []) {
      for (const l of h.sides) m.paint(l.s1 - l.s0 > 6.5 ? { s: 0, c: 0x34322f } : BACK).wall(l.e, l.s0, l.s1, k.mass.foot - 0.5, h.top, 0, 0, 0.04);
      m.paint(BACK);
      for (const r of h.roof) m.faceTo(r.map(([x, z]): P3 => [x, h.top - 0.04, z]), 0, -1, 0);
    }
    const e = edgeAB([599.9, 2222.4], [631.6, 2222.4]), y = k.model.base;
    m.paint({ s: 0, c: 0x3c3c3c }).wall(e, 10.1, 10.45, y + 1.0, y + 3.7, 0, 0, 0.04);
    if (k.lod === 0) { m.paint({ s: 0, c: 0xb4b6b2 }); m.relief(e, 10.02, 10.1, y + 1.0, y + 3.78, 0.08, true); m.relief(e, 10.45, 10.53, y + 1.0, y + 3.78, 0.08, true); }
    R.faces.forEach((f, fi) => {
      if (f.length !== 4) return;
      const lo = f.filter((p) => p[1] < (R.eave + R.top) / 2).sort((a, b) => a[0] - b[0]);
      const hi = f.filter((p) => p[1] >= (R.eave + R.top) / 2).sort((a, b) => a[0] - b[0]);
      if (lo.length !== 2 || hi.length !== 2) return;
      const P = (u: number, v: number, up = 0.04) => lerp(lerp(lo[0], lo[1], u, 0), lerp(hi[0], hi[1], u, 0), v, up);
      const patch = (u0: number, u1: number, v0: number, v1: number, up = 0.04) => m.faceTo([P(u0, v0, up), P(u1, v0, up), P(u1, v1, up), P(u0, v1, up)], 0, 1, 0);
      m.paint(CAP); patch(0, 1, 0.965, 1, 0.07);
      if (k.lod === 2) return;
      const n = k.lod ? 10 : 30;
      for (let i = 0; i < n; i++) {
        const r = hash(i + fi * 50), q = hash(i * 3 + fi * 91);
        if (r < 0.35) continue;
        const c = q < 0.4 ? mixc(roof.c, 0x9a6a50, 0.25) : q < 0.75 ? shade(roof.c, 0.9) : mixc(roof.c, 0x8d8580, 0.22);
        m.paint({ s: roof.s, c });
        const v0 = k.lod ? 0 : hash(i + 7) * 0.4;
        patch(i / n, (i + 1) / n, v0, 0.95);
      }
      if (k.lod === 0) {
        m.paint({ s: 0, c: shade(roof.c, 0.85) });
        for (const v of [0.33, 0.66]) patch(0, 1, v, v + 0.012, 0.06);
      }
    });
  },
} satisfies Site;

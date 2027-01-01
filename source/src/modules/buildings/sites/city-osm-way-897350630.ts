import { SURF, at, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';


function build(k: MassSite) {
  const d = D.mainDoor(k), front = D.wallsFacing(k, 'S')[0];
  if (d) { D.stoop(k, d, { width: 1.8, landing: 1.0, rails: 'none' }); D.entrance(k, d, { kind: 'casing', head: 'plain' }); }
  const wins = D.windows(k, front);
  if (!k.col && k.mass.part === 0) {
    const R = k.detail.roof, m = k.m, x0 = 1558.3, x1 = 1562.15, z0 = 720.2, z1 = 720.95, y0 = R.eave + 0.01, y1 = y0 - 0.36;
    m.paint(k.detail.style.roof); m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]], 0, 1, 0);
    m.paint({ s: SURF.plain, c: 0xe6e3da }); m.box((x0 + x1) / 2, y1 - 0.16, (z0 + z1) / 2, x1 - x0, 0.16, z1 - z0, 1, 0, 2);
    for (const [x, g] of [[x0, -1], [x1, 1]]) m.faceTo([[x, y1, z0], [x, y1, z1], [x, y0, z0]], g, 0, 0);
  }
  D.surround(k, wins, { casing: 0.1, head: false, sill: 'wood', color: 0xf0eee8 });
  if (k.col || k.lod > 1) return;
  const m = k.m;
  for (const w of wins) {
    const e = w.wall.e, o = k.lod === 0 && k.fine ? -0.05 : 0.03;
    if (w.width > 2) {
      m.paint({ s: SURF.plain, c: 0xf0eee8 });
      for (const s of [w.s0 + 0.6, w.s1 - 0.6]) m.wall(e, s - 0.05, s + 0.05, w.y0, w.y1, 0, 0, o);
      const mid = w.y0 + w.height / 2;
      m.wall(e, w.s0, w.s0 + 0.6, mid - 0.025, mid + 0.025, 0, 0, o + 0.005); m.wall(e, w.s1 - 0.6, w.s1, mid - 0.025, mid + 0.025, 0, 0, o + 0.005);
    } else {
      const a = w.s0 - 0.2, b = w.s1 + 0.2, hi = w.y1 + 0.15, lo = hi - 0.45, f = 0.6;
      m.paint({ s: SURF.plain, c: 0xd9d6cc });
      const q = [at(e, a, hi, 0), at(e, b, hi, 0), at(e, b, lo, f), at(e, a, lo, f)];
      m.faceTo(q, 0, 1, 0); m.faceTo(q, 0, -1, 0);
      m.ebox(e, a, b, lo - 0.14, lo, f - 0.03, f, 0);
      for (const [s, g] of [[a, -1], [b, 1]]) { const t = [at(e, s, hi, 0), at(e, s, lo, f), at(e, s, lo - 0.14, f), at(e, s, lo - 0.14, 0)]; m.faceTo(t, e.tx * g, 0, e.tz * g); m.faceTo(t, -e.tx * g, 0, -e.tz * g); }
    }
  }
  for (const g of k.doors) if (g.kind === 'garage') {
    const e = g.wall.e, y = g.ground + g.rise + g.h * 0.64, u = (g.w - 0.3) / 4;
    m.paint({ s: SURF.glass, c: 0x3a3f42 });
    for (let n = 0; n < 4; n++) { const s = g.s - g.w / 2 + 0.15 + n * u; m.wall(e, s + 0.08, s + u - 0.08, y, y + 0.3, 0, 0, 0.12); }
  }
}

export default {
  id: 'osm:way/897350630',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' });
    const i = model.masses.findIndex((q) => q.part === 0), roof = model.detail?.[i]?.roof;
    if (roof) roof.eaves = roof.eaves.map((v) => {
      const [A, B] = v.q;
      if (v.rake || v.inner || Math.abs(A[2] - 720.2) > 0.1 || Math.abs(B[2] - 720.2) > 0.1 || Math.max(A[0], B[0]) < 1558.4) return v;
      return { ...v, q: v.q.map((p): [number, number, number] => [Math.min(p[0], 1558.3), p[1], p[2]]) };
    }); },
  draw: build,
  collide: build,
} satisfies Site;

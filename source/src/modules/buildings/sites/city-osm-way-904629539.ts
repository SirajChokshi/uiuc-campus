import { SURF, at, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const MAROON: Surf = { s: SURF.plain, c: 0x7a3c3a };
const IRON: Surf = { s: SURF.metal, c: 0x1e1e1e };

function draw(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const { m, lod } = k, e = o.wall.e, st = k.detail.style;
  const y = o.ground + o.rise, c = o.s + 0.15, hw = 1.55, d = 1.35, t = y + o.h + 0.4, r = 0.62;
  const a = c - hw, b = c + hw;
  m.paint(WHITE).ebox(e, a, b, t - 0.22, t, 0, d);
  m.paint({ s: st.wall.s, c: st.wall.c }).faceTo([at(e, a, t, d), at(e, b, t, d), at(e, c, t + r, d)], e.nx, 0, e.nz);
  for (const [s, dir] of [[a - 0.15, -1], [b + 0.15, 1]] as const) {
    m.paint({ s: st.roof.s, c: st.roof.c }).faceTo([at(e, s, t - 0.02, 0), at(e, c, t + r + 0.06, 0), at(e, c, t + r + 0.06, d + 0.12), at(e, s, t - 0.02, d + 0.12)], e.tx * dir, 2, e.tz * dir);
    if (lod < 2) {
      m.paint(WHITE).faceTo([at(e, s, t - 0.14, d + 0.13), at(e, c, t + r - 0.06, d + 0.13), at(e, c, t + r + 0.08, d + 0.13), at(e, s, t - 0.02, d + 0.13)], e.nx, 0, e.nz);
      m.faceTo([at(e, s, t - 0.14, 0), at(e, c, t + r - 0.06, 0), at(e, c, t + r - 0.06, d + 0.12), at(e, s, t - 0.14, d + 0.12)], 0, -1, 0);
      const q = c + dir * (hw - 0.25);
      m.ebox(e, q - 0.06, q + 0.06, t - 1.5, t - 0.22, 0, 0.12);
      m.beam(at(e, q, t - 1.3, 0.1), at(e, q, t - 0.24, d - 0.15), 0.11);
    }
  }
  if (lod === 2) return;
  const n = Math.ceil(o.rise / 0.17), rise = o.rise / n, sa = o.s - o.w / 2 - 0.4, sb = o.s + o.w / 2 + 0.4, land = 0.8, tr = 0.32;
  m.paint(MAROON);
  if (lod) { m.ebox(e, sa - 1.5, sb + 0.02, o.ground - 0.6, y + 0.01, 0, land + 0.02, 1); return; }
  m.ebox(e, sa - 1.5, sb + 0.02, o.ground - 0.6, y + 0.01, 0, land + 0.02, 1);
  for (let i = 1; i < n; i++) m.ebox(e, sa - 0.02, sb + 0.02, o.ground - 0.6, y - i * rise + 0.01, land + (i - 1) * tr, land + i * tr + 0.02, 1);
  m.paint(IRON);
  const railRun = (p: P3, q: P3, cnt: number) => {
    m.beam([p[0], p[1] + 0.9, p[2]], [q[0], q[1] + 0.9, q[2]], 0.05);
    for (let i = 0; i <= cnt; i++) { const f = i / cnt, x = p[0] + (q[0] - p[0]) * f, z = p[2] + (q[2] - p[2]) * f; m.box(x, y, z, 0.03, 0.9, 0.03, 1, 0, 3); }
  };
  railRun(at(e, sa - 1.42, y, 0.05), at(e, sa - 1.42, y, land - 0.06), 4);
  railRun(at(e, sa - 1.42, y, land - 0.06), at(e, sa + 0.1, y, land - 0.06), 7);
  if (n < 4) for (const s of [sa + 0.1, sb - 0.1]) {
    const p0 = at(e, s, o.ground + rise, land + (n - 1.5) * tr), p1 = at(e, s, y, land);
    const up = (p: P3): P3 => [p[0], p[1] + 0.9, p[2]];
    m.beam(p0, up(p0), 0.05); m.beam(p1, up(p1), 0.05); m.beam(up(p0), up(p1), 0.05);
  }
  m.ebox(e, o.s + o.w / 2 + 0.3, o.s + o.w / 2 + 0.7, y + 1.2, y + 1.4, 0, 0.12);
}

export default { id: 'osm:way/904629539', keepCorrections: true, draw } satisfies Site;

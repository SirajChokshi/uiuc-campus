import { SURF, at, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const STEEL: Surf = { s: SURF.metal, c: 0xdcd8cc };
const CHORD: Surf = { s: SURF.metal, c: 0xcfcbbd };
const PIER: Surf = { s: SURF.concrete, c: 0xa9a69f };
const SOFFIT: Surf = { s: SURF.concrete, c: 0x9c988e };
const PIERS = [-1111.5, -1089.5];

const sides = (k: MassSite) => k.detail.walls.map((w) => w.e).filter((e) => e.len > 20);

function bar(m: MeshBuf, e: Edge, s0: number, y0: number, s1: number, y1: number, w: number, o: number, d: number) {
  const L = Math.hypot(s1 - s0, y1 - y0), ps = (-(y1 - y0) / L) * w / 2, py = ((s1 - s0) / L) * w / 2;
  const c = (i: number, j: number, q: number): P3 => at(e, (i ? s1 : s0) + ps * j, (i ? y1 : y0) + py * j, q);
  m.faceTo([c(0, -1, o), c(1, -1, o), c(1, 1, o), c(0, 1, o)], e.nx, 0, e.nz);
  if (!d) return;
  for (const j of [-1, 1]) m.faceTo([c(0, j, o - d), c(1, j, o - d), c(1, j, o), c(0, j, o)], e.tx * ps * j, py * j, e.tz * ps * j);
}

function piers(k: MassSite, solid: boolean) {
  const [e, f] = sides(k);
  if (!e || !f) return;
  const half = Math.abs((f.a[0] - e.a[0]) * e.nx + (f.a[1] - e.a[1]) * e.nz) / 2;
  k.m.paint(PIER);
  for (const z of PIERS) {
    const s = (z - e.a[1] + e.nz * half) / e.tz, [x, zz] = pt2(e, s, -half), g = k.groundY(x, zz) - 0.4, top = k.mass.y0;
    if (solid) { k.m.box(x, g, zz, 1.2, top - g, 1.8, e.tx, e.tz, 1); continue; }
    k.m.box(x, g, zz, 1.15, top - 1.0 - g, 1.7, e.tx, e.tz, 3);
    k.m.box(x, top - 1.0, zz, 1.5, 1.02, half * 2 + 0.3, e.tx, e.tz, 2);
  }
}

export default {
  id: 'osm:way/1312530258',
  draw(k) {
    piers(k, false);
    if (k.lod === 2) return;
    const m = k.m, y0 = k.mass.y0, y1 = k.mass.y1, near = k.lod === 0, d = near ? 0.14 : 0;
    m.paint(SOFFIT).cap(k.mass.poly, y0 - 0.03, true);
    for (const e of sides(k)) {
      const sAt = (z: number) => (z - e.a[1]) / e.tz, a = sAt(-1121.4), b = sAt(-1082.8);
      const lo = Math.min(a, b), hi = Math.max(a, b), n = Math.round((hi - lo) / 3.9), step = (hi - lo) / n;
      const yb = y0 + 0.3, yt = y1 - 0.25;
      m.paint(CHORD);
      for (const [p, q] of [[y0 - 0.05, y0 + 0.35], [y1 - 0.3, y1 + 0.08]]) {
        if (near) m.ebox(e, 0, e.len, p, q, -0.05, 0.2);
        else m.wall(e, 0, e.len, p, q, 0, p, 0.2);
      }
      m.paint(STEEL);
      for (let i = 0; i <= n; i++) {
        const s = lo + i * step;
        bar(m, e, s, yb, s, yt, 0.28, 0.18, d);
        if (i === n) break;
        bar(m, e, s, yb, s + step, yt, 0.2, 0.14, d);
        bar(m, e, s, yt, s + step, yb, 0.2, 0.12, d);
      }
    }
  },
  collide(k) { piers(k, true); },
} satisfies Site;

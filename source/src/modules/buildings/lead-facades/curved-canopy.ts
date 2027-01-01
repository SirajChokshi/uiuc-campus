import type { XZ } from '../../../core/data.ts';
import { at, bowArc, mixc, shade, SURF, type MeshBuf, type Surf } from '../mesh.ts';
import type { Shade } from '../place.ts';
import type { Edge } from '../poly.ts';

export function curvedCanopy(m: MeshBuf, e: Edge, k: Shade): XZ[] {
  const { s0, s1, y, depth: d, fascia: t } = k, L = s1 - s0;
  const n = Math.max(24, Math.min(48, Math.round((L + d) * 6)));
  const arc = bowArc(s0, s1, d, n);
  const seg = arc.slice(1).map((b, i): XZ => { const a = arc[i], u = b[0] - a[0], v = b[1] - a[1], l = Math.hypot(u, v) || 1; return [-v / l, u / l]; });
  const N = arc.map((_, i): XZ => { const a = seg[Math.max(0, i - 1)], b = seg[Math.min(n - 1, i)], u = a[0] + b[0], v = a[1] + b[1], l = Math.hypot(u, v) || 1; return [u / l, v / l]; });
  const moved = (by: number) => arc.map(([u, v], i): XZ => [u + N[i][0] * by, i === 0 || i === n ? 0 : Math.max(0, v + N[i][1] * by)]);
  const P = (q: XZ, h: number) => at(e, q[0], h, q[1]);
  const flip = e.tx * e.nz - e.tz * e.nx > 0;

  const strip = (o: XZ[], y0: number, y1: number, surf: Surf, side = 1) => {
    m.paint(surf);
    const first = m.nv;
    let run = 0;
    for (let i = 0; i <= n; i++) {
      if (i) run += Math.hypot(o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1]);
      const [x, , z] = P(o[i], 0), nx = (e.tx * N[i][0] + e.nx * N[i][1]) * side, nz = (e.tz * N[i][0] + e.nz * N[i][1]) * side;
      m.v(x, y0, z, nx, 0, nz, run, y0); m.v(x, y1, z, nx, 0, nz, run, y1);
    }
    for (let i = 0; i < n; i++) {
      const a = first + i * 2;
      if (flip === side > 0) m.q(a, a + 2, a + 3, a + 1); else m.q(a, a + 1, a + 3, a + 2);
    }
  };
  const ring = (a: XZ[], b: XZ[], h: number, up: number) => { for (let i = 0; i < n; i++) m.faceTo([P(a[i], h), P(a[i + 1], h), P(b[i + 1], h), P(b[i], h)], 0, up, 0); };

  const rim: Surf = { s: SURF.metal, c: mixc(k.surf.c, 0x1e2022, 0.6) };
  const lip = Math.min(0.05, t * 0.2), inset = Math.min(0.1, d * 0.1, L * 0.05), recess = Math.min(0.08, t * 0.3);
  const out = moved(0.025), inner = moved(-inset);
  strip(arc, y + lip, y + t - lip, k.surf);
  strip(out, y, y + lip, rim);
  strip(out, y + t - lip, y + t, rim);
  ring(out, arc, y + lip, 1);
  ring(out, arc, y + t - lip, -1);
  ring(out, inner, y, -1);
  strip(inner, y, y + recess, rim, -1);
  m.paint(k.surf).faceTo(out.map((q) => P(q, y + t)), 0, 1, 0);
  const soffit = k.under.c === shade(k.surf.c, 0.85) ? { s: SURF.plain, c: mixc(k.surf.c, 0xcfcac0, 0.75) } : k.under;
  m.paint(soffit).faceTo(inner.map((q) => P(q, y + recess)), 0, -1, 0);
  if (d > 0.8) {
    const [x, , z] = at(e, (s0 + s1) / 2, 0, d * 0.45);
    m.paint({ s: SURF.lamp, c: 0xffc98a }).cyl(x, y + recess - 0.03, z, 0.14, 0.16, 0.03, 10, false);
    m.faceTo(Array.from({ length: 10 }, (_, i) => [x + Math.cos(i * 0.6283) * 0.14, y + recess - 0.03, z + Math.sin(i * 0.6283) * 0.14]), 0, -1, 0);
  }
  return arc;
}

import { Edge, rect, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Site } from '../../../modules/landmarks/site.ts';

export function glaze(k: Kit, glass: Mat, frame: Mat, u0: number, y0: number, u1: number, y1: number, bay = 1.5, row = 1.6, d = 0.05) {
  const n = Math.max(1, Math.round((u1 - u0) / bay)), r = Math.max(1, Math.round((y1 - y0) / row));
  k.panel(glass, u0, y0, u1, y1, d);
  if (k.lo) return;
  const t = k.hi ? 0.05 : 0.08;
  for (let i = 0; i <= n; i += k.hi ? 1 : 2) { const u = u0 + ((u1 - u0) * i) / n; k.panel(frame, u - t, y0, u + t, y1, d + 0.04); }
  for (let i = 0; i <= r; i++) { const y = y0 + ((y1 - y0) * i) / r; k.panel(frame, u0, y - t, u1, y + t, d + 0.05); }
}

export function serviceDoors(k: Kit, s: Site, leaf: Mat, trim: Mat, face: (e: Edge) => boolean = () => true, skip?: (x: number, z: number) => boolean) {
  for (const d of s.doors) {
    if (d.done) continue;
    d.done = true;
    const e = d.edge;
    if (!face(e) || skip?.(d.at[0], d.at[1]) || k.lo) continue;
    const w = d.main ? 2.6 : /garage/.test(d.kind ?? '') ? 4.4 : 1.9, h = /garage/.test(d.kind ?? '') ? 4 : 2.5;
    if (e.len < w + 0.6) continue;
    const u = Math.min(Math.max(d.u, w / 2 + 0.3), e.len - w / 2 - 0.3), y = Math.max(-2.6, s.ground(...e.at(u, 2)));
    k.on(e, () => {
      k.relief(trim, u - w / 2 - 0.15, y - 0.5, u + w / 2 + 0.15, y + h + 0.15, 0.22);
      k.panel(leaf, u - w / 2, y - 0.5, u + w / 2, y + h, 0.25);
      if (k.hi) k.panel(trim, u - 0.03, y, u + 0.03, y + h, 0.27);
    });
  }
}

export function arch(cx: number, y: number, r: number, rise: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = (Math.PI * i) / n; return [cx + Math.cos(a) * r, y + Math.sin(a) * rise]; });
}
export function vaultZ(k: Kit, m: Mat, a: P2[], z0: number, z1: number, inner = false) {
  const row = (z: number) => a.map(([x, y]): V3 => [x, y, z]);
  k.grid(m, [row(z0), row(z1)], { flip: inner });
}

export function block(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, y1: number, top: Mat = m) {
  k.box(m, x0, -3, z0, x1, y1, z1, 'b', top);
  k.solidPrism(rect(x0, z0, x1, z1), -3, y1);
}

export function wallFace(a: P2, b: P2, nx: number, nz: number) {
  const e = new Edge(a, b);
  return e.nx * nx + e.nz * nz < 0 ? new Edge(b, a) : e;
}

export function strip(k: Kit, m: Mat, u0: number, u1: number, y0: number, y1: number, d = 0.1) {
  if (k.hi) k.relief(m, u0, y0, u1, y1, d); else k.panel(m, u0, y0, u1, y1, d);
}

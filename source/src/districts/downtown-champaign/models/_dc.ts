import { Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';

export function disc(k: Kit, m: Mat, x: number, y: number, r: number, z: number, n = 10, sy = 1) {
  k.poly(m, Array.from({ length: n }, (_, i): V3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r * sy, z]; }));
}

export const shift = (e: Edge, u0: number, u1: number, d: number) => new Edge(e.at(u0, d), e.at(u1, d));

export function dentils(k: Kit, m: Mat, u0: number, u1: number, y: number, h: number, z: number, pitch = 0.36) {
  if (!k.hi) return;
  const n = Math.max(1, Math.round((u1 - u0) / pitch)), p = (u1 - u0) / n;
  for (let i = 0; i < n; i++) k.panel(m, u0 + (i + 0.2) * p, y, u0 + (i + 0.7) * p, y + h, z);
}

export function doors(k: Kit, glass: Mat, frame: Mat, u: number, w: number, h: number, leaves: number, z = 0.05, transom = 2.4) {
  const x0 = u - w / 2, x1 = u + w / 2;
  k.panel(glass, x0, -0.6, x1, h, z); if (k.lo) return;
  k.panel(frame, x0, -0.6, x1, 0, z + 0.01);
  const t = Math.min(transom, h);
  for (let i = 0; i <= leaves; i++) { const x = x0 + (w * i) / leaves; k.relief(frame, x - 0.06, 0, x + 0.06, h, 0.08, z - 0.02); }
  k.relief(frame, x0, 0, x1, 0.25, 0.08, z - 0.02);
  k.relief(frame, x0, h - 0.1, x1, h, 0.08, z - 0.02);
  if (t < h - 0.2) k.relief(frame, x0, t - 0.05, x1, t + 0.07, 0.08, z - 0.02);
}

export const lerpPt = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

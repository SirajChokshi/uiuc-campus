import { Edge, mat, type Kit, type Mat, type P2, type Side } from '../../../modules/landmarks/kit.ts';

export const glass = mat('glass', 0x3d4c58);
export const darkFrame = mat('plain', 0x26282b, { r: 0.5, m: 0.2 });
export const condenser = mat('plain', 0x8e9193, { r: 0.5, m: 0.3 });

export interface Frame { w: number; d: number; run(fn: () => void): void; edge(x0: number, z0: number, x1: number, z1: number): Edge; side(s: Side): Edge; x0: number; x1: number; z0: number; z1: number }

export function frame(k: Kit, cx: number, cz: number, w: number, d: number, yaw: number): Frame {
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  const edge = (ax: number, az: number, bx: number, bz: number) => new Edge([ax, az], [bx, bz]);
  const E = { S: edge(x0, z1, x1, z1), E: edge(x1, z1, x1, z0), N: edge(x1, z0, x0, z0), W: edge(x0, z0, x0, z1) };
  return {
    w, d, x0, x1, z0, z1, edge, side: (q) => E[q],
    run: (fn) => k.at(cx, 0, cz, yaw, fn),
  };
}

export const SIDES: Side[] = ['N', 'E', 'S', 'W'];

export function lite(k: Kit, cx: number, y: number, w: number, h: number, o: { cols?: number; rows?: number; frame?: Mat; lit?: number; z?: number; g?: Mat } = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, z = k.lo ? (o.z ?? 0) + 0.08 : (o.z ?? 0) + 0.04, fr = o.frame ?? darkFrame;
  const g = k.glassFor({ glass: o.g ?? glass, lit: o.lit ?? 0.45 });
  k.panel(g, x0, y, x1, y1, z);
  if (k.lo) return;
  const cols = o.cols ?? 2, rows = o.rows ?? 1, t = 0.05;
  if (k.hi) {
    const f = 0.07, d = (o.z ?? 0) + 0.09, b = o.z ?? 0;
    k.box(fr, x0, y1 - f, b, x1, y1, d, 'new'); k.box(fr, x0, y, b, x1, y + f, d, 'newb');
    k.panel(fr, x0, y, x0 + f, y1, z + 0.02); k.panel(fr, x1 - f, y, x1, y1, z + 0.02);
    for (let i = 1; i < rows; i++) { const yy = y + (h * i) / rows; k.panel(fr, x0, yy - t, x1, yy + t, z + 0.025); }
  }
  for (let i = 1; i < cols; i++) if (k.hi || i * 2 === cols) { const x = x0 + (w * i) / cols; k.panel(fr, x - t, y, x + t, y1, z + 0.03); }
}

export function farGrid(k: Kit, x0: number, y0: number, x1: number, y1: number, n: number, rows: number, z = 0.1, lit = 0.45) {
  const uv: P2[] = [[0, 0], [n, 0], [n, rows], [0, rows]];
  k.panel({ s: 'facade', c: 0x445463, r: 0.3, m: 0.3, glow: lit * 1.6 }, x0, y0, x1, y1, z, uv);
}

export function condensers(k: Kit, x: number, y: number, z: number, n: number, axis: 'x' | 'z' = 'x') {
  if (k.lo) return;
  const fan = mat('plain', 0x3a3c3e), L = n * 1.15, [wx, wz] = axis === 'x' ? [L, 0.8] : [0.8, L];
  if (!k.hi) { k.cbox(condenser, x, y, z, wx, 0.85, wz); return; }
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * 1.15, px = x + (axis === 'x' ? o : 0), pz = z + (axis === 'z' ? o : 0);
    k.cbox(condenser, px, y, pz, 0.85, 0.85, 0.85);
    k.quad(fan, [px - 0.28, y + 0.87, pz + 0.28], [px + 0.28, y + 0.87, pz + 0.28], [px + 0.28, y + 0.87, pz - 0.28], [px - 0.28, y + 0.87, pz - 0.28]);
  }
}

export function glassDoors(k: Kit, cx: number, y: number, w: number, h: number, fr: Mat = darkFrame, z = 0) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  k.panel({ ...glass, glow: 1.1 }, x0, y, x1, y + h, z + 0.06);
  if (k.lo) return;
  for (const x of [x0 + 0.05, cx, x1 - 0.05]) k.panel(fr, x - 0.06, y, x + 0.06, y + h, z + 0.09);
  k.panel(fr, x0, y + h - 0.1, x1, y + h, z + 0.09); k.panel(fr, x0, y, x1, y + 0.22, z + 0.09);
  if (k.hi) {
    if (h > 2.5) k.panel(fr, x0, y + 2.25, x1, y + 2.35, z + 0.1);
    k.relief(mat('plain', 0x9a9da0, { r: 0.4, m: 0.7 }), x0 + 0.15, y + 1, x1 - 0.15, y + 1.05, 0.14, z);
  }
}

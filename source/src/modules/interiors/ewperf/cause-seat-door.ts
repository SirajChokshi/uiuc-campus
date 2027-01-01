
import type { Mesher } from '../mesher.ts';
import type { Cut } from '../plan.ts';

type Panelled = Cut & { panel?: number };
export const panelExit = (c: Panelled, top: number) => { c.panel = top; };
export const panelOf = (c: Panelled) => c.panel ?? 0;

export function drawPanel(M: Mesher, c: Cut, z: number, sg: number, n: number, wood: boolean) {
  const top = panelOf(c);
  if (!top) return;
  const w = (c.t1 - c.t0 - 0.12) / n, m = wood ? 'wood' : 'metal', col = wood ? 0x5a3a24 : 0x6a6c70, field = wood ? 0x4c3120 : 0x5c5e62;
  for (let i = 0; i < n; i++) {
    const x = c.t0 + 0.06 + (i + 0.5) * w, inner = w - 0.2;
    M.box(m, col, x, 0.2, z, w - 0.1, top - 0.2, 0.04);
    M.box(m, field, x, 0.32, z + sg * 0.02, inner - 0.16, Math.max(0.1, Math.min(top, 1.1) - 0.5), 0.012);
    if (top > 1.6) M.box(m, field, x, 1.2, z + sg * 0.02, inner - 0.16, top - 1.4, 0.012);
    if (top < c.y1 - 0.16) M.box(m, col, x, top - 0.08, z, w - 0.1, 0.08, 0.05);
  }
}

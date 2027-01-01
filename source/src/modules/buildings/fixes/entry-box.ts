import { SURF, type MeshBuf, type Surf } from '../mesh.ts';
import type { Door } from '../model.ts';
import type { Edge } from '../poly.ts';
import { num, parseColor } from '../style.ts';


const POST = 0.36, CAP = 0.42, RAIL = 0.16;

export function entryBox(m: MeshBuf, col: MeshBuf | null, lod: number, o: Door, e: Edge, y: number, top: number,
  glass: (s0: number, s1: number, y0: number, y1: number, out: number, frame: number, cols: number) => void) {
  const spec = o.src.entryBox;
  if (!spec || typeof spec !== 'object') return null;
  const d = num(spec.depth, 0.3, 1.4) ?? 0.6, frame = parseColor(spec.color) ?? o.color, paint: Surf = { c: frame, s: SURF.plain };
  const a = o.s - o.w / 2, b = o.s + o.w / 2, p = a - POST, r = b + POST, head = y + o.h;
  const lights = Math.round(num(spec.transom, 1, 8) ?? 0);
  const pane = lights ? Math.min(0.8, top - head - CAP - RAIL) : 0, sill = head + RAIL, cap = pane > 0.3 ? sill + pane : head + 0.1;
  m.paint(paint);
  for (const [s0, s1] of [[p, a], [b, r]]) {
    m.ebox(e, s0, s1, y - 0.6, cap, 0, d, 3);
    col?.ebox(e, s0, s1, y, cap, 0, d, 3);
    if (!lod) m.ebox(e, s0 - 0.03, s1 + 0.03, y - 0.6, y + 0.22, 0, d + 0.03, 1);
  }
  m.ebox(e, p, r, cap, cap + CAP - 0.12, 0, d, 2);
  m.ebox(e, p - 0.12, r + 0.12, cap + CAP - 0.12, cap + CAP, 0, d + 0.12);
  if (pane > 0.3) {
    m.ebox(e, a, b, head, sill, 0, d, 2);
    m.ebox(e, a, b, sill, cap, 0, d - 0.08, 3);
    glass(a, b, sill, cap, d - 0.07, frame, lights);
    if (!lod) {
      m.paint(paint);
      for (let i = 1; i < lights; i++) { const s = a + (o.w * i) / lights; m.ebox(e, s - 0.04, s + 0.04, sill, cap, d - 0.08, d - 0.03, 3); }
    }
  }
  if (!lod && o.leaf === 'glass') {
    const n = o.w < 1.5 ? 1 : Math.max(2, 2 * Math.round(o.w / 2.2)), w = o.w / n;
    m.paint({ c: o.color, s: SURF.plain });
    for (let i = 0; i < n; i++) {
      const s0 = a + i * w, s1 = s0 + w;
      m.ebox(e, s0, s0 + 0.14, y, head, 0.1, 0.14, 3); m.ebox(e, s1 - 0.14, s1, y, head, 0.1, 0.14, 3);
      m.ebox(e, s0 + 0.14, s1 - 0.14, y, y + 0.3, 0.1, 0.14); m.ebox(e, s0 + 0.14, s1 - 0.14, head - 0.14, head, 0.1, 0.14);
    }
  }
  return { half: o.w / 2 + POST, depth: d, top: cap + CAP };
}

import type { XZ } from '../../../core/data.ts';
import { Edge, M, mat, type Door, type Kit, type Mat } from '../../../modules/landmarks/kit.ts';
import type { Site } from '../../../modules/landmarks/site.ts';

export const S = (x0: number, x1: number, z: number) => new Edge([x0, z], [x1, z]);
export const N = (x0: number, x1: number, z: number) => new Edge([x1, z], [x0, z]);
export const E = (x: number, z0: number, z1: number) => new Edge([x, z1], [x, z0]);
export const W = (x: number, z0: number, z1: number) => new Edge([x, z0], [x, z1]);

export function slab(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d = 0.1, z = 0) {
  if (k.hi) k.box(m, x0, y0, z, x1, y1, z + d, 'n');
  else k.panel(m, x0, y0, x1, y1, z + Math.max(0.03, d * 0.6));
}

export function take(s: Site, x: number, z: number, r = 4): Door[] {
  const hit = s.doors.filter((d) => { const p = d.raw ?? d.at; return Math.hypot(p[0] - x, p[1] - z) < r || Math.hypot(d.at[0] - x, d.at[1] - z) < r; });
  for (const d of hit) d.done = true;
  return hit;
}

export function doorsOn(s: Site, edges: Edge[], r = 6): { e: Edge; u: number; d: Door }[] {
  const out: { e: Edge; u: number; d: Door }[] = [];
  for (const d of s.doors) {
    if (d.done) continue;
    const p = d.raw ?? d.at;
    let best: Edge | null = null, bd = r;
    for (const e of edges) {
      const u = e.u(p[0], p[1]);
      if (u < 0.8 || u > e.len - 0.8) continue;
      const q = e.at(u), dist = Math.hypot(q[0] - p[0], q[1] - p[1]) + (1 - (e.nx * d.home.nx + e.nz * d.home.nz)) * 2;
      if (dist < bd) { bd = dist; best = e; }
    }
    if (!best) continue;
    d.done = true;
    out.push({ e: best, u: best.u(p[0], p[1]), d });
  }
  return out;
}

export const groundAt = (s: Site, e: Edge, u: number, d = 2) => Math.max(-2.5, Math.min(3, s.ground(...e.at(u, d))));

export function glassDoor(k: Kit, cx: number, y: number, w = 2, h = 2.5, fr: Mat = M.darkFrame, z = 0.08) {
  if (k.lo) return;
  const g = mat('glass', 0x46525a, { glow: 1.2 });
  k.panel(g, cx - w / 2, y, cx + w / 2, y + h, z);
  if (!k.hi) return;
  const n = Math.max(1, Math.round(w / 1));
  for (let i = 0; i <= n; i++) { const x = cx - w / 2 + (w * i) / n; k.box(fr, x - 0.06, y, z, x + 0.06, y + h, z + 0.06, 'ntb'); }
  k.box(fr, cx - w / 2, y + h - 0.1, z, cx + w / 2, y + h, z + 0.06, 'n');
  k.box(fr, cx - w / 2, y, z, cx + w / 2, y + 0.25, z + 0.05, 'nb');
  k.panel(M.steel, cx - w / 2, y + 1, cx + w / 2, y + 1.07, z + 0.08);
}

export function plainDoor(k: Kit, cx: number, y: number, m: Mat = mat('plain', 0x3a3c3e, { r: 0.6 })) {
  if (k.lo) return;
  slab(k, m, cx - 0.6, y - 0.5, cx + 0.6, y + 2.3, 0.06);
}

export function flight(k: Kit, m: Mat, cx: number, w: number, y: number, g: number, d0: number, run = 0.32) {
  const rise = y - g, x0 = cx - w / 2, x1 = cx + w / 2, base = g - 1;
  if (d0 > 0) { k.box(m, x0, base, 0, x1, y, d0, 'bn'); k.solid(x0, base, 0, x1, y, d0); }
  if (rise < 0.08) return d0;
  const n = Math.max(1, Math.round(rise / 0.16)), end = d0 + n * run;
  if (k.lo) k.quad(m, [x0, g, end], [x1, g, end], [x1, y, d0], [x0, y, d0]);
  else for (let i = 0; i < n; i++) k.box(m, x0, base, d0 + i * run, x1, y - (rise * i) / n, d0 + (i + 1) * run, 'bn');
  k.ramp(x0, x1, d0, end + 0.3, y, g - 0.1);
  return end;
}

export function pane(k: Kit, g: Mat, fr: Mat, x0: number, y0: number, x1: number, y1: number, cols = 2, rows = 2, z = 0.04, t = 0.04) {
  k.panel(g, x0, y0, x1, y1, z);
  if (k.lo) return;
  if (!k.hi) { if (cols > 2) k.panel(fr, x0, (y0 + y1) / 2 - 0.06, x1, (y0 + y1) / 2 + 0.06, z + 0.03); return; }
  const f = 0.09, zz = z + 0.03;
  k.panel(fr, x0, y0, x0 + f, y1, zz); k.panel(fr, x1 - f, y0, x1, y1, zz);
  k.panel(fr, x0, y0, x1, y0 + f, zz); k.panel(fr, x0, y1 - f, x1, y1, zz);
  for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; k.panel(fr, x - t, y0, x + t, y1, zz); }
  for (let j = 1; j < rows; j++) { const y = y0 + ((y1 - y0) * j) / rows; k.panel(fr, x0, y - t, x1, y + t, zz + 0.004); }
}

export function turned(k: Kit, s: Site, cx: number, cz: number, yaw: number, fn: (t: Site, gr: (e: Edge, u: number, d?: number) => number) => void) {
  const c = Math.cos(yaw), n = Math.sin(yaw);
  const out = (x: number, z: number): XZ => { const a = x - cx, b = z - cz; return [cx + c * a + n * b, cz - n * a + c * b]; };
  const inn = ([x, z]: XZ): XZ => { const a = x - cx, b = z - cz; return [cx + c * a - n * b, cz + n * a + c * b]; };
  const doors = s.doors.map((d) => ({ ...d, at: inn(d.at), raw: inn(d.raw ?? d.at) }));
  const t: Site = { ...s, doors, ground: (x, z) => s.ground(...out(x, z)) };
  k.at(cx, 0, cz, yaw, () => k.at(-cx, 0, -cz, 0, () => fn(t, (e, u, d = 2) => groundAt(t, e, u, d))));
  doors.forEach((d, i) => { s.doors[i].done = d.done; });
}

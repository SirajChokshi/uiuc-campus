
import type { Surf } from '../../../mesh.ts';
import { MODE, TRIM, type Win } from '../../../style.ts';
import { PROUD, type Pen } from '../../facades-mesh.ts';

export const MULL = { pitch: 0.8, pane: 0.15, most: 16 } as const;

export interface Mulled { n: number; w: number; cols: number; rows: number }

export function mull(w: Win, whole: boolean, keyed: boolean) {
  const n = w.group;
  if (!whole || !(keyed || w.trimBits & TRIM.shutters) || !(n > 1) || n > MULL.most || w.mode !== MODE.punched || w.splay || w.slab || w.trimBits & TRIM.spandrel) return;
  const pitch = w.w / n;
  if (pitch >= MULL.pitch) return;
  const counted = w.barred && w.rows === 1 && w.cols >= n;
  const per = Math.max(1, Math.min(w.cols, Math.floor(pitch / MULL.pane), Math.floor(MULL.most / n)));
  w.group = 1; w.cols = counted ? w.cols : per * n;
  w.mulled = { n, w: w.w, cols: w.cols, rows: w.rows };
}

export function mulledOf(w: Win) {
  const m = w.mulled;
  return m && w.group === 1 && w.mode === MODE.punched && w.cols === m.cols && w.rows === m.rows && Math.abs(w.w - m.w) < 0.01 ? m.n : 0;
}

interface Job { w: Win; q: number; bay: number; frame: Surf; row: { member: number } }

export function mullions(P: Pen, job: Job, from: number, a: number, b: number, lo: number, hi: number, depth: number, ch: number) {
  const n = job.q ? mulledOf(job.w) : 0;
  if (!n) return;
  const W = b - a, fw = Math.min(job.w.frameW, W * 0.12, (hi - lo) * 0.12), g = -depth, full = job.q === 2, ao = 1 - (1 - Math.max(0.55, 0.8 - depth * 0.5)) * 0.4;
  let o = g + Math.min(PROUD.frame, Math.max(0.045, (depth - ch) * 0.5)) - 0.004;
  const { f, nv } = P.m, E = P.e, inset = 0.2;
  for (let i = from * 10; i < nv * 10; i += 10) {
    const dx = f[i] - E.a[0], dz = f[i + 2] - E.a[1], s = dx * E.tx + dz * E.tz, out = dx * E.nx + dz * E.nz;
    if (out + 0.004 > o && out < -ch - 0.03 && s > a + inset && s < b - inset && f[i + 1] > lo + inset && f[i + 1] < hi - inset) o = out + 0.004;
  }
  const t = Math.min(0.1, Math.max(0.08, fw * 1.7), (W / n) * 0.22), e = fw * 0.6;
  P.paint(job.frame);
  if (full) { P.member = job.row.member; P.memberBay = job.bay; }
  for (let i = 1; i < n; i++) P.post(a + (W * i) / n, t, lo + e, hi - e, o, g, ao, !full);
  P.member = 0;
}


import type { Surf } from '../../../mesh.ts';
import type { Edge } from '../../../poly.ts';
import type { Win } from '../../../style.ts';
import { ALL, L, R, type Pen } from '../../facades-mesh.ts';
import { drawnSashes } from './homes.ts';

interface Row { w: Win; skin: number; pane: number; lines: number; fine: boolean; gridded: boolean }
interface Job { w: Win; q: number; bay: number; wall: Surf; row: Row }
type Fill<J> = (job: J, a: number, b: number, lo: number, hi: number, depth: number, bev: number, h: number, ch: number) => void;
interface Hollows { at(v: number): { a: number; b: number; e: Edge } | undefined }

const lights = new WeakMap<Job, Job>();
function lightJob<J extends Job>(job: J, n: number, per: number): J {
  let one = lights.get(job) as J | undefined;
  if (!one) {
    const w: Win = { ...job.w, w: job.w.w / n, cols: per, sashes: undefined };
    const fine = per * w.rows > 4 || (per > 1 && w.w / per < 0.55);
    const row = job.row.fine && !fine ? { ...job.row, w, fine, lines: job.row.pane } : { ...job.row, w };
    lights.set(job, (one = { ...job, w, row }));
  }
  return one;
}

export function fillHome<J extends Job>(P: Pen, job: J, a: number, b: number, lo: number, hi: number, depth: number, bev: number, h: number, ch: number, fill: Fill<J>): boolean {
  const s = job.q ? drawnSashes(job.w) : undefined;
  if (!s) return false;
  const m = P.m, n = s.n, pitch = (b - a) / n, half = (lo + hi) / 2, lip = ch ? -ch : -bev;
  if (bev) {
    m.col = job.wall.c; m.surf = job.wall.s; m.style = job.row.skin; m.bay = job.bay; P.grid = true;
    P.ring(a - bev, b + bev, lo - bev, hi + bev, 0, bev, -bev, true, 1, 0.95);
  }
  const one = lightJob(job, n, s.per), hollows = (m.drips as { hollows?: Hollows } | null | undefined)?.hollows;
  const ring = P.ring, front = P.front, post = P.post;
  let x0 = a, x1 = a, inner = 0;
  P.ring = (s0, s1, y0, y1, oa, d, ob, inward, k0, k1, sides = ALL, under, db, dt) => {
    if (inner && !d && oa === lip && ob < oa && s0 === x0 && s1 === x1 && y0 === lo && y1 === hi) {
      sides &= ~inner;
      if (!sides) return;
    }
    ring.call(P, s0, s1, y0, y1, oa, d, ob, inward, k0, k1, sides, under, db, dt);
  };
  if (s.upper) {
    const bar = (l: number, r: number, y0: number, y1: number) => r - l < 0.09 && l > x0 + 0.08 && r < x1 - 0.08 && y0 <= lo + 1e-6 && y1 >= half - 1e-6;
    P.front = (l, r, y0, y1, o, k0, k1) => {
      if (!bar(l, r, y0, y1)) front.call(P, l, r, y0, y1, o, k0, k1);
      else if (y1 > half + 0.01) front.call(P, l, r, half, y1, o, k0, k1);
    };
    P.post = (x, t, y0, y1, o, g, ao, cheap) => {
      if (!bar(x - t / 2, x + t / 2, y0, y1)) post.call(P, x, t, y0, y1, o, g, ao, cheap);
      else if (y1 > half + 0.01) post.call(P, x, t, half, y1, o, g, ao, cheap);
    };
  }
  try {
    for (let k = 0; k < n; k++) {
      x0 = a + k * pitch; x1 = k === n - 1 ? b : x0 + pitch;
      inner = (k ? L : 0) | (k < n - 1 ? R : 0);
      const from = m.nv;
      fill(one, x0, x1, lo, hi, depth, 0, (h + k * 0.37) % 1, ch);
      const H = n > 1 ? hollows?.at(from) : undefined;
      if (H) { H.a = a; H.b = b; }
    }
  } finally {
    const own = P as Partial<Pen>;
    delete own.ring; delete own.front; delete own.post;
  }
  return true;
}

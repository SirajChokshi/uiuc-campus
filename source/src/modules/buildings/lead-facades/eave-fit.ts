import type { MeshBuf, P3, Surf } from '../mesh.ts';
import type { Detail, Mass, Model } from '../model.ts';
import { FIN, poly } from '../realism/roofwork-kit.ts';
import type { RoofPlan } from '../roof.ts';
import { MODE, type Style, type Win } from '../style.ts';

type Eave = RoofPlan['eaves'][number];

const THICK = 0.2;

function headOf(q: Mass, st: Style) {
  const u0 = q.y0 + (st.ground?.h ?? 0), t0 = u0 + st.floors * st.floorH;
  const last = (w: Win, y: number, n: number) => (w.mode && w.mode !== MODE.curtain && n > 0 ? y + (n - 1) * w.floorH + w.sill + w.h : -Infinity);
  const rows = (z: { win: Win; h: number }) => Math.max(1, Math.round(z.h / z.win.floorH));
  if (st.top) return last(st.top.win, t0, rows(st.top));
  if (st.floors > 0) return last(st.win, u0, st.floors);
  return st.ground ? last(st.ground.win, q.y0, rows(st.ground)) : -Infinity;
}

export function clearEaves(m: Model, detail: Detail[]) {
  detail.forEach((d, i) => {
    const R = d.roof, q = m.masses[i], st = d.style;
    if (!R.eaves.length || R.shape === 'skillion' || R.lopsided || R.skirt === 'some' || st.arch === 'canopy') return;
    let drop = 0, over = 0;
    for (const { q: [A, B, C, D], rake } of R.eaves) {
      if (rake || R.eave - D[1] <= drop) continue;
      const L = Math.hypot(B[0] - A[0], B[2] - A[2]);
      if (L < 0.1) continue;
      drop = R.eave - D[1];
      over = Math.abs(((C[0] + D[0] - A[0] - B[0]) * (B[2] - A[2]) - (C[2] + D[2] - A[2] - B[2]) * (B[0] - A[0])) / 2 / L);
    }
    if (drop < 0.15 || over < 0.2) return;
    let head = -Infinity;
    for (const w of d.walls) {
      if (w.e.len < 1.5 || !w.runs.some((r) => r.hide < R.eave - 1 && r.s1 - r.s0 > 1.2)) continue;
      const h = headOf(q, w.style);
      if (h <= head || h > R.eave) continue;
      const e = w.e;
      if (R.eaves.some(({ q: [A, B], rake }) => {
        if (rake) return false;
        const x = (A[0] + B[0]) / 2 - e.a[0], z = (A[2] + B[2]) / 2 - e.a[1], s = x * e.tx + z * e.tz;
        return Math.abs(x * e.nx + z * e.nz) < 0.4 && s > 0 && s < e.len;
      })) head = h;
    }
    const room = R.eave - head - THICK;
    if (drop - room < 0.15) return;
    R.eaves = flared(R, Math.max(0.04, room - 0.03) / drop);
  });
}

const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function flared(R: RoofPlan, k: number): Eave[] {
  R.flared = true;
  const y = R.eave, low = (p: P3) => p[1] < y - 1e-3, up = (p: P3): P3 => (low(p) ? [p[0], y - (y - p[1]) * k, p[2]] : p);
  return R.eaves.flatMap((v): Eave[] => {
    const [A, B, C, D] = v.q;
    const t = (y - A[1]) / (B[1] - A[1]);
    if (!v.rake || low(A) === low(B) || t < 0.02 || t > 0.98) return [{ ...v, q: v.q.map(up) }];
    const I = mix(A, B, t), O = mix(D, C, t);
    return [{ ...v, q: [up(A), I, O, up(D)] }, { ...v, q: [I, up(B), up(C), O] }];
  });
}

const key = (p: P3) => `${Math.round(p[0] * 20)},${Math.round(p[2] * 20)}`;

export function rakeJoints(m: MeshBuf, R: RoofPlan, trim: Surf) {
  const feet = new Map<string, P3>();
  for (const { q: [A, B, C, D], rake } of R.eaves) if (rake) { feet.set(key(D), A); feet.set(key(C), B); }
  return (I: P3, O: P3, U: P3, dir: P3) => {
    const foot = feet.get(key(O));
    if (!foot || I[1] - O[1] < 0.02 || Math.abs(foot[1] - O[1]) > 0.1) return;
    m.paint(trim, FIN.enamel);
    poly(m, [U, [O[0], O[1] - THICK, O[2]], O, I], dir, 0.95);
  };
}

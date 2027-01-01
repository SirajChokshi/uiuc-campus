import type { Facade } from '../../../core/data.ts';
import type { MeshBuf } from '../mesh.ts';
import type { Detail, Mass, Model, Run, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { Arch, Win } from '../style.ts';



export const OPEN_GAP = 2.5;
export const RECORDED_GAP = 1.4;
export const OVER_GAP = 1.2;
export const RECORDED_OVER_GAP = 1;
const REACH = 3;

export interface Screening { gap: number; top: number;   from?: number }

function enter(q: Mass, x: number, z: number, nx: number, nz: number) {
  let best = Infinity, inside = false;
  for (const ring of q.poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], ex = b[0] - a[0], ez = b[1] - a[1], ax = a[0] - x, az = a[1] - z;
    const den = nx * ez - nz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (ax * ez - az * ex) / den, u = (ax * nz - az * nx) / den;
    if (t <= 0 || u < 0 || u >= 1) continue;
    inside = !inside;
    if (t < best) best = t;
  }
  return inside ? 0 : best;
}

export function measureGap(e: Edge, q: Mass, r: Run, blockers: { q: Mass; own: boolean }[]) {
  const L = r.s1 - r.s0, n = L > 20 ? 5 : L > 6 ? 3 : 1, gaps: number[] = [];
  let top = -Infinity;
  for (let i = 0; i < n; i++) {
    const s = r.s0 + (L * (i + 0.5)) / n, x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s, X = x + e.nx * REACH, Z = z + e.nz * REACH;
    let gap = Infinity;
    for (const { q: o, own } of blockers) {
      if (o.y0 >= q.y0 + 3 || o.y1 <= q.y0 + 1.5 || (own && o.area < 3)) continue;
      const b = o.box;
      if (b.maxX < Math.min(x, X) || b.minX > Math.max(x, X) || b.maxZ < Math.min(z, Z) || b.minZ > Math.max(z, Z)) continue;
      const d = enter(o, x, z, e.nx, e.nz);
      if (d < gap) gap = d;
      if (d < REACH && o.y1 > top) top = o.y1;
    }
    gaps.push(gap);
  }
  r.screen = { gap: gaps.sort((a, b) => a - b)[n >> 1], top };
}

const glazed = (f: Partial<Facade> | undefined) => f?.windowStyle !== 'none';
const counted = (f: Partial<Facade> | undefined) => !!f?.bays && f.bays > 0 && glazed(f);
const LAID = /\.(bays|windowStyle|bayWidth)$/;

export function recordedSide(m: Model, q: Mass, w: Wall) {
  if (w.side === undefined) return false;
  const own = q.part >= 0 ? m.b.parts?.[q.part]?.facade?.sides : undefined;
  const f: Partial<Facade> | undefined = (own ?? m.b.facade?.sides)?.[w.side];
  if (!f) return false;
  if (counted(f) || counted(f.ground) || counted(f.top)) return true;
  if (!glazed(f) && !(f.ground?.windowStyle && glazed(f.ground)) && !(f.top?.windowStyle && glazed(f.top))) return false;
  const at = `facade.sides.${w.side}.`;
  return !!m.b.provenance?.overridden?.some((k) => k.startsWith(at) && LAID.test(k));
}

const LOOKS_OVER = new Set<Arch>(['apartment', 'tower', 'dorm', 'modern', 'midcentury', 'georgian', 'classical', 'gothic', 'brutalist']);

function floorOver(q: Mass, w: Wall, top: number): number | undefined {
  const st = w.style, u0 = q.y0 + (st.ground?.h ?? 0), mid = st.floors * st.floorH;
  const zones: [number, number, number, Win | undefined][] = [[q.y0, st.ground?.h ?? 0, st.ground?.win.floorH ?? 0, st.ground?.win], [u0, mid, st.floorH, st.win], [u0 + mid, st.top?.h ?? 0, st.top?.win.floorH ?? 0, st.top?.win]];
  for (const [y0, h, fh, win] of zones) {
    if (!win?.mode || !(h > 0) || !(fh > 0.5)) continue;
    const f = y0 + Math.max(0, Math.ceil((top - win.sill - y0) / fh)) * fh;
    if (f <= y0 + h - fh + 0.05) return f;
  }
  return undefined;
}

export function openGaps(m: Model, detail: Detail[]) {
  detail.forEach((d, i) => {
    const q = m.masses[i];
    for (const w of d.arcs ? [...d.walls, ...d.arcs.map((A) => A.wall)] : d.walls) {
      let own: boolean | undefined;
      for (const r of w.runs) {
        const S = r.screen;
        if (!S || r.hide !== -Infinity) continue;
        const gap = S.gap + 0.01;
        S.from = undefined;
        if (gap >= OPEN_GAP) { S.from = -Infinity; continue; }
        if (gap < RECORDED_OVER_GAP) continue;
        own ??= recordedSide(m, q, w);
        if (!own && (gap < OVER_GAP || !LOOKS_OVER.has(w.style.arch))) continue;
        const f = floorOver(q, w, S.top);
        S.from = own && gap >= RECORDED_GAP && !(f !== undefined && f > q.y0 + 0.01) ? -Infinity : f;
      }
    }
  });
}

export const windowFloor = (r: Run) => (r.hide !== -Infinity || r.clear >= 2.5 ? -Infinity : r.screen?.from ?? Infinity);

const NONE: Run[] = [], isClose = (r: Run) => !!r.screen && r.hide === -Infinity;
export const closeRuns = (w: Wall) => (w.runs.some(isClose) ? w.runs.filter(isClose) : NONE);

let lastBuf: MeshBuf | null = null, lastE: Edge | null = null, lv = -1, li = -1, ls0 = 0, ls1 = 0, ly0 = 0, ly1 = 0, lv1 = 0, lc = 0, ls = 0, lb = 0;

export function stackPlain(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, v0: number, least = -Infinity) {
  if (m === lastBuf && e === lastE && m.nv === lv && m.ni === li && s0 === ls0 && s1 === ls1 && Math.abs(y0 - ly1) < 1e-4 && ly0 >= least - 1e-4
    && (m.col & 0xffffff) === lc && m.surf === ls && m.bay === lb && Math.abs(v0 - lv1) < 1e-3 && m.cuts?.e !== e
    && m.idx[li - 1] === lv - 1 && m.f[lv * 10 - 1] === 0 && m.f[lv * 10 - 9] === Math.fround(ly1) && m.f[lv * 10 - 39] === Math.fround(ly0)) {
    const f = m.f, i = lv * 10 - 20;
    f[i + 1] = f[i + 11] = ly1 = y1;
    f[i + 7] = f[i + 17] = lv1 = v0 + y1 - y0;
    return;
  }
  const n = m.nv;
  m.wall(e, s0, s1, y0, y1, s0, v0);
  if (m.nv === n + 4 && !m.facade?.whole && m.cuts?.e !== e && !Object.hasOwn(m, 'wall') && y1 > y0) {
    lastBuf = m; lastE = e; lv = m.nv; li = m.ni; ls0 = s0; ls1 = s1; ly0 = y0; ly1 = y1; lv1 = v0 + y1 - y0; lc = m.col & 0xffffff; ls = m.surf; lb = m.bay;
  } else lv = -1;
}

import type { Facade } from '../../../core/data.ts';
import type { MeshBuf } from '../mesh.ts';
import type { Detail, Mass, Model, Run, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { overlaySide, type Style, type Win } from '../style.ts';


export function clearFloor(win: Win, cover: number, y0: number, yb: number, fh: number): number | undefined {
  if (!win.keep || !(cover > y0 + 0.01) || !(fh > 0.1) || cover >= yb - 0.01) return undefined;
  if ((cover - y0) / fh - Math.floor((cover - y0) / fh) <= 0.01) return undefined;
  const floor = y0 + Math.floor((cover - y0) / fh) * fh;
  return floor + win.sill >= cover + 0.01 ? floor : undefined;
}

export function layAbove(m: MeshBuf, e: Edge, cover: number, lay: () => void) {
  const was = m.cuts;
  m.cuts = { e, list: [...(was?.e === e ? was.list : []), { s0: -1, s1: e.len + 1, y0: -1e4, y1: cover }] };
  try { lay(); } finally { m.cuts = was; }
}

const shows = (win: Win | undefined, cover: number, y0: number, h: number) => {
  if (!win?.keep || !win.mode || !(h > 0)) return false;
  const fh = win.floorH;
  return cover <= y0 + 0.01 || clearFloor(win, cover, y0, y0 + h, fh) !== undefined || y0 + Math.ceil((cover - y0) / fh - 0.01) * fh < y0 + h - 0.01;
};

function longest(w: Wall, y0: number) {
  const st = w.style, u0 = y0 + (st.ground?.h ?? 0), mid = st.floors * st.floorH;
  let best: Run | undefined;
  for (const r of w.runs) {
    if (best && r.s1 - r.s0 <= best.s1 - best.s0) continue;
    if (r.hide === -Infinity || shows(st.ground?.win, r.hide, y0, st.ground?.h ?? 0) || shows(st.win, r.hide, u0, mid) || shows(st.top?.win, r.hide, u0 + mid, st.top?.h ?? 0)) best = r;
  }
  return best;
}

const counted = new WeakMap<Wall, Run>();
export const countedRun = (w: Wall) => counted.get(w);

const here = (f: Partial<Facade> | undefined) => !!f && (f.windowsAboveCover === true || f.ground?.windowsAboveCover === true || f.top?.windowsAboveCover === true);
const asks = (f: Partial<Facade> | undefined) => here(f) || (!!f?.sides && Object.values(f.sides).some(here));

export function keepAboveCover(m: Model, detail: Detail[], candidates: { key: string; w: Wall }[]) {
  if (!asks(m.b.facade) && !m.b.parts?.some((p) => asks(p?.facade))) return;
  const base = new Map<Wall, number>(), on = new Set<Style>();
  m.masses.forEach((q: Mass, i) => {
    const own = (q.part >= 0 ? m.b.parts![q.part].facade?.sides : undefined) ?? m.b.facade?.sides;
    for (const w of [...detail[i].walls, ...(detail[i].arcs ?? []).map((A) => A.wall)]) {
      base.set(w, q.y0);
      const st = w.style, side = w.side !== undefined ? own?.[w.side] : undefined, f = side ? overlaySide(q.facade, side) : q.facade;
      const mark = (win: Win | undefined, z?: Partial<Facade>) => { if (win && (z?.windowsAboveCover ?? f.windowsAboveCover) === true) { win.keep = true; on.add(st); } };
      mark(st.win); mark(st.ground?.win, f.ground); mark(st.top?.win, f.top);
    }
  });
  const taken = new Set(candidates.filter((c) => c.w.bays).map((c) => c.key)), best = new Map<string, { w: Wall; r: Run }>();
  for (const c of candidates) {
    const r = !taken.has(c.key) && on.has(c.w.style) ? longest(c.w, base.get(c.w)!) : undefined, had = best.get(c.key)?.r;
    if (r && (!had || r.s1 - r.s0 > had.s1 - had.s0)) best.set(c.key, { w: c.w, r });
  }
  for (const { w, r } of best.values()) { w.bays = w.style.bays ?? -1; counted.set(w, r); }
}

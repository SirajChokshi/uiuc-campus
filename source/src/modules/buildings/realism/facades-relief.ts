import type { Building, Facade } from '../../../core/data.ts';
import { outside, union } from '../carve.ts';
import type { MeshBuf, Surf } from '../mesh.ts';
import type { Door, Mass, Wall } from '../model.ts';
import { material, MODE, num, type Style, type Win } from '../style.ts';

export interface Slab { t: number; out: number; surf: Surf }

export function slabOf(b: Building, f: Partial<Facade>, fh: number, mode: number, trim: Surf): Slab | undefined {
  const s = f.slabBand;
  if (!s || typeof s !== 'object' || mode === MODE.none || mode === MODE.parking || fh < 2) return undefined;
  if ((Array.isArray(b.bands) && b.bands.some((x) => x?.perStorey === true && !x.storeys)) || (mode === MODE.curtain && f.spandrelColor)) return undefined;
  const t = num(s.thickness ?? 0.45, 0.1, Math.min(2, fh * 0.4));
  return t ? { t, out: s.depth === 0 ? 0.02 : num(s.depth, 0.02, 1.2) ?? 0.1, surf: material(s.material, s.color, trim) } : undefined;
}

export function fitBetween(slab: Slab, fh: number, sill: number, h: number, full: boolean): [sill: number, h: number] {
  const lo = slab.t / 2, hi = fh - slab.t / 2;
  if (full) return [lo, hi - lo];
  const H = Math.min(h, hi - lo - 0.1);
  return [Math.min(Math.max(sill, lo + 0.05), hi - 0.05 - H), H];
}

export function record(w: Win, f: Partial<Facade>, bay: number, slab: Slab | undefined) {
  if (w.mode === MODE.none) return;
  const depth = num(f.recessDepth, 0.05, 1.5);
  const run = (w.mode === MODE.ribbon || w.mode === MODE.curtain) && (w.lift ?? 0) > -1.5;
  if (depth) {
    if (w.mode === MODE.curtain && !w.lift) w.lift = -1;
    w.recess = depth; w.deep = true;
    if (w.mode === MODE.curtain || w.mode === MODE.ribbon) { w.sill = Math.max(w.sill, 0.06); w.h = Math.min(w.h, w.floorH - w.sill - 0.06); }
  }
  const splay = f.recessDepth === 0 ? undefined : num(f.recessSplay, 0.05, 1);
  if (splay && !run && (w.mode === MODE.punched || w.mode === MODE.curtain)) {
    const keep = (slab ? slab.t / 2 : 0) + 0.1;
    w.splay = Math.max(0, Math.min(splay, (bay - w.w) / 2 - 0.1, w.sill - keep, w.floorH - w.sill - w.h - keep)) || undefined;
  }
  if (slab) w.slab = slab;
}

const isRun = (w: Win) => w.mode === MODE.ribbon || w.mode === MODE.curtain;

export function slabs(m: MeshBuf, q: Mass, w: Wall, doors: Door[], lod: number) {
  const st = w.style, e = w.e, lines: [y: number, s: Slab][] = [];
  const zones: [Win, number, number][] = [];
  let y = q.y0;
  if (st.ground) { zones.push([st.ground.win, y, st.ground.h]); y += st.ground.h; }
  if (st.floors > 0) { zones.push([st.win, y, st.floors * st.floorH]); y += st.floors * st.floorH; }
  if (st.top) zones.push([st.top.win, y, st.top.h]);
  zones.forEach(([win, y0, H], k) => {
    const s = win.slab;
    if (!s || !win.mode) return;
    const n = Math.round(H / win.floorH);
    for (let i = 0; i < n; i++) {
      const at = y0 + i * win.floorH;
      if (i === 0 && at < q.y0 + 0.01) { if (!q.grounded) lines.push([at + s.t / 2, s]); continue; }
      lines.push([at, s]);
    }
    if (isRun(win) && !zones[k + 1]?.[0].slab) lines.push([y0 + H - s.t / 2, s]);
  });
  for (const r of w.runs) for (const [at, s] of lines) {
    const y0 = at - s.t / 2, y1 = at + s.t / 2;
    if (y0 < r.hide - 0.01) continue;
    const gaps = union([...(w.fit?.cuts ?? []).filter((c) => !c.coat && c.y0 < at && c.y1 > at).map((c): [number, number] => [c.s0, c.s1]),
      ...doors.filter((o) => o.ground - 1 < at && o.ground + o.rise + o.h > at).map((o): [number, number] => [o.s - o.w / 2 - 0.1, o.s + o.w / 2 + 0.1]),
      ...(y0 < q.y0 + 4 ? w.taken : [])]);
    m.paint(s.surf);
    for (const [a, b] of outside(r.s0, r.s1, gaps)) {
      if (b - a < 0.05) continue;
      if (lod > 1) m.wall(e, a, b, y0, y1, a, y0 - q.y0, Math.max(0.05, s.out));
      else m.relief(e, a < 0.01 && !w.arc ? -s.out : a, b > e.len - 0.01 && !w.arc ? e.len + s.out : b, y0, y1, s.out, lod === 1);
    }
  }
}

export const hasSlabs = (st: Style) => !!(st.win.slab || st.ground?.win.slab || st.top?.win.slab);

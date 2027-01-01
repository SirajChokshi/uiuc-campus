import { forced, layout, type Door, type Model } from '../model.ts';
import { MODE } from '../style.ts';

export interface HousePortico { ch: number; r: number; beam: number; lip: number; pediment: number;   lamp?: number }

const R = 0.13, BEAM = 0.3, LIP = 0.1, STEP = 0.16;
const fits = new WeakMap<Door, HousePortico>();

export const housePortico = (o: Door) => (o.cols ? undefined : fits.get(o));

function glazed(o: Door, a: number, b: number) {
  const st = o.wall.style, w = st.win, r = o.wall.runs.find((k) => o.s >= k.s0 && o.s <= k.s1);
  if (!r || w.mode === MODE.none) return false;
  const [n, bw, s] = layout(r.s0, r.s1, st.bay, st.margin, w, forced(o.wall, r)), half = Math.min(w.w, bw) / 2;
  for (let i = 0; i < n; i++) { const c = s + (i + 0.5) * bw; if (c + half > a && c - half < b) return true; }
  return false;
}

function sillAbove(m: Model, o: Door, a: number, b: number) {
  const st = o.wall.style, q = m.masses[o.mass];
  if ((st.ground ? st.floors < 1 : st.floors < 2) || !glazed(o, a, b)) return Infinity;
  return q.y0 + (st.ground ? st.ground.h : st.floorH) + st.win.sill;
}

export function scaleHousePorticos(m: Model) {
  if (m.b.provenance?.overridden?.includes('entrances')) return;
  for (const o of m.doors ?? []) {
    if (o.kind !== 'portico' || o.cols || o.wall.style.arch !== 'house' || o.wall.arc || o.seat || o.ramp || (o.src.treatment && !o.src.inferred)) continue;
    const q = m.masses[o.mass];
    o.span = Math.min(o.span, Math.max(2.6, o.w + 1.5));
    o.depth = Math.min(o.depth, 1.6);
    const hw = o.span / 2 + 0.15, full = o.span * 0.2, least = full * 0.7, cap = BEAM + LIP;
    const top = Math.min(q.y1 - 0.3, sillAbove(m, o, o.s - hw, o.s + hw) - 0.1), room = () => top - o.ground - o.rise;
    const lack = o.h + 0.15 + cap + least - room(), keep = Math.max(2 * STEP, m.base - o.ground);
    if (lack > 0 && !m.terraces?.length) o.rise -= Math.max(0, Math.min(Math.floor((o.rise - keep + 1e-6) / STEP), Math.ceil(lack / STEP - 1e-6))) * STEP;
    const ch = Math.max(o.h + 0.15, Math.min(o.h + 0.45, room() - cap - full)), left = room() - ch - cap;
    const lamp = [o.s + o.w / 2 + 0.4, o.s - o.w / 2 - 0.4].find((s) => !glazed(o, s - 0.15, s + 0.15));
    fits.set(o, { lamp, ch, r: R, beam: BEAM, lip: LIP, pediment: left >= least - 1e-6 ? Math.min(full, left) : 0 });
  }
}

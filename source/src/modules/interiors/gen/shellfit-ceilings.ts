import type { Polygon } from '../../../core/data.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import type { Envelope } from './shellfit-envelope.ts';

export const HEADROOM = 2, LOWEST = 2.5;
const RISE = 0.5, OVER = 4, OVER_FLOOR = 7;
const DOORWAY = 2.1;

const OPEN = /patio|porch|terrace|courtyard|court ?yard|outdoor|roof[ _-]?(deck|top|garden)|rooftop|veranda|stoop|plaza|open[ _-]air|beer[ _-]?garden|biergarten|sun[ _-]?deck|pool[ _-]?deck|yard$/i;
const INDOOR = /cafe|auditorium|theat|arena|seating_bowl|stage|hall of|sanctuary|lobby|corridor|vestibule|atrium/i;
export function outdoors(r: InteriorRoom) {
  if (r.space?.ceilingShape === 'open_air') return true;
  const kind = String(r.kind ?? ''), words = `${r.id ?? ''} ${r.name ?? ''}`;
  if (OPEN.test(kind) || /^(balcon(y|ies)|garden|deck|exterior|outside)$/i.test(kind)) return true;
  if (INDOOR.test(kind) || /\b(by|near|beside|facing|caf[eé]|study)\b/i.test(words)) return false;
  return OPEN.test(words) || (/\bbalcon/i.test(words) && !/seating|level|hall|stage/i.test(words));
}

export function nearRoofs(E: Envelope): Float32Array {
  const { w, h, n } = E.grid, H = E.top, out = new Float32Array(n);
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
    let m = H[k];
    for (let v = Math.max(0, j - 1); v <= Math.min(h - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(w - 1, i + 1); u++) if (H[v * w + u] > m) m = H[v * w + u];
    out[k] = m;
  }
  return out;
}

export interface Roofs { E: Envelope; near: Float32Array;   least?: (p: Plan, r: PRoom) => number }

export function clearOver({ E, near }: Roofs, poly: Polygon, y: number): number[] {
  const out: number[] = [];
  E.grid.fill(E.frame.polyToLocal(poly), (k) => { if (E.top[k] >= y + HEADROOM) out.push(near[k] - y); });
  return out.sort((a, b) => a - b);
}

export function ceilingUnder(R: Roofs, clear: number[], h: number, spare = OVER) {
  const n = Math.floor(spare / (R.E.grid.cell * R.E.grid.cell));
  if (clear.length <= n || h - clear[n] <= RISE) return h;
  return Math.min(h, Math.max(LOWEST, Math.floor(clear[n] * 20) / 20));
}

const under = new WeakMap<InteriorFloor, Roofs>();
export const roofOver = (f: InteriorFloor, R: Roofs) => { under.set(f, R); };

const capped = new WeakMap<PRoom, number>();
export const cappedFrom = (r: PRoom) => capped.get(r);

export function capCeilings(p: Plan) {
  const R = under.get(p.floor);
  if (!R) return;
  const rooms = p.rooms.filter((r) => r.src.kind !== 'void' && r.kind !== 'reserved' && !outdoors(r.src));
  const clear = rooms.map((r) => clearOver(R, p.frame.polyToWorld(r.poly), p.floor.y));
  const cell = R.E.grid.cell ** 2, over = (i: number, h: number) => clear[i].filter((c) => h - c > RISE).length * cell;
  let caps = rooms.map((r, i) => ceilingUnder(R, clear[i], r.h));
  for (let spare = OVER / 2; spare >= 0.5 && caps.reduce((s, h, i) => s + over(i, h), 0) > OVER_FLOOR; spare /= 2) caps = rooms.map((r, i) => ceilingUnder(R, clear[i], r.h, spare));
  if (R.least) caps = caps.map((h, i) => (h < rooms[i].h ? Math.max(h, Math.min(rooms[i].h, R.least!(p, rooms[i]))) : h));
  const lowered = new Set<number>();
  rooms.forEach((r, i) => { if (caps[i] < r.h) { capped.set(r, r.h); r.h = caps[i]; lowered.add(r.i); } });
  if (!lowered.size) return;
  for (const r of p.rooms) {
    const o = r.faces && p.rooms[r.faces.room];
    if (o && o.h !== r.h && (lowered.has(r.i) || lowered.has(o.i))) { const hi = r.h > o.h ? r : o; if (!capped.has(hi)) capped.set(hi, hi.h); r.h = o.h = Math.min(r.h, o.h); lowered.add(r.i).add(o.i); }
  }
  fitOpenings(p, lowered);
}

function fitOpenings(p: Plan, lowered: Set<number>) {
  const gone = new Set<Door>();
  for (const w of p.walls) {
    if (!w.cuts.length || !(lowered.has(w.left) || lowered.has(w.right))) continue;
    const A = p.rooms[w.left], B = p.rooms[w.right], lid = Math.min(A?.h ?? Infinity, B?.h ?? Infinity), R = A ?? B;
    for (const c of w.cuts.slice()) {
      const top = c.kind === 'window' ? lid - 0.3 : c.kind === 'open' ? lid : Math.max(DOORWAY, lid - 0.2);
      if (c.y1 <= top) continue;
      const d = (c.kind === 'window' ? R.windows : R.doors).find((q) => q.wall === w && Math.abs((q.at[0] - w.a[0]) * w.dx + (q.at[1] - w.a[1]) * w.dz - (c.t0 + c.t1) / 2) < 0.05);
      if (c.kind === 'window' && top - c.y0 < 0.6) {
        w.cuts.splice(w.cuts.indexOf(c), 1);
        if (d) gone.add(d);
        continue;
      }
      c.y1 = top;
      if (d) d.h = c.y1 - c.y0;
    }
  }
  if (!gone.size) return;
  p.windows = p.windows.filter((d) => !gone.has(d));
  for (const r of p.rooms) if (r.windows.some((d) => gone.has(d))) r.windows = r.windows.filter((d) => !gone.has(d));
}

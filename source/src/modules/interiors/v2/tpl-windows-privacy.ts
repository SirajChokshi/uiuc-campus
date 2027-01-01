import type { Building } from '../../../core/data.ts';
import { inRect, type Rect } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import type { Stage } from '../looks/stage.ts';
import type { Mat } from '../mesher.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';
import { LIVED } from './tpl-windows-style.ts';
import { along, cutOf, dropWindows, isOuter, outside, outward, pointAt, roomOf } from './windows-wall.ts';

const WASH = new Set<Kind>(['restroom', 'bathroom', 'locker']);
const SLEEP = new Set<Kind>(['bedroom', 'dorm', 'apartment', 'reserved']);
const TREAT = new Set(['exam_room', 'treatment_room', 'patient_room']);
const PRIVATE_NAME = /\b(rest ?rooms?|bath ?rooms?|toilets?|wash ?rooms?|showers?|changing rooms?|dressing rooms?|lactation|mothers'? room|sauna|tanning|interrogation|holding cells?)\b/i;

const FAR = 10, NEAR = 6;

export function privacy(r: PRoom | undefined): 0 | 1 | 2 {
  if (!r) return 0;
  if (WASH.has(r.kind) || r.src.kind === 'fitting_room') return 2;
  if (SLEEP.has(r.kind) || TREAT.has(r.src.kind)) return 1;
  const name = r.src.name ?? '';
  if (name && r.kind !== 'lobby' && r.kind !== 'corridor' && PRIVATE_NAME.test(name)) return /interrogation|holding/i.test(name) ? 1 : 2;
  return 0;
}

interface Sight { level: Uint8Array; boxes: Rect[]; seen: WeakMap<Wall, Map<number, number>> }
const sights = new WeakMap<Plan, Sight>();
function sightOf(p: Plan): Sight {
  let s = sights.get(p);
  if (!s) {
    const level = Uint8Array.from(p.rooms, privacy);
    sights.set(p, (s = { level, boxes: p.rooms.filter((r) => level[r.i]).map((r) => r.box), seen: new WeakMap() }));
  }
  return s;
}

const turn = (deg: number): [number, number] => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
const WIDE = [0, 15, -15, 30, -30, 45, -45].map(turn), SLANT = 0.6;

function meet(p: Plan, x: number, z: number, ux: number, uz: number, far: number, own: number): [number, number] {
  const g = p.grid, step = Math.max(0.4, g.cell);
  for (let d = 0.4; d <= far; d += step) {
    const k = g.idx(x + ux * d, z + uz * d);
    if (k < 0) break;
    const i = p.cellRoom[k];
    if (i >= 0 && (i !== own || d > 1)) return [i, d];
  }
  return [-1, far];
}

export function overlooks(p: Plan, w: Wall, t: number): number {
  const s = sightOf(p);
  if (!s.boxes.length) return 0;
  let memo = s.seen.get(w);
  if (!memo) s.seen.set(w, (memo = new Map()));
  const key = Math.round(t * 5), known = memo.get(key);
  if (known !== undefined) return known;
  const [x, z] = pointAt(w, t), [ox, oz] = outward(w), own = roomOf(w), me = p.rooms[own];
  let worst = 0;
  if (s.boxes.some((b) => inRect(b, x, z, FAR))) {
    const mine = s.level[own] > 0 || LIVED.has(me.kind);
    for (const [c, sn] of WIDE) {
      const [i, d] = meet(p, x, z, ox * c - oz * sn, ox * sn + oz * c, FAR, own);
      if (i < 0 || i === own || s.level[i] <= worst) continue;
      if (s.level[i] === 2) { worst = 2; break; }
      const o = p.rooms[i];
      if (me.src.unit && me.src.unit === o.src.unit) continue;
      if (!mine && d <= NEAR && Math.abs(sn) < SLANT) worst = 1;
    }
  }
  memo.set(key, worst);
  return worst;
}

export const discreet = (p: Plan, w: Wall, t0: number, t1: number) => !overlooks(p, w, (t0 + t1) / 2);

const screened = new WeakSet<Plan>();
export const rescreen = (p: Plan) => { if (screened.has(p)) screenPrivate(p); };

export function screenPrivate(p: Plan) {
  screened.add(p);
  for (const w of p.walls) {
    if (w.left < 0 || w.right < 0 || !w.cuts.some((c) => c.kind === 'window')) continue;
    const A = p.rooms[w.left], B = p.rooms[w.right];
    if (!privacy(A) && !privacy(B)) continue;
    const on = (d: Door) => d.wall === w && d.kind === 'window';
    w.cuts = w.cuts.filter((c) => c.kind !== 'window');
    p.windows = p.windows.filter((d) => !on(d));
    for (const r of [A, B]) { r.windows = r.windows.filter((d) => !on(d)); r.doors = r.doors.filter((d) => !on(d)); }
    p.doors = p.doors.filter((d) => !on(d));
  }
  for (const r of p.rooms) {
    const list = outside(r);
    if (!list.length) continue;
    const bad = list.filter((d) => { const c: Cut | undefined = cutOf(d); return !!c && isOuter(d.wall) && !discreet(p, d.wall, c.t0, c.t1); });
    if (!bad.length) continue;
    if (bad.length === list.length) bad.splice(Math.max(0, bad.findIndex((d) => overlooks(p, d.wall, along(d.wall, d.at)) < 2)), 1);
    dropWindows(p, r, bad);
  }
}

const hex = (c: string | undefined, or: number) => (c && /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : or);
const ACROSS = [0, 25, -25, 50, -50, 72, -72].map(turn);

export function seenFromWithin(p: Plan): Wall[] {
  const eyes = [...p.windows.filter((d) => d.b < 0), ...p.exits.map((e) => e.door)];
  if (!eyes.length) return [];
  const hit = new Set<number>();
  for (const d of eyes) for (const [c, sn] of ACROSS) {
    const [i] = meet(p, d.at[0], d.at[1], -d.n[0] * c + d.n[1] * sn, -d.n[0] * sn - d.n[1] * c, 40, d.a);
    if (i >= 0) hit.add(i);
  }
  if (!hit.size) return [];
  return p.walls.filter((w) => {
    if (!isOuter(w) || w.len < 0.05) return false;
    const [x, z] = pointAt(w, w.len / 2), [ox, oz] = outward(w), own = roomOf(w);
    if ([0.1, 0.5, 0.9].some((k) => p.roomAt(...pointAt(w, w.len * k, 0.35)) >= 0)) return false;
    return ACROSS.some(([c, sn]) => meet(p, x, z, ox * c - oz * sn, ox * sn + oz * c, 40, own)[0] >= 0);
  });
}

const filled = (p: Plan, w: Wall, t: number) => p.roomAt(...pointAt(w, t, 0.3)) >= 0;

export function closeBacks(b: Building, { plan, M, low }: Stage) {
  const walls = seenFromWithin(plan);
  if (!walls.length) return;
  const f = b.facade, stuff = f?.material ?? '';
  const m: Mat = /brick/.test(stuff) && !/painted/.test(stuff) ? 'brick' : /stone|limestone|marble/.test(stuff) ? 'stone' : /concrete/.test(stuff) ? 'concrete' : 'wall_paint';
  const col = hex(f?.color, m === 'brick' ? 0x9a5a48 : 0xb8b2a6), glass = hex(f?.glassColor, 0x3b454c), frame = hex(f?.frameColor, 0xd8d4cc);
  for (const w of walls) {
    const r = plan.rooms[roomOf(w)], sg = w.left >= 0 ? -1 : 1;
    const flat = (k: Mat, c: number, a: number, e: number, y0: number, y1: number, off: number) => M.quad(k, c, [sg > 0 ? a : e, y0, sg * (0.3 + off)], [sg * (e - a), 0, 0], [0, y1 - y0, 0]);
    M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
    const lap = (t: number, k: number) => (filled(plan, w, t + k * 0.2) ? 0 : 0.3);
    flat(m, col, -lap(0, -1), w.len + lap(w.len, 1), -0.4, r.h + 0.3, 0.01);
    if (low) continue;
    for (const c of w.cuts) {
      if (c.kind !== 'window' && c.kind !== 'exit') continue;
      flat('paint', frame, c.t0 - 0.06, c.t1 + 0.06, c.y0 - 0.06, c.y1 + 0.06, 0.02);
      flat('gloss', glass, c.t0, c.t1, c.y0, c.y1, 0.03);
    }
  }
  M.place();
}

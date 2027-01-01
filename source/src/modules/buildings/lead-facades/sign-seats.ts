import { outside, union } from '../carve.ts';
import { absent, type BuildingSign } from '../fields.ts';
import { fitShade, hoodOf, panesNear, panesOn } from '../fixes/clearance.ts';
import type { Door, Model, Wall } from '../model.ts';
import type { Band, Shade } from '../place.ts';
import type { Edge } from '../poly.ts';
import { MODE } from '../style.ts';



type Span = [number, number];
interface Rect { s0: number; s1: number; y0: number; y1: number }
export interface Seat { s: number; y: number; w: number; h: number }

const lap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const rect = (b: Seat): Rect => ({ s0: b.s - b.w / 2, s1: b.s + b.w / 2, y0: b.y - b.h / 2, y1: b.y + b.h / 2 });
const meets = (a: Rect, b: Rect, by = 0.01) => lap(a.s0, a.s1, b.s0, b.s1) > by && lap(a.y0, a.y1, b.y0, b.y1) > by;
const grow = (r: Rect, x: number, y = x): Rect => ({ s0: r.s0 - x, s1: r.s1 + x, y0: r.y0 - y, y1: r.y1 + y });
const headOf = (o: Door) => o.ground + o.rise + o.h;


interface Ledge extends Rect { depth: number; band?: Band }
const courses = new WeakMap<Wall, Ledge[]>();

export function noteCourse(walls: Wall[], y: number, h: number, o: number, skip: (i: number) => boolean, gaps: (i: number) => Span[] | undefined) {
  walls.forEach((w, i) => {
    if (skip(i)) return;
    const L = w.e.len, list = (courses.get(w) ?? []).filter((c) => Math.abs(c.y0 - (y - h / 2)) > 1e-3);
    for (const [a, b] of outside(0, 1, union(gaps(i) ?? [], 1e-4))) list.push({ s0: a * L, s1: b * L, y0: y - h / 2, y1: y + h / 2 + 0.04, depth: o * 1.25 });
    courses.set(w, list);
  });
}

function ledges(w: Wall): Ledge[] {
  const out = [...(courses.get(w) ?? [])];
  for (const b of w.fit?.bands ?? []) if (b.depth > 0.02) out.push({ s0: b.s0, s1: b.s1, y0: b.y0, y1: b.y1, depth: b.depth * 1.1, band: b });
  return out;
}

const proudOf = (l: Ledge[], r: Rect) => Math.max(0, ...l.filter((k) => meets(k, r)).map((k) => k.depth));

export function offLedges(model: Model, o: Door, b: Seat, off: number): Seat & { off: number } {
  const same = { ...b, off };
  if (o.wall.arc || o.seat) return same;
  const all = ledges(o.wall), r = rect(b);
  const col = all.filter((k) => lap(k.s0, k.s1, r.s0, r.s1) > 0.05), hit = col.filter((k) => meets(k, r, 0.03));
  if (!hit.length) return same;
  const front = (k: Seat) => ({ ...k, off: Math.max(off, proudOf(all, rect(k)) + 0.04) });

  const frieze = hit.find((k) => k.band && k.y1 - k.y0 >= 0.5 && k.s0 <= r.s0 && k.s1 >= r.s1);
  if (frieze) {
    const H = frieze.y1 - frieze.y0, h = Math.min(b.h, H - 0.16);
    return front({ ...b, y: (frieze.y0 + frieze.y1) / 2, h });
  }

  const q = model.masses[o.mass], st = o.wall.style;
  const lo = headOf(o) + (o.kind === 'recess' ? 0.42 : o.kind === 'stoop' || o.kind === 'awning' ? r.y0 - headOf(o) : 0.18);
  const hi = Math.min(q.y1 - st.cornice * 1.5, r.y1 + 1.2);
  const panes = panesNear(model, o, { s0: r.s0, s1: r.s1, y0: lo, y1: hi }).filter((p) => lap(p.s0, p.s1, r.s0, r.s1) > 0.05);
  const taken = union([...col.map((k): Span => [k.y0 - 0.06, k.y1 + 0.06]), ...panes.map((p): Span => [p.y0 - p.lip - 0.08, p.y1 + 0.1])]);
  let best: Seat | undefined, cost = Infinity;
  for (const [a, z] of outside(lo, hi, taken)) {
    const h = Math.min(b.h, z - a);
    if (h < Math.min(b.h, 0.4)) continue;
    const y = Math.max(a + h / 2, Math.min(z - h / 2, b.y)), price = Math.abs(y - b.y) + (b.h - h) * 3;
    if (price < cost) { best = { ...b, y, h }; cost = price; }
  }
  return best ? { ...best, off } : front(b);
}


interface Cover { wall: Wall; s0: number; s1: number; y: number; t: number; d: number; c: number; top: number; awning: boolean }

function coversOf(model: Model, flat = true): Cover[] {
  const out: Cover[] = [];
  const add = (wall: Wall, k: Pick<Shade, 'kind' | 's0' | 's1' | 'y' | 'fascia' | 'depth'> & { c: number }, seat = 0, fall = Math.min(0.9, k.depth * 0.42)) => {
    const awning = k.kind === 'awning';
    out.push({ wall, s0: k.s0, s1: k.s1, y: k.y, t: k.fascia, d: k.depth + seat, c: k.c, top: k.y + k.fascia + (awning ? fall : 0), awning });
  };
  for (const d of model.detail!) for (const w of d.walls) for (const k of w.fit?.shades ?? []) add(w, { ...k, c: k.surf.c });
  for (const o of model.doors!) {
    if (o.shade) { const k = fitShade(model, o); add(o.wall, { ...k, c: k.surf.c }, o.seat); }
    else if (o.kind === 'canopy' && flat) { const k = hoodOf(model, o); add(o.wall, { kind: 'canopy', s0: o.s - k.hw, s1: o.s + k.hw, y: k.cy, fascia: k.th, depth: k.d, c: 0 }, o.seat); }
    else if (o.kind === 'awning') add(o.wall, { kind: 'awning', s0: o.s - o.w / 2 - 0.4, s1: o.s + o.w / 2 + 0.4, y: headOf(o) - 0.1, fascia: 0.3, depth: o.depth, c: o.wall.style.awning }, o.seat, 0.55);
  }
  return out;
}

export function* withValances<T>(model: Model, hoods: T[], mount: string | undefined, found: () => boolean): Generator<T | Cover> {
  yield* hoods;
  if (mount === 'canopy' && !found()) yield* coversOf(model, false).filter((k) => k.awning);
}


const glazed = new WeakMap<Wall, Rect[]>();
function windowsOn(model: Model, mi: number, w: Wall): Rect[] {
  const st = w.style, open = (k?: { mode: number }) => !!k && (k.mode === MODE.curtain || k.mode === MODE.parking || k.mode === MODE.ribbon);
  if (open(st.win) || open(st.ground?.win) || w.fit?.panels.some((p) => open(p.win))) return [];
  let l = glazed.get(w);
  if (!l) glazed.set(w, (l = panesOn(model, mi, w)));
  return l;
}

function obstacles(model: Model, mi: number, w: Wall, others: Rect[]): Rect[] {
  const out: Rect[] = [...windowsOn(model, mi, w), ...others];
  for (const o of model.doors!) if (o.wall === w) out.push({ s0: o.s - o.w / 2 - 0.3, s1: o.s + o.w / 2 + 0.3, y0: o.ground - 1, y1: headOf(o) + 0.3 });
  for (const k of coversOf(model)) if (k.wall === w) {
    out.push({ s0: k.s0, s1: k.s1, y0: k.y, y1: k.top });
    const o = model.doors!.find((d) => d.wall === w && d.kind === 'canopy' && !d.shade && Math.abs(d.s - (k.s0 + k.s1) / 2) < 0.01);
    if (o && !hoodOf(model, o).colonnade && !(!absent(model.b, 'columns') && k.d > 1.8 && o.w > 2.5 && model.seed % 2 === 1)) out.push({ s0: k.s0 + 0.2, s1: k.s1 - 0.2, y0: k.top, y1: k.top + 1.2 });
  }
  const f = w.fit;
  if (f) {
    for (const b of f.balconies) out.push({ s0: b.s0, s1: b.s1, y0: b.y - b.thick, y1: b.y + b.h });
    for (const b of f.bows) out.push(b);
    for (const p of f.portals) out.push({ s0: p.s0, s1: p.s1, y0: -1e4, y1: p.top });
  }
  return out;
}

const kept = new WeakMap<Wall, Map<string, Seat>>();

export function seatSign(model: Model, w: Wall, g: BuildingSign, b: Seat, r: Span, used: { e: Edge; a: number; b: number; y: number; h: number }[]): Seat {
  const pinned = Number.isFinite(g.along) || (Array.isArray(g.at) && Number.isFinite(g.at[0]));
  if (pinned || w.arc || /window|mural|roof|awning/.test(g.style ?? '') || g.mount) return b;
  const key = `${g.text}|${b.s}|${b.y}|${b.w}|${b.h}|${used.length}`;
  let memo = kept.get(w);
  if (!memo) kept.set(w, (memo = new Map()));
  const had = memo.get(key);
  if (had) return had;
  const seat = search(model, w, b, r, used.filter((u) => u.e === w.e).map((u) => ({ s0: u.a, s1: u.b, y0: u.y - u.h / 2, y1: u.y + u.h / 2 })));
  memo.set(key, seat);
  return seat;
}

function search(model: Model, w: Wall, b: Seat, r: Span, others: Rect[]): Seat {
  const mi = model.detail!.findIndex((d) => d.walls.includes(w));
  if (mi < 0) return b;
  const q = model.masses[mi], st = w.style, now = rect(b);
  if (others.some((k) => meets(k, now))) return b;
  const lo = Math.max(q.y0 + 0.4, now.y0 - 1.5), hi = Math.min(q.y1 - st.cornice * 1.5 - 0.1, now.y1 + 1.5);
  const reach = 6, all = obstacles(model, mi, w, others).filter((k) => k.y1 > Math.min(lo, now.y0) - 0.3 && k.y0 < Math.max(hi, now.y1) + 0.3 && k.s1 > now.s0 - reach && k.s0 < now.s1 + reach);
  const cover = all.reduce((t, k) => t + Math.max(0, lap(k.s0, k.s1, now.s0, now.s1)) * Math.max(0, lap(k.y0, k.y1, now.y0, now.y1)), 0);
  if (cover < Math.min(0.1, b.w * b.h * 0.08)) return b;
  const blocks = all.map((k) => grow(k, 0.15, 0.18));
  const free = (k: Seat) => { const R = rect(k); return !blocks.some((x) => meets(R, x)); };
  const a = Math.max(r[0] + 0.3, now.s0 - reach), z = Math.min(r[1] - 0.3, now.s1 + reach);
  let best: Seat | undefined, cost = Infinity;
  const offer = (s: number, y: number, W: number, H: number) => {
    if (s - W / 2 < a - 1e-6 || s + W / 2 > z + 1e-6 || W < b.w * 0.8 - 1e-6 || H < Math.min(b.h, Math.max(0.35, b.h * 0.65)) - 1e-6) return;
    if (Math.abs(y - b.y) > 1e-6 && (y - H / 2 < lo - 1e-6 || y + H / 2 > hi + 1e-6)) return;
    const price = Math.abs(s - b.s) * 0.5 + Math.abs(y - b.y) * 3 + (1 - W / b.w) * 8 + (1 - H / b.h) * 8;
    const k = { s, y, w: W, h: H };
    if (price < cost && free(k)) { best = k; cost = price; }
  };
  const row = union(blocks.filter((k) => lap(k.y0, k.y1, now.y0, now.y1) > 0).map((k): Span => [k.s0, k.s1]));
  for (const [p, e] of outside(a, z, row)) for (const W of [b.w, Math.min(b.w, e - p)]) offer(Math.max(p + W / 2, Math.min(e - W / 2, b.s)), b.y, W, b.h);
  const cols = [b.s, ...outside(a, z, row).map(([p, e]) => (p + e) / 2)];
  for (const s of cols) {
    const stack = union(blocks.filter((k) => lap(k.s0, k.s1, s - b.w / 2, s + b.w / 2) > 0).map((k): Span => [k.y0, k.y1]));
    for (const [p, e] of outside(lo, hi, stack)) for (const H of [b.h, Math.min(b.h, e - p)]) offer(s, Math.max(p + H / 2, Math.min(e - H / 2, b.y)), b.w, H);
  }
  return best ?? b;
}

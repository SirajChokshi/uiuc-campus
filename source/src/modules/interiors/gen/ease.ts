import type { Opening, XZ } from '../../../core/data.ts';
import { clamp, rectOf } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { MIN_HALL } from '../looks/spec.ts';
import type { Cut, Door, PRoom, Plan, Wall } from '../plan.ts';
import { isGrand } from './stairs.ts';

export const MIN_DOOR = 1.5;
const SPINE = Infinity;
const ROUTE = 2, PUBLIC_DOOR = 1.8;
const CASING = 0.25, JAMB = 0.16;

const GRAND = new Set<Kind>(['lecture', 'theater', 'worship', 'gym', 'ballroom', 'dining', 'library', 'gallery', 'stands', 'workshop', 'fitness', 'open_office', 'computer_lab', 'classroom']);
const SHARED = new Set<Kind>(['hall', 'corridor', 'lobby', 'concourse', 'lounge', 'lab', 'meeting', 'studio', 'cafe', 'restaurant', 'bar', 'shop', 'bank', 'salon', 'game_room', 'counter', 'mailroom', 'garage', 'clinic', 'locker']);
const SNUG = new Set<Kind>(['bathroom', 'bedroom', 'dorm', 'apartment', 'storage', 'mechanical', 'kitchen', 'living', 'dining_room']);

const at = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const far = (a: XZ, c: XZ) => Math.hypot(a[0] - c[0], a[1] - c[1]);
const pairKey = (a: number, b: number) => (a < b ? a * 1e5 + b : b * 1e5 + a);
const cutOf = (d: Door): Cut | undefined => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.y0 < 0.1 && Math.abs((c.t0 + c.t1) / 2 - t) < 0.02); };

function reshape(d: Door, c: Cut, t0: number, t1: number, h: number, kind: Opening['kind'] = d.kind) {
  Object.assign(c, { t0, t1, y1: h, kind });
  Object.assign(d, { at: at(d.wall, (t0 + t1) / 2), w: t1 - t0, h, kind });
}

function sides(p: Plan, d: Door): [inside: PRoom, from: PRoom] {
  const A = p.rooms[d.a], B = p.rooms[d.b];
  if (isCirculation(A.kind) !== isCirculation(B.kind)) return isCirculation(A.kind) ? [B, A] : [A, B];
  return A.area <= B.area ? [A, B] : [B, A];
}

export function traffic(p: Plan) {
  const onward = new Map<Door, number>(), route = new Set<Door>();
  const exits = p.doors.filter((d) => d.kind === 'exit').sort((m, n) => n.w - m.w);
  const hall = p.rooms.filter((r) => isCirculation(r.kind) && !r.src.unit).sort((m, n) => n.area - m.area)[0];
  const starts = exits.length ? exits.slice(0, 1).map((d) => d.a) : hall ? [hall.i] : p.rooms.length ? [p.rooms.slice().sort((m, n) => n.area - m.area)[0].i] : [];
  type Step = { i: number; via: Door | null };
  const seen = new Set<number>(), order: Step[] = [], now: Step[] = starts.map((i) => ({ i, via: null })), later: Step[] = [];
  for (let h = 0; now.length || h < later.length;) {
    const e = now.length ? now.pop()! : later[h++];
    if (seen.has(e.i)) continue;
    seen.add(e.i); order.push(e);
    for (const d of p.rooms[e.i].doors) {
      if (d.b < 0) continue;
      const o = d.a === e.i ? d.b : d.a;
      if (!seen.has(o)) (isCirculation(p.rooms[o].kind) ? now : later).push({ i: o, via: d });
    }
  }
  const sum = new Map<number, number>(), leads = new Set<number>(), total = order.reduce((s, e) => s + p.rooms[e.i].area, 0);
  for (let k = order.length - 1; k > 0; k--) {
    const { i, via } = order[k], d = via!, r = p.rooms[i], up = d.a === i ? d.b : d.a, beyond = sum.get(i) ?? 0, s = beyond + r.area;
    onward.set(d, beyond); sum.set(up, (sum.get(up) ?? 0) + s);
    const goesOn = isCirculation(r.kind) ? s >= 60 : beyond >= Math.max(150, total * 0.2);
    if ((leads.has(i) || goesOn) && !r.src.unit && !p.rooms[up].src.unit) { leads.add(up); route.add(d); }
  }
  return { onward, route };
}

const spine = (A: PRoom, B: PRoom) => isCirculation(A.kind) && isCirculation(B.kind) && (A.src.unit ?? '') === (B.src.unit ?? '') && (A.src.tenant ?? '') === (B.src.tenant ?? '')
  && A.src.kind !== 'void' && B.src.kind !== 'void';

export function wantedWidth(p: Plan, d: Door, beyond = 0, main = false) {
  const [r, from] = sides(p, d), k = r.kind;
  if (spine(r, from)) return main || ![r, from].some((q) => q.src.kind === 'waiting_room') ? SPINE : Math.max(d.w, MIN_HALL + 0.5, d.wall.len * 0.6);
  if (main && k !== 'stairs' && k !== 'elevator' && k !== 'restroom' && k !== 'bathroom') return Math.max(d.w, d.kind === 'open' ? Math.max(MIN_HALL, d.wall.len * 0.6) : MIN_HALL);
  let w: number;
  if ((from.src.unit && !isCirculation(from.kind)) || (SNUG.has(k) && (r.area < 60 || r.src.unit))) w = MIN_DOOR;
  else if (k === 'elevator') w = 1.6;
  else if (k === 'stairs') w = PUBLIC_DOOR;
  else if (beyond > 80) w = ROUTE;
  else if (GRAND.has(k)) w = r.area > 80 ? ROUTE : PUBLIC_DOOR;
  else if (SHARED.has(k)) w = r.area > 80 ? ROUTE : r.area >= 25 ? PUBLIC_DOOR : 1.7;
  else if (k === 'restroom') w = r.area >= 12 ? 1.7 : MIN_DOOR;
  else w = r.area >= 40 ? PUBLIC_DOOR : MIN_DOOR;
  return Math.max(d.w, d.kind === 'open' ? Math.max(w, 2.4) : w);
}

export function headFor(kind: Opening['kind'], w: number, top: number) {
  if (kind === 'open') { const h = w > 4 ? top : Math.max(2.9, top * 0.8); return top - h < 0.35 ? top : h; }
  return Math.min(top, Math.max(2.3, Math.min(clamp(top * 0.68, w >= MIN_HALL ? 2.6 : 2.5, 3), top - 0.4)));
}

function facing(w: Wall, all: Wall[]) {
  const off = (q: XZ) => Math.abs(-(q[0] - w.a[0]) * w.dz + (q[1] - w.a[1]) * w.dx);
  const span = (o: Wall): [number, number] => { const s = along(w, o.a), e = along(w, o.b); return [Math.max(0, Math.min(s, e)), Math.min(w.len, Math.max(s, e))]; };
  const twins = all.filter((o) => {
    if (o === w || !o.gap || Math.abs(o.dx * w.dx + o.dz * w.dz) < 0.95 || off(at(o, o.len / 2)) > Math.max(w.gap ?? 0, o.gap) + 0.25) return false;
    const [s, e] = span(o);
    return e - s > 0.05;
  });
  let lo = Infinity, hi = -Infinity;
  for (const o of twins) { const [s, e] = span(o); lo = Math.min(lo, s); hi = Math.max(hi, e); }
  return { twins, lo, hi };
}
function mirror(w: Wall, twins: Wall[], t0: number, t1: number, h: number, kind: Opening['kind']) {
  for (const o of twins) {
    const s = along(o, at(w, t0)), e = along(o, at(w, t1)), a = Math.max(0, Math.min(s, e)), b = Math.min(o.len, Math.max(s, e));
    if (b - a < 0.1) continue;
    const hit = o.cuts.find((c) => c.t0 < b && c.t1 > a);
    if (hit) Object.assign(hit, { t0: Math.min(hit.t0, a), t1: Math.max(hit.t1, b), y1: Math.max(hit.y1, h), kind });
    else o.cuts.push({ t0: a, t1: b, y0: 0, y1: h, kind });
  }
}

function backed(p: Plan, w: Wall, t: number, depth: number) {
  const g = w.gap ?? 0, room = (o: number) => { const k = p.grid.idx(...at(w, t, o)); return k < 0 ? -1 : p.cellRoom[k]; };
  const own = (sg: number, i: number) => (g ? room(sg * (g + 0.3)) === i || room(sg * 0.3) === i : room(sg * Math.min(0.3, depth)) === i) && (room(sg * depth) === i || (!!g && room(sg * (depth + g)) === i));
  return own(1, w.left) && own(-1, w.right);
}

function fitSpan(p: Plan, d: Door, c: Cut, want: number, twins: { lo: number; hi: number } | null, least = 1.45): [number, number] {
  const w = d.wall, mid = (c.t0 + c.t1) / 2, half = (c.t1 - c.t0) / 2;
  let lo = 0, hi = w.len, padL = JAMB, padR = JAMB;
  for (const o of w.cuts) {
    if (o === c) continue;
    const m = (o.t0 + o.t1) / 2;
    if (m < mid && o.t1 >= lo) { lo = (o.t1 + c.t0) / 2; padL = 0.1; }
    if (m >= mid && o.t0 <= hi) { hi = (o.t0 + c.t1) / 2; padR = 0.1; }
  }
  if (twins && twins.hi > twins.lo) { lo = Math.max(lo, twins.lo); hi = Math.min(hi, twins.hi); }
  else if (d.gap) return [c.t0, c.t1];
  lo = Math.min(lo, c.t0); hi = Math.max(hi, c.t1);
  const reachL = Math.max(lo, mid - want), reachR = Math.min(hi, mid + want), probe = 0.6;
  for (let t = c.t0 - 0.1; t > reachL + 0.05; t -= 0.15) if (!backed(p, w, Math.max(t, reachL + 0.12), probe)) { lo = Math.min(c.t0, t + 0.1); padL = 0.08; break; }
  for (let t = c.t1 + 0.1; t < reachR - 0.05; t += 0.15) if (!backed(p, w, Math.min(t, reachR - 0.12), probe)) { hi = Math.max(c.t1, t - 0.1); padR = 0.08; break; }

  if (hi - lo - padL - padR < least && hi - lo >= least) { padL = Math.min(padL, (hi - lo - least) / 2); padR = padL; }
  let a = lo + padL, b = hi - padR;
  if (d.kind !== 'open' && padL === JAMB && padR === JAMB && hi - lo - 2 * CASING >= want) { a = lo + CASING; b = hi - CASING; }
  if (((b - a < 1.4 && w.len < 2) || (least === MIN_HALL && b - a < least && w.len < 3)) && lo === 0 && hi === w.len && backed(p, w, 0.2, 0.5) && backed(p, w, w.len - 0.2, 0.5)) {
    return w.len >= 2 * half ? [0, w.len] : [c.t0, c.t1];
  }
  const width = Math.min(want, b - a);
  if (width <= 2 * half + 0.02) return [c.t0, c.t1];
  let t0 = clamp(mid - width / 2, Math.max(Math.min(a, c.t0), c.t1 - width), Math.min(Math.max(b, c.t1) - width, c.t0));
  let t1 = t0 + width;
  if (d.kind === 'open' && !twins) { if (lo === 0 && t0 < 0.4) t0 = 0; if (hi === w.len && w.len - t1 < 0.4) t1 = w.len; }
  return [t0, t1];
}

function roomier(p: Plan, d: Door, list: Wall[], want: number, least: number): { w: Wall; t: number; width: number } | null {
  if (d.gap || d.wall.len >= least + 0.1) return null;
  const whole = want === SPINE;
  want = Math.min(want, least + 1);
  if (list.some((w) => w !== d.wall && w.cuts.some((c) => c.y0 < 0.1 && c.t1 - c.t0 >= least && far(at(w, (c.t0 + c.t1) / 2), d.at) < 5))) return null;
  let best: { w: Wall; t: number; width: number } | null = null, bs = least > 2 ? 5 : 3.5;
  for (const w of list) {
    if (whole) want = clamp(w.len - 2 * JAMB - 0.01, least, 4);
    if (w === d.wall || w.gap || w.len < want + 2 * JAMB) continue;
    const t = clamp(along(w, d.at), want / 2 + JAMB, w.len - want / 2 - JAMB), s = far(at(w, t), d.at) - (whole ? Math.min(w.len, 12) / 6 : 0);
    if (s >= bs || w.cuts.some((c) => c.t0 < t + want / 2 + 0.3 && c.t1 > t - want / 2 - 0.3)) continue;
    if (![-0.45, -0.2, 0, 0.2, 0.45].every((k) => backed(p, w, t + k * want, 1.2))) continue;
    best = { w, t, width: want }; bs = s;
  }
  return best;
}

export function easeDoors(p: Plan) {
  const walls = new Map<number, Wall[]>();
  seenCuts.set(p, new Set(p.walls.flatMap((w) => w.cuts)));
  for (const w of p.walls) if (w.left >= 0 && w.right >= 0 && p.rooms[w.left].kind !== 'reserved' && p.rooms[w.right].kind !== 'reserved') {
    const k = pairKey(w.left, w.right), l = walls.get(k);
    if (l) l.push(w); else walls.set(k, [w]);
  }
  const { onward, route } = traffic(p);
  for (const d of p.doors) {
    if (d.b < 0 || d.kind === 'exit' || d.kind === 'window') continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (A.faces?.door === d || B.faces?.door === d || ((A.src.kind === 'stage' || B.src.kind === 'stage') && d.w > 2.5)) continue;
    const c = cutOf(d);
    if (!c) continue;
    const top = Math.min(A.h, B.h), list = walls.get(pairKey(d.a, d.b)) ?? [];
    let want = wantedWidth(p, d, onward.get(d), route.has(d));
    if (spine(A, B)) {
      const shut = [A, B].some((r) => r.src.space?.place?.enclosed === 'walls' || r.src.space?.place?.enclosed === 'glass');
      openSpine(p, d, c, list, shut ? Math.max(d.w, MIN_HALL) : want, top, shut);
      continue;
    }
    const well = A.kind === 'stairs' ? A : B.kind === 'stairs' ? B : null;
    if (well) {
      if (isGrand(well) && d.kind === 'open') continue;
      const n = d.a === well.i ? d.n : [-d.n[0], -d.n[1]];
      let deep = 0;
      while (deep < 3 && p.roomAt(d.at[0] + n[0] * (deep + 0.3), d.at[1] + n[1] * (deep + 0.3)) === well.i) deep += 0.25;
      want = Math.min(want, deep < 3 ? 1.6 : PUBLIC_DOOR);
    }
    want = Math.max(want, d.w);
    grow(p, d, c, list, want, well ? 0 : route.has(d) && want >= MIN_HALL ? MIN_HALL : 1.4);
    reshape(d, c, c.t0, c.t1, Math.max(d.h, headFor(d.kind, d.w, top)));
    if (d.gap) mirror(d.wall, facing(d.wall, list).twins, c.t0, c.t1, c.y1, c.kind);
  }
}

function grow(p: Plan, d: Door, c: Cut, list: Wall[], want: number, least: number) {
  if (want <= d.w + 0.02) return;
  const alt = least ? roomier(p, d, list, want, least) : null;
  if (alt) {
    const { w, t, width } = alt, sg = w.left === d.a ? 1 : -1;
    d.wall.cuts = d.wall.cuts.filter((q) => q !== c);
    w.cuts.push(c); d.wall = w; d.n = [-w.dz * sg, w.dx * sg];
    reshape(d, c, t - width / 2, t + width / 2, d.h);
  } else if (want !== SPINE) {
    const [t0, t1] = fitSpan(p, d, c, want, d.gap ? facing(d.wall, list) : null, Math.max(1.45, least));
    reshape(d, c, t0, t1, d.h);
  }
}

function openSpine(p: Plan, d: Door, c: Cut, list: Wall[], want: number, top: number, enclosed: boolean) {
  if (!enclosed) grow(p, d, c, list, want, MIN_HALL);
  const w = d.wall, twins = d.gap ? facing(w, list) : null;
  if (want === SPINE) {
    const mid = (c.t0 + c.t1) / 2;
    let lo = twins && twins.hi > twins.lo ? Math.min(twins.lo, c.t0) : d.gap ? c.t0 : 0, hi = twins && twins.hi > twins.lo ? Math.max(twins.hi, c.t1) : d.gap ? c.t1 : w.len;
    for (const o of w.cuts) if (o !== c) { if ((o.t0 + o.t1) / 2 < mid) lo = Math.min(c.t0, Math.max(lo, (o.t1 + c.t0) / 2)); else hi = Math.max(c.t1, Math.min(hi, (o.t0 + c.t1) / 2)); }
    reshape(d, c, lo, hi, Math.max(d.h, top), 'open');
  } else {
    const [t0, t1] = fitSpan(p, d, c, want, twins, MIN_HALL), kind = enclosed ? d.kind : 'open';
    reshape(d, c, t0, t1, Math.max(d.h, headFor(kind, t1 - t0, top)), kind);
  }
  if (twins) mirror(w, twins.twins, c.t0, c.t1, c.y1, c.kind);
}

const seenCuts = new WeakMap<Plan, Set<Cut>>();
export function easeForced(p: Plan) {
  let grew = false;
  const old = seenCuts.get(p) ?? new Set<Cut>();
  seenCuts.delete(p);
  const widen = (w: Wall, c: Cut, d: Door) => {
    const top = Math.min(p.rooms[d.a].h, p.rooms[d.b].h), was = [c.t0, c.t1];
    if (old.has(c) || w.cuts.some((o) => o !== c && o.t0 < c.t1 && o.t1 > c.t0)) return;
    const [t0, t1] = fitSpan(p, d, c, Math.min(wantedWidth(p, d), 4), null);
    reshape(d, c, t0, t1, Math.max(d.h, headFor(d.kind, t1 - t0, top)));
    if (t0 > was[0] - 0.01 && t1 < was[1] + 0.01) return;
    const g = p.grid, ends = [-1, 1].flatMap((k) => [at(w, t0, k), at(w, t1, k)]);
    g.forRect(rectOf(ends), (k) => {
      if (p.block[k] !== 1 || (p.cellRoom[k] !== d.a && p.cellRoom[k] !== d.b)) return;
      const q = p.pt(k), t = along(w, q), o = -(q[0] - w.a[0]) * w.dz + (q[1] - w.a[1]) * w.dx;
      if (t < t0 + 0.45 || t > t1 - 0.45 || Math.abs(o) > 0.45) return;
      p.block[k] = 0; grew = true;
    });
    for (let t = t0 + 0.3; t < t1 - 0.25; t += g.cell / 2) for (const o of [-0.3, 0, 0.3]) { const k = g.idx(...at(w, t, o)); if (k >= 0 && !p.block[k]) p.lanes.add(k); }
  };
  const held = new Set<Cut>();
  for (const d of p.doors) if (d.b >= 0 && !d.gap && d.kind === 'door') { const c = cutOf(d); if (c) { held.add(c); widen(d.wall, c, d); } }
  for (const w of p.walls) {
    if (w.left < 0 || w.right < 0 || w.gap) continue;
    for (const c of w.cuts) if (c.kind === 'open' && !held.has(c)) widen(w, c, { at: at(w, (c.t0 + c.t1) / 2), n: [-w.dz, w.dx], w: c.t1 - c.t0, h: c.y1, kind: 'open', a: w.left, b: w.right, wall: w, gap: 0 });
    if (w.cuts.length > 1) for (const c of w.cuts.slice()) {
      const o = w.cuts.find((q) => q !== c && held.has(q) && q.t0 < c.t1 && q.t1 > c.t0);
      if (!o || held.has(c)) continue;
      const d = p.rooms[w.left].doors.find((q) => q.wall === w && cutOf(q) === o);
      if (!d) continue;
      reshape(d, o, Math.min(o.t0, c.t0), Math.max(o.t1, c.t1), o.y1);
      w.cuts = w.cuts.filter((q) => q !== c);
    }
  }
  if (grew) p.reach = p.flood(p.starts());
}

import type { XZ } from '../../core/data.ts';
import { openSpot } from './casting.ts';
import { beside, dist, type Seam } from './grid.ts';
import { narrow, type Hall, type Place, type Station } from './rooms.ts';
import { closed } from './nindoor/opening.ts';

export const HALLWAY = new Set(['corridor', 'concourse', 'lobby']);
const VISIT = new Set(['library', 'lounge', 'cafe', 'dining', 'shop', 'computer_lab', 'gallery', 'game_room', 'bank', 'mailroom', 'ballroom', 'restaurant', 'bar', 'laundry', 'open_office', 'kitchen']);

export interface Walker { at: XZ; yaw: number; place: Place; wander: boolean;   was?: XZ }
export const passing = (p: Place | undefined) => p?.info.kind === 'corridor' || p?.info.kind === 'concourse';

export interface Trip { to: XZ; place: Place; station?: Station;   leave?: boolean }
export interface Others {
  me: XZ;
  busy: XZ[];
  taken: Set<Seam>;
  heads: (room: Place) => number;
  seen?: (q: XZ) => boolean;
  shun?: Set<number>;
  clear?: (q: XZ) => boolean;
}

export function visitable(p: Place | undefined) {
  return !!p?.use && !closed(p) && !p.use.crew && !p.use.back && !p.use.vague && !p.use.classes && p.use.max > 0 && (HALLWAY.has(p.info.kind) || VISIT.has(p.use.as ?? p.info.kind));
}

const INTO = /^(office|open_office|meeting|classroom|lecture|lab|computer_lab|library|lounge|clinic|studio|music|restroom|locker|dorm|apartment|bedroom|living|kitchen|laundry|mailroom|fitness|gym|cafe|dining|shop|workshop)$/;

export function onward(H: Hall, w: Walker, o: Others, rnd: () => number, reach = 30): Trip | null {
  const W = H.W, [fx, fz] = beside([0, 0], w.yaw, 1);
  const clear = (q: XZ) => dist(q, o.me) > 2.5 && (o.clear?.(q) ?? true) && o.busy.every((b) => Math.abs(b[0] - q[0]) > 1.4 || dist(b, q) > 1.4);
  const hidden = (q: XZ) => !!o.seen && dist(q, o.me) > 5 && !o.seen(q);
  const doors: { q: Seam; there: Place; score: number }[] = [], walked = new Map<number, number>([[w.place.i, 0]]);
  const todo: { p: Place; at: XZ; d: number }[] = [{ p: w.place, at: w.at, d: 0 }];
  for (let n = 0; n < todo.length && n < 8; n++) {
    const { p, at, d } = todo[n];
    for (const q of p.ways) {
      const there = H.places[q.a === p.i ? q.b : q.a], far = d + dist(at, q.at);
      if (!there || far > reach || o.taken.has(q) || (narrow(q) && dist(q.at, o.me) < 3)) continue;
      if (passing(there)) { if (!walked.has(there.i) && !o.shun?.has(there.i)) { walked.set(there.i, far); todo.push({ p: there, at: q.at, d: far }); } continue; }
      if (o.shun?.has(there.i) || far < 4) continue;
      const l = dist(w.at, q.at) || 1, on = ((q.at[0] - w.at[0]) * fx + (q.at[1] - w.at[1]) * fz) / l;
      doors.push({ q, there, score: on * 1.5 + rnd() * 1.5 - Math.abs(far - 12) * 0.06 - (w.was && dist(q.at, w.was) < 6 ? 3 : 0) });
    }
  }
  doors.sort((m, n) => n.score - m.score);
  let away: Trip | null = null, looked = 0;
  for (const { q, there } of doors) {
    const k = q.a === there.i ? -1 : 1, inside = (m: number): XZ => [q.at[0] + q.dir[0] * k * m, q.at[1] + q.dir[1] * k * m];
    if (visitable(there) && looked < 5) {
      looked++;
      const deep = inside(4), list = H.stations(there), start = Math.floor(rnd() * list.length);
      for (let i = 0; i < Math.min(list.length, 16); i++) {
        const s = list[(start + i) % list.length];
        if (!s.taken && dist(s.at, deep) < 8 && dist(s.at, q.at) > 2.5 && W.roomAt(s.at) === there.i && clear(s.at) && !H.inDoorway(s.at, there, 0.3)) return { to: s.at, place: there, station: s };
      }
    }
    if (!away && INTO.test(there.info.kind) && H.survey.reached(there.i)) {
      const c = W.near(inside(2.6), 1.2, (n) => W.g.room[n] === there.i && !W.taken(n) && H.space.stand(W.at(n), 0.2));
      const to = c >= 0 ? W.at(c) : null;
      if (to && dist(to, q.at) > 1.6 && clear(to) && hidden(to)) away = { to, place: there, leave: true };
    }
    if (away && looked >= 3) break;
  }
  if (away) return away;
  let best: Trip | null = null, most = 8;
  for (const { p, at } of todo) for (let i = 0; i < 6; i++) {
    const c = W.near(beside(at, rnd() * 6.28, 8 + rnd() * 14), 2, (n) => W.g.room[n] === p.i && !W.taken(n) && H.space.stand(W.at(n), 0.2));
    if (c < 0) continue;
    const to = W.at(c), d = dist(to, w.at);
    if (d > most && d < reach + 10 && clear(to) && hidden(to)) { best = { to, place: p, leave: true }; most = d; }
  }
  return best;
}

export function choose(H: Hall, w: Walker, o: Others, rnd: () => number, span = 12, reach = 24): Trip | null {
  const fresh = (q: XZ) => (!w.was || dist(q, w.was) > 3) && (o.clear?.(q) ?? true);
  const sameRoom = (p: Place, from: XZ, far: number, near = 3, fits: (q: XZ) => boolean = () => true): Trip | null => {
    const list = H.stations(p), ok = (q: XZ) => dist(q, from) > near && dist(q, from) < far && dist(q, o.me) > 2 && fresh(q) && fits(q) && o.busy.every((b) => Math.abs(b[0] - q[0]) > 1.4 || dist(b, q) > 1.4);
    const start = Math.floor(rnd() * list.length);
    for (let i = 0; i < Math.min(list.length, 16); i++) {
      const s = list[(start + i) % list.length];
      if (!s.taken && H.W.roomAt(s.at) === p.i && ok(s.at)) return { to: s.at, place: p, station: s };
    }
    if (p.use?.floor) for (let i = 0; i < 4; i++) {
      const q = openSpot(H, p, rnd, 0.4, [o.me, ...o.busy], 1.6, from, Math.min(far, 14));
      if (q && ok(q)) return { to: q, place: p };
    }
    return null;
  };
  const here = w.place;
  if (w.wander && passing(here)) return onward(H, w, o, rnd, Math.max(reach, 28));

  if (w.wander && rnd() < 0.7) {
    const [fx, fz] = beside([0, 0], w.yaw, 1);
    const doors = here.ways.filter((q) => {
      const there = H.places[q.a === here.i ? q.b : q.a], d = dist(w.at, q.at);
      return d < span + 4 && !o.shun?.has(there.i) && visitable(there) && !passing(there) && !o.taken.has(q) && dist(q.at, o.me) < reach && (!narrow(q) || dist(q.at, o.me) > 3);
    }).map((q) => {
      const there = H.places[q.a === here.i ? q.b : q.a], d = dist(w.at, q.at) || 1;
      const on = ((q.at[0] - w.at[0]) * fx + (q.at[1] - w.at[1]) * fz) / d;
      return { q, there, score: rnd() * 2 + on - o.heads(there) * 0.4 - (w.was && dist(q.at, w.was) < dist(q.at, w.at) ? 1.5 : 0) };
    }).sort((m, n) => n.score - m.score);
    for (const { q, there } of doors.slice(0, 3)) {
      const k = q.a === here.i ? 1 : -1, deep: XZ = [q.at[0] + q.dir[0] * k * 5, q.at[1] + q.dir[1] * k * 5];
      const t = sameRoom(there, deep, 8, 0, (to) => dist(to, q.at) > 3 && !H.inDoorway(to, there, 0.5));
      if (t) return t;
    }
  }
  return sameRoom(here, w.at, span);
}

export function crossings(H: Hall, path: XZ[]) {
  const out: { seam: Seam; at: number }[] = [];
  let run = 0, last = H.W.roomAt(path[0]);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = dist(a, b), n = Math.max(1, Math.ceil(d / 0.4));
    for (let k = 1; k <= n; k++) {
      const q: XZ = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], r = H.W.roomAt(q);
      if (r < 0 || r === last) continue;
      const seam = H.places[r]?.ways.filter((m) => m.a === last || m.b === last).sort((m, o) => dist(m.at, q) - dist(o.at, q))[0];
      if (seam && narrow(seam)) out.push({ seam, at: run + (d * k) / n });
      last = r;
    }
    run += d;
  }
  return out;
}

export const lengthOf = (path: XZ[], from = 0) => { let d = 0; for (let i = from + 1; i < path.length; i++) d += dist(path[i - 1], path[i]); return d; };

export class Doorways<T> {
  private by = new Map<Seam, T>();
  busy(s: Seam, who: T) { const o = this.by.get(s); return o !== undefined && o !== who; }
  claim(s: Seam, who: T) { if (this.busy(s, who)) return false; this.by.set(s, who); return true; }
  free(who: T, s?: Seam) { for (const [k, v] of this.by) if (v === who && (!s || k === s)) this.by.delete(k); }
  get held() { return new Set(this.by.keys()); }
  clear() { this.by.clear(); }
}

export function keepRight(H: Hall, path: XZ[], off = 0.35): XZ[] {
  const out = [path[0]], W = H.W;
  for (let i = 1; i < path.length - 1; i++) {
    const a = out[out.length - 1], b = path[i], c = path[i + 1];
    const d1 = dist(a, b) || 1, d2 = dist(b, c) || 1;
    const rx = -(b[1] - a[1]) / d1 - (c[1] - b[1]) / d2, rz = (b[0] - a[0]) / d1 + (c[0] - b[0]) / d2, l = Math.hypot(rx, rz) || 1;
    const q: XZ = [b[0] + (rx / l) * off, b[1] + (rz / l) * off];
    out.push(W.room(W.idx(q[0], q[1])) >= 0.2 && W.clear(a, q, W.g.cell) && W.clear(q, c, W.g.cell) ? q : b);
  }
  if (path.length > 1) out.push(path[path.length - 1]);
  return out;
}

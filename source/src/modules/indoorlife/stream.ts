import type { XZ } from '../../core/data.ts';
import { cast, dress, headcount, type Part } from './casting.ts';
import { dist, type Seam } from './grid.ts';
import { keepChair } from './nprompt/keptchair.ts';
import { busyness, narrow, type Hall, type Place, type Seat } from './rooms.ts';
import { afterHours, castHour, closed } from './nindoor/opening.ts';
import { castRoom, clearStand, isClubRoom } from './people-hours9/gender-cast.ts';

export interface Member {
  tpl: Part;
  place: Place;
  extra: boolean;
}

export interface Share { perRoom: number;   audience: number;   near: number }

const VAST = 700;

export function audienceFor(H: Hall, p: Place, hour: number, luck: number, most: number) {
  const u = p.use, area = p.info.area;
  if (!u || !most || u.vague || area <= 250 || u.seated < 0.4) return 0;
  const seats = H.seats(p).length;
  if (seats < 40) return 0;
  const b = busyness(u.hours, hour), grand = area > 400 && seats >= 100;
  const busy = Math.max(0, Math.min(1, (b - 0.3) / 0.4));
  const want = grand ? Math.min(seats * 0.2, 70) + Math.min(8, seats * 0.02) : seats * (area > 400 ? 0.26 : 0.22) * (0.9 + 0.2 * luck);
  return Math.round(Math.min(most, want) * busy);
}

export const chosen = new WeakMap<Hall, (p: Place) => Member[]>();

export function roster(H: Hall, p: Place, hour: number, luck: number, rnd: () => number, share: Share, avoid: XZ[]): Member[] {
  const own = chosen.get(H);
  if (own) return own(p);
  const all = castAll(H, p, hour, luck, rnd, share, avoid);
  if (p.use && isClubRoom(H, p) && hour >= 8 && hour < 22 && !closed(p, hour)) {
    for (const s of H.seats(p)) {
      if (all.length >= 2) break;
      if (s.taken || all.some((m) => m.tpl.seat === s) || avoid.some((a) => dist(a, s.at) < 1.6)) continue;
      all.push({ place: p, extra: false, tpl: { role: 'seat', at: s.at, yaw: s.yaw, lift: s.lift, look: dress(H, p.use!, rnd, false, true), anim: 'sit', acts: ['sit'], pace: 1, seat: s } });
    }
    for (let i = 0; i < 16 && all.length < 2; i++) {
      const c = p.info.spot.at, at = H.space.near([c[0] + Math.cos(i) * 1.4, c[1] + Math.sin(i) * 1.4], p.i, 1.2);
      if (!at || all.some((m) => dist(m.tpl.at, at) < 0.9) || avoid.some((a) => dist(a, at) < 1.6)) continue;
      all.push({ place: p, extra: false, tpl: { role: 'idle', at, yaw: p.info.spot.yaw, lift: 0, look: dress(H, p.use, rnd, false, false), anim: 'talk', acts: ['talk', 'idle'], pace: 1 } });
    }
    for (const m of all) m.tpl.look = { seed: m.tpl.look.seed, outfit: 'student', backpack: false, gender: m.tpl.look.gender, role: 'student' };
  }
  const parts = all.map((m) => m.tpl);
  castRoom(H, p, parts);
  clearStand(H, p, parts);
  return all;
}

function castAll(H: Hall, p: Place, hour: number, luck: number, rnd: () => number, share: Share, avoid: XZ[]): Member[] {
  if (closed(p, hour)) return afterHours(H, p, hour, rnd, avoid);
  hour = castHour(p, hour);
  const u = p.use!, seats = keepChair(H.seats(p), p.items), free = seats.filter((s) => !s.taken);
  const guests = headcount(H, p, hour, luck), cap = share.perRoom, crowd = audienceFor(H, p, hour, luck, share.audience);
  const vast = p.info.area > VAST;
  const size = vast ? Math.min(cap * 3, Math.ceil(cap * Math.max(1, p.info.area / 1200))) : cap;
  const parts = cast(H, p, hour, luck, rnd, { cap: size, avoid, more: u.vague ? 1 : vast ? size / Math.max(1, Math.min(cap, guests)) : seats.length >= 40 && p.info.area > 250 ? 1.2 : 1 });
  for (const q of parts) { if (q.seat) q.seat.taken = false; if (q.station) q.station.taken = false; }
  const rank = (q: Part) => (q.role === 'desk' || q.role === 'teach' ? 0 : q.role === 'roam' || q.role === 'work' ? 1 : 2);
  const lead = parts.filter((q) => rank(q) < 2).sort((a, b) => rank(a) - rank(b)), sit = parts.filter((q) => q.role === 'seat'), up = parts.filter((q) => rank(q) === 2 && q.role !== 'seat');
  const order: Part[] = lead.slice(0, 3), rest = [...lead.slice(3), ...up], every = Math.max(1, Math.round(sit.length / Math.max(1, rest.length)));
  for (let i = 0, j = 0; i < sit.length || j < rest.length;) {
    for (let k = 0; k < every && i < sit.length; k++) order.push(sit[i++]);
    if (j < rest.length) { const g = rest[j].group; order.push(rest[j++]); while (g && rest[j]?.group === g) order.push(rest[j++]); }
  }
  let kept = 0;
  const out: Member[] = order.slice(0, size).map((tpl) => ({ tpl, place: p, extra: share.audience > 0 && !!tpl.seat && ++kept > share.near }));
  const used = new Set(out.map((m) => m.tpl.seat));
  const more = crowd - out.filter((m) => m.tpl.seat).length;
  const open = free.filter((s) => !used.has(s) && !s.cramped && !avoid.some((a) => dist(a, s.at) < 1.6));
  for (const s of spread(open, more, rnd)) {
    out.push({ place: p, extra: true, tpl: { role: 'seat', at: s.at, yaw: s.yaw, lift: s.lift, look: dress(H, u, rnd, false, true), anim: 'sit', acts: ['sit'], pace: 1, seat: s } });
  }
  return out;
}

function spread(seats: Seat[], n: number, rnd: () => number): Seat[] {
  if (n <= 0 || !seats.length) return [];
  n = Math.min(n, seats.length - Math.ceil(seats.length * 0.1));
  const left = seats.slice(), out: Seat[] = [];
  while (out.length < n && left.length) {
    let i = Math.floor(rnd() * left.length);
    for (let k = 1 + Math.floor(rnd() * 3); k > 0 && out.length < n && i >= 0; k--) {
      const s = left.splice(i, 1)[0];
      out.push(s);
      i = -1;
      let bd = 1.6;
      for (let j = 0; j < left.length; j++) {
        const q = left[j];
        if (Math.abs(q.at[0] - s.at[0]) > bd || Math.abs(q.at[1] - s.at[1]) > bd) continue;
        const d = dist(q.at, s.at);
        if (d > 0.5 && d < bd) { bd = d; i = j; }
      }
    }
  }
  return out;
}

export interface Toward {
  p: Place;
  walk: number;
  cost: number;
  open: boolean;
  by?: Seam;
  from?: number;
}

const SIDE = new Set(['office', 'meeting', 'lab', 'clinic', 'kitchen_pro', 'workshop']);

export function onFoot(H: Hall, from: XZ, limit: number, heading: XZ = [0, 0], lean = 0): Map<number, Toward> {
  const W = H.W, out = new Map<number, Toward>();
  let r = W.roomAt(from);
  if (r < 0 || !H.places[r]?.ways.length) { const k = W.near(from, 4, (c) => !!H.places[W.g.room[c]]?.ways.length); if (k >= 0) r = W.g.room[k]; }
  const home = H.places[r];
  if (!home) {
    for (const p of H.places) { const d = W.far(p.i, from) + 8; if (d <= limit) out.set(p.i, { p, walk: d, cost: d, open: false }); }
    return out;
  }
  out.set(r, { p: home, walk: 0, cost: 0, open: true });
  const seen = new Map<Seam, number>(), open: { t: Toward; q: Seam }[] = [];
  let dir = heading;
  const push = (t: Toward, at: XZ, q: Seam, way: XZ, k: number) => {
    const d = dist(at, q.at), into = q.a === t.p.i ? q.b : q.a;
    if (into === r) return;
    const on = d > 0.5 ? ((q.at[0] - at[0]) * way[0] + (q.at[1] - at[1]) * way[1]) / d : 0;
    const through = t.open && !narrow(q) && W.sight(from, q.at);
    const shut = narrow(q);
    const cost = t.cost + d * (1 - k * on) * (through ? 0.6 : 1) * (shut || !t.by ? 1 : 0.5) + (shut ? (SIDE.has(H.places[into].info.kind) ? 9 : 4) : 0), walk = t.walk + d;
    if (walk > limit || cost >= (seen.get(q) ?? Infinity)) return;
    seen.set(q, cost);
    open.push({ q, t: { p: H.places[into], walk, cost, open: through, by: q, from: t.p.i } });
  };
  for (const q of home.ways) push(out.get(r)!, from, q, dir, lean);
  while (open.length) {
    let m = 0;
    for (let i = 1; i < open.length; i++) if (open[i].t.cost < open[m].t.cost) m = i;
    const { q, t } = open.splice(m, 1)[0];
    if (t.cost > seen.get(q)!) continue;
    if (!out.has(t.p.i)) out.set(t.p.i, t);
    const s = q.a === t.from ? 1 : -1, ix = q.dir[0] * s * 0.6 + heading[0], iz = q.dir[1] * s * 0.6 + heading[1], l = Math.hypot(ix, iz) || 1;
    dir = lean ? [ix / l, iz / l] : [0, 0];
    for (const o of t.p.ways) if (o !== q) push(t, q.at, o, dir, lean * 0.8);
  }
  return out;
}

export function order(H: Hall, me: XZ, heading: XZ, speed: number, limit: number, kept: (i: number) => boolean) {
  if (chosen.has(H)) return H.places.filter((p) => p.use).map((p) => { const d = H.W.far(p.i, me); return { p, walk: d, cost: d, open: true, score: d }; }).filter((t) => t.walk <= limit).sort((a, b) => a.score - b.score);
  const lean = speed > 0.6 ? 0.7 : 0.25;
  return [...onFoot(H, me, limit, heading, lean).values()].filter((t) => t.p.use)
    .map((t) => ({ ...t, score: t.by || t.walk ? t.cost - (kept(t.p.i) ? 6 : 0) : -100 })).sort((a, b) => a.score - b.score);
}

export function allot(needs: { i: number; need: number }[], total: number) {
  const out = new Map<number, number>();
  for (const [k, { i, need }] of needs.entries()) {
    if (need <= 0) continue;
    if (total <= 0) break;
    const n = Math.min(need, total);
    if (k > 0 && n < need && n < Math.min(3, need)) continue;
    out.set(i, n); total -= n;
  }
  return out;
}

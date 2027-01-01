import type { XZ } from '../../core/data.ts';
import type { Anim, Appearance } from '../characters/api.ts';
import type { Gesture } from '../pedestrians/api.ts';
import { settleLife } from '../interiors/v2/rule-life.ts';
import { beside, dist, yawTo } from './grid.ts';
import { busyness, isCounter, type Hall, type Outfit, type Place, type Seat, type Station, type Use } from './rooms.ts';
import { uniform } from './wardrobe.ts';
import { decideGender } from '../characters/api.ts';
import { plainRole } from './people-hours9/gender-cast.ts';
import { wardrobeFor } from './people-hours9/gender-look.ts';

export type Role =
  | 'seat'
  | 'desk'
  | 'teach'
  | 'work'
  | 'roam'
  | 'chat'
  | 'idle';

export interface Part {
  role: Role;
  at: XZ; yaw: number; lift: number;
  look: Appearance;
  anim: Anim;
  acts: Anim[];
  pace: number;
  seat?: Seat;
  station?: Station;
  group?: { id: number; at: XZ; lively: boolean };
  busy?: boolean;
  gestures?: readonly Gesture[]; company?: XZ;
  wander?: boolean;
  fixed?: boolean;
}

export const TEACH: Anim[] = ['talk', 'talk', 'point', 'talk', 'shrug', 'hands_on_hips'];
const SERVE: Anim[] = ['interact', 'idle', 'idle', 'interact', 'handoff'];
const WORK: Anim[] = ['interact', 'interact', 'pick_up', 'interact', 'idle'];
const SOCIAL = new Set(['bar', 'ballroom', 'game_room', 'cafe', 'dining', 'restaurant', 'lounge', 'lobby', 'concourse', 'gym', 'stands']);

const WALK = (kind: string) => kind === 'corridor' || kind === 'concourse' || kind === 'lobby';

const IN = 0.8;

export function headcount(hall: Hall, p: Place, hour: number, luck: number) {
  const u = p.use;
  if (!u) return 0;
  const area = p.info.area;
  let b = busyness(u.hours, hour) * hall.venue.scale;
  if (u.classes) b *= luck < IN ? 1 : 0.3;
  const n = (area / u.per) * b * (0.75 + 0.5 * ((luck * 7.31) % 1));
  if (u.back) return b > 0.5 && luck < 0.3 ? 1 : 0;
  if (u.hours === 'office' && b < 0.3) return b > 0 && luck < 0.1 && area >= 25 ? 1 : 0;
  let count = Math.min(u.max, Math.floor(n + 0.5));
  if (p.info.kind === 'office' && u.hours === 'office' && luck > 0.6) return 0;
  if (u.max > 0 && area >= 14 && b > 0.6 && (area >= 25 || luck < 0.4)) count = Math.max(count, 1);
  if (p.info.kind === 'clinic') return luck > 0.6 ? 0 : Math.min(count, 1);
  if (p.info.kind === 'counter') count = Math.min(count, b > 0.5 ? 1 + Math.floor(luck * 3) : 0);
  return count;
}

export function inSession(hall: Hall, p: Place, hour: number, luck: number) {
  const u = p.use;
  return !!u && (!u.classes || (luck < IN && busyness(u.hours, hour) > 0.5)) && (p.info.kind !== 'clinic' || luck <= 0.6);
}

const pick = <T>(rnd: () => number, a: readonly T[]) => a[Math.floor(rnd() * a.length) % a.length];

export function dress(hall: Hall, u: Use, rnd: () => number, staff: boolean, seated: boolean): Appearance {
  const seed = Math.floor(rnd() * 1e9);
  let outfit: Outfit;
  const w = hall.venue.wardrobe;
  const gender = decideGender({ seed }), mine = wardrobeFor(w, gender);
  const staffed = (trade: NonNullable<Use['trade']>): Appearance => ({ ...uniform(trade, seed, rnd, mine), gender, role: plainRole({}, undefined, trade) });
  if (staff || (u.crew && !u.staffed)) return staffed(u.host === 'coach' ? 'coach' : u.trade ?? 'plain');
  if (u.staffed) {
    let r = rnd();
    for (const [t, share] of u.staffed) if ((r -= share) < 0) return staffed(t);
  }
  if (u.outfit && u.outfit !== 'staff' && rnd() < 0.8) outfit = u.outfit;
  else outfit = rnd() < hall.venue.student ? 'student' : 'casual';
  return { seed, outfit, backpack: outfit === 'student' && !seated && rnd() < 0.4, gender, role: plainRole({ outfit }) };
}

function audience(hall: Hall, p: Place): XZ {
  const seats = hall.seats(p);
  if (!seats.length) return p.info.box.center;
  return [seats.reduce((n, s) => n + s.at[0], 0) / seats.length, seats.reduce((n, s) => n + s.at[1], 0) / seats.length];
}

export function posts(hall: Hall, p: Place): { at: XZ; yaw: number; behind: boolean }[] {
  const u = p.use, W = hall.W;
  if (!u?.host) return [];
  const out: { at: XZ; yaw: number; behind: boolean }[] = [];
  const counters = p.items.filter(isCounter), stand = (c: number) => hall.space.stand(W.at(c));
  for (const c of counters) {
    if (out.length >= (p.info.area > 200 ? 3 : p.info.area > 80 ? 2 : 1)) break;
    const hint = p.hosts.find((h) => dist(h.at, c.at) < c.size[0] / 2 + 1.6);
    const at = hint && hall.space.near(hint.at, p.i, 1, (q) => q === hint.at || behindOf(c.at, c.yaw, q) === behindOf(c.at, c.yaw, hint.at));
    if (hint && at) {
      if (out.every((o) => dist(o.at, at) > 2)) out.push({ at, yaw: hint.yaw, behind: !W.free(at) || behindOf(c.at, c.yaw, at) });
      continue;
    }
    for (const along of [0, -0.25, 0.25]) {
      const back = beside(c.at, c.yaw, -(c.size[2] / 2 + 0.45), along * c.size[0]), k = W.idx(back[0], back[1]);
      if (k >= 0 && W.g.room[k] === p.i && W.g.block[k] !== 1 && hall.space.stand(back, 0.25) && out.every((o) => dist(o.at, back) > 2)) { out.push({ at: back, yaw: c.yaw, behind: true }); break; }
    }
  }
  const crowd = u.host === 'teach' || u.host === 'coach' ? audience(hall, p) : null;
  const facing = (at: XZ, yaw: number) => (crowd && dist(at, crowd) > 1.2 ? yawTo(at, crowd) : yaw);
  for (const h of u.host === 'desk' ? [] : p.hosts) {
    if (out.length >= 2 || !W.free(h.at) || out.some((o) => dist(o.at, h.at) <= 1.5)) continue;
    const k = hall.space.stand(h.at) ? -1 : W.near(h.at, 1.6, (c) => W.g.room[c] === p.i && stand(c));
    const at = k >= 0 ? W.at(k) : h.at;
    if (hall.space.stand(at) && out.every((o) => dist(o.at, at) > 1.5)) out.push({ at, yaw: facing(at, h.yaw), behind: false });
  }
  if (!out.length && (u.host === 'teach' || (u.host === 'coach' && u.floor))) {
    const front = p.items.find((it) => /^(lectern|instructor)$/.test(it.kind)) ?? p.items.find((it) => /^(whiteboard|chalkboard|screen)$/.test(it.kind)) ?? (u.host === 'coach' ? p.items.find((it) => it.kind === 'mirror') : undefined);
    if (front) {
      for (const off of [0.9, -0.9, 1.3, -1.3]) {
        const deep = /board|screen|mirror/.test(front.kind);
        const q = beside(front.at, front.yaw, deep ? 1.1 : 0, deep ? off : Math.sign(off) * (front.size[0] / 2 + off - 0.3));
        const k = W.near(q, 1.2, (c) => W.g.room[c] === p.i && stand(c));
        if (k >= 0) { out.push({ at: W.at(k), yaw: facing(W.at(k), front.yaw), behind: false }); break; }
      }
    }
  }
  if (!out.length && (u.host === 'work' || u.host === 'coach')) {
    const st = hall.stations(p)[0];
    if (st) out.push({ at: st.at, yaw: facing(st.at, st.yaw), behind: false });
  }
  return out;
}
const behindOf = (c: XZ, yaw: number, q: XZ) => (q[0] - c[0]) * -Math.sin(yaw) + (q[1] - c[1]) * -Math.cos(yaw) < 0;

export function openSpot(hall: Hall, p: Place, rnd: () => number, gap: number, others: XZ[], apart = 1.4, near?: XZ, reach = 12): XZ | null {
  const W = hall.W;
  for (let t = 0; t < 28; t++) {
    const k = near ? W.idx(near[0] + (rnd() * 2 - 1) * reach, near[1] + (rnd() * 2 - 1) * reach) : W.anyIn(p.i, rnd);
    if (!W.open(k) || W.g.room[k] !== p.i || W.taken(k) || W.room(k) < (t < 18 ? gap : gap * 0.5)) continue;
    const at = W.at(k);
    if (others.some((o) => Math.abs(o[0] - at[0]) < apart && dist(o, at) < apart) || !hall.space.stand(at) || hall.busy(at, p) || hall.arrival(at)) continue;
    return at;
  }
  return null;
}

export function cast(hall: Hall, p: Place, hour: number, luck: number, rnd: () => number, o: { near?: XZ; reach?: number; cap?: number; avoid?: (XZ)[]; taken?: XZ[];   more?: number } = {}): Part[] {
  const u = p.use;
  if (!u) return [];
  const want = Math.min(Math.round(headcount(hall, p, hour, luck) * (u.back ? 1 : o.more ?? 1)), o.cap ?? 99);
  return settleLife(hall, p, castAlone(hall, p, hour, luck, rnd, o), { ...o, rnd, want, busy: busyness(u.hours, hour), dress: (staff, seated) => dress(hall, u, rnd, staff, seated) });
}

function castAlone(hall: Hall, p: Place, hour: number, luck: number, rnd: () => number, o: { near?: XZ; reach?: number; cap?: number; avoid?: (XZ)[]; taken?: XZ[];   more?: number } = {}): Part[] {
  const u = p.use;
  if (!u) return [];
  const W = hall.W, kind = u.as ?? p.info.kind, reach = o.reach ?? 30;
  const within = (q: XZ) => !o.near || dist(q, o.near) < reach;
  const clear = (q: XZ) => !o.avoid?.some((a) => dist(a, q) < 1.6), footing = (q: XZ) => clear(q) && hall.space.stand(q);
  let n = Math.min(Math.round(headcount(hall, p, hour, luck) * (u.back ? 1 : o.more ?? 1)), o.cap ?? 99);
  const parts: Part[] = [], stand: XZ[] = [...(o.taken ?? [])], pace = () => (u.pace ?? 1.2) * (0.85 + rnd() * 0.3);
  const add = (part: Omit<Part, 'lift' | 'pace'> & Partial<Part>) => {
    const full = { lift: 0, pace: pace(), ...part };
    if (part.role !== 'seat' && !hall.space.stand(part.at)) { if (part.station) part.station.taken = false; return full; }
    parts.push(full);
    if (part.role !== 'seat') stand.push(part.at);
    return full;
  };

  const open = busyness(u.hours, hour) > 0.3;
  if (open && inSession(hall, p, hour, luck)) for (const h of posts(hall, p)) {
    if (!within(h.at) || !clear(h.at)) continue;
    const role: Role = h.behind || u.host === 'desk' ? 'desk' : u.host === 'teach' || u.host === 'coach' ? 'teach' : 'work';
    if (role !== 'desk' && stand.some((q) => dist(q, h.at) < 1.2)) continue;
    if (role === 'work') {
      const st = hall.stations(p).filter((s) => !s.taken && clear(s.at) && stand.every((q) => dist(q, s.at) > 1.2)).sort((a, b) => dist(a.at, h.at) - dist(b.at, h.at))[0];
      if (!st) continue;
      st.taken = true;
      add({ role, at: st.at, yaw: st.yaw, station: st, look: dress(hall, u, rnd, true, false), anim: 'idle', acts: WORK, pace: 1 });
      continue;
    }
    const acts: Anim[] = role === 'desk' ? SERVE : u.host === 'coach' ? ['hands_on_hips', 'talk', 'idle', ...(u.acts.includes('dance') ? ['dance' as Anim, 'dance' as Anim] : [])] : role === 'teach' ? TEACH : WORK;
    add({ role, at: h.at, yaw: role === 'teach' ? hall.outlook(p, h.at, h.yaw) : h.yaw, look: dress(hall, u, rnd, true, false), anim: 'idle', acts, pace: 0.9 });
  }

  let seats = hall.seats(p).filter((s) => !s.taken && !s.cramped && within(s.at) && clear(s.at) && !hall.arrival(s.at, 1.2));
  if (kind === 'office') { const desks = seats.filter((s) => s.on === 'office_chair'); if (desks.length) seats = desks; }
  const stations = kind === 'clinic' ? [] : hall.stations(p).filter((s) => !s.taken && within(s.at) && clear(s.at) && stand.every((q) => dist(q, s.at) > 1.1));
  const room = W.openArea(p.i);
  const session = !!u.classes && inSession(hall, p, hour, luck);
  let sitters = Math.max(0, Math.min(seats.length - (seats.length > 3 ? 1 : 0), Math.round(n * (session ? 1 : p.info.area > 250 && u.seated >= 0.4 && seats.length >= 40 ? Math.max(u.seated, 0.8) : u.seated))));

  const left = u.seated >= 0.8 && !u.floor ? (seats.length ? 0 : Math.min(1, n)) : n - sitters;
  let up = Math.min(left, Math.max(u.back ? 1 : 0, Math.floor(room / (WALK(kind) ? 14 : 10))), kind === 'lobby' ? 3 : 99);
  const roamers = up && room > 8 && !u.back && !session && u.roam > 0 ? Math.min(kind === 'concourse' || up > 8 ? 3 : 2, Math.max((WALK(kind) && kind !== 'lobby') || (u.roam >= 0.7 && up >= 2) ? 1 : 0, Math.round(up * u.roam * 0.5))) : 0;
  const free = () => stations.findIndex((s) => !s.taken && stand.every((q) => dist(q, s.at) > 1.3));
  const station = () => {
    for (let t = 0; t < 6 && stations.length; t++) { const s = pick(rnd, stations); if (!s.taken && stand.every((q) => dist(q, s.at) > 1.3)) return s; }
    const i = free(); return i < 0 ? undefined : stations[i];
  };
  const spot = (gap: number, apart = 1.6) => {
    const others = [...stand, ...(o.avoid ?? [])];
    return (o.near && openSpot(hall, p, rnd, gap, others, apart, o.near, reach * 0.7)) || openSpot(hall, p, rnd, gap, others, apart);
  };
  const fits = (q: XZ | null) => (q && within(q) ? q : null);

  if (kind === 'counter' || ((kind === 'cafe' || kind === 'bank') && up > 0)) {
    const c = p.items.find(isCounter);
    for (let i = 0; c && i < Math.min(up - roamers, kind === 'counter' ? 2 : 1); i++) {
      const st = hall.before(c, 0.75 + i * 1.0, 1, 0.18 + i * 0.05);
      if (!st || !clear(st.at) || stand.some((q) => dist(q, st.at) < 0.9) || hall.busy(st.at, p)) break;
      add({ role: 'idle', at: st.at, yaw: st.yaw, look: dress(hall, u, rnd, false, false), anim: 'idle', acts: i ? ['phone', 'check_watch', 'idle'] : ['interact', 'receive', 'talk', 'look_up'] });
      up--;
    }
  }

  let spare = 0;
  const through = WALK(kind) && kind !== 'lobby' && p.ways.length > 0;
  if (through && roamers) {
    const want = p.info.area > 300 ? 2 : 1;
    let made = 0;
    for (let t = 0; t < 16 && made < want; t++) {
      const q = pick(rnd, p.ways), k = q.a === p.i ? -1 : 1, c = W.near([q.at[0] + q.dir[0] * k * 1.2, q.at[1] + q.dir[1] * k * 1.2], 1.5, (n) => W.g.room[n] === p.i && !W.taken(n) && hall.space.stand(W.at(n)));
      const at = c >= 0 ? W.at(c) : null;
      if (!at || !clear(at) || stand.some((o) => dist(o, at) < 10)) continue;
      const far = p.ways.reduce((m, o) => (dist(o.at, at) > dist(m.at, at) && dist(o.at, at) < 25 ? o : m));
      add({ role: 'roam', at, yaw: yawTo(at, far.at), look: dress(hall, u, rnd, false, false), anim: 'idle', acts: u.acts, wander: true });
      made++;
    }
    up = Math.max(0, up - roamers);
  }
  for (let i = 0; i < roamers && up > 0 && !through; i++) {
    const st = station();
    if (st && stations.length < 2) break;
    const at = st?.at ?? (u.floor ? fits(spot(0.4)) : null);
    if (!at) break;
    if (st) st.taken = true;
    add({ role: u.crew ? 'work' : 'roam', at, yaw: st?.yaw ?? hall.outlook(p, at, rnd() * 6.28), look: dress(hall, u, rnd, false, false), anim: 'idle', acts: u.acts, station: st, wander: false });
    up--;
  }
  const bare = kind === 'corridor';
  if (bare) { spare = Math.max(0, up - 2); up = Math.min(up, 2); }
  let gid = p.i * 100;
  const lead = parts.find((q) => q.role === 'teach');
  const talk = (c: XZ, ring: XZ[]) => {
    const group = { id: gid++, at: c, lively: SOCIAL.has(kind) };
    ring.forEach((at, i) => add({ role: 'chat', at, yaw: yawTo(at, c), look: dress(hall, u, rnd, false, false), anim: i ? 'idle' : 'talk', acts: ['talk', 'idle', ...(u.acts.includes('drink') ? ['drink' as Anim] : [])], group }));
  };
  const open4 = (q: XZ) => hall.space.stand(q) && W.free(q) && clear(q) && !hall.arrival(q, 1.8) && !hall.inDoorway(q, p, -0.6) && stand.every((o) => dist(o, q) > 0.9);
  while (up > 0) {
    const size = Math.min(up, rnd() < 0.65 ? 2 : 3);
    const sociable = up >= 2 && u.chat > 0 && (SOCIAL.has(kind) || u.floor ? gid - p.i * 100 < 4 || !!u.floor : gid === p.i * 100) && rnd() < u.chat;
    if (u.floor) {
      if (sociable || (up >= 2 && u.chat >= 0.5 && gid === p.i * 100)) {
        const c = fits(spot(0.8, 2.4));
        if (c) {
          const a0 = rnd() * 6.28, r = size === 2 ? 0.6 : 0.7;
          const ring = Array.from({ length: 6 }, (_, t) => Array.from({ length: size }, (_, i): XZ => { const a = a0 + ((i + t / 6) / size) * Math.PI * 2; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; })).find((l) => l.every((q) => hall.space.stand(q)));
          if (ring) { talk(c, ring); up -= size; continue; }
        }
      }
    }
    const st = bare ? undefined : station(), at = st?.at ?? (u.floor ? fits(spot(0.5)) : null);
    if (!at) { spare += up; break; }
    if (st && sociable && !u.floor) {
      const back = st.yaw + Math.PI, c = beside(st.at, back, 0.55);
      const ring = [0, 0.5, -0.5, 1, -1].map((turn) => Array.from({ length: size }, (_, i) => beside(c, back + turn + (i / size) * Math.PI * 2, size === 2 ? 0.55 : 0.65))).find((l) => l.every(open4));
      if (ring) { talk(c, ring); up -= size; continue; }
    }
    up--;
    if (st) st.taken = true;
    const yaw = st?.yaw ?? (lead && u.acts.includes('dance') ? yawTo(at, lead.at) : hall.outlook(p, at, dist(at, p.info.box.center) > 2 ? yawTo(at, p.info.box.center) + (rnd() - 0.5) : rnd() * 6.28));
    add({ role: 'idle', at, yaw, look: dress(hall, u, rnd, false, false), anim: 'idle', acts: u.acts, station: st });
  }

  const together = /cafe|dining|restaurant|bar|lounge|ballroom|stands/.test(kind);
  let last: Seat | undefined;
  const chosen: Seat[] = [];
  if (u.seated >= 0.3) sitters = Math.max(sitters, Math.min(sitters + spare + up, seats.length - (seats.length > 3 ? 1 : 0)));
  for (let i = 0; i < sitters; i++) {
    let s: Seat | undefined;
    if (last && together && rnd() < 0.5) s = seats.find((q) => !q.taken && dist(q.at, last!.at) < 1.9 && dist(q.at, last!.at) > 0.55);
    if (!s) for (let t = 0; t < 8 && !s; t++) {
      let q = pick(rnd, seats);
      const pull = o.near ?? (lead && rnd() < 0.5 ? lead.at : undefined);
      if (pull && t === 0) { const other = pick(rnd, seats); if (dist(other.at, pull) < dist(q.at, pull)) q = other; }
      if (!q.taken && (t > 5 || chosen.every((c) => dist(c.at, q.at) > 0.9))) s = q;
    }
    if (!s) break;
    s.taken = true; chosen.push(s); last = s;
    add({ role: 'seat', at: s.at, yaw: s.yaw, lift: s.lift, look: dress(hall, u, rnd, false, true), anim: 'sit', acts: ['sit'], seat: s });
  }

  const few = parts.filter((q) => q.role !== 'seat').length;
  if (p.info.area >= 60 && open && u.host && room < 8 && few < 2) {
    const lead = inSession(hall, p, hour, luck) && !parts.some((q) => q.role === 'teach' || q.role === 'desk');
    for (const h of lead ? p.hosts.slice(0, 1) : []) {
      const at = [0, 0.6, -0.6, 1.1, -1.1].map((o) => beside(h.at, h.yaw, 0.3, o)).find((q) => W.pocket(q, p.i) && within(q) && footing(q) && stand.every((o) => dist(o, q) > 1.2));
      if (at) add({ role: 'teach', at, yaw: dist(at, audience(hall, p)) > 1.2 ? yawTo(at, audience(hall, p)) : h.yaw, look: dress(hall, u, rnd, true, false), anim: 'talk', acts: ['talk'], fixed: true });
    }
  }
  return parts;
}

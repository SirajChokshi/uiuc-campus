

import type { XZ } from '../../../core/data.ts';
import type { Anim, Appearance } from '../../characters/api.ts';
import type { Part } from '../../indoorlife/casting.ts';
import { beside, dist, yawTo } from '../../indoorlife/grid.ts';
import type { Hall as AnyHall, Place, Seat as AnySeat, Station, Use, Venue as AnyVenue } from '../../indoorlife/rooms.ts';
import type { InteriorRoom, SurveyItem } from '../api.ts';
import { dine, dines } from './rule-life-dine.ts';

type Hall = AnyHall & { arrival(at: XZ, r?: number): boolean };
type Seat = AnySeat & { on?: string };
type Venue = AnyVenue & { is?: string; hours?: string };

const words = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`.toLowerCase();
const thing = (it: SurveyItem) => `${it.kind} ${it.src ?? ''}`.toLowerCase();

const WRONG = /holding|interrogat|interview|evidence|sauna|steam room|lactation|nursery|ablution|simulated|silo|\bpens?\b|enclosure|animal|rescue|drill|vault|morgue|operat|surg|imaging|radiolog|vacant|unconfirmed|commercial (unit|space)|mechanical|electrical|janitor|custodial|boiler|crawl|attic|storage|closet|\bprivate\b|garage|parking|backstage|staff only|prisoner transfer|holding cell|\bjail\b|server[ _]room|data (hall|cent)|evidence (room|storage|locker)|burn room|fire room|excess retail|flight cage|covered drive|hose|tower base|sacristy|pet wash|clean ?room|isolation|x-ray|\bmri\b|tanning|fitting room|changing room|shower|toilet|bathroom|bedroom|bunk ?room|sleeping/;
const SPORT = /yoga|pilates|barre|martial|karate|taekwondo|boxing|wrestl|gymnast|hitting|putting|\bputt|golf|batting|throwing|practice (area|room|court)|training (area|floor)|exercise|aerobic|zumba/;
const GATHER = /courtyard|patio|terrace|garden|atrium|multi-?(use|purpose)|activity|gathering|social|tea room|common|lounge|club ?room|game|recreation|waiting/;
const DESKS = /production|edit(ing)? (room|suite|bay)|newsroom|dispatch/;
const WORKS = /^greenhouse$|workroom|sorting|potting|production|fabricat|conservatory/;
const IDLE_BACK = /storage|storeroom|stock ?room|garage|ambulance|loading|parking/;

const MATS = /yoga_mat|exercise_mat|putting_green|turf|tatami/;
const GOLF = /range_bay|putting_green|golf/;
const DULL = /plant|trash|\bbin\b|lamp|light|rug|carpet|mat\b|column|pillar|partition|divider|screen_panel|curtain|drape|clock|sign|extinguish|speaker|clutter|toilet|urinal|bed\b|chair|sofa|stool|\bbench\b|seat|coat|umbrella|barrier|stanchion|railing|fence|wall\b|door|window|pool\b|water|stage|platform|court|hoop|goal|net\b|treadmill|bike|rowing|elliptical|bleacher|sink|nightstand|mirror|instructor|lectern|desk|table/;
const CLOSED = /^(bed|twin_bed|bunk_bed|toilet|bathtub|shower|stall|parked_car|engine_truck)$/;
const LOW = /^(washer|crates)$/;
const CROUCH = new Set<Anim>(['pick_up', 'kneel']);
const CHILD = /(^|[^a-z])(child|kid|toddler|boy|girl)([^a-z]|$)/i;
const GROWN = /^(lab|computer_lab|workshop|kitchen_pro|bar|office|open_office|meeting|bank)$/;
const ACTIVE = /^(fitness|gym|game_room|music|studio|gallery)$/;
const PASSAGE = /^(corridor|concourse)$/;
const SOCIAL = /^(bar|ballroom|game_room|cafe|dining|dining_room|restaurant|lounge|lobby|concourse|gym|stands|kitchen)$/;

const EXERCISE: Anim[] = ['stretch', 'stretch', 'catch_breath', 'hands_on_hips'];
const SWING: Anim[] = ['hands_on_hips', 'look_around', 'stretch'];
const HANDS: Anim[] = ['interact', 'interact', 'hands_on_hips'];
const WAIT: Anim[] = ['phone', 'phone', 'check_watch', 'phone_call'];

interface Kept { seats?: Seat[];   lone?: boolean;   keep: number; suits?: Uses['suits'] }
const kept = new WeakMap<Use, Kept>();
const SEATING = /^(classroom|lecture|computer_lab|office|open_office|meeting|library|lounge|dining|dining_room|cafe|restaurant|theater|worship|ballroom|stands|lobby|bank|salon|clinic|music)$/;
const ERRAND = /^(vending|atm|mailboxes|printer|stacks|bookshelf|serving_counter|serve_station|counter|reception|cooler|bar_counter)$/;

export interface Uses {
  useOf(kind: string, r: InteriorRoom, v: AnyVenue): Use | null;
  seatsOf(it: SurveyItem, near: (p: XZ, r: number) => SurveyItem[]): Seat[];
  suits(thing: string, room: string): boolean;
}

export function keepLife(hall: Hall, { useOf, seatsOf, suits }: Uses) {
  const v: Venue = hall.venue;
  const mark = (u: Use, k: Kept): Use => { kept.set(u, { ...k, suits }); return u; };
  let tenders = 0;
  for (const p of hall.places) {
    const { kind, room: r, area } = p.info, raw = (r.kind ?? '').toLowerCase(), text = words(r);
    if (r.home || (r.unit && !r.tenant) || WRONG.test(`${raw} ${text}`)) continue;
    if (!r.tenant && (v.quiet || v.is === 'house' || v.is === 'empty' || v.is === 'school')) continue;
    if (p.items.some((it) => CLOSED.test(it.kind))) continue;
    const as = (k: string) => { const u = useOf(k, { ...r, kind: k }, v); return u && area >= u.min ? u : null; };
    const open = hall.survey.reached(p.i) && hall.W.openArea(p.i) > 1.5;
    const has = (re: RegExp) => p.items.some((it) => re.test(thing(it)));

    if (kind === 'dining_room') {
      if (v.quiet || area < 40 || !open || !useOf('dining', r, v)) continue;
      const seats = p.items.flatMap((it) => seatsOf(it, hall.around).filter((s) => hall.space.sit(it, s.at, s.yaw)).map((s) => ({ ...s, on: it.kind })));
      const u = seats.length >= 6 ? as('dining') : null;
      if (u) p.use = mark({ ...u, per: 18, max: 7, seated: 1, roam: 0, chat: 0, host: undefined, min: 40 }, { seats, keep: 1 });
      continue;
    }

    const u = p.use;
    if (!u && (!open || area < 14 || raw !== 'other' || !useOf(kind, r, v))) continue;
    if (!u || u.vague) {
      const golf = (has(GOLF) || SPORT.test(text)) && !has(/^custom rest:patio/);
      const k = golf ? 'fitness' : kind !== 'lounge' && p.items.length >= 4 ? kind : DESKS.test(text) ? 'open_office' : GATHER.test(text) ? 'lounge' : '';
      const w = k ? as(k) : null;
      if (!w) continue;
      const floor = golf && !has(/range_bay/);
      p.use = mark({ ...w, as: k, hours: w.hours === 'home' && !v.hours ? 'day' : w.hours, per: w.per * 1.3, max: Math.min(w.max, k === 'theater' ? 16 : 8), classes: false, host: k === 'theater' || k === 'open_office' ? undefined : w.host,
        ...(golf && { floor, roam: 0, chat: 0.1, acts: has(GOLF) || /golf|putt|hitting/.test(text) ? SWING : EXERCISE, host: undefined }) }, { keep: 1 });
      continue;
    }
    if (u.back) {
      if ((WORKS.test(raw) || WORKS.test(text)) && !IDLE_BACK.test(text) && v.setting !== 'police' && tenders++ < 2) p.use = mark({ ...u }, { lone: true, keep: 1 });
      continue;
    }
    if (raw === 'nurse_station') { p.use = mark({ ...u }, { lone: true, keep: 1 }); continue; }
    if (raw === 'pool' || raw === 'ice_rink' || raw === 'stage' || /^(corridor|clinic|stands|office)$/.test(kind) || u.max === 0 || (area < 40 && /vestibule/.test(`${raw} ${text}`))) continue;
    if (kind === 'fitness' && !u.floor && v.setting !== 'medical' && !/therap|rehab/.test(text) && (SPORT.test(text) || p.items.filter((it) => MATS.test(thing(it))).length >= 3)) {
      p.use = mark({ ...u, floor: true, roam: 0, chat: 0.1, seated: 0, per: u.per * 1.5, max: 6, acts: EXERCISE }, { keep: 1 });
      continue;
    }
    const steady = (u.acts.includes('dance') && kind !== 'bar') || kind === 'ballroom';
    p.use = mark(steady ? { ...u, classes: false } : { ...u }, { keep: steady ? 1 : 0 });
  }
}

export interface Casting {
  dress(staff: boolean, seated: boolean): Appearance;
  busy: number; want: number; cap?: number; rnd: () => number;
  near?: XZ; reach?: number; avoid?: XZ[]; taken?: XZ[];
}

export const wrongHere = (kind: string, look: Appearance) => GROWN.test(kind) && CHILD.test(`${look.model ?? ''} ${look.occupation ?? ''}`);

export function fitting(kind: string, at: string | undefined, acts: Anim[]): Anim[] {
  if (!acts.some((a) => CROUCH.has(a))) return acts;
  const low = !!at && LOW.test(at), gym = /^(fitness|gym)$/.test(kind);
  return acts.map((a) => (!CROUCH.has(a) || (a === 'pick_up' && low) ? a : gym ? 'catch_breath' : 'interact'));
}

export function settleLife(hall: Hall, p: Place, cast: Part[], c: Casting): Part[] {
  const seats = seatsFor(hall, p, c), parts = fill(hall, p, cast, c, seats);
  return parts.length && dines(p, seats) ? dine(hall, p, parts, seats) : parts;
}

function seatsFor(hall: Hall, p: Place, c: Casting): Seat[] {
  if (!p.use) return [];
  const seats: Seat[] = (kept.get(p.use)?.seats ?? hall.seats(p)).filter((s) => (!c.near || dist(s.at, c.near) < (c.reach ?? 30)) && !c.avoid?.some((a) => dist(a, s.at) < 1.6) && !hall.arrival(s.at, 1.2));
  const desks = (p.use.as ?? p.info.kind) === 'office' ? seats.filter((s) => s.on === 'office_chair' && !s.cramped) : [];
  return desks.length ? desks : seats;
}

function fill(hall: Hall, p: Place, cast: Part[], c: Casting, seats: Seat[]): Part[] {
  const u = p.use, kind = u?.as ?? p.info.kind, W = hall.W, { rnd } = c;
  if (!u) return cast;
  const free = (q: Part) => { if (q.seat) q.seat.taken = false; if (q.station) q.station.taken = false; };
  let parts = cast.filter((q) => !wrongHere(kind, q.look) || (free(q), false));
  parts = parts.filter((q) => !q.group || parts.some((o) => o !== q && o.group === q.group) || (free(q), false));
  for (const q of parts) q.acts = fitting(kind, q.station?.kind, q.acts);

  const k = kept.get(u), reach = c.reach ?? 30;
  const ok = (q: XZ, r = 1.8) => (!c.near || dist(q, c.near) < reach) && !c.avoid?.some((a) => dist(a, q) < 1.6) && !hall.arrival(q, r);
  const vacant = (q: XZ, d: number, gap = 0) => {
    let best: Seat | undefined;
    for (const s of seats) if (!s.taken && !s.cramped && Math.abs(s.at[0] - q[0]) < d) { const e = dist(s.at, q); if (e < d && e >= gap) { best = s; d = e; } }
    return best;
  };
  const seat = (s: Seat, look: Appearance, pace = 1.1): Part => { s.taken = true; return { role: 'seat', at: s.at, yaw: s.yaw, lift: s.lift, look: { ...look, backpack: false }, anim: 'sit', acts: ['sit'], pace, seat: s }; };

  if (SEATING.test(kind) && !u.crew && !u.floor && seats.length) {
    const reachFor = k?.seats || u.seated >= 0.7 ? 20 : 5;
    const loose = (q: Part) => (q.role === 'idle' || q.role === 'roam' || q.role === 'chat') && !q.fixed && !(q.wander && (PASSAGE.test(kind) || kind === 'lobby'))
      && !ERRAND.test(q.station?.kind ?? '') && !(q.role === 'idle' && !q.station && q.acts.includes('receive'));
    const groups = new Set<Part['group']>();
    for (let i = 0; i < parts.length; i++) {
      const q = parts[i];
      if (!loose(q) || (q.group && groups.has(q.group))) continue;
      if (!q.group) {
        const s = vacant(q.at, reachFor);
        if (s) { free(q); parts[i] = seat(s, q.look, q.pace); }
        continue;
      }
      groups.add(q.group);
      const all = parts.filter((o) => o.group === q.group), mid = q.group.at;
      const starts = seats.filter((s) => !s.taken && !s.cramped && dist(s.at, mid) < reachFor).sort((x, y) => dist(x.at, mid) - dist(y.at, mid)).slice(0, 12);
      let got: Seat[] = [];
      for (const first of starts) {
        got = [first]; first.taken = true;
        for (let j = 1; j < all.length; j++) { const s = vacant(first.at, 2.6, 0.5); if (!s) break; s.taken = true; got.push(s); }
        if (got.length === all.length) break;
        for (const s of got) s.taken = false;
        got = [];
      }
      if (!got.length) continue;
      all.forEach((o, j) => { free(o); parts[parts.indexOf(o)] = seat(got[j], o.look, o.pace); });
    }
  }

  const guests = () => parts.filter((q) => q.role !== 'desk' && q.role !== 'teach').length;
  for (let n = Math.floor((guests() - 7) / 6); n > 0; n--) {
    const i = parts.findLastIndex((q) => q.role === 'seat');
    if (i < 0) break;
    free(parts[i]); parts.splice(i, 1);
  }

  if (!k || c.busy <= 0.45) return parts;
  const mats = u.acts === EXERCISE ? p.items.filter((it) => /yoga_mat|exercise_mat/.test(thing(it))) : [];
  const have = guests();
  const want = c.want > 0 || !u.classes || p.info.area < 30 ? c.want : Math.min(c.cap ?? 2, 2);
  const alone = !parts.length || (!have && (kind === 'fitness' || kind === 'studio'));
  let need = k.lone ? (parts.length ? 0 : 1) : want <= 0 ? 0 : Math.max(alone ? 1 : 0, Math.min(8, Math.round(want * k.keep)) - have);
  if (need <= 0 && !mats.length) return parts;

  const stand: XZ[] = [...(c.taken ?? []), ...parts.filter((q) => q.role !== 'seat').map((q) => q.at)];
  const apart = (q: XZ, d = 1.4) => stand.every((o) => dist(o, q) >= d);
  const footing = (q: XZ) => { const i = W.idx(q[0], q[1]); return W.open(i) && W.g.room[i] === p.i && !W.taken(i) && ok(q, 2.2) && hall.space.stand(q) && !hall.busy(q, p); };
  const look = (seated: boolean) => c.dress(!!k.lone, seated);
  const add = (q: Omit<Part, 'lift' | 'pace'> & Partial<Part>) => { parts.push({ lift: 0, pace: 1.1, ...q }); if (q.role !== 'seat') stand.push(q.at); need--; };
  const start = <T>(l: T[]) => { const i = Math.floor(rnd() * l.length); return [...l.slice(i), ...l.slice(0, i)]; };

  const front = p.items.find((it) => /mirror|barre|backdrop/.test(thing(it)));
  const onMat = (m: SurveyItem): Station => ({ at: m.at, yaw: front ? yawTo(m.at, front.at) : m.yaw, look: front?.at ?? beside(m.at, m.yaw, 2), kind: 'mat', taken: true });
  const open = start(mats.filter((m) => footing(m.at)));
  for (const q of parts) {
    if (q.role !== 'idle' || q.station) continue;
    const m = open.find((m) => apart(m.at, 1.3));
    if (!m) break;
    stand.splice(stand.indexOf(q.at), 1, m.at);
    q.station = onMat(m); q.at = m.at; q.yaw = q.station.yaw;
  }
  if (need <= 0) return parts;

  const sit = () => {
    const mine = seats.filter((s) => !s.taken && !s.cramped);
    let left = mine.length > 3 ? mine.length - 1 : mine.length, last: XZ | undefined = parts.findLast((q) => q.role === 'seat')?.at;
    const order = start(mine);
    while (need > 0 && left-- > 0) {
      const by = last && SOCIAL.test(kind) ? order.find((s) => !s.taken && dist(s.at, last!) > 0.55 && dist(s.at, last!) < 1.9) : undefined;
      const s = by ?? order.find((s) => !s.taken);
      if (!s) break;
      s.taken = true; last = s.at;
      add({ role: 'seat', at: s.at, yaw: s.yaw, lift: s.lift, look: look(true), anim: 'sit', acts: ['sit'], seat: s });
    }
  };
  const sport = kind === 'fitness' || kind === 'gym' || (!!u.floor && u.outfit === 'athlete');
  const doing = fitting(kind, undefined, sport || u.floor || u.acts === SWING ? u.acts : u.acts.some((a) => a === 'interact' || a === 'film' || a === 'drink') ? u.acts : PASSAGE.test(kind) || kind === 'lobby' ? ['phone', 'interact', 'idle'] : HANDS);
  const use = (s: Station) => {
    s.taken = true;
    add({ role: k.lone || u.crew ? 'work' : 'idle', at: s.at, yaw: s.yaw, station: s, look: look(false), anim: 'idle', acts: fitting(kind, s.kind, doing) });
  };
  const atThings = () => {
    for (const s of start(hall.stations(p))) { if (need <= 0) return; if (!s.taken && ok(s.at) && apart(s.at)) use(s); }
    const list = start(p.items.filter((it) => !it.seat && it.y < 1.6 && it.size[1] > 0.5 && Math.max(it.size[0], it.size[2]) > 0.4 && !DULL.test(thing(it)) && k.suits?.(it.kind, kind)));
    for (const it of list.slice(0, 24)) {
      if (need <= 0) return;
      for (const side of [1, -1]) {
        const s = hall.before(it, 0.7, side);
        if (s && W.roomAt(s.at) === p.i && ok(s.at) && apart(s.at) && !hall.busy(s.at, p)) { use(s); break; }
      }
    }
  };
  const spot = (gap: number, d: number) => {
    for (let t = 0; t < 30; t++) {
      const i = c.near ? W.idx(c.near[0] + (rnd() * 2 - 1) * reach * 0.7, c.near[1] + (rnd() * 2 - 1) * reach * 0.7) : W.anyIn(p.i, rnd);
      if (!W.open(i) || W.room(i) < gap) continue;
      const q = W.at(i);
      if (footing(q) && apart(q, d)) return q;
    }
    return null;
  };

  if (sport && !k.lone) {
    const acts = u.floor ? u.acts : EXERCISE;
    for (const m of open) if (need > 0 && apart(m.at, 1.3)) { const s = onMat(m); add({ role: 'idle', at: s.at, yaw: s.yaw, look: look(false), anim: 'idle', acts, station: s }); }
    atThings();
    while (need > 0) {
      const q = spot(0.5, 2);
      if (!q) break;
      const to = front?.at ?? p.info.box.center, yaw = dist(q, to) > 0.5 ? yawTo(q, to) : p.info.box.yaw;
      add({ role: 'idle', at: q, yaw, look: look(false), anim: 'idle', acts, station: { at: q, yaw, look: to, kind: 'floor', taken: true } });
    }
    return parts;
  }
  if (u.seated >= 0.3 || (k.lone && !u.back)) sit();
  const seated = u.seated >= 0.8 && !u.floor && !k.lone;
  if (seated) need = parts.length || kind === 'computer_lab' ? 0 : Math.min(need, 1);
  if (need > 0 && !k.seats) atThings();
  if (need > 0 && u.seated < 0.3) sit();
  if (need <= 0 || k.lone || u.crew || k.seats) return parts;

  if ((need >= 2 || (!parts.length && want >= 1 && p.info.area >= 40)) && u.chat > 0 && (SOCIAL.test(kind) || ACTIVE.test(kind) || u.chat >= 0.5)) {
    for (let t = 0; t < 6; t++) {
      const m = spot(0.6, 2.4);
      if (!m) break;
      const a0 = rnd() * 6.28, pair = [0, 1, 2, 3].map((i) => [beside(m, a0 + i * 0.8, 0.6), beside(m, a0 + i * 0.8, -0.6)]).find((l) => l.every(footing));
      if (!pair) continue;
      const group = { id: p.i * 100 + 90, at: m, lively: SOCIAL.test(kind) };
      pair.forEach((at, i) => add({ role: 'chat', at, yaw: yawTo(at, m), look: look(false), anim: i ? 'idle' : 'talk', acts: ['talk', 'idle'], group }));
      break;
    }
  }
  if (need > 0 && !parts.length && p.info.area >= 40 && (PASSAGE.test(kind) || /^(lobby|lounge)$/.test(kind))) {
    const q = spot(0.4, 2);
    if (q) {
      const to = p.info.doors[0]?.at ?? p.info.box.center, yaw = dist(q, to) > 0.5 ? yawTo(q, to) : 0;
      add({ role: 'idle', at: q, yaw, look: look(false), anim: 'idle', acts: WAIT, station: { at: q, yaw, look: to, kind: 'wait', taken: true } });
    }
  }
  return parts;
}

import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { decideGender, firstName, roleGender, sameGender, type Appearance, type Gender } from '../../characters/api.ts';
import { HeroCrowd, type Figure, type Lively } from '../../interiors/hero-crowd.ts';
import { roomIn, type HeroLevel, type HeroRoom, type HeroSpec } from '../../interiors/hero-spec.ts';
import { normKind } from '../../interiors/kinds.ts';
import type { NpcOptions } from '../../pedestrians/api.ts';
import { tradeIn, venueOf } from '../rooms.ts';
import type { Trade, Wardrobe } from '../wardrobe.ts';
import { plainRole, recast } from './gender-cast.ts';
import { keepLook, lookGender, shownBy, wardrobeFrom, wearAs, type Faces } from './gender-look.ts';
import { buildingOf, castRole, floorGenders, labelSettles, roomGender, spotGender, spotLabels, welcome, type GenderPlace, type SpotLabel } from './gender-place.ts';
import { settleFair, showFair } from './wcs-fair.ts';
import { atStand, crossesStand, fillWcs, hasFair, hostName, hostNumber, isFairHost, isHost, isMember, staffStand, WCS_OFFICE, WCS_PLACE, WCS_ROLE, WCS_STAND, wcsLines } from './wcs-stand.ts';

type Person = HeroSpec['people'][number];
interface One extends Figure { f: Floor; at: V3; look: Appearance; d: number }
interface Floor { l: HeroLevel; all: One[]; on: One[]; away: One[]; quota: number; every?: One[] }
type Crowd = {
  keep: ((p: Person) => boolean) | null;
  ctx: Ctx; spec: HeroSpec; lively: Lively | null; floors: Map<number, Floor>; people: Map<number, Floor>; changed: boolean;
  of(l: HeroLevel): Floor; open(l: HeroLevel, here: HeroLevel, seen: (q: HeroLevel) => boolean): () => void; narrow(f: Floor): void; spawn(o: One): void; come(f: Floor, o: One): void; choose(f: Floor): void;
  rank(floors: Iterable<Floor>, me: V3, ax: number, az: number, hold?: boolean): void; swap(f: Floor, me: V3): void; free(o: One): boolean;
};

const specs = new WeakMap<HeroSpec, { n: number; source: unknown; rooms: Map<HeroRoom, GenderPlace | null> }>();
const known = new Set<HeroSpec>();
let latest: HeroSpec | null = null;
let tenantName: (id: string) => string | undefined = () => undefined;
let rawOf: (id: string) => unknown = () => undefined;

function roomsOf(spec: HeroSpec) {
  const n = spec.levels.reduce((t, l) => t + l.rooms.length, 0), had = specs.get(spec);
  if (had && had.n === n && had.source === spec.source) return had.rooms;
  const m = new Map<HeroRoom, GenderPlace | null>();
  specs.set(spec, { n, source: spec.source, rooms: m });
  const b = buildingOf([spec.layout?.name, spec.b?.name, spec.source?.name], spec.layout?.kind ?? spec.b?.kind ?? '');
  const source = new Map((spec.source?.floors ?? []).flatMap((f) => f.rooms.map((r) => [r.id, r] as const)));
  for (const l of spec.levels) {
    const urinals = (spec.furniture ?? []).filter((q) => q.level === l.level && /urinal/.test(q.asset));
    const list = floorGenders(l.rooms.map((r) => {
      const s = source.get(r.source);
      return {
        room: { ...r.room, tenant: r.room.tenant ?? s?.tenant, use: r.room.use ?? s?.use }, also: s?.name,
        kind: normKind(r.room.kind, spec.layout?.kind ?? ''), at: [(r.box.x0 + r.box.x1) / 2, (r.box.z0 + r.box.z1) / 2] as XZ,
        urinal: urinals.some((q) => roomIn(l, q.at[0], q.at[1]) === r),
      };
    }), b, l.name, tenantName);
    l.rooms.forEach((r, i) => m.set(r, list[i]));
  }
  return m;
}

export const knowAuthored = (spec: HeroSpec) => { if (latest !== spec) { known.delete(spec); known.add(spec); latest = spec; } };
export const authoredGender = (spec: HeroSpec, r: HeroRoom | null) => (r ? roomsOf(spec).get(r) ?? null : null);

type Labeled = SpotLabel & { at: XZ; level: number };
const labeled = new WeakMap<HeroSpec, Labeled[]>();
function labelsOf(spec: HeroSpec): Labeled[] {
  let l = labeled.get(spec);
  if (l) return l;
  labeled.set(spec, (l = []));
  const raw = (rawOf(spec.id) as { people?: unknown[] } | undefined)?.people;
  if (Array.isArray(raw)) for (const q of raw as (SpotLabel & { at?: number[]; level?: number })[]) {
    if (!spotLabels(q).length || !Array.isArray(q.at) || q.at.length !== 2 || q.level === undefined) continue;
    l.push({ label: q.label, tenant: q.tenant, stand: q.stand, role: q.role, club: q.club, place: q.place, at: [q.at[0] + spec.origin[0], q.at[1] + spec.origin[2]], level: q.level });
  }
  return l;
}

function spotOf(spec: HeroSpec, p: Labeled): SpotLabel {
  const gap = (q: { at: XZ }) => Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]);
  const own = spotLabels(p).length ? p : { ...p, ...labelsOf(spec).find((q) => q.level === p.level && gap(q) < 0.6) };
  if (spotLabels(own).length) return own;
  const mark = (spec.marks ?? []).find((m) => m.level === p.level && gap(m) < 1.5 && labelSettles(m));
  return mark ? { ...own, label: mark.label } : own;
}

export function authoredRoom(spec: HeroSpec, level: number, at: XZ, y: number, fallback: HeroRoom | null = null) {
  const l = spec.levels.find((q) => q.level === level);
  return (l && roomIn(l, at[0], at[1], y)) ?? fallback;
}

export function authoredSpot(spec: HeroSpec, p: Labeled & { y: number }, fallback: HeroRoom | null = null): GenderPlace | null {
  const r = authoredRoom(spec, p.level, p.at, p.y, fallback);
  const room = r ? authoredGender(spec, r) : roomGender({ id: '', kind: '', polygon: [] }, '', buildingOf([spec.layout?.name, spec.b?.name], spec.layout?.kind));
  return spotGender(spotOf(spec, p), room);
}

export function authoredAt(x: number, z: number, y: number, building?: string, spot?: SpotLabel, level?: number): GenderPlace | null | undefined {
  for (const spec of [...known].reverse()) {
    if (building && spec.b?.id !== building) continue;
    let r: HeroRoom | null = null, l: HeroLevel | undefined;
    if (level !== undefined) {
      l = spec.levels.find((q) => q.level === level);
      r = l ? roomIn(l, x, z, y) : null;
    } else {
      let gap = 2.5;
      for (const q of spec.levels) {
        const c = roomIn(q, x, z, y);
        if (!c) continue;
        const d = Math.min(Math.abs((c.y ?? q.y) - y), Math.abs(q.y - y));
        if (d < gap) { gap = d; r = c; l = q; }
      }
    }
    if (r && l) return authoredSpot(spec, { ...spot, at: [x, z], y, level: l.level }, r);
  }
  return undefined;
}

export function authoredWay(spec: HeroSpec, l: HeroLevel, a: XZ, b: XZ, y: number, look: Appearance) {
  if (atStand(b[0], b[1], y, 0.3) || (!atStand(a[0], a[1], y) && crossesStand(a, b, y))) return false;
  const from = roomIn(l, a[0], a[1], y), gender = look.gender ?? lookGender(look), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
  for (let i = 1; i <= n; i++) {
    const r = roomIn(l, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, y);
    if (r && (r !== from || i === n) && !welcome(authoredGender(spec, r), gender, look.role)) return false;
  }
  return true;
}

const decided = new WeakMap<object, { gender: Gender; role: string }>();

function decide(spec: HeroSpec, f: Figure, look: Appearance, faces?: Faces) {
  let k = decided.get(f.p);
  if (k) return k;
  const p = f.p as Person & SpotLabel & { gender?: Gender };
  const staff = look.outfit === 'staff' || look.outfit === 'police' || !!p.occupation;
  const spot = spotOf(spec, p), told = typeof spot.role === 'string' ? spot.role : '';
  const place = isHost(f.p) ? WCS_PLACE : authoredSpot(spec, p, f.room);
  const first = labelSettles(spot);
  const own = first ? (place?.role ?? plainRole(look)) : told || look.role || plainRole(look);
  const role = isHost(f.p) ? WCS_ROLE : roleGender(own) ? own : castRole(place, own, staff && !first);
  k = { gender: decideGender({ role, gender: p.gender ?? lookGender({ ...look, role: undefined }, faces), seed: f.seed }), role };
  decided.set(f.p, k);
  return k;
}

function hostLook(spec: HeroSpec, p: Person, look: Appearance, faces?: Faces): Appearance {
  const list = sameGender((faces?.models?.() ?? []).filter((m) => !m.onCall && (m.outfit === 'student' || m.outfit === 'casual') && !/winter/i.test(m.season) && /^(student|grad_student|casual|visitor)?$/.test(m.occupation ?? '')), WCS_PLACE.gender, shownBy);
  const own = list.filter((m) => m.outfit === 'student' && !m.backpack), pool = own.length > 1 ? own : list;
  const i = spec.people.filter(isHost).indexOf(p);
  return pool.length ? { ...look, model: pool[i % pool.length].id, backpack: false } : { ...look, backpack: false };
}

function settle(c: Crowd, o: One) {
  const faces = c.ctx.services.characters, k = decide(c.spec, o, o.look, faces);
  if (o.look.gender === k.gender && o.look.role === k.role && (!isHost(o.p) || o.look.model || !faces?.models?.().length)) return;
  o.look = wearAs(isHost(o.p) ? hostLook(c.spec, o.p, o.look, faces) : o.look, k.gender, k.role, faces);
}

export function authoredLook(spec: HeroSpec, f: Figure, look: Appearance, faces?: Faces, w?: Wardrobe): Appearance {
  const k = decide(spec, f, look, faces);
  if (look.gender === k.gender && look.role === k.role) return keepLook(look, faces);
  const kind = f.room ? normKind(f.room.room.kind, spec.layout?.kind ?? '') : '', about = `${f.room?.room.kind ?? ''} ${f.room?.room.name ?? ''}`.toLowerCase();
  let trade: Trade = tradeIn(kind, venueOf(spec.layout?.kind ?? '', spec.b?.kind ?? '', spec.layout?.name || spec.b?.name || ''), about);
  if (trade === 'plain' && /\bbar\b|tavern|pub/.test(spec.layout?.kind ?? '')) trade = 'food';
  if (trade === 'works') trade = 'plain';
  return recast(look, k.gender, k.role, faces, w, trade);
}

export function keepAuthored<L extends Lively>(ctx: Ctx, spec: HeroSpec, lively: L): L {
  const dress = lively.dress.bind(lively);
  lively.dress = (f: Figure, o: NpcOptions) => {
    decide(spec, f, o.appearance ?? { seed: f.seed }, ctx.services.characters);
    dress(f, o);
    const look = authoredLook(spec, f, o.appearance ?? { seed: f.seed }, ctx.services.characters, wardrobeFrom(ctx.services.characters, (id) => ctx.assets?.get(id)));
    Object.assign(o, { appearance: look, gender: look.gender, role: look.role });
    if (isHost(f.p)) { const i = hostNumber(f.p); o.anim = f.p.anim as NpcOptions['anim']; o.name = hostName(i); o.lines = wcsLines(i); o.greet = true; o.reserved = false; }
    else if (look.role === 'wcs') { o.name = firstName(look.gender!, f.seed); o.lines = WCS_OFFICE; o.greet = true; }
  };
  return lively;
}

function keepHosts(c: Crowd, f: Floor) {
  for (const o of f.all) {
    if (!isHost(o.p) || o.off) continue;
    f.away = f.away.filter((q) => q !== o);
    c.come(f, o);
  }
}

export function learn(ctx: Ctx) {
  tenantName = (id) => ctx.data?.businesses?.find((b) => b.id === id)?.name;
  rawOf = (id) => ctx.assets?.get(id)?.extra?.interior;
}

const fairs = new WeakMap<Crowd, () => void>();
let hooked = false;
export function hookAuthored() {
  if (hooked) return;
  hooked = true;
  const P = HeroCrowd.prototype as unknown as Crowd;
  const { of, open, narrow, spawn, rank, choose, swap, free } = P;
  P.open = function (l, here, seen) {
    if (l.level !== WCS_STAND.level || this.spec.id !== WCS_STAND.interior) return open.call(this, l, here, seen);
    staffStand(this.spec);
    if (!hasFair(this.spec)) return open.call(this, l, here, seen);
    fairs.get(this)?.();
    if (settleFair(this.ctx, this.spec)) {
      const f = this.people.get(l.level);
      for (const o of f?.every ?? f?.all ?? []) if (isFairHost(o.p)) { o.at.x = o.p.at[0]; o.at.y = o.p.y; o.at.z = o.p.at[1]; }
    }
    const hide = showFair(this.ctx, this.spec);
    fairs.set(this, hide);
    const close = open.call(this, l, here, seen);
    return () => {
      close();
      if (fairs.get(this) !== hide) return;
      hide();
      fairs.delete(this);
    };
  };
  P.of = function (l) {
    learn(this.ctx);
    const before = this.spec.people.length;
    staffStand(this.spec);
    fillWcs(this.spec, (r) => /wcs|women in/i.test(authoredGender(this.spec, r)?.role ?? ''));
    knowAuthored(this.spec);
    const had = this.people.get(l.level);
    if (had && this.spec.people.length > before) {
      const keep = this.keep;
      this.keep = keep ?? (() => true);
      narrow.call(this, had);
      this.keep = keep;
    }
    const f = of.call(this, l);
    for (const o of f.every ?? f.all) settle(this, o);
    return f;
  };
  P.narrow = function (f) {
    staffStand(this.spec);
    fillWcs(this.spec, (r) => /wcs|women in/i.test(authoredGender(this.spec, r)?.role ?? ''));
    narrow.call(this, f);
    for (const o of f.every ?? f.all) settle(this, o);
  };
  P.spawn = function (o) {
    settle(this, o);
    if (isMember(o.p) && o.p.anim !== 'sit' && this.ctx.services.interiors?.inside?.level === o.p.level) {
      const s = this.ctx.services.interiors.freeSpot?.(o.p.at, o.p.room);
      if (s && Math.abs(s.y - o.p.y) < 0.5 && authoredRoom(this.spec, o.p.level, s.at, s.y)?.room.id === o.p.room) { o.p.at = s.at; o.at.x = s.at[0]; o.at.z = s.at[1]; }
    }
    spawning = o; spawningIn = this.spec;
    try { spawn.call(this, o); } finally { spawning = null; spawningIn = null; }
  };
  P.rank = function (floors, me, ax, az, hold) {
    const list = [...floors];
    rank.call(this, list, me, ax, az, hold);
    for (const f of list) {
      let n = 0;
      for (const o of f.all) if (isHost(o.p)) { o.d = -100; n++; }
      if (n) f.quota = Math.max(f.quota, n);
    }
  };
  P.choose = function (f) { choose.call(this, f); keepHosts(this, f); };
  P.swap = function (f, me) { keepHosts(this, f); swap.call(this, f, me); };
  P.free = function (o) { return !isHost(o.p) && free.call(this, o); };
}

let spawning: One | null = null, spawningIn: HeroSpec | null = null;
export const placedSpec = () => spawningIn;
export const placedNow = () => spawning as Figure | null;

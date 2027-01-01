
import type { Building, Business, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, polyArea, rCenter, rectOf } from '../geom.ts';
import { isCirculation, normKind, tenantKind, useOf, type Kind } from '../kinds.ts';
import type { Door, Plan } from '../plan.ts';

const FITS: Record<'office' | 'lab', Kind[]> = {
  office: ['open_office', 'office', 'computer_lab', 'lab'],
  lab: ['lab', 'workshop', 'open_office', 'office', 'computer_lab'],
};
const RAW = /^(office|open_office|admin_suite|office_suite|executive_office|research_lab|lab|wet_lab|dry_lab|computer_lab|makerspace|workshop|high_bay_lab)$/;
const LET = /\b(suites?|tenants?|incubator|leasable|rentable|commercial)\b/i;
const KEPT = /\b(staff|shared|common|commons|cowork\w*|shell|raw|former|vacant|for lease|available|future|sublease|excess|management|manager|leasing|resident|faculty|grad\w*|teaching|security|maintenance|reception|copy|print|mail|storage|support|hot.?desk\w*|phone|undocumented)\b/i;
const MIN = 10, MAX = 700;

const STOP = /^(the|and|of|at|in|for|inc|llc|ltd|corp|corporation|co|company|group|pllc|pc|llp|labs?|center|centre|office|offices|suite|north|american?|america|international|research|innovation|technology|technologies|solutions|services|headquarters)$/;
const fold = (s: unknown) => String(s ?? '').replace(/²/g, ' squared ').replace(/³/g, ' cubed ').normalize('NFD').replace(/[̀-ͯ'’.]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const key = (s: unknown) => fold(s).replace(/ /g, '');
const words = (s: unknown) => fold(s).split(' ').filter((w) => w && !STOP.test(w));

export function sameFirm(a: unknown, b: unknown) {
  const x = key(a), y = key(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const A = words(a), B = words(b);
  if (!A.length || !B.length) return false;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  return s.join('').length >= 4 && s.every((w) => l.includes(w));
}

const levelOf = (t: Business) => Math.round(Number(t.level) || 0);
const tradeOf = (t: Business) => (/lab|workshop|maker/.test(String(t.layout ?? '')) ? 'lab' : 'office');
function isFirm(t: Business) {
  if (!t?.id || !t.name || !Array.isArray(t.at) || !Number.isFinite(t.at[0] + t.at[1])) return false;
  if (/whole_building|kiosk|mobile|street/.test(t.storefront ?? '')) return false;
  const k = tenantKind(t);
  return k === 'office' || ((k === 'bank' || k === 'clinic') && /office|lab/.test(String(t.layout ?? '')));
}
const suiteOf = (t: Business) => /(?:\b(?:suite|ste\.?|unit|room|rm\.?)\s*#?|#\s*)([a-z]?\d+[a-z]?|[a-z])\b/i.exec(String(t.address ?? ''))?.[1].toUpperCase();

export interface Seat { r: InteriorRoom; t: Business; was: { name?: string; tenant?: string }; name: string;   fresh: boolean }
const seats = new WeakMap<InteriorFloor, Seat[]>();
const byRoom = new WeakMap<InteriorRoom, Seat>();
export const suitesOn = (f: InteriorFloor): readonly Seat[] => seats.get(f) ?? [];
export const suiteIn = (r: InteriorRoom | undefined) => { const s = r && byRoom.get(r); return s?.fresh ? s : undefined; };
export const suiteDoor = (plan: Plan, d: Door) => !!suiteIn(plan.rooms[d.a]?.src);
const put = (r: InteriorRoom, name?: string, tenant?: string) => {
  if (name === undefined) delete r.name; else r.name = name;
  if (tenant === undefined) delete r.tenant; else r.tenant = tenant;
};

interface Spot { r: InteriorRoom; f: InteriorFloor; kind: Kind; area: number; at: XZ; let: boolean; taken: boolean;   through: number; lounge: boolean; open: boolean }

function access(f: InteriorFloor, kind: (r: InteriorRoom) => Kind, free: Set<InteriorRoom>) {
  const by = new Map(f.rooms.map((r) => [r.id, r])), near = new Map<InteriorRoom, InteriorRoom[]>(), exits: XZ[] = [];
  const wide = new Set<InteriorRoom>();
  const join = (a: InteriorRoom, b: InteriorRoom) => { (near.get(a) ?? near.set(a, []).get(a)!).push(b); };
  for (const o of f.openings) {
    if (o.kind === 'window') continue;
    if (o.kind === 'exit') { exits.push(o.at); continue; }
    const [a, b] = (o.between ?? []).map((id) => by.get(String(id)));
    if (a && b) { join(a, b); join(b, a); if (o.kind === 'open') { wide.add(a); wide.add(b); } }
  }
  const out = new Map<InteriorRoom, { through: number; lounge: boolean; open: boolean }>();
  const halls = f.rooms.filter((r) => isCirculation(kind(r)) && r.kind !== 'void' && !r.unit);
  const street = (r: InteriorRoom) => exits.some((p) => edgeDist(r.polygon, p[0], p[1]) < 0.6);
  if (!near.size) {
    for (const r of free) if (!street(r) && r.polygon[0].some((p, i, ring) => {
      const q = ring[(i + 1) % ring.length], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2;
      return halls.some((h) => edgeDist(h.polygon, x, z) < 0.4);
    })) out.set(r, { through: 0, lounge: false, open: false });
    return out;
  }
  const common = (r: InteriorRoom) => kind(r) === 'lounge' && !r.tenant && !r.unit && !r.home;
  const seen = new Set(halls);
  let ring = halls;
  for (let through = 0; ring.length; through++) {
    const next: InteriorRoom[] = [];
    for (let i = 0; i < ring.length; i++) for (const q of near.get(ring[i]) ?? []) {
      if (seen.has(q)) continue;
      if (common(q)) { seen.add(q); ring.push(q); }
      else if (free.has(q)) {
        seen.add(q); next.push(q);
        const n = near.get(q) ?? [];
        const gate = n.some((o) => /restroom|bathroom|stairs|elevator/.test(kind(o)) && (near.get(o)?.length ?? 0) < 2);
        if (!street(q) && !gate && !n.some((o) => o.tenant && !isCirculation(kind(o)))) out.set(q, { through, lounge: common(ring[i]), open: wide.has(q) });
      }
    }
    ring = next;
  }
  return out;
}

function breadth(r: InteriorRoom, area: number) {
  const ring = r.polygon[0];
  let side = 0;
  for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; side = Math.max(side, Math.hypot(q[0] - p[0], q[1] - p[1])); }
  return area / (side || 1);
}

function arrival(f: InteriorFloor, below: InteriorFloor | undefined, kind: (r: InteriorRoom) => Kind): XZ {
  const lobby = f.rooms.find((r) => kind(r) === 'lobby'), core = f.rooms.find((r) => kind(r) === 'elevator') ?? f.rooms.find((r) => kind(r) === 'stairs');
  const r = lobby ?? core;
  return r ? rCenter(rectOf(r.polygon[0])) : (f.links?.[0] ?? below?.links?.[0])?.at ?? rCenter(rectOf(f.rooms.flatMap((q) => q.polygon[0])));
}
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function seatSuites(L: InteriorLayout, b: Building, tenants: Business[] | undefined): InteriorLayout {
  const done: Seat[] = [];
  try {
    if (!tenants || tenants.length < 2 || !tenants.some(isFirm)) return L;
    if (tenants.filter((t) => tenantKind(t)).length < 2) return L;
    const kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
    const all = L.floors.flatMap((f) => f.rooms.filter((r) => r.kind !== 'void' && (r.tenant || r.name)).map((r) => ({ f, r })));
    const ids = new Set(tenants.flatMap((t) => [t.id, key(t.name)]));
    const seat = (f: InteriorFloor, r: InteriorRoom, t: Business, name: string, fresh: boolean) => {
      const s: Seat = { r, t, was: { name: r.name, tenant: r.tenant }, name, fresh };
      done.push(s); put(r, name, t.id); byRoom.set(r, s);
      (seats.get(f) ?? seats.set(f, []).get(f)!).push(s);
    };

    const waiting: Business[] = [];
    for (const t of tenants) {
      if (!isFirm(t) || waiting.some((q) => key(q.name) === key(t.name))) continue;
      if (all.some(({ r }) => r.tenant === t.id || key(r.tenant) === key(t.name) || (!r.tenant && key(r.name) === key(t.name)))) continue;
      const alias = all.filter(({ r }) => !r.unit && !r.home && !isCirculation(kind(r)) && !(r.tenant && (ids.has(r.tenant) || ids.has(key(r.tenant))))
        && [r.tenant, r.name].some((n) => n && (sameFirm(n, t.name) || (!!t.brand && sameFirm(n, t.brand)))));
      if (alias.length) {
        for (const { f, r } of alias) seat(f, r, t, r.name && key(r.name) !== key(r.tenant) ? r.name : t.name, false);
        continue;
      }
      waiting.push(t);
    }
    if (!waiting.length) return L;

    const offices = useOf(b, tenants, polyArea(b.polygon)) === 'office';
    const spots: Spot[] = [];
    for (const f of L.floors) {
      if (f.basement) continue;
      const free = f.rooms.filter((r) => !r.name && !r.tenant && !r.unit && !r.home && !r.space && !r.furniture?.length && RAW.test(r.kind)
        && !KEPT.test(r.use ?? '') && (LET.test(r.use ?? '') || (offices && !r.use && !r.verified)));
      if (!free.length) continue;
      const ways = access(f, kind, new Set(free));
      for (const r of free) {
        const area = polyArea(r.polygon), way = ways.get(r);
        if (way && area >= MIN && area <= MAX && breadth(r, area) >= 1.8) spots.push({ r, f, kind: kind(r), area, at: rCenter(rectOf(r.polygon[0])), let: LET.test(r.use ?? ''), taken: false, ...way });
      }
    }
    if (!spots.length) return L;

    const take = (t: Business, s: Spot) => { s.taken = true; seat(s.f, s.r, t, t.name, true); };
    const home = (t: Business) => L.floors.reduce((a, f) => (Math.abs(f.level - levelOf(t)) < Math.abs(a.level - levelOf(t)) ? f : a));
    const away = (t: Business, f: InteriorFloor) => Math.abs(L.floors.indexOf(f) - L.floors.indexOf(home(t)));

    let rest = waiting.filter((t) => {
      const n = suiteOf(t), s = n && spots.find((q) => !q.taken && !q.through && String(q.r.number ?? '').toUpperCase() === n);
      if (s) take(t, s);
      return !s;
    });

    const major = (t: Business) => !!t.brand || /headquarters|innovation center|research (and|&) development|r&d center/i.test(t.name) || /channel|raised/.test(t.sign?.style ?? '');
    const shared = (t: Business) => tenants.some((q) => q !== t && Array.isArray(q.at) && gap(q.at, t.at) < 4);
    const from = new Map(L.floors.map((f, i) => [f, arrival(f, L.floors[i - 1], kind)]));
    const misfit = (t: Business, s: Spot) => {
      const trade = tradeOf(t), rank = FITS[trade].indexOf(s.kind);
      if (rank < 0) return Infinity;
      if (trade === 'lab') return /\blab/i.test(s.r.use ?? '') ? 0 : [0, 1, 5, 6, 6][rank];
      return [0, 0.3, 3, 6][rank];
    };
    const cost = (t: Business, s: Spot) => {
      const size = Math.abs(Math.log(s.area / (major(t) ? 400 : 130))) * 3 + (breadth(s.r, s.area) < 2.8 ? 3 : 0) + (s.open ? 1.5 : 0);
      const far = shared(t) ? gap(s.at, from.get(s.f)!) / 25 : inPoly(s.r.polygon, t.at[0], t.at[1]) ? -4 : gap(s.at, t.at) / 12;
      return misfit(t, s) + size + far + (s.let ? 0 : 1) + (s.r.number ? -0.5 : 0) + (s.lounge ? 0.5 : 0) + s.through * 2 + away(t, s.f) * 4;
    };
    const pass = (who: (t: Business) => boolean, may: (t: Business, s: Spot) => boolean) => {
      const pairs: { t: Business; s: Spot; c: number }[] = [];
      for (const t of rest) if (who(t)) for (const s of spots) if (!s.taken && may(t, s)) { const c = cost(t, s); if (c < Infinity) pairs.push({ t, s, c }); }
      pairs.sort((p, q) => p.c - q.c);
      const placed = new Set<Business>();
      for (const { t, s } of pairs) if (!s.taken && !placed.has(t)) { placed.add(t); take(t, s); }
      rest = rest.filter((t) => !placed.has(t));
    };
    rest.sort((p, q) => p.name.localeCompare(q.name));
    const own = (s: Spot) => !s.through, any = () => true;
    pass(major, (t, s) => own(s) && !away(t, s.f));
    pass(any, (t, s) => own(s) && !away(t, s.f));
    pass(any, (_, s) => own(s));
    pass(any, any);
  } catch (err) {
    console.warn(`[interiors] could not seat suites in ${b?.id}`, err);
    for (const s of done) { put(s.r, s.was.name, s.was.tenant); byRoom.delete(s.r); }
    for (const f of L?.floors ?? []) seats.delete(f);
  }
  return L;
}

export function veilSuites(L: InteriorLayout) {
  for (const f of L.floors) for (const s of seats.get(f) ?? []) {
    put(s.r, s.was.name, s.was.tenant);
    queueMicrotask(() => put(s.r, s.name, s.t.id));
  }
}
export function unveilSuites(L: InteriorLayout, plan: Plan) {
  for (const f of L.floors) for (const s of seats.get(f) ?? []) put(s.r, s.name, s.t.id);
  if (!seats.has(plan.floor)) return;
  for (const r of plan.rooms) {
    const s = byRoom.get(r.src);
    if (s) r.label = r.src.number && !s.name.includes(String(r.src.number)) ? `${r.src.number} ${s.name}` : s.name;
  }
}

export const firmName = (n: string) => n.replace(/,?\s+(inc\.?|incorporated|llc|l\.l\.c\.|ltd\.?|corp\.?|corporation|co\.|pllc|p\.c\.|llp|lp)$/i, '').trim() || n;

export function shortName(t: Business, max = 24) {
  let n = firmName(t.name).replace(/\s*\(.*\)$/, '');
  if (n.length <= max) return n;
  n = n.replace(/Research (and|&) Development( Center)?/i, 'R&D').replace(/North American? /i, '').replace(/International /i, '').replace(/Headquarters/i, 'HQ').replace(/Professional Services/i, '').trim();
  if (n.length <= max) return n;
  if (t.brand && t.brand.length <= max) return t.brand;
  const w = n.split(' ');
  while (w.length > 1 && w.join(' ').length > max) w.pop();
  while (w.length > 1 && /^(and|&|of|for|the)$/i.test(w[w.length - 1])) w.pop();
  return w.join(' ');
}

export function suiteWay(r: InteriorRoom, area: number) {
  const s = suiteIn(r);
  return s && { name: shortName(s.t), score: 5 + Math.min(6, area / 50) };
}

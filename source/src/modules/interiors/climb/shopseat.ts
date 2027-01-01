import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { isWayIn, seatedExit } from '../gen/exitseat.ts';
import { fitExits } from '../gen/exitseat-fit.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { clamp, edgeDist, inPoly, inRect, rArea, rectOf, segDist, type Rect } from '../geom.ts';
import { isCirculation, tenantKind, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, isBackstage, type Exit, type PRoom } from '../plan.ts';
import { doorY } from '../threshold.ts';
import { Face, Sheet, gap, isPublic, type Room, type Span } from './shopseat-floor.ts';

const KEPT = new Set(['osm:relation/1865334', 'osm:way/742693635', 'osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791', 'osm:way/621872387']);
const VENUE = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'laundry', 'fitness', 'clinic']);
const SPARE = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'clinic', 'lounge', 'office', 'open_office']);
const VACANT = /vacant|former|available|for lease|to let|unleased|commercial|retail|storefront|tenant|flex/i;
const EMPTY = /vacant|former|available|for lease|to let|unleased/i;

interface Detail { front?: number[]; exact?: boolean; form?: string; signAt?: number[] }
const detail = (t: Business) => (t as Business & { detail?: Detail }).detail;
function frontOf(t: Business): [XZ, XZ] | undefined {
  const d = detail(t), f = d?.front;
  return d?.exact && d.form !== 'wall' && Array.isArray(f) && f.length === 4 && f.every(Number.isFinite) ? [[f[0], f[1]], [f[2], f[3]]] : undefined;
}
const offFront = (t: Business, p: XZ) => { const f = frontOf(t); return f ? segDist(p[0], p[1], f[0], f[1]).d : Infinity; };
const alike = (s: string | undefined, t: Business) => (s === t.id ? 3 : Math.max(nameMatch(s, t.name), nameMatch(s, t.brand), nameMatch(s, t.id?.replace(/-/g, ' '))));
const onStreet = (t: Business) => !!t && Array.isArray(t.at) && !!tenantKind(t) && !Math.round(Number(t.level) || 0) && !/interior|kiosk|mobile|upper|basement/.test(t.storefront ?? '');

function named(e: Entrance, ts: Business[]) {
  if (!e?.name || !isWayIn(e)) return undefined;
  let best: Business | undefined, top = e.kind === 'storefront' ? 0 : 1;
  for (const t of ts) { const s = alike(e.name, t); if (s > top) { top = s; best = t; } }
  return best;
}

const renamed = new WeakMap<Entrance, Entrance>();
const relabel = (e: Entrance, name: string | undefined) => { let n = renamed.get(e); if (!n) renamed.set(e, (n = { ...e, name })); return n; };

export function nameDoors(b: Building, list: Entrance[], tenants: Business[] | undefined, find?: (name: string) => Business | undefined): Entrance[] {
  if (!tenants?.length || list.length < 2 || KEPT.has(b.id)) return list;
  try {
    if (find && tenants.length === 1 && onStreet(tenants[0])) {
      const t = tenants[0], own = list.find((e) => named(e, tenants));
      const stray = own && list.find((e) => {
        if (!e.name || e.kind !== 'storefront' || named(e, tenants)) return false;
        const o = find(e.name) ?? find(e.name.replace(/\s*&\s*/g, '&'));
        return !!o && o.buildingId !== b.id && Array.isArray(o.at) && gap(o.at, e.at) < 8;
      });
      return stray ? list.map((e) => (e === stray ? relabel(e, t.name) : e)) : list;
    }
    if (tenants.length < 2) return list;
    if (!tenants.some((t) => detail(t)?.exact)) return list;
    const ts = tenants.filter((t) => onStreet(t) && frontOf(t));
    if (ts.length < 2) return list;
    const astray = list.flatMap((e) => {
      const t = named(e, ts);
      if (!t || offFront(t, e.at) < 3) return [];
      const here = ts.find((q) => offFront(q, e.at) < 2);
      return here ? [{ e, t, here }] : [];
    });
    const fix = new Map<Entrance, Entrance>();
    for (const a of astray) {
      const o = astray.find((q) => q.t === a.here);
      if (!o) continue;
      fix.set(a.e, relabel(a.e, o.e.name));
    }
    const out = fix.size ? list.map((e) => fix.get(e) ?? e) : list;
    const lobby = lobbyDoor(b, out, tenants);
    return lobby ? [...out, lobby] : out;
  } catch { return list; }
}

const lobbies = new WeakMap<Building, Entrance>();
function lobbyDoor(b: Building, list: Entrance[], tenants: Business[]) {
  if (!b.interiorId || list.length < 3) return undefined;
  const host = tenants.find((t) => !tenantKind(t) && (detail(t) as { layout?: string } | undefined)?.layout === 'lobby' && frontOf(t));
  if (!host || list.some((e) => e.kind !== 'storefront' || offFront(host, e.at) < 1)) return undefined;
  const ts = tenants.filter((t) => onStreet(t) && frontOf(t));
  if (!list.every((e) => { const t = named(e, ts); return t && offFront(t, e.at) < 2; })) return undefined;
  let e = lobbies.get(b);
  if (!e) {
    const [a, z] = frontOf(host)!, yaw = list[0].yaw, [x, w] = yawForward(yaw);
    lobbies.set(b, (e = { at: [(a[0] + z[0]) / 2 + x * 0.5, (a[1] + z[1]) / 2 + w * 0.5], yaw, name: `${b.name ?? host.name} lobby`, width: 1.8, height: 2.3, door: 'glass' }));
  }
  return e;
}

interface Claim { e: Entrance; t: Business }
interface Pin { e: Entrance; id: string }
const pinned = new WeakMap<InteriorFloor, Pin[]>();
export function shopExit(P: Plan, e: Entrance | undefined): Exit | undefined {
  const pins = e && pinned.get(P.floor);
  const pin = pins && pins.find((q) => gap(q.e.at, e!.at) < 0.05);
  if (!pin) return undefined;
  const at = P.frame.toLocal(e!.at[0], e!.at[1]);
  let best: Exit | undefined;
  for (const x of P.exits) if (landIn(P, x).src.id === pin.id && (!best || gap(x.door.at, at) < gap(best.door.at, at))) best = x;
  return best;
}

function arrival(P: Plan, e: Entrance, mine?: (r: PRoom) => boolean): Exit | undefined {
  const tied = shopExit(P, e) ?? seatedExit(P, e);
  if (tied || !P.exits.length) return tied;
  const far = P.exits.every((q) => exitGap(q, e) > 15), W = (q: Exit) => gap(e.at, P.frame.toWorld(q.door.at[0], q.door.at[1]));
  const rank = (q: Exit) => { const k = P.rooms[q.door.a].kind; return (far ? W(q) + (isCirculation(k) ? -6 : isBackstage(k) ? 10 : 0) : exitGap(q, e)) + ((doorY(e) ?? 0) === (doorY(q.out) ?? 0) ? 0 : 5); };
  const x = P.exits.reduce((m, q) => (rank(q) < rank(m) ? q : m));
  return (mine && P.exits.find((q) => rank(q) === rank(x) && mine(landIn(P, q)))) || x;
}
const landIn = (P: Plan, x: Exit) => P.rooms[P.roomAt(...(x.land ?? x.spot))] ?? P.rooms[x.door.a];

class Site {
  L: InteriorLayout; i: number; b: Building; ents: Entrance[]; tenants: Business[]; ts: Business[]; claims: Claim[];
  constructor(L: InteriorLayout, i: number, b: Building, ents: Entrance[], tenants: Business[], claims: Claim[]) {
    this.L = L; this.i = i; this.b = b; this.ents = ents; this.tenants = tenants; this.ts = tenants.filter(onStreet); this.claims = claims;
  }
  owner(r: { tenant?: string; name?: string }) {
    if (!r.tenant) return undefined;
    return this.tenants.find((t) => t.id === r.tenant || t.name === r.tenant) ?? this.tenants.find((t) => alike(r.tenant, t) >= 2);
  }
  holds(r: { tenant?: string; name?: string }, t: Business) { return r.tenant ? this.owner(r) === t : alike(r.name, t) >= 2; }
  with(f: InteriorFloor): InteriorLayout { const floors = this.L.floors.slice(); floors[this.i] = f; return { ...this.L, floors }; }
  probe(f: InteriorFloor) {
    const g = { ...f }, L = this.with(g);
    if (pinned.has(f)) pinned.set(g, pinned.get(f)!);
    fitExits(this.b, L, this.ents, false, false, () => []);
    return new Plan(L, this.i, this.b, frameFor(g, footprintOf(this.b)), this.ents, false);
  }
  into(P: Plan, c: Claim, lenient = false) { const x = arrival(P, c.e, lenient ? (r) => this.holds(r.src, c.t) : undefined); return x && landIn(P, x); }
  right(P: Plan, c: Claim, lenient = false) {
    const r = this.into(P, c, lenient);
    if (!r || this.holds(r.src, c.t)) return true;
    if (r.src.tenant || !isCirculation(r.kind) || r.area >= 40) return false;
    const next = r.doors.filter((d) => d.b >= 0).map((d) => P.rooms[d.a === r.i ? d.b : d.a]);
    return next.some((q) => this.holds(q.src, c.t)) && !next.some((q) => { const o = this.owner(q.src); return o && o !== c.t && tenantKind(o); });
  }
  sheet(f: InteriorFloor) { return new Sheet(this.L, f, frameFor(f, footprintOf(this.b))); }
  main(S: Sheet, t: Business) { return S.rooms.filter((q) => this.holds(q.r, t) && isPublic(q) && !isCirculation(q.kind)).sort((m, n) => +!!n.r.tenant - +!!m.r.tenant || n.area - m.area); }
  back(S: Sheet, t: Business) { return S.rooms.filter((q) => q.r.tenant && this.owner(q.r) === t && !isPublic(q)); }
  vacant(q: Room) {
    if (!SPARE.has(q.kind) || q.area < 25) return false;
    if (q.r.tenant) return !this.owner(q.r) && EMPTY.test(q.r.tenant);
    return q.r.name ? VACANT.test(q.r.name) : true;
  }
  foreign(r: { tenant?: string }, t?: Business) { return !!r.tenant && (!t || this.owner(r) !== t) && (!!this.owner(r) || !EMPTY.test(r.tenant)); }
  shopOf(r: { tenant?: string; name?: string }) {
    if (r.tenant) { const o = this.owner(r); return o ? (tenantKind(o) ? o.id : undefined) : EMPTY.test(r.tenant) ? undefined : r.tenant; }
    return r.name ? this.ts.find((t) => alike(r.name, t) >= 2)?.id : undefined;
  }
}

export function reseatShops(L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[] | undefined): InteriorLayout {
  if (!tenants?.length || KEPT.has(b.id) || L.provenance?.status !== 'inferred') return L;
  try {
    const ts = tenants.filter(onStreet), per = new Map<InteriorFloor, Claim[]>();
    for (const e of ents) {
      const t = named(e, ts);
      if (!t || tenantKind(t) === 'office' || (ts.length === 1 && (t.storefront === 'whole_building' || alike(b.name, t) >= 2))) continue;
      const f = entryFloor(L, ents, e, b.entrances);
      if (f.basement || f.under?.length || f.rooms.some((r) => r.home)) continue;
      per.set(f, [...(per.get(f) ?? []), { e, t }]);
    }
    let out = L;
    const g0 = groundFloor(L), court = new Site(L, L.floors.indexOf(g0), b, ents, tenants, []);
    const opened = L.looks ? g0 : arcade(court, g0);
    if (opened !== g0) { out = court.with(opened); const c = per.get(g0); if (c) { per.delete(g0); per.set(opened, c); } }
    for (const [f, claims] of per) {
      const site = new Site(out, out.floors.indexOf(f), b, ents, tenants, claims);
      const g = mendFloor(site, f);
      if (g !== f) out = site.with(g);
    }
    return out;
  } catch (err) { console.warn(`[interiors] could not seat shops in ${b.id}`, err); return L; }
}

const lost = (P: Plan) => P.rooms.filter((r) => !r.reached && r.area > 4).reduce((s, r) => s + r.area, 0);
const beside = (P: Plan, r: PRoom) => r.doors.filter((d) => d.b >= 0).map((d) => P.rooms[d.a === r.i ? d.b : d.a]);

function commons(site: Site, P: Plan) {
  const part = new Map<string, number>(), offHall = new Set<string>(), seen = new Set<PRoom>();
  const open = (r: PRoom) => !site.shopOf(r.src);
  for (const r of P.rooms) {
    if (!open(r)) continue;
    if (beside(P, r).some((q) => open(q) && isCirculation(q.kind))) offHall.add(r.src.id);
    if (seen.has(r)) continue;
    const todo = [r];
    seen.add(r);
    for (const q of todo) {
      part.set(q.src.id, r.i);
      for (const n of beside(P, q)) if (!seen.has(n) && open(n)) { seen.add(n); todo.push(n); }
    }
  }
  return { part, offHall };
}

function strands(site: Site, P: Plan, Q: Plan, here: (e: Entrance) => boolean) {
  const a = commons(site, P), b = commons(site, Q), joined = new Map<number, number>();
  for (const r of Q.rooms) {
    const id = r.src.id, was = a.part.get(id), is = b.part.get(id);
    if (was === undefined || is === undefined) continue;
    if (a.offHall.has(id) && !b.offHall.has(id)) return true;
    if ((joined.get(was) ?? is) !== is) return true;
    joined.set(was, is);
  }
  return site.ents.some((e) => {
    if (site.claims.some((c) => c.e === e) || !here(e)) return false;
    const x = arrival(P, e), y = arrival(Q, e);
    return !!x && !!y && a.part.has(landIn(P, x).src.id) && !b.part.has(landIn(Q, y).src.id);
  });
}

function mendFloor(site: Site, f: InteriorFloor): InteriorFloor {
  const S0 = site.sheet(f);
  const doubtful = site.claims.filter((c) => {
    const mine = site.main(S0, c.t);
    if (!mine.length) return false;
    const A = new Face(S0.F, c.e.yaw), p = S0.to(c.e.at), v = S0.verge(A, A.u(p), A.v(p));
    return [-3, 0, 3].some((o) => { const q = S0.at(A.at(A.u(p) + o, v + 1.5)); return o ? !!q && !site.holds(q.r, c.t) : !q || !site.holds(q.r, c.t); });
  });
  if (!doubtful.length) return f;
  let P = site.probe(f), now = f;
  const wrong = (Q: Plan, lenient = false) => site.claims.filter((c) => Q.rooms.some((r) => site.holds(r.src, c.t) && !isBackstage(r.kind)) && !site.right(Q, c, lenient));
  const dressed = !!site.L.looks;
  let bad = dressed ? [] : wrong(P, true);
  const ties = wrong(P).filter((c) => !bad.includes(c));
  const aside = (Q: Plan, c: Claim) => { const x = arrival(Q, c.e); return !!x && site.holds(landIn(Q, x).src, c.t) && gap(Q.frame.toWorld(x.door.at[0], x.door.at[1]), c.e.at) > 3; };
  const shunted = doubtful.filter((c) => aside(P, c));
  if (!bad.length && !shunted.length) return f;
  const floorOf = (L: InteriorLayout, e: Entrance) => L.floors.indexOf(entryFloor(L, site.ents, e, site.b.entrances));
  const attempt = (how: (S: Sheet) => boolean, near?: Claim) => {
    const S = site.sheet(now);
    S.pins = (pinned.get(now) ?? []).slice();
    if (!how(S)) return false;
    const g = S.result(), L = site.with(g);
    pinned.set(g, S.pins);
    if (site.ents.some((e) => floorOf(L, e) !== floorOf(site.with(now), e))) return false;
    const Q = site.probe(g), left = wrong(Q).filter((c) => !ties.includes(c) || !site.right(Q, c, true));
    if ((near ? aside(Q, near) || !site.right(Q, near) || left.length > bad.length : left.length >= bad.length) || left.some((c) => !bad.includes(c)) || lost(Q) > lost(P) + 5 || strands(site, P, Q, (e) => floorOf(L, e) === site.i)) return false;
    now = g; P = Q; bad = left;
    return true;
  };
  if (bad.length > 1) attempt((S) => relay(site, S, bad));
  for (const c of bad.slice()) {
    if (!bad.includes(c)) continue;
    const was = site.into(P, c)!.src.id;
    for (const how of [absorb, reopen, extend, trade]) if (attempt((S) => how(site, S, c, was, P))) break;
  }
  for (const c of shunted) if (aside(P, c)) attempt((S) => turn(site, S, c), c);
  return now;
}

function behind(S: Sheet, c: Claim, was: string) {
  const A = new Face(S.F, c.e.yaw), p = S.to(c.e.at), u = A.u(p), v = S.verge(A, u, A.v(p));
  return { A, p, u, v, q: (Number.isNaN(v) ? undefined : S.at(A.at(u, v + 1.5))) ?? S.get(was), into: S.get(was) };
}
const single = (site: Site, S: Sheet, t: Business) => { const m = site.main(S, t); return m.length === 1 && S.free(m[0]) && VENUE.has(m[0].kind) ? m[0] : undefined; };

function absorb(site: Site, S: Sheet, c: Claim, was: string, P: Plan) {
  const own = single(site, S, c.t), { q } = behind(S, c, was);
  if (!own || !q || q === own || !S.free(q) || site.foreign(q.r)) return false;
  const touch = S.shared(own, q).reduce((s, e) => s + e.len, 0);
  if (touch < 3) return false;
  const box = rectOf([...own.p[0], ...q.p[0]]), fill = (own.area + q.area) / rArea(box), was0 = own.area / rArea(own.box);
  const ring = q.p[0].reduce((s, a, i) => s + gap(a, q.p[0][(i + 1) % q.p[0].length]), 0);
  const wraps = site.vacant(q) && (touch > ring * 0.4 || (fill > 0.85 && fill > was0 + 0.1));
  const others = site.ents.some((e) => e !== c.e && !site.claims.some((k) => k.e === e) && edgeDist(q.p, ...S.to(e.at)) < 8);
  const porch = S.hall(q) && !others && !S.around(q).some((n) => site.foreign(n.b.r, c.t)) && q.area < 70 && q.area < own.area * 0.5 && fill > 0.85 && !S.around(q).some((n) => S.core(n.b) || (S.hall(n.b) && n.e.len > 1.5));
  if (!wraps && !porch) return false;
  const stood = P.rooms.find((r) => r.src.id === q.r.id);
  const served = porch && stood ? beside(P, stood).filter((r) => r.src.id !== own.r.id && !site.shopOf(r.src)).map((r) => r.src.id) : [];
  for (const o of S.ops) if (o.o.between?.includes(q.r.id)) o.o = { ...o.o, between: o.o.between.map((i) => (i === q.r.id ? own.r.id : i)) };
  if (!S.recut([own, q], [{ r: own.r, at: [box] }])) return false;
  for (const id of served) {
    S.ops = S.ops.filter((o) => !(o.o.between?.includes(id) && o.o.between.includes(own.r.id)));
    if (!rehome(site, S, id, c.t)) return false;
  }
  const now = S.get(own.r.id)!;
  S.close(now);
  S.unexit([now]);
  return S.exitInto(now, c.e);
}

function rehome(site: Site, S: Sheet, id: string, t: Business) {
  const m = S.get(id);
  if (!m) return false;
  if (S.doorsOf(m).some((o) => o.o.between!.some((i) => { const n = S.get(i); return n && n !== m && !site.shopOf(n.r); }))) return true;
  const halls = S.rooms.filter((h) => S.hall(h));
  const by = S.around(m).filter((n) => S.hall(n.b) && n.e.len >= 1.6).sort((a, b) => b.e.len - a.e.len)[0];
  if (by) { S.door(by.b, m, by.e, { width: 1 }); return true; }
  const backs = site.back(S, t).filter((q) => S.free(q) && !washroom(q.kind));
  const R = m.p[0];
  for (let i = 0; i < R.length; i++) {
    const a = R[i], b = R[(i + 1) % R.length], L = gap(a, b);
    if (L < 1.8 || (Math.abs(a[0] - b[0]) > 0.1 && Math.abs(a[1] - b[1]) > 0.1)) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, mid: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const out = inPoly(m.p, mid[0] - dz * 0.3, mid[1] + dx * 0.3) ? -1 : 1;
    const at = (k: number, w: number): XZ => [a[0] + dx * k - dz * out * w, a[1] + dz * k + dx * out * w];
    for (const h of halls) for (const e of S.shared(m, h)) {
      const k0 = segDist(e.a[0], e.a[1], a, b), k1 = segDist(e.b[0], e.b[1], a, b);
      if (k0.d > 0.3 || k1.d > 0.3) continue;
      const lo = Math.min(k0.t, k1.t) * L, hi = Math.max(k0.t, k1.t) * L;
      const s0 = clamp(lo - (2.4 - e.len), 0, L), s1 = Math.min(L, Math.max(hi, s0 + 2.4));
      if (s1 - s0 < 1.8) continue;
      let w = 0.5;
      while (w < 2 && S.at(at((lo + hi) / 2, w + 0.25)) === h) w += 0.25;
      const across = (k: XZ) => ((k[1] - a[1]) * dx - (k[0] - a[0]) * dz) * out;
      w = h.p[0].map(across).find((d) => d > w - 0.1 && d < w + 0.3) ?? w;
      const taken = new Set<Room>();
      let ok = true;
      for (let k = s0 + 0.2; k < s1; k += 0.3) for (const d of [0.2, w - 0.2]) {
        const r = S.at(at(k, d));
        if (r === h) continue;
        if (r && backs.includes(r)) taken.add(r); else ok = false;
      }
      if (!ok || !taken.size || !S.recut([h, ...taken], [{ r: h.r, at: [rectOf([at(s0, 0), at(s1, w)])] }], undefined, undefined, undefined, true)) continue;
      const hall = S.get(h.r.id)!, e2 = S.shared(hall, m)[0];
      if (!e2 || e2.len < 1.6) return false;
      S.door(hall, m, e2, { width: 1 });
      return true;
    }
  }
  return false;
}

function reopen(site: Site, S: Sheet, c: Claim, was: string) {
  const own = single(site, S, c.t), p = S.to(c.e.at), q = S.get(was);
  if (!own || !q || site.foreign(q.r) || S.hall(q) || S.core(q) || q.r.unit || edgeDist(own.p, p[0], p[1]) > 3.5) return false;
  S.unexit([own]);
  return S.exitInto(own, c.e);
}

function extend(site: Site, S: Sheet, c: Claim, was: string, P: Plan) {
  const own = single(site, S, c.t), { A, u, v, q } = behind(S, c, was);
  if (!own || !q || q === own || Number.isNaN(v)) return false;
  const soft = (r: Room | undefined) => !!r && (r === own || (S.free(r) && !r.r.tenant && ((r.kind === 'corridor' && S.hall(r)) || (!r.r.name && (r.kind === 'storage' || r.kind === 'mechanical')))));
  if (!soft(q)) return false;
  const o = A.span(own.box);
  if (o.v0 > v + 2 || Math.min(Math.abs(o.u0 - u), Math.abs(o.u1 - u)) > 6) return false;
  const dir = u > o.u1 ? 1 : -1, from = dir > 0 ? o.u1 : o.u0, fr = frontOf(c.t);
  let end = u + dir * 2.5;
  if (fr) end = dir > 0 ? Math.max(end, A.u(S.to(fr[0])), A.u(S.to(fr[1]))) : Math.min(end, A.u(S.to(fr[0])), A.u(S.to(fr[1])));
  let s = from + dir * 0.3;
  const reach = (s: number) => soft(S.at(A.at(s, v + 1)));
  while (reach(s) && (s - end) * dir < 0) s += dir * 0.25;
  while (reach(s) && (s - end) * dir < 3) s += dir * 0.25;
  const last = S.at(A.at(s - dir * 0.3, v + 1));
  if (!last || (s - u) * dir < 1.5) return false;
  const lb = A.span(last.box), edge = dir > 0 ? lb.u1 : lb.u0;
  if (!S.hall(last) && Math.abs(edge - s) < 1) s = edge;
  const u0 = Math.min(from, s), u1 = Math.max(from, s);
  const mine = arrival(P, c.e)?.door, kept: XZ[] = [];
  for (const d of P.doors) {
    const at = S.to(P.frame.toWorld(d.at[0], d.at[1]));
    if (d === mine || A.u(at) < u0 - 0.5 || A.u(at) > u1 + 0.5) continue;
    const ends = [d.a, d.b].filter((i) => i >= 0).map((i) => S.get(P.rooms[i].src.id));
    if (ends.includes(own) || (d.b >= 0 && ends.every(soft) && ends.some((r) => !S.hall(r!)))) continue;
    kept.push(at);
  }
  const stop = Math.min(o.v1, ...kept.map((k) => A.v(k) - 1.2));
  const row = (d: number) => {
    for (let k = u0 + 0.3; k < u1; k += 0.5) if (!soft(S.at(A.at(k, d)))) return false;
    return [[u0 + 0.3, u0 - 0.3], [u1 - 0.3, u1 + 0.3]].every(([i, j]) => { const r = S.at(A.at(i, d)); return !r || !S.hall(r) || S.at(A.at(j, d)) !== r; });
  };
  let d = v + 1;
  if (!row(d)) return false;
  while (d < stop && row(d)) d += 0.25;
  d = Math.min(d, stop);
  const marks = S.rooms.flatMap((r) => r.p[0].filter((k) => A.u(k) > u0 - 0.5 && A.u(k) < u1 + 0.5).map((k) => A.v(k))).filter((m) => m <= d + 0.3 && m > d - 1.5);
  const back = o.v1 - d < 1 && stop >= o.v1 ? o.v1 : marks.length ? Math.max(...marks) : d;
  if (back - v < 5) return false;
  const cut = A.rect({ u0, u1, v0: v - 1, v1: back });
  const pool = S.rooms.filter((r) => r === own || (soft(r) && r.box.x0 < cut.x1 - 0.2 && r.box.x1 > cut.x0 + 0.2 && r.box.z0 < cut.z1 - 0.2 && r.box.z1 > cut.z0 + 0.2));
  const others = S.ops.filter((k) => { const r = k.o.kind === 'exit' && S.exitRoom(k); return r && r !== own && !inRect(cut, k.at[0], k.at[1], 1.5); });
  const plots = [{ r: own.r, at: [cut] }];

  let tail: Room['r'] | undefined;
  if (o.v1 - back >= 4 && (u1 - u0 + o.u1 - o.u0) * (back - o.v0) >= own.area * 0.8 && !site.back(S, c.t).length && own.area > rArea(own.box) * 0.95) {
    const rest = A.rect({ u0: o.u0, u1: o.u1, v0: back, v1: o.v1 + 1 });
    const n = S.at(A.at((o.u0 + o.u1) / 2, o.v1 + 0.5)), nb = n && A.span(n.box);
    if (n && nb && site.vacant(n) && S.free(n) && Math.abs(nb.u0 - o.u0) < 0.5 && Math.abs(nb.u1 - o.u1) < 0.5 && Math.abs(nb.v0 - o.v1) < 0.5) { pool.push(n); plots.push({ r: n.r, at: [rest] }); }
    else { tail = { id: S.uid(own.r.id), kind: 'storage', polygon: [], finish: 'service' }; plots.push({ r: tail, at: [rest] }); }
  }
  if (!S.recut(pool, plots, undefined, undefined, undefined, true)) return false;
  const now = S.get(own.r.id)!;
  if (others.some((k) => S.exitRoom(k) === now)) return false;
  const before = P.rooms.find((r) => r.src.id === own.r.id);
  if (before && !S.doorsOf(now).length) for (const d of before.doors) {
    const n = d.b >= 0 ? S.get(P.rooms[d.a === before.i ? d.b : d.a].src.id) : undefined, at = S.to(P.frame.toWorld(d.at[0], d.at[1]));
    const e = n && S.shared(now, n).find((w) => w.len >= 1.6);
    if (!n || !e) continue;
    const m = 0.8 / e.len;
    S.door(now, n, e, { width: 1.1, t: clamp(segDist(at[0], at[1], e.a, e.b).t, m, 1 - m) });
    break;
  }
  S.connect();
  const left = tail && S.get(tail.id);
  if (left && !S.doorsOf(left).length) S.door(now, left, undefined, { width: 1 });
  S.unexit([now]);
  return S.exitInto(now, c.e);
}

const SERVICE = new Set<Kind>(['restroom', 'bathroom', 'storage', 'mechanical', 'kitchen', 'kitchen_pro']);
const washroom = (k: Kind) => k === 'restroom' || k === 'bathroom';

function turn(site: Site, S: Sheet, c: Claim) {
  const m = site.main(S, c.t), own = m.length === 1 ? m[0] : undefined;
  if (!own || !VENUE.has(own.kind) || !S.free(own, true)) return false;
  const A = new Face(S.F, c.e.yaw), p = S.to(c.e.at), u = A.u(p), v = S.verge(A, u, A.v(p));
  if (Number.isNaN(v)) return false;
  const cell = (u: number, v: number) => S.at(A.at(u, v));
  const back = (q: Room | undefined): q is Room => !!q && SERVICE.has(q.kind) && !q.r.name && !q.r.tenant && !q.r.use && S.free(q);
  const first = cell(u, v + 1), o = A.span(own.box);
  if (!back(first) || Math.abs(o.v0 - v) > 1) return false;
  const f = A.span(first.box), side = Math.abs(f.u0 - o.u1) < 0.3 ? 1 : Math.abs(f.u1 - o.u0) < 0.3 ? -1 : 0;
  if (!side) return false;
  const strip: Room[] = [];
  for (let d = v + 0.5; d < o.v1 - 0.3;) {
    const q = cell((f.u0 + f.u1) / 2, d);
    if (!back(q) || strip.includes(q)) return false;
    const s = A.span(q.box);
    if (Math.abs(s.u0 - f.u0) > 0.3 || Math.abs(s.u1 - f.u1) > 0.3 || s.v1 > o.v1 + 0.5 || q.area < rArea(q.box) * 0.97) return false;
    if (S.doorsOf(q).some((k) => k.o.between!.some((i) => { const n = S.get(i); return n && n !== own && !back(n); }))) return false;
    strip.push(q); d = s.v1 + 0.3;
  }
  const u0 = Math.min(o.u0, f.u0), u1 = Math.max(o.u1, f.u1), W = u1 - u0;
  if (site.ents.some((e) => e !== c.e && isWayIn(e) && strip.some((q) => edgeDist(q.p, ...S.to(e.at)) < 2))) return false;
  const rear = S.around(own).filter((n) => n.e.len >= 1.6 && A.span(n.b.box).v0 > o.v1 - 1).sort((m, n) => n.e.len - m.e.len)[0]?.b;
  const onward = rear && S.joined(own, rear) ? rear : undefined;
  const cooks = !!onward && /kitchen/.test(onward.kind);
  const keep: Room[] = [];
  for (const q of strip.slice().sort((m, n) => +washroom(n.kind) - +washroom(m.kind) || m.area - n.area)) {
    if (keep.some((k) => k.kind === q.kind) || (cooks && /kitchen/.test(q.kind))) continue;
    keep.push(q);
  }
  if (!keep.length) return false;
  const want = keep.reduce((s, q) => s + clamp(q.area, 6, 14), 0), way = onward ? 2.6 : 0, room = W - way;
  if (room < 2.4 * keep.length) return false;
  const deep = clamp(want / room, 3, 4.5), line = o.v1 - deep;
  if (line - v < 6 || (line - v) * W < own.area * 0.8) return false;
  const was = onward && S.doorsOf(own).find((k) => k.o.between!.includes(onward.r.id));
  const low = was ? A.u(was.at) < (u0 + u1) / 2 : side > 0;
  if (low) keep.reverse();
  let at = low ? u0 + way : u0;
  const plots = keep.map((q, i) => {
    const w = i === keep.length - 1 ? (low ? u1 : u1 - way) - at : (room * clamp(q.area, 6, 14)) / want;
    const r = A.rect({ u0: at, u1: at + w, v0: line, v1: o.v1 + 0.5 });
    at += w;
    return { r: q.r, at: [r] };
  });
  const ids = new Set(strip.map((q) => q.r.id));
  S.ops = S.ops.filter((k) => !k.o.between?.some((i) => ids.has(i)));
  S.unexit([own, ...strip]);
  if (!S.recut([own, ...strip], [...plots, { r: own.r, at: [A.rect({ u0: u0 - 1, u1: u1 + 1, v0: v - 1, v1: o.v1 + 1 })] }], new Set(strip), undefined, 4)) return false;
  const now = S.get(own.r.id)!;
  for (const q of keep) { const k = S.get(q.r.id); if (!k) return false; S.door(now, k, undefined, { width: 1 }); }
  if (onward) {
    const k = S.doorsOf(now).find((d) => d.o.between!.includes(onward.r.id)), mid = A.at(low ? u0 + way / 2 : u1 - way / 2, A.v(k?.at ?? p));
    if (!k) return false;
    k.at = mid; k.o = { ...k.o, at: S.F.toWorld(mid[0], mid[1]) };
  }
  S.close(now);
  return S.exitInto(now, c.e);
}

function trade(site: Site, S: Sheet, c: Claim, was: string) {
  const own = single(site, S, c.t), { p, q, into } = behind(S, c, was);
  if (!own) return false;
  const to = [into, q].find((r) => r && r !== own);
  if (!to || !S.free(to) || to.area < own.area * 0.5 || to.area > own.area * 2.6 || edgeDist(to.p, p[0], p[1]) > 6) return false;
  const other = site.owner(to.r);
  if (other) {
    const theirs = site.claims.find((k) => k.t === other);
    if (!theirs || single(site, S, other) !== to || site.back(S, other).length || edgeDist(own.p, ...S.to(theirs.e.at)) > 4) return false;
  } else if (!site.vacant(to)) return false;
  if (site.back(S, c.t).length) return false;
  S.exchange(own, to);
  const now = S.get(to.r.id)!;
  S.close(now);
  if (other) S.close(S.get(own.r.id)!);
  S.unexit([now]);
  return S.exitInto(now, c.e);
}

function relay(site: Site, S: Sheet, bad: Claim[]) {
  const row = site.claims.flatMap((c) => {
    const fr = frontOf(c.t), own = single(site, S, c.t);
    if (!fr || !own || site.back(S, c.t).length) return [];
    const A = new Face(S.F, c.e.yaw), a = S.to(fr[0]), z = S.to(fr[1]), p = S.to(c.e.at);
    const lo = Math.min(A.u(a), A.u(z)), hi = Math.max(A.u(a), A.u(z)), door = clamp(A.u(p), lo + 2, hi - 2);
    return [{ c, A, own, lo, hi, door, v: S.verge(A, door, A.v(p)) }];
  }).sort((m, n) => m.lo - n.lo);
  if (row.length < 2 || row.filter((r) => bad.includes(r.c)).length < 2) return false;
  const A = row[0].A;
  if (row.some((r, i) => r.A.ax !== A.ax || r.A.sg !== A.sg || Number.isNaN(r.v) || Math.abs(r.v - row[0].v) > 3 || (i && r.lo < row[i - 1].hi - 1))) return false;
  const old = row.map((r) => r.own), all = A.span(rectOf(S.rooms.flatMap((q) => q.p[0]))), v0 = Math.min(...row.map((r) => r.v));
  const filler = (q: Room) => S.free(q) && !q.r.tenant && !q.r.name && (q.kind === 'storage' || q.kind === 'mechanical');
  const takes = (q: Room | undefined) => !!q && (old.includes(q) || filler(q) || (S.hall(q) && S.free(q)));
  const pool = S.rooms.filter(takes), cores = S.rooms.filter((q) => S.core(q));

  const marks = [...new Set(S.rooms.flatMap((q) => q.p[0].map((p) => A.u(p))))];
  const snap = (u: number, ...doors: number[]) => marks.filter((m) => Math.abs(m - u) < 2 && doors.every((d) => Math.abs(d - m) >= 1.4)).sort((m, n) => Math.abs(m - u) - Math.abs(n - u))[0] ?? u;
  row.forEach((r, i) => {
    const n = row[i + 1];
    if (n && n.lo - r.hi < 1.5) r.hi = n.lo = snap((r.hi + n.lo) / 2, r.door, n.door);
    else { r.hi = snap(r.hi, r.door); if (n) n.lo = snap(n.lo, n.door); }
  });
  row[0].lo = snap(row[0].lo, row[0].door);
  if (row[0].lo - all.u0 < 2.5) row[0].lo = all.u0 - 1;
  const last = row[row.length - 1];
  if (all.u1 - last.hi < 2.5) last.hi = all.u1 + 1;
  const lobby = pool.filter((q) => S.hall(q)).sort((m, n) => n.area - m.area)[0];
  const rear = Math.max(...pool.map((q) => A.span(q.box).v1));
  const depth = (a: number, z: number) => {
    let m = rear;
    for (let u = Math.max(a, all.u0) + 0.4; u < Math.min(z, all.u1) - 0.3; u += 0.5) {
      let v = v0 + 1.5;
      while (v < m && takes(S.at(A.at(u, v)))) v += 0.25;
      m = Math.min(m, v);
    }
    return m;
  };
  const HALL = 2.6;
  let plots: { r: Room['r']; at: Rect[] }[] = row.map((r) => ({ r: r.own.r, at: [A.rect({ u0: r.lo, u1: r.hi, v0: v0 - 3, v1: rear + 1 })] }));
  if (lobby) {
    const gaps: [number, number][] = [[all.u0 - 1, row[0].lo], ...row.slice(1).map((r, i): [number, number] => [row[i].hi, r.lo]), [last.hi, all.u1 + 1]];
    const ways: Span[] = gaps.filter(([a, z]) => z - a >= 3).map(([a, z]) => ({ u0: a, u1: z, v0: v0 - 3, v1: rear + 1 }));
    if (!ways.length) return false;
    const need = cores.filter((q) => q.kind === 'stairs').map((q) => A.span(q.box));
    const touches = (s: Span) => ways.some((w) => s.u0 < w.u1 + 0.3 && s.u1 > w.u0 - 0.3);
    const halls: Rect[] = [];
    if (need.length && !need.some(touches)) {
      const off = (s: Span) => Math.min(...ways.map((w) => Math.max(w.u0 - s.u1, s.u0 - w.u1)));
      const k = need.slice().sort((m, n) => off(m) - off(n))[0], w = ways.slice().sort((m, n) => Math.abs(m.u0 - k.u0) - Math.abs(n.u0 - k.u0))[0];
      const ha = Math.min(k.u0, w.u0), hz = Math.max(k.u1, w.u1), run = row.filter((r) => r.hi > ha && r.lo < hz);
      const line = Math.min(v0 + 20, ...run.map((r) => depth(r.lo, r.hi))) - HALL;
      if (line - v0 < 6.5) return false;
      plots = row.map((r) => ({ r: r.own.r, at: [A.rect({ u0: r.lo, u1: r.hi, v0: v0 - 3, v1: run.includes(r) ? line : rear + 1 })] }));
      halls.push(A.rect({ u0: Math.min(ha, ...run.map((r) => r.lo)), u1: Math.max(hz, ...run.map((r) => r.hi)), v0: line, v1: rear + 1 }));
    }
    plots = [{ r: lobby.r, at: [...ways.map((s) => A.rect(s)), ...halls] }, ...plots];
  }
  const ids = new Set(pool.map((q) => q.r.id));
  const common = site.ents.filter((e) => !site.claims.some((c) => c.e === e));
  const keepExit = S.ops.filter((o) => o.o.kind === 'exit' && lobby && edgeDist(lobby.p, o.at[0], o.at[1]) < 1 && common.some((e) => gap(e.at, o.o.at) < 12));
  const coreIds = new Set(cores.map((q) => q.r.id));
  S.ops = S.ops.filter((o) => (!o.o.between?.some((i) => ids.has(i)) || o.o.between.some((i) => coreIds.has(i))) && (o.o.kind !== 'exit' || keepExit.includes(o)));
  const coreDoors = S.ops.filter((o) => o.o.between?.some((i) => coreIds.has(i)));
  S.ops = S.ops.filter((o) => !coreDoors.includes(o));
  if (!S.recut(pool, plots, new Set(pool))) return false;
  const shops = row.map((r) => S.get(r.own.r.id)!);
  if (shops.some((q, i) => q.area < (row[i].hi - row[i].lo) * 4)) return false;
  const hall = lobby && S.get(lobby.r.id);
  if (hall) {
    S.ops = S.ops.filter((o) => o.o.kind !== 'exit' || edgeDist(hall.p, o.at[0], o.at[1]) < 1);
    for (const e of common) if (isWayIn(e) && edgeDist(hall.p, ...S.to(e.at)) < 2) {
      if (S.ops.some((o) => o.o.kind === 'exit' && gap(o.o.at, e.at) < 3)) S.pins.push({ e, id: hall.r.id }); else S.exitInto(hall, e, 2.2);
    }
    const by = shops.map((q) => ({ q, e: S.shared(q, hall)[0] })).filter((n) => n.e?.len >= 3);
    for (const { q, e } of by.slice(0, 1)) S.door(q, hall, e, { t: A.v(e.a) > A.v(e.b) ? 0.25 : 0.75 });
  }
  for (const k of cores) {
    const was = coreDoors.find((o) => o.o.between!.includes(k.r.id));
    const near = S.around(k).flatMap((n) => S.shared(k, n.b).filter((e) => e.len >= 1.4 && !S.core(n.b)).map((e) => ({ b: n.b, e })));
    const cost = (n: { b: Room; e: { a: XZ; b: XZ; len: number } }) => (was ? segDist(was.at[0], was.at[1], n.e.a, n.e.b).d : 0) - (S.hall(n.b) ? 3 : 0) - Math.min(n.e.len, 4) * 0.1;
    const n = near.sort((m, n) => cost(m) - cost(n))[0];
    if (n) S.door(k, n.b, n.e);
  }
  row.forEach((r, i) => { S.exit(A.at(r.door, S.verge(A, r.door, v0)), r.c.e); S.pins.push({ e: r.c.e, id: shops[i].r.id }); });
  return true;
}

const ARCADE = /\b(shopping|retail) arcade\b|\b(passage|passageway|arcade)\b.*\b(to|for|serving|between) (the )?(shops|stores|restaurants|tenants)\b/i;
const signOf = (t: Business): XZ => { const d = detail(t), s = d?.signAt, f = d?.front; return s?.length === 2 ? [s[0], s[1]] : f?.length === 4 ? [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2] : t.at; };

function arcade(site: Site, f: InteriorFloor): InteriorFloor {
  const door = site.ents.find((e) => e.main && isWayIn(e));
  if (!door || f.basement || !f.rooms.some((r) => ARCADE.test(`${r.name ?? ''} ${r.use ?? ''}`))) return f;
  const S = site.sheet(f), rec = S.rooms.find((q) => S.hall(q) && S.free(q) && ARCADE.test(`${q.r.name ?? ''} ${q.r.use ?? ''}`));
  if (!rec) return f;
  const A = new Face(S.F, door.yaw), p = S.to(door.at), u0 = A.u(p), v0 = S.verge(A, u0, A.v(p));
  if (Number.isNaN(v0)) return f;
  const cell = (u: number, v: number) => S.at(A.at(u, v));
  const list = site.ts.map((t) => ({ t, q: single(site, S, t)!, du: A.u(S.to(signOf(t))) - u0 })).filter((s) => s.q && !site.back(S, s.t).length && Math.abs(A.span(s.q.box).v0 - v0) < 2).sort((m, n) => m.du - n.du);
  const shops = list.map((s) => s.q);
  if (list.length < 2 || !shops.includes(cell(u0, v0 + 1.5)!)) return f;
  const inShop = (u: number, v: number) => shops.includes(cell(u, v)!);
  const half = clamp((Number(door.width) || 4) / 2, 1.8, 2.4), w0 = u0 - half, w1 = u0 + half;
  let v1 = v0 + 1;
  while (v1 < v0 + 24 && inShop(u0, v1) && inShop(w0 + 0.2, v1) && inShop(w1 - 0.2, v1)) v1 += 0.25;
  const onward = cell(u0, v1 + 0.3);
  if (v1 - v0 < 6 || !onward || !S.hall(onward)) return f;
  v1 = A.span(onward.box).v0;
  const reach = (u: number, s: number) => { let d = 0.2; while (d < 40 && inShop(u + s * d, v0 + 1) && inShop(u + s * d, v1 - 0.5)) d += 0.2; return d - 0.2; };
  const room = [reach(w0, -1), reach(w1, 1)];
  if (Math.min(...room) < 5) return f;

  const k = clamp(list.filter((s) => s.du < 0).length, 1, list.length - 1), sides = [list.slice(0, k).reverse(), list.slice(k)];
  const cap = room.map((r) => Math.max(1, Math.floor(r / 7)));
  let inner: (typeof list)[0] | undefined;
  for (const i of [0, 1]) while (sides[i].length > cap[i]) {
    const small = sides[i].slice().sort((m, n) => m.q.area - n.q.area);
    const light = sides[i].filter((s) => !/restaurant|dining|cafe|bar/.test(s.q.kind))[0] ?? small[0];
    if (!inner && rec.area >= 22) { inner = light; sides[i].splice(sides[i].indexOf(light), 1); }
    else if (sides[1 - i].length < cap[1 - i]) sides[1 - i].push(sides[i].shift()!);
    else return f;
  }
  const plots: { r: Room['r']; at: Rect[] }[] = [{ r: rec.r, at: [A.rect({ u0: w0, u1: w1, v0: v0 - 2, v1 })] }];
  if (inner) plots.push({ r: inner.q.r, at: [rec.box] });
  sides.forEach((side, i) => {
    const s = i ? 1 : -1, edge = i ? w1 : w0, total = side.reduce((a, q) => a + q.q.area, 0);
    let at = 0;
    side.forEach((q, j) => {
      const left = room[i] - at, rest = side.length - j - 1;
      const w = rest ? clamp((room[i] * q.q.area) / total, 7, left - rest * 7) : left + 1;
      const a = edge + s * at, z = edge + s * (at + w);
      plots.push({ r: q.q.r, at: [A.rect({ u0: Math.min(a, z), u1: Math.max(a, z), v0: v0 - 2, v1: rest ? v1 : v1 + 30 })] });
      at += w;
    });
  });
  const pool = [rec, ...shops], ids = new Set(pool.map((q) => q.r.id));
  S.unexit(shops);
  S.ops = S.ops.filter((o) => !o.o.between?.some((i) => ids.has(i)));
  const spare = { id: S.uid(rec.r.id), kind: rec.r.kind, polygon: [], ...(rec.r.finish ? { finish: rec.r.finish } : {}) };
  if (!S.recut(pool, plots, new Set(pool), spare)) return f;
  const now = S.get(rec.r.id)!;
  S.door(now, onward, undefined, { open: true, width: half * 2 - 0.6 });
  const seats = [...sides.flatMap((side) => side.map((s, j) => ({ s, j }))), ...(inner ? [{ s: inner, j: 1 }] : [])];
  for (const { s, j } of seats) {
    const q = S.get(s.q.r.id)!, to = j ? S.around(q).filter((n) => S.hall(n.b)).sort((m, n) => n.e.len - m.e.len)[0]?.b : now;
    const e = to && S.shared(q, to)[0];
    if (!to || !e) return f;
    S.door(q, to, e, j ? { width: 1.6 } : { open: true, width: Math.min(3, e.len - 1), t: A.v(e.a) < A.v(e.b) ? 0.65 : 0.35 });
  }
  S.connect();
  for (const e of site.ents) if (e !== door) S.ops = S.ops.filter((o) => {
    if (o.o.kind !== 'exit') return true;
    const d = gap(o.o.at, e.at);
    return d > 12 || !S.ops.some((n) => n !== o && n.o.kind === 'exit' && gap(n.o.at, e.at) < d);
  });
  S.exit(A.at(u0, v0), door, Math.min(3, half * 2 - 1));
  const g = S.result(), P = site.probe(f), Q = site.probe(g), x = arrival(Q, door);
  return x && landIn(Q, x).src.id === rec.r.id && lost(Q) <= lost(P) + 5 ? g : f;
}

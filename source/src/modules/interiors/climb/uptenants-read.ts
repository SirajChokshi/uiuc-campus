
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { inPoly } from '../geom.ts';
import { isCirculation, normKind, tenantKind, type Kind } from '../kinds.ts';
import { groundFloor, type Exit, type PRoom, type Plan } from '../plan.ts';

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const said = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`;

export const BACK = new Set<Kind>(['kitchen', 'kitchen_pro', 'storage', 'restroom', 'bathroom', 'mechanical', 'locker', 'mailroom', 'laundry']);
export const HOME = new Set<Kind>(['living', 'bedroom', 'apartment', 'dorm', 'dining_room', 'reserved']);
export const CORE = new Set<Kind>(['stairs', 'elevator']);
export const DESK = new Set<Kind>(['office', 'open_office', 'meeting']);
export const FOOD = new Set<Kind>(['cafe', 'restaurant', 'dining', 'bar']);
const COMMONS = new Set<Kind>(['lounge', 'library', 'gallery', 'ballroom', 'dining', 'concourse']);
const LESSER = /\b(exam|treatment|staff|stock|back|break|prep|meeting|conference|private|storage|kitchen|fitting|darkroom|anteroom)\b/i;
export const LET = /\b(suites?|tenants?|incubator|leas(ed|able)|rentable|commercial)\b/i;
const VAGUE = /^(vacant|available|for lease|tenant|tenants|various|unknown|tbd|none|n\/a|multiple.*|other.*)$/i;

const HOSTS = /^(mixed_use|mixed|retail|restaurant|fast_food|bar|cafe|office|bank|commercial|apartments|community|salon|fitness|clinic|lab)$/;

const fold = (s: string | undefined) => (s ?? '').normalize('NFD').replace(/[̀-ͯ'’.]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = /^(the|and|of|at|in|for|inc|llc|ltd|co|company|group|center|centre|office|offices|services|service|department|university|illinois|champaign|urbana|city|county|suite)$/;
const marks = (s: string | undefined) => fold(s).split(' ').filter((w) => w.length > 1 && !STOP.test(w));

export function tells(name: string | undefined, who: string) {
  if (!name) return false;
  if (nameMatch(name, who) >= 1 || fold(name).includes(fold(who))) return true;
  const a = marks(name), b = marks(who);
  return b.some((w) => a.includes(w) || a.some((q) => q.length > 3 && w.length > 3 && (q.startsWith(w) || w.startsWith(q))));
}
export const plain = (name: string | undefined) => !name?.trim() || /^((suite|unit|room|office|ste)\.?\s*#?\w*\d\w*|[a-z]?\d+[a-z]?)$/i.test(name.trim())
  || /^((open|private|main|front|upper|lower|second|upstairs|downstairs|basement|tenant|leased|photography|photo|art|dance|music|rehearsal|yoga|fitness|counseling|therapy|law|waiting|reception|sales|dining|event|banquet|treatment|exam|consultation|meeting|conference|showroom|gallery|studio|office|offices|suite|room|rooms|floor|space|area|hall|lounge|shop|store|bar|cafe|restaurant|clinic|lobby|workspace|practice)\s*)+$/i.test(name.trim());

export interface Occupant {
  key: string; name: string; t?: Business;
  tag: string;
  floors: Set<InteriorFloor>;
  below: boolean;
  kin?: string;
}
export interface House { L: InteriorLayout; b: Building; g: InteriorFloor; tenants: Business[]; all: Occupant[]; of(r: InteriorRoom): Occupant | undefined; named(s: string | undefined): Occupant | undefined; kind(r: InteriorRoom): Kind }

const listed = (t: Business) => !!t?.id && !!t.name && Array.isArray(t.at) && !/mobile|kiosk/.test(t.storefront ?? '') && (!!tenantKind(t) || /real estate|brokerage|property|development/i.test(`${t.subcategory ?? ''}`));
const strength = (s: string, t: Business) => (s === t.id || s === t.name ? 3 : Math.max(nameMatch(s, t.name), nameMatch(s, t.id.replace(/-\d+$/, '').replace(/-/g, ' '))));
const find = (s: string, ts: Business[]) => { let best: Business | undefined, top = 1; for (const t of ts) { const v = strength(s, t); if (v > top) { top = v; best = t; } } return best; };

export function house(L: InteriorLayout, b: Building, tenants: Business[] | undefined, waiting = false): House | null {
  if (L.floors.length < 2 || L.provenance?.status !== 'inferred') return null;
  const host = String(L.kind ?? '').toLowerCase();
  if (!HOSTS.test(host)) return null;
  const ts = (tenants ?? []).filter(listed);
  if ((/academic|medical|hospital/.test(b.kind ?? '') || /^(lab|clinic)$/.test(host)) && host !== 'community' && !ts.some((t) => t.storefront !== 'whole_building')) return null;
  const g = groundFloor(L);
  if (!waiting && !L.floors.some((f) => f !== g && f.rooms.some((r) => r.tenant))) return null;
  const kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
  const by = new Map<string, Occupant>(), memo = new Map<string, Occupant | undefined>();
  const get = (s: string | undefined) => {
    if (!s || typeof s !== 'string') return undefined;
    if (memo.has(s)) return memo.get(s);
    const t = find(s, ts);
    let o: Occupant | undefined;
    if (t || (/[A-Z ]/.test(s) && !VAGUE.test(s.trim()) && !(tenants ?? []).some((q) => q.name === s))) {
      const key = t?.id ?? fold(s);
      o = by.get(key) ?? by.set(key, { key, name: t?.name ?? s.trim(), t, tag: t?.id ?? s, floors: new Set(), below: false }).get(key);
    }
    memo.set(s, o);
    return o;
  };
  const common = (r: InteriorRoom, o: Occupant) => isCirculation(kind(r)) && r.kind !== 'waiting_room' && /\b(lobby|corridor|hall(way)?|foyer|vestibule)\b/i.test(r.name ?? '') && !tells(r.name, o.name) && [b.name, L.name].some((n) => !!n && tells(r.name, n));
  const of = (r: InteriorRoom) => {
    if (r.kind === 'void' || r.unit || r.home || CORE.has(kind(r)) || HOME.has(kind(r))) return undefined;
    const o = get(r.tenant);
    return o && common(r, o) ? undefined : o;
  };
  for (const f of L.floors) for (const r of f.rooms) { const o = of(r); if (o) { o.floors.add(f); if (f === g && !BACK.has(kind(r))) o.below = true; } }
  const all = [...by.values()];
  for (const o of all) {
    const m = /\b(?:arm|division|subsidiary|affiliate|part|branch|department) of ([^,.]+)/i.exec(o.t?.flavor ?? '');
    const host2 = m && all.find((q) => q !== o && q.below && nameMatch(m[1], q.name) >= 2);
    if (host2) o.kin = host2.key;
  }
  const named = (s: string | undefined) => {
    if (!s) return undefined;
    const t = find(s, ts);
    return t ? by.get(t.id) : all.find((o) => !o.t && nameMatch(s, o.name) >= 2);
  };
  return { L, b, g, tenants: ts, all, of, named, kind };
}

export const guests = (H: House, f: InteriorFloor) => (f === H.g ? [] : H.all.filter((o) => !o.below && o.floors.has(f)));


export type Chooser = (P: Plan, e: Entrance) => Exit | undefined;
export interface Gate { e: Entrance; x: Exit; room: number;   named?: Occupant; way: boolean }

export interface Cell { r: InteriorRoom; kind: Kind; who: string; area: number;   let?: boolean }
export interface Link { a: number; b: number; at: XZ; w: number; h?: number; open: boolean; kept?: boolean; fixed?: boolean }

export const isHall = (c: Cell) => !c.who && !c.r.unit && isCirculation(c.kind) && c.r.kind !== 'void';
export const isFront = (c: Cell) => !BACK.has(c.kind) && !CORE.has(c.kind) && !HOME.has(c.kind) && c.r.kind !== 'stage';
export const lesser = (c: Cell) => c.kind === 'meeting' || c.kind === 'workshop' || c.kind === 'counter' || c.r.kind === 'exam_room' || LESSER.test(c.r.name ?? '');
export function open(c: Cell, who: string, kin?: string) {
  if (c.who) return c.who === who || c.who === kin;
  if (c.let || c.r.unit || c.r.home) return false;
  return isCirculation(c.kind) || c.kind === 'stairs' || COMMONS.has(c.kind) || c.kind === 'garage';
}

export class Graph {
  C: Cell[]; E: Link[];
  constructor(C: Cell[], E: Link[]) { this.C = C; this.E = E; }
  near(i: number) { const out: { o: number; e: Link }[] = []; for (const e of this.E) { if (e.a === i) out.push({ o: e.b, e }); else if (e.b === i) out.push({ o: e.a, e }); } return out; }
  joined(a: number, b: number) { return this.E.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a)); }
  spread(from: Iterable<number>, ok: (i: number) => boolean) {
    const seen = new Set<number>();
    for (const i of from) if (i >= 0 && this.C[i] && ok(i)) seen.add(i);
    for (const i of seen) for (const e of this.E) { const o = e.a === i ? e.b : e.b === i ? e.a : -1; if (o >= 0 && !seen.has(o) && ok(o)) seen.add(o); }
    return seen;
  }
  path(from: Iterable<number>, goal: (i: number) => boolean, cost: (i: number) => number): number[] | null {
    const d = new Map<number, number>(), prev = new Map<number, number>(), done = new Set<number>();
    for (const i of from) if (i >= 0) { d.set(i, 0); prev.set(i, -1); }
    for (;;) {
      let i = -1, best = Infinity;
      for (const [k, v] of d) if (!done.has(k) && v < best) { best = v; i = k; }
      if (i < 0) return null;
      if (goal(i)) { const p: number[] = []; for (let k = i; k >= 0; k = prev.get(k)!) p.unshift(k); return p; }
      done.add(i);
      for (const { o } of this.near(i)) { const v = best + 1 + (goal(o) ? 0 : cost(o)); if (v < (d.get(o) ?? Infinity)) { d.set(o, v); prev.set(o, i); } }
    }
  }
  rooms(who: string) { const out: number[] = []; this.C.forEach((c, i) => { if (c.who === who && c.area > 0) out.push(i); }); return out; }
  fronts(who: string) {
    const f = this.rooms(who).filter((i) => isFront(this.C[i])), good = f.filter((i) => !lesser(this.C[i]));
    return good.length ? good : f;
  }
  main(who: string, name = '') {
    const worth = (i: number) => { const c = this.C[i]; return c.area * (isCirculation(c.kind) ? 0.5 : 1) * (name && c.r.name && tells(c.r.name, name) ? 1.5 : 1); };
    return this.fronts(who).sort((a, b) => worth(b) - worth(a))[0] ?? -1;
  }
}

export const wellOf = (P: Plan, l: { at: XZ; room: number }) => { const i = P.roomAt(l.at[0], l.at[1]); return i >= 0 && CORE.has(P.rooms[i].kind) ? i : l.room; };
export const landing = (P: Plan, x: Exit) => { const i = x.land ? P.roomAt(x.land[0], x.land[1]) : -1; return i >= 0 ? i : x.door.a; };
export const isPublicDoor = (e: Entrance) => isWayIn(e) && !/\b(rear|back|service|loading|staff|employee|garage|dock)\b/i.test(e.name ?? '');

export function gatesOf(H: House, P: Plan, doors: Entrance[], pick: Chooser): Gate[] {
  const out: Gate[] = [];
  for (const e of doors) { const x = pick(P, e); if (x) out.push({ e, x, room: landing(P, x), named: H.named(e.name), way: isPublicDoor(e) }); }
  return out;
}

export function graphOf(H: House, P: Plan, gates: Gate[] = []): Graph {
  const C: Cell[] = P.rooms.map((r: PRoom) => ({ r: r.src, kind: r.kind, who: H.of(r.src)?.key ?? '', area: r.area }));
  const E: Link[] = P.doors.filter((d) => d.b >= 0).map((d) => ({ a: d.a, b: d.b, at: d.at, w: d.w, h: d.h, open: d.kind === 'open', kept: true, ...(P.rooms[d.a].faces?.door === d ? { fixed: true } : {}) }));
  const G = new Graph(C, E);
  const here = H.all.filter((o) => o.floors.has(P.floor));
  const loose = (c: Cell) => !c.who && !c.r.tenant && !c.r.unit && !c.r.home && !CORE.has(c.kind) && !HOME.has(c.kind) && !isCirculation(c.kind);
  const first = (s: string | undefined) => fold(s).replace(/^the /, '').split(' ')[0] ?? '';
  C.forEach((c) => {
    if (!loose(c) || !c.r.name || /former|vacant/i.test(c.r.name)) return;
    const w = first(c.r.name);
    if (w.length < 3 || STOP.test(w) || /^(main|front|back|rear|north|south|east|west|upper|lower|staff|private|public|shared|common|conference|meeting|kitchen|storage|restrooms?|lobby|lodge|basement)$/.test(w)) return;
    const hits = here.filter((o) => first(o.name) === w);
    if (hits.length === 1) c.who = hits[0].key;
  });
  const starts = new Set([...P.links.map((l) => wellOf(P, l)), ...gates.map((q) => q.room)]);
  for (const r of P.rooms) if (r.faces && C[r.i].r.kind === 'stage' && !C[r.i].who) C[r.i].who = C[r.faces.room].who;
  for (const o of here) {
    const mine = G.rooms(o.key);
    for (const i of mine) for (const { o: n } of G.near(i)) {
      if (!loose(C[n])) continue;
      const part = G.spread([n], (k) => loose(C[k]) && !starts.has(k));
      if (!part.size || part.size > 5) continue;
      const edge = [...part].flatMap((k) => G.near(k).map((q) => q.o)).filter((k) => !part.has(k));
      if (!edge.every((k) => C[k].who === o.key)) continue;
      const size = [...part].reduce((s, k) => s + C[k].area, 0), own = mine.reduce((s, k) => s + C[k].area, 0);
      if ([...part].some((k) => LET.test(said(C[k].r)) || /^suite\s*\d/i.test(C[k].r.name ?? ''))) continue;
      if (size > Math.max(60, own * 1.2) && ![...part].every((k) => BACK.has(C[k].kind))) continue;
      for (const k of part) C[k].who = o.key;
    }
  }
  for (const i of C.map((_, k) => k)) if (C[i].who && !BACK.has(C[i].kind)) for (const { o: n, e } of G.near(i)) {
    if (e.open && loose(C[n]) && !BACK.has(C[n].kind) && !C[n].r.name && (C[n].kind === C[i].kind || (FOOD.has(C[n].kind) && FOOD.has(C[i].kind)))) C[n].who = C[i].who;
  }
  return G;
}

export function reaches(G: Graph, from: Iterable<number>, o: Pick<Occupant, 'key' | 'kin'>) {
  const got = G.spread(from, (i) => open(G.C[i], o.key, o.kin) || (G.C[i].kind === 'elevator' && !G.C[i].who));
  return G.fronts(o.key).some((i) => got.has(i));
}

export function crossings(G: Graph) {
  const out = new Map<string, [string, string]>();
  for (const e of G.E) {
    const a = G.C[e.a].who, b = G.C[e.b].who;
    if (a && b && a !== b && !e.fixed) out.set(a < b ? `${a}\n${b}` : `${b}\n${a}`, a < b ? [a, b] : [b, a]);
  }
  return [...out.values()];
}

export function misnamed(G: Graph, o: Occupant) {
  const rooms = G.rooms(o.key).filter((i) => isFront(G.C[i]));
  if (!rooms.length || rooms.some((i) => tells(G.C[i].r.name, o.name) || (o.t?.brand && tells(G.C[i].r.name, o.t.brand)))) return -1;
  const m = G.main(o.key);
  return m >= 0 && plain(G.C[m].r.name) ? m : -1;
}

export function settledFloor(H: House, f: InteriorFloor, below: InteriorFloor | undefined) {
  const idx = new Map(f.rooms.map((r, i) => [r.id, i]));
  const C: Cell[] = f.rooms.map((r) => ({ r, kind: H.kind(r), who: H.of(r)?.key ?? '', area: r.kind === 'void' ? 0 : 1 }));
  const E: Link[] = [];
  for (const o of f.openings ?? []) {
    if (o.kind === 'exit') return false;
    if (o.kind === 'window') continue;
    const [a, b] = (o.between ?? []).map((id) => idx.get(String(id)));
    if (a === undefined || b === undefined) return false;
    E.push({ a, b, at: o.at, w: o.width ?? 1.2, open: o.kind === 'open' });
  }
  const G = new Graph(C, E);
  if (!E.length || crossings(G).length) return false;
  const from = C.map((_, i) => i).filter((i) => CORE.has(C[i].kind));
  for (const l of [...(f.links ?? []), ...(below?.links ?? [])]) if (!from.some((i) => inPoly(f.rooms[i].polygon, l.at[0], l.at[1]))) {
    const i = f.rooms.findIndex((r) => r.kind !== 'void' && inPoly(r.polygon, l.at[0], l.at[1]));
    if (i < 0) return false;
    from.push(i);
  }
  if (!from.length || from.some((i) => C[i].who || !G.near(i).length)) return false;
  return guests(H, f).every((o) => reaches(G, from, o) && misnamed(G, o) < 0);
}

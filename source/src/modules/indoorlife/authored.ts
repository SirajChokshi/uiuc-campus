import type { XZ } from '../../core/data.ts';
import { centroid, inPolygon } from '../../core/geo.ts';
import type { AuthoredPlace, AuthoredSurvey, AuthoredWay, InteriorLayout, InteriorRoom } from '../interiors/api.ts';
import { choices, owns, TRADE, words, type Choice } from './anchors.ts';
import type { Anchor, AnchorPlace } from './api.ts';
import { Footing, type Solid } from './footing.ts';
import { beside, dist, segGap, yawTo } from './grid.ts';
import { homesOnly, housed } from './nprompt/homes.ts';
import { holds } from './roomname.ts';
import { servedElsewhere } from './storefronts/green-512.ts';

type Room = AuthoredSurvey['rooms'][number];
type Mark = AuthoredSurvey['marks'][number];
type Item = ReturnType<AuthoredSurvey['items']>[number];
type Spot = NonNullable<AnchorPlace['spot']>;
type ShopAnchor = Extract<Anchor, { type: 'shop' }>;

export type Claim =
  | { side: 'here'; mark: Mark;   spare?: Mark[]; list?: undefined; level: number; near: XZ; room?: Room }
  | { side: 'here'; mark?: undefined; level: number; near: XZ; room?: Room; list: Choice[] }
  | { side: 'beyond'; level: number; near: XZ; room: string; roomId: string; via?: AuthoredWay; list?: Choice[] }
  | { side: 'none' };

const RITES = /^(rite|ritual|tradition|custom)$/, SHOPS = /^(shop|store|business|counter|order|buy|trade|tenant|vendor|till|register|service|cashier|checkout)$/, ANY = /^(anchor|place|spot|use|interact|interaction|prompt|objective|target|goal|point)$/;
type Here = Extract<Claim, { side: 'here' }>;
type Cast = (from: XZ, y: number, dir: XZ, max: number) => number;
export interface Placed { spot: Spot; room?: Room; fallback?: boolean }
const FILLER = new Set(['for', 'luck', 'rub', 'rubbing', 'with', 'at', 'to', 'in', 'on', 'order', 'browse', 'buy', 'counter', 'touch']);
const VAGUE = new Set([...FILLER, 'cafe', 'bar', 'grill', 'restaurant', 'kitchen', 'coffee', 'market', 'center', 'food', 'room', 'hall', 'floor', 'go', 'into', 'up', 'upstairs', 'down', 'downstairs', 'stairs', 'north', 'south', 'east', 'west', 'main', 'library', 'express']);
const key = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const own = (s = '') => words(s).filter((w) => !VAGUE.has(w) && !/^\d+$/.test(w));
const family = (a: ShopAnchor) => TRADE[a.trade ?? 'goods'] ?? TRADE.goods;
const MADE = 550, OWNED = 200;

export function names(label: string, name: string) {
  const N = words(name).filter((w) => !/^\d+$/.test(w)), B = ` ${words(label).join(' ')} `;
  if (!N.length || B.length < 3) return 0;
  if (key(label) === key(name) || (N.join('').length >= 4 && B.includes(` ${N.join(' ')} `))) return 2;
  const A = own(name), hit = A.filter((w) => B.includes(` ${w} `)).length;
  return (hit && hit === A.length && A.join('').length >= 4 && (A.length > 1 || N.length === 1 || words(label).every((w) => N.includes(w) || VAGUE.has(w)))) || (hit >= 2 && hit * 3 >= A.length * 2) ? 1 : 0;
}

const cleaned = new WeakMap<Authored, InteriorLayout>();
function recorded(a: Anchor, au: Authored): Choice | undefined {
  const s = au.s, L = s.source;
  if (!L || !Array.isArray(L.floors)) return undefined;
  try {
    const ok = (r: InteriorRoom) => !!r && Array.isArray(r.polygon?.[0]) && r.polygon[0].length > 2 && typeof r.kind === 'string';
     let clean = cleaned.get(au);
    if (!clean) cleaned.set(au, (clean = { ...L, floors: L.floors.filter((f) => f && Number.isFinite(f.level)).map((f) => ({ ...f, rooms: (Array.isArray(f.rooms) ? f.rooms : []).filter(ok) })) }));
    return choices(a, clean, (r) => s.kindOf(r))[0];
  } catch { return undefined; }
}

export class Authored {
  readonly s: AuthoredSurvey;
  readonly rooms: Room[];
  readonly levels = new Map<number, Room[]>();
  private byId = new Map<string, Room>();
  private open = new Set<number>();
  private claims = new Map<string, Claim>();
  private layout: InteriorLayout;

  constructor(s: AuthoredSurvey) {
    this.s = s; this.rooms = s.rooms;
    for (const r of this.rooms) { this.byId.set(r.room.id, r); const l = this.levels.get(r.level); if (l) l.push(r); else this.levels.set(r.level, [r]); }
    const known = new Set(s.levels.map((l) => l.level));
    const todo = [s.entry.level, ...s.ways.filter((w) => w.kind === 'exit').map((w) => w.level)];
    for (const l of todo) this.open.add(l);
    for (let i = 0; i < todo.length; i++) for (const w of s.ways) if (w.level === todo[i] && w.to && !w.beyond && known.has(w.to.level) && !this.open.has(w.to.level)) { this.open.add(w.to.level); todo.push(w.to.level); }
    this.layout = { ...s.layout, floors: (s.layout.floors ?? []).filter((f) => f && this.open.has(f.level)).map((f) => (f.level < s.entry.level && f.level < 0 ? { ...f, basement: true } : f)) };
  }
  get joined() { return this.s.partial && this.s.ways.some((w) => w.beyond); }
  room(id: string | undefined) { return id === undefined ? undefined : this.byId.get(id); }
  roomAt(level: number, p: XZ, y?: number) {
    if (y !== undefined && this.s.roomAt) return this.room(this.s.roomAt(level, p, y) ?? undefined);
    return this.levels.get(level)?.find((r) => inPolygon(r.room.polygon, p[0], p[1]));
  }
  roomNear(level: number, p: XZ, r = 3, y?: number) {
    const hit = this.roomAt(level, p, y);
    if (hit) return hit;
    let best: Room | undefined, bd = r;
    for (const q of this.levels.get(level) ?? []) { const d = edge(q.room, p); if (d < bd) { bd = d; best = q; } }
    return best;
  }

  private marksFor(a: Anchor): Mark[] {
    const out: [number, Mark][] = [];
    for (const m of this.s.marks) {
      if (!this.open.has(m.level) || !Number.isFinite(m.at[0] + m.at[1] + m.y)) continue;
      const typed = (a.type === 'rite' ? RITES : SHOPS).test(m.kind);
      const tag = m.target || !m.id || !key(a.id) ? '' : key(m.id.replace(/^(counter|shop|rite|ritual|anchor|store|vendor)[-_:./ ]+|[-_:./ ]+(counter|shop|rite|ritual|anchor)$/i, ''));
      if (tag && tag === key(a.id)) { out.push([100, m]); continue; }
      if (!typed && !ANY.test(m.kind)) continue;
      const told = (q: string) => words(q).filter((w) => !FILLER.has(w)), said = told(m.label);
      const shared = a.type === 'rite' ? said.filter((w) => told(`${a.name} ${a.act}`).includes(w)).length : 0;
      let score = 0;
      if (m.target) score = m.target === a.id || key(m.target) === key(a.id) ? 100 : key(m.target) === key(a.name) || (a.type === 'rite' && key(m.target) === key(a.act)) ? 90 : names(m.target.replace(/[-_]/g, ' '), a.name) ? 60 : 0;
      else if (a.type === 'shop') score = (m.label && names(m.label, a.name)) ? 50 + names(m.label, a.name) : typed && !own(m.label).length && said.length < 2 ? 10 : 0;
      else score = shared ? 40 + Math.min(9, shared) : typed && !said.length ? 10 : 0;
      if (score > 0) out.push([score, m]);
    }
    out.sort((m, n) => n[0] - m[0]);
    return out.filter(([s]) => s === out[0][0]).map(([, m]) => m);
  }

  private mine(r: InteriorRoom, a: { id: string; name: string }) { return holds(r, a.id, a.name) > 0 || (!r.tenant && !!r.name && names(r.name, a.name) > 0); }

  private candidates(a: Anchor): Choice[] {
    let L = this.layout;
    const plain = new Map<InteriorRoom, InteriorRoom>();
    if (a.type === 'shop') for (const f of L.floors) for (const r of f.rooms) if (holds(r, a.id, a.name) > owns(r, a.id, a.name)) plain.set(r, r.tenant ? { ...r, tenant: a.id } : { ...r, name: a.name });
    if (plain.size) L = { ...L, floors: L.floors.map((f) => ({ ...f, rooms: f.rooms.map((r) => plain.get(r) ?? r) })) };
    const list = choices(a, L, (r) => this.room(r.id)?.kind ?? this.s.kindOf(r));
    if (plain.size) for (const c of list) c.room = this.room(c.room.id)?.room ?? c.room;
    return list;
  }

  private same(c: Choice) { return this.rooms.find((r) => r.source && r.source === String(c.room.id) && this.open.has(r.level)); }

  claim(a: Anchor): Claim {
    const k = `${a.type}:${a.id}`;
    let c = this.claims.get(k);
    if (!c) this.claims.set(k, (c = this.decide(a)));
    return c;
  }
  shuns(a: Anchor) { return a.type === 'shop' && (this.s.tenant || homesOnly(this.s)) && this.claim(a).side === 'none'; }
  private at(mark: Mark, spare: Mark[]): Here {
    const named = this.room(mark.roomId);
    if (named && named.level !== mark.level && !spare.length && this.open.has(named.level) && !this.roomNear(mark.level, mark.at)) return { side: 'here', level: named.level, near: named.spot.at, room: named, list: [{ level: named.level, room: named.room, score: 0 }] };
    return { side: 'here', mark, ...(spare.length && { spare }), level: mark.level, near: mark.at, room: named?.level === mark.level ? named : this.roomNear(mark.level, mark.at, 3, mark.y) };
  }
  private atDoor(level: number): Here {
    const { at, y } = level === this.s.entry.level ? this.s.entry : this.s.ways.find((w) => w.level === level && !w.beyond) ?? this.s.entry;
    return { side: 'here', level, near: at, room: this.roomNear(level, at, 3, y), list: [] };
  }
  instead(a: Anchor, c: Claim, level: number): Here {
    const had = c.side === 'none' ? undefined : c.list;
    const list = had?.length ? had : this.candidates(a);
    const first = list.find((q) => q.level === level && this.room(q.room.id));
    if (!first) return this.atDoor(level);
    const room = this.room(first.room.id)!;
    return { side: 'here', level, near: room.spot.at, room, list: [first, ...list.filter((q) => q !== first && q.level === level)] };
  }

  private decide(a: Anchor): Claim {
    const s = this.s, homes = a.type === 'shop' && homesOnly(s);
    const [mark, ...spare] = this.marksFor(a).filter((m) => !homes || !!(m.target || m.label || (m.id && key(m.id).includes(key(a.id)))));
    if (servedElsewhere(s, a)) return { side: 'none' };
    if (mark) return this.at(mark, spare.filter((m) => m.level === mark.level));
    const list = this.candidates(a);
    const here = (first = list[0]): Claim => {
      const room = first && this.room(first.room.id);
      return room ? { side: 'here', level: first.level, near: room.spot.at, room, list: [first, ...list.filter((c) => c !== first)] } : this.atDoor(s.entry.level);
    };
    const out = s.ways.filter((w) => w.beyond && this.open.has(w.level));
    const g = this.joined && out.length ? recorded(a, this) : undefined, twin = g && this.same(g);
    const beyond = (level: number, near: XZ, via?: AuthoredWay): Claim => ({ side: 'beyond', level, near, room: g?.room.name ?? '', roomId: g?.room.id ?? '', via, list });
    const away = (via?: AuthoredWay) => beyond(g?.level ?? via?.to?.level ?? (a.type === 'shop' ? a.level : undefined) ?? s.entry.level, g ? middle(g.room) : a.at ?? via?.at ?? s.entry.at, via);
    const adopt = (r: Room) => here(list.find((c) => c.room.id === r.room.id) ?? { level: r.level, room: r.room, score: 0 });

    if (a.type === 'rite') {
      if (!out.length || !this.joined) return here();
      if (twin) return adopt(twin);
      if (!list[0]) return away();
      if (!g) return here();
      return g.score < list[0].score - 25 ? away() : here();
    }

    if (homes) {
      const at = list.find((c) => housed(this.room(c.room.id), a, (r) => this.mine(r, a)));
      return at ? here(at) : { side: 'none' };
    }
    const fam = family(a), fits = (c: Choice) => fam.includes(this.room(c.room.id)!.kind);
    const owned = list.filter((c) => this.mine(c.room, a)).map((c) => ({ ...c, score: Math.min(c.score, OWNED - 40) + Math.min(30, Math.abs(c.level - (a.level ?? s.entry.level)) * 12) + (/dance|patio|deck|roof/.test(`${c.room.kind} ${c.room.name}`.toLowerCase()) ? 20 : 0) + (this.served(c.room.id) ? -10 : 0) })).sort((m, n) => m.score - n.score);
    const best = owned[0];
    if (best && (!g || twin || !out.length || holds(best.room, a.id, a.name) >= 2 || holds(g.room, a.id, a.name) < 2 || g.score > OWNED)) {
      const c = here(best);
      if (c.side === 'here' && !c.mark) c.list = [...owned, ...list.filter((q) => !owned.some((o) => o.room.id === q.room.id))];
      return c;
    }
    if (this.joined && out.length) {
      const via = out.filter((w) => w.label && names(w.label, a.name)).sort((m, n) => names(n.label, a.name) - names(m.label, a.name))[0];
      if (via) return away(via);
      if (g && g.score < MADE) return twin ? adopt(twin) : away();
      const fit = list.find((c) => c.score < MADE && fits(c) && (g || (c.level === (a.level ?? s.entry.level) && edge(c.room, a.at) < 4)));
      return fit ? here(fit) : away();
    }
    if (s.tenant && !names(s.name, a.name)) {

      const floor = a.level !== undefined && this.levels.has(a.level) ? a.level : s.entry.level;
      const inside = this.rooms.some((r) => r.level === floor && edge(r.room, a.at) < 1);
      const claimed = this.rooms.some((r) => r.room.tenant) || s.marks.some((m) => SHOPS.test(m.kind));
      if (claimed || !inside) return { side: 'none' };
    }
    const fit = list.filter((c) => c.score < MADE && !this.room(c.room.id)!.room.tenant && this.served(c.room.id))[0];
    return here(fit && fit.score - list[0].score < 60 ? fit : list[0]);
  }

  private staffIn(r: Room) {
    const twin = (p: XZ, y: number) => this.roomAt(r.level, p, y) ?? this.roomNear(r.level, p, 2.5, y);
    return this.s.people.filter((p) => p.level === r.level && p.outfit === 'staff' && edge(r.room, p.at) < 2.5 && twin(p.at, p.y) === r);
  }
  private served(id: string) { const r = this.room(id); return !!r && this.staffIn(r).length > 0; }

  seeds(level: number): AuthoredPlace[] {
    const s = this.s, at = [s.entry, ...s.ways.filter((w) => !w.beyond && (w.to || w.kind === 'exit') && !w.faint).map((w) => (w.kind === 'exit' ? { ...w, at: beside(w.at, w.yaw, -1) } : w))].filter((p) => p.level === level);
    return at.length ? at : (this.levels.get(level) ?? []).map((r) => ({ ...r.spot, level }));
  }

  footing(level: number, solid: Solid) {
    const L = this.levels.get(level) ?? [], l = this.s.levels.find((q) => q.level === level) ?? { y: this.s.entry.y, low: this.s.entry.y }, ys = [...L.flatMap((r) => [r.y, r.spot.y]), ...this.s.ways.filter((w) => w.level === level).map((w) => w.y), ...this.s.marks.filter((m) => m.level === level).map((m) => m.y), l.low];
    return Footing.build(L.map((r) => r.room.polygon), this.seeds(level), solid, Math.min(l.y, ...ys) - 0.8, Math.max(l.y + 1.6, Math.max(...ys) + 1));
  }

  toward(level: number, goal: number, from: XZ, near: XZ, ok: (w: AuthoredWay) => boolean = () => true): AuthoredWay | null {
    const hops = new Map<number, number>([[goal, 0]]), q = [goal];
    for (let i = 0; i < q.length; i++) for (const w of this.s.ways) if (w.to && !w.beyond && w.to.level === q[i] && !hops.has(w.level)) { hops.set(w.level, hops.get(q[i])! + 1); q.push(w.level); }
    const many = (hops.get(level) ?? 0) > 1;
    const cost = (w: AuthoredWay) => dist(from, w.at) + (w.to!.level === goal ? dist(w.to!.at, near) * 0.7 : 0) + hops.get(w.to!.level)! * 40 - (w.kind === 'elevator' && many ? 30 : 0) - (w.walk ? 4 : 0);
    return this.s.ways.filter((w) => w.level === level && w.to && !w.beyond && w.to.level !== level && hops.has(w.to.level) && hops.get(w.to.level)! < (hops.get(level) ?? Infinity) && ok(w)).sort((m, n) => cost(m) - cost(n))[0] ?? null;
  }

  onward(c: Extract<Claim, { side: 'beyond' }>, a: Anchor, level: number, from: XZ, ok: (w: AuthoredWay) => boolean = () => true): AuthoredWay | null {
    const all = this.s.ways.filter((w) => w.beyond && w.to && this.open.has(w.level));
    const trade = a.type === 'shop' && a.trade === 'food' ? /caf|coffee|dining|food|court/i : a.type === 'shop' ? /shop|store|market/i : null;
    const cost = (w: AuthoredWay) => {
      const d = Math.abs(w.to!.level - c.level), label = w.label.normalize('NFD');
      let v = d * (w.kind === 'elevator' ? 35 : 50) + dist(w.to!.at, c.near) + (w.level === level ? dist(from, w.at) * 0.8 : 30 + Math.abs(w.level - level) * 5);
      if (w === c.via) v -= 300;
      else if (c.room && names(w.label, c.room)) v -= 80;
      else if (trade?.test(label)) v -= 8;
      else if (/restroom|bathroom|office|classroom|lecture|seminar|\blabs?\b|computer|backstage|tunnel|meeting|study|conference/i.test(label)) v += 20;
      return v;
    };
    for (const w of all.sort((m, n) => cost(m) - cost(n))) {
      if (w.level !== level) { const next = this.toward(level, w.level, from, w.at, ok); if (next) return next; } else if (ok(w)) return w;
    }
    return null;
  }

  stretch(F: Footing | null, me: XZ) {
    const part = F ? F.W.partNear(me, 2.5) : 0;
    return part && F!.W.partArea(part) >= 8 ? part : 0;
  }
  canUse(F: Footing | null, part: number, w: AuthoredWay) {
    if (!F || !part) return true;
    const W = F.W, there = W.partAt(w.at);
    return there === part || W.near(w.at, there ? 3 : 6, (k) => W.part[k] === part) >= 0;
  }

  spot(a: Anchor, c: Here, F: Footing | null, taken: XZ[], cast?: Cast, mine = 0): Placed | null {
    const L = this.levels.get(c.level) ?? [], ways = this.s.ways.filter((w) => w.level === c.level && !w.walk);
    const shadow = (p: XZ) => ways.some((w) => !w.faint && (w.covers ? w.covers(p[0], p[1], 0.3) : dist(w.at, p) < w.radius + 0.3));
    const first = this.s.entry.level === c.level ? this.s.entry.at : this.seeds(c.level)[0]?.at ?? c.near;
    if (c.mark) {
      const spot = this.marked(a, c.mark, c.room, F, cast, shadow, mine);
      if (spot) return { spot, room: c.room };
      if (c.spare?.length) return this.spot(a, this.at(c.spare[0], c.spare.slice(1)), F, taken, cast, mine);
      const r = c.room, keep = r && F && F.W.holds(L.indexOf(r), mine || F.W.partNear(first, 6));
      const alt = this.instead(a, c, c.level), list = alt.list ?? [];
      const rest = this.spot(a, keep ? { side: 'here', level: c.level, near: r.spot.at, room: r, list: [{ level: c.level, room: r.room, score: -1e4 }, ...list] } : alt, F, taken, cast, mine);
      return rest && { ...rest, fallback: true };
    }
    const W = F?.W;
    if (!c.list.length) return this.byDoor(a, c.level, F, first, mine, shadow);
    const got = c.list.findIndex((q) => q.level === c.level && !!this.room(q.room.id));
    const live = (q: Choice) => { const i = q.level === c.level ? L.indexOf(this.room(q.room.id)!) : -1; return !!W && i >= 0 && W.openArea(i) > 0.5 && (!mine || W.holds(i, mine)); };
    const found = F && L.length ? c.list.find(live) : undefined, pick = found && found.score < c.list[0].score + 400 ? found : c.list[Math.max(0, got)];
    let home = this.room(pick.room.id);
    if (!home) return this.byDoor(a, c.level, F, first, mine, shadow);
    const o = home.spot;
    if (!F || !W) return { spot: { at: o.at, y: o.y, yaw: o.yaw, look: beside(o.at, o.yaw, 1.2), radius: a.type === 'rite' ? 3 : 2.6 }, room: home };

    let idx = L.indexOf(home);
    const arrivals = [...new Set([first, ...this.seeds(c.level).map((p) => p.at)].map((p) => W.partAt(p)).filter(Boolean))];
    let part = mine || (arrivals.find((t) => this.inPart(F, idx, t)) ?? 0), moved = false;
    if (!part) {
      const size = new Map<number, number>();
      for (let k = 0; k < W.part.length; k += 2) if (W.part[k]) size.set(W.part[k], (size.get(W.part[k]) ?? 0) + 1);
      part = arrivals.sort((m, n) => (size.get(n) ?? 0) - (size.get(m) ?? 0))[0] ?? [...size].sort((m, n) => n[1] - m[1])[0]?.[0] ?? 0;
    }
    if (part && !this.inPart(F, idx, part) && W.near(home.spot.at, 6, (k) => W.part[k] === part) < 0) {
      const next = c.list.find((q) => q.level === c.level && W.holds(L.indexOf(this.room(q.room.id)!), part));
      if (!next) return this.byDoor(a, c.level, F, first, part, shadow);
      home = this.room(next.room.id)!; idx = L.indexOf(home); moved = true;
    }
    const tail = moved ? { fallback: true } : {};
    const ok = (k: number) => k >= 0 && W.open(k) && (!part || W.part[k] === part);
    const loose = (k: number) => ok(k) && (W.g.cell > 0.3 || W.gap[k] >= 2);
    const people = this.s.people.filter((p) => p.level === c.level);
    const crowded = (p: XZ) => people.some((o) => o.anim !== 'sit' && dist(o.at, p) < 0.8);
    const snap = (p: XZ, r = 1.5) => { const k = W.near(p, r, (q) => loose(q) && !crowded(W.at(q))); return k >= 0 ? k : W.near(p, r, ok); };
    const sight = (p: XZ, y: number, q: XZ) => {
      const d = dist(p, q);
      if (!cast || d < 0.2 || cast(p, y, [(q[0] - p[0]) / d, (q[1] - p[1]) / d], d) >= d - 0.35) return 0;
      if (W.open(W.idx(p[0], p[1]))) return Infinity;
      const dir: XZ = [(p[0] - q[0]) / d, (p[1] - q[1]) / d];
      let open = 0;
      while (open < d && W.open(W.idx(q[0] + dir[0] * (open + 0.15), q[1] + dir[1] * (open + 0.15)))) open += 0.15;
      return open < 0.2 || cast(q, y, dir, open) >= open ? 10 : Infinity;
    };
    const make = (k: number, look: XZ, radius = 2.6): Spot => {
      const at = W.at(k);
      return { at, y: F.y[k], yaw: dist(at, look) > 0.1 ? yawTo(at, look) : home.spot.yaw, look, radius: shadow(at) ? Math.min(radius, 1.8) : Math.max(radius, Math.min(3.2, dist(at, look))) };
    };
    const seats = this.s.seats.filter((q) => q.level === c.level), seated = (p: XZ) => seats.some((q) => dist(q.at, p) < 1.4);
    const toll = (p: XZ) => (shadow(p) ? 25 : 0) + (seated(p) ? 5 : 0) + (taken.some((t) => dist(t, p) < 3.5) ? 12 : 0) + dist(p, first) * 0.08;

    const across = (o: { at: XZ; y: number }, yaw: number): { k: number; look: XZ; desk: boolean; more?: number } | null => {
      const start = W.idx(o.at[0], o.at[1]);
      const buried = !W.open(start);
      let hit = buried ? 0 : -1, cleared = -1;
      for (let d = W.g.cell; d < (buried ? 5.5 : 4.5); d += W.g.cell * 0.5) {
        const k = W.idx(...beside(o.at, yaw, d));
        if (k < 0 || (d > 0.4 && F.walled(k, o.y + 0.6, o.y + 2.1))) return null;
        if (!W.open(k)) { if (hit < 0) hit = d; } else if (hit < 0) { if (d > 2.2) break; } else if (ok(k)) { cleared = d; break; }
        if (!buried && hit >= 0 && d - hit > 2.6) return null;
      }
      if (hit >= 0) {
        if (cleared < 0) return null;
        const front = beside(o.at, yaw, (hit + cleared) / 2), cost = buried ? 0 : sight(front, o.y + 1.85, beside(o.at, yaw, cleared + 0.5));
        if (cost === Infinity) return null;
        const k = snap(beside(o.at, yaw, cleared + 0.5), 1.2);
        if (k < 0 || Math.abs(F.y[k] - o.y) > 1) return null;
        return { k, look: beside(o.at, yaw, buried ? Math.max(0, cleared - 0.5) : (hit + cleared) / 2), desk: true, more: cleared * 2 + cost };
      }
      const k = snap(beside(o.at, yaw, 1.3), 1);
      return k >= 0 && Math.abs(F.y[k] - o.y) < 1 && dist(W.at(k), o.at) > 0.7 ? { k, look: o.at, desk: false } : null;
    };

    const cands: { k: number; look: XZ; score: number; room: Room }[] = [];
    const offer = (room: Room, q: { k: number; look: XZ }, base: number) => cands.push({ k: q.k, look: q.look, score: base + toll(W.at(q.k)), room });
    const things = this.s.items().filter((t) => t.level === c.level);
    const within = (r: Room, p: XZ, y: number, slack = 1.2) => (edge(r.room, p) < slack && (this.roomAt(c.level, p, y) ?? this.roomNear(c.level, p, slack, y)) === r);

    let rooms: [Room, number][] = [[home, 0]];
    if (a.type === 'shop' && /dining|restaurant/.test(home.kind)) {
      rooms = [...rooms, ...L.filter((r) => r !== home && r.kind === 'counter' && !r.room.tenant && r.area < home.area && near(r, home, 4)).map((r): [Room, number] => [r, home.area > 150 ? -6 : 8])];
    }
    for (const [r, extra] of rooms) {
      if (a.type === 'shop') {
        for (const t of things) {
          if (!within(r, t.at, t.y)) continue;
          const rank = counterRank(t, a);
          if (rank === null) continue;
          const brand = t.businesses?.includes(a.id) ? -5 : 0;
          if ((t.y - r.y > 0.5 && t.y - r.y < 1.5) || (!t.use && rank > 4)) {
            this.round(F, t.at, ok, snap, sight).forEach((q) => offer(r, q, rank + extra + brand + q.more));
            continue;
          }
          const front = t.use ?? beside(t.at, t.yaw, t.size[2] / 2 + 0.8);
          for (const [p, pen] of [[front, 0], [beside(t.at, t.yaw, -(t.size[2] / 2 + 0.8)), 8], [beside(front, t.yaw, 0, t.size[0] * 0.3), 2], [beside(front, t.yaw, 0, -t.size[0] * 0.3), 2]] as [XZ, number][]) {
            const k = snap(p, 1.3);
            if (k < 0) continue;
            const u = W.at(k), d = dist(u, t.at);
            const cost = d > Math.max(t.size[0], t.size[2]) / 2 + 2.2 ? Infinity : sight(t.at, t.y + 1.85, u);
            if (cost < Infinity) offer(r, { k, look: t.at }, rank + extra + brand + pen + cost + dist(u, p) * 3);
          }
        }
        for (const p of this.staffIn(r)) {
          const busy = (p.anim === 'interact' ? 0 : p.anim === 'sit' ? 3 : 1.5) + extra;
          for (const turn of [0, 0.35, -0.35, 0.8, -0.8, 1.57, -1.57, 2.4, -2.4, Math.PI]) {
            const q = across(p, p.yaw + turn);
            if (q) offer(r, q, busy + (q.desk ? 3 + (q.more ?? 0) : 22) + Math.abs(turn) * 6);
          }
        }
      } else {
        const want = /^rub/i.test(a.act) ? /statue|bust|sculpture|monument|plaque|display_case/ : /song|sing/i.test(a.act) ? /piano|reception|(^|[ _])counter/ : /cheer/i.test(a.act) ? null : /fireplace|piano|coffee_table/;
        if (want) for (const t of things) {
          const what = `${t.asset} ${t.kinds}`;
          if (!want.test(what) || /clutter|art\b/.test(what) || !within(r, t.at, t.y)) continue;
          const p = t.use ?? beside(t.at, t.yaw, t.size[2] / 2 + 1.1), k = snap(p, 1.8);
          const cost = k < 0 ? Infinity : sight(t.at, Math.max(F.y[k] + 1.6, t.y + t.size[1] + 0.1), W.at(k));
          if (cost < Infinity) offer(r, { k, look: t.at }, cost + (/statue|bust|fireplace/.test(what) ? 0 : 8));
        }
      }
    }
    cands.sort((m, n) => m.score - n.score);
    const best = cands[0];
    if (best) return { spot: make(best.k, best.look), room: best.room, ...tail };

    const i = idx, aim = home.spot.at;
    const inRoom = (k: number) => ok(k) && W.g.room[k] === i;
    const clearAll = (k: number) => inRoom(k) && W.room(k) >= 0.5 && !shadow(W.at(k)) && !crowded(W.at(k)) && !seated(W.at(k)) && !taken.some((t) => dist(t, W.at(k)) < 3.5);
    let k = W.near(aim, 14, clearAll);
    if (k < 0) k = W.near(aim, 14, (q) => inRoom(q) && !shadow(W.at(q)));
    if (k < 0) k = W.near(aim, 30, inRoom);
    if (k < 0) k = W.near(aim, 6, ok);
    if (k < 0) k = W.cellIn(i, part);
    if (k < 0) return this.byDoor(a, c.level, F, first, part, shadow);
    const at = W.at(k);
    if (a.type === 'shop' && !people.some((o) => dist(o.at, at) < 3.5) && !taken.some((t) => dist(t, at) < 3.5)) for (let n = 0; n < 12; n++) {
      const q = beside(at, home.spot.yaw + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.52, 1.3), o = W.idx(q[0], q[1]);
      if (!loose(o) || !inRoom(o) || !W.clear(at, q) || Math.abs(F.y[o] - F.y[k]) > 0.2 || shadow(q) || W.across(q, yawTo(q, at)) < 1.5) continue;
      return { spot: { ...make(k, q), host: { at: q, yaw: yawTo(q, at), room: home.room.id } }, room: home, ...tail };
    }
    return { spot: make(k, beside(at, home.spot.yaw, 1), a.type === 'rite' ? 3.2 : 2.6), room: home, ...tail };
  }

  private byDoor(a: Anchor, level: number, F: Footing | null, first: XZ, part: number, shadow: (p: XZ) => boolean): Placed | null {
    if (!F) return null;
    const W = F.W, on = (k: number) => !part || W.part[k] === part;
    let k0 = W.near(first, 6, on);
    for (let k = 0; k0 < 0 && k < W.part.length; k++) if (W.part[k] && on(k)) { k0 = W.cellIn(W.g.room[k], W.part[k]); if (k0 < 0) k0 = k; }
    if (k0 < 0) return null;
    const o = W.at(k0), t = W.part[k0];
    let k = W.near(o, 5, (q) => W.part[q] === t && W.room(q) >= 0.25 && !shadow(W.at(q)) && Math.abs(F.y[q] - F.y[k0]) < 0.5 && W.clear(o, W.at(q)));
    if (k < 0) k = k0;
    const at = W.at(k), r = this.levels.get(level)?.[W.g.room[k]], yaw = r && dist(r.spot.at, at) > 1 ? yawTo(at, r.spot.at) : dist(first, at) > 0.5 ? yawTo(first, at) : 0;
    return { spot: { at, y: F.y[k], yaw, look: beside(at, yaw, 1), radius: a.type === 'rite' ? 3.2 : 2.8 }, room: r, fallback: true };
  }

  private inPart(F: Footing, i: number, part: number) { return F.W.holds(i, part); }

  private round(F: Footing, at: XZ, ok: (k: number) => boolean, snap: (p: XZ, r?: number) => number, sight: (p: XZ, y: number, q: XZ) => number) {
    const out: { k: number; look: XZ; more: number }[] = [];
    for (let n = 0; n < 8; n++) {
      const yaw = (n * Math.PI) / 4;
      for (let d = 0.3; d < 2.6; d += 0.15) {
        const p = beside(at, yaw, d), k0 = F.W.idx(p[0], p[1]);
        if (!F.W.open(k0)) continue;
        const cost = ok(k0) ? sight(at, F.y[k0] + 1.85, p) : Infinity;
        if (cost < Infinity) { const k = snap(beside(at, yaw, d + 0.5), 1); if (k >= 0) out.push({ k, look: at, more: d * 2 + (n % 2) + cost }); }
        break;
      }
    }
    return out;
  }

  private marked(a: Anchor, m: Mark, r: Room | undefined, F: Footing | null, cast: Cast | undefined, shadow: (p: XZ) => boolean, mine = 0): Spot | null {
    const radius = m.radius ?? (shadow(m.at) ? 1.8 : a.type === 'rite' ? 2.2 : 2.4);
    let at = m.at, y = m.y, look = m.look, yaw = m.yaw;
    if (F) {
      let k = F.W.idx(at[0], at[1]);
      const W = F.W, fits = (q: number) => !mine || W.part[q] === mine;
      if (!F.W.open(k) || !fits(k)) k = F.W.near(at, 3, fits);
      if (k < 0 && mine) k = F.W.near(at, 4.5, fits);
      if (k < 0 && this.s.levels.some((l) => l.level === m.level) && this.levels.get(m.level)?.length && (mine || W.part.some((t) => t > 0))) return null;
      if (k >= 0) {
        y = F.y[k];
        if (dist(F.W.at(k), at) > 0.7) {
          look ??= m.at;
          const far = dist(F.W.at(k), m.at), yawOut = yawTo(m.at, F.W.at(k)), o = F.W.near(beside(m.at, yawOut, far + 0.5), 0.8, (q) => F.W.part[q] === F.W.part[k]);
          at = F.W.at(o >= 0 ? o : k); y = F.y[o >= 0 ? o : k];
        } else if (Math.abs(m.y - y) < 0.3) y = m.y;
      }
    }
    if (look && dist(look, at) > 12) look = undefined;
    if (!look) {
      if (!m.faced) {
        let bd = 3;
        yaw = r && dist(r.spot.at, at) > 1 ? yawTo(at, r.spot.at) : m.yaw;
        if (cast) for (let n = 0; n < 16; n++) { const t = (n * Math.PI) / 8, q = beside([0, 0], t, 1), d = cast(at, y + 1.2, q, 3); if (d < bd) { bd = d; yaw = t; } }
      }
      const d = cast ? Math.min(1.8, Math.max(0.8, cast(at, y + 1.3, beside([0, 0], yaw, 1), 2) + 0.1)) : 1.2;
      look = beside(at, yaw, d);
    }
    return { at, y, yaw: yawTo(at, look), look, radius: m.radius !== undefined ? Math.max(1.2, Math.min(8, m.radius)) : Math.max(radius, Math.min(3, dist(at, look) + 0.8)) };
  }
}

const middle = (r: InteriorRoom): XZ => centroid(r.polygon[0]);

function edge(r: InteriorRoom, p: XZ) {
  if (inPolygon(r.polygon, p[0], p[1])) return 0;
  const ring = r.polygon[0];
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, segGap(p, ring[j], ring[i]));
  return d;
}
const near = (a: Room, b: Room, d: number) => a.room.polygon[0].some((p) => edge(b.room, p) < d) || b.room.polygon[0].some((p) => edge(a.room, p) < d);

function counterRank(t: Item, a: ShopAnchor): number | null {
  const w = `${t.asset} ${t.kinds}`.toLowerCase();
  if (/back_?(bar|counter)|kitchen|\bart\b|artwork|stool|chair|table/.test(w)) return null;
  if (/clutter/.test(w)) return /counter|bar_(pints|bottles)/.test(w) && a.trade === 'food' ? 16 : null;
  if (/reception/.test(w)) return a.trade === 'food' ? 14 : 4;
  if (/counter|serving_line|checkout|cash|register|cashier|coffee_bar|host_stand|food_stall/.test(w)) return 0;
  if (/kiosk/.test(w)) return 10;
  if (/pastry|display_case/.test(w)) return 11;
  if (/espresso|coffee_machine/.test(w)) return a.trade === 'food' ? 12 : null;
  if (a.trade === 'fitness') return /treadmill|weights|gym_equipment/.test(w) ? 30 : null;
  if (a.trade === 'care') return /desk|massage|salon/.test(w) ? 14 : null;
  return null;
}

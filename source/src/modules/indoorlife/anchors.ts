import type { XZ } from '../../core/data.ts';
import { centroid, inPolygon, ringArea } from '../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom, SurveyItem } from '../interiors/api.ts';
import type { Anchor, AnchorPlace } from './api.ts';
import { beside, dist, yawTo } from './grid.ts';
import { isCounter, type Hall, type Place } from './rooms.ts';

type ShopAnchor = Extract<Anchor, { type: 'shop' }>;
type RiteAnchor = Extract<Anchor, { type: 'rite' }>;
export interface Choice { level: number; room: InteriorRoom; score: number }

export const words = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^(the|and|of|shop|store|uiuc|campus)$/.test(w));
const flat = (s = '') => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function owns(r: InteriorRoom, id: string, name: string) {
  if (r.tenant && (r.tenant === id || flat(r.tenant) === flat(name))) return 3;
  if (r.name && flat(r.name) === flat(name)) return 2;
  const A = words(name), B = words(r.name), C = r.tenant ? words(r.tenant) : [];
  const like = (o: string[]) => {
    if (!A.length || !o.length) return false;
    const [s, l] = A.length <= o.length ? [A, o] : [o, A];
    return (s.length > 1 || s[0].length > 4) && (s.every((w) => l.includes(w)) || (s[0] === l[0] && s.filter((w) => l.includes(w)).length * 3 >= s.length * 2));
  };
  return like(C) || (!r.tenant && like(B)) ? 1 : 0;
}

export const TRADE: Record<string, string[]> = {
  food: ['counter', 'cafe', 'restaurant', 'dining', 'bar', 'shop', 'kitchen'],
  care: ['counter', 'clinic', 'salon', 'shop'],
  fitness: ['counter', 'fitness', 'gym', 'shop'],
  goods: ['counter', 'shop', 'game_room', 'cafe', 'restaurant', 'dining'],
};
const OFF = new Set(['reserved', 'stairs', 'elevator', 'restroom', 'bathroom', 'storage', 'mechanical', 'locker', 'dorm', 'bedroom', 'living', 'apartment', 'hall', 'dining_room', 'garage']);
const RANK: Record<string, number> = { counter: 0, lobby: 4, dining: 3, cafe: 3, shop: 3, lounge: 8, concourse: 9, library: 10, gallery: 12, corridor: 16 };
const usable = (r: InteriorRoom, k: string) => (r?.polygon?.[0]?.length ?? 0) > 0 && r.kind !== 'void' && !r.home && k !== 'reserved';
export const closed = (r: InteriorRoom, k: string) => !usable(r, k) || OFF.has(k) || (!!r.unit && !r.tenant);
const floorsOf = (L: InteriorLayout) => (Array.isArray(L?.floors) ? L.floors.filter((f) => !!f && Number.isFinite(f.level)) : []);
const ground = (L: InteriorLayout) => (L.floors.find((f) => f.level === 0 && !f.basement) ?? L.floors.find((f) => !f.basement) ?? L.floors[0])?.level ?? 0;
const area = (r: InteriorRoom) => Math.abs(ringArea(r.polygon[0]));
const gapTo = (r: InteriorRoom, at: XZ) => (inPolygon(r.polygon, at[0], at[1]) ? 0 : dist(centroid(r.polygon[0]), at));

export function choices(a: Anchor, L: InteriorLayout, kindOf: (r: InteriorRoom) => string): Choice[] {
  const all = floorsOf(L);
  if (all.length !== L?.floors?.length || all.some((f) => !Array.isArray(f.rooms) || f.rooms.some((r) => !r || typeof r.kind !== 'string'))) L = { ...L, floors: all.map((f) => ({ ...f, rooms: (Array.isArray(f.rooms) ? f.rooms : []).filter((r) => !!r && typeof r.kind === 'string') })) };
  return a.type === 'shop' ? shopChoices(a, L, kindOf) : riteChoices(a, L, kindOf);
}

function shopChoices(a: ShopAnchor, L: InteriorLayout, kindOf: (r: InteriorRoom) => string): Choice[] {
  const fam = TRADE[a.trade ?? 'goods'] ?? TRADE.goods, g = ground(L), asked = Number.isFinite(a.level) ? a.level! : g;
  const want = L.floors.reduce<InteriorFloor | undefined>((m, f) => (!m || Math.abs(f.level - asked) < Math.abs(m.level - asked) ? f : m), undefined)?.level ?? g;
  const out: Choice[] = [];
  for (const f of L.floors) for (const r of f.rooms ?? []) {
    const k = kindOf(r);
    if (!usable(r, k)) continue;
    const own = owns(r, a.id, a.name), rank = k === 'kitchen' && r.kind !== 'break_room' ? -1 : fam.indexOf(k), size = Math.min(12, area(r) / 20);
    let score: number;
    if (own >= 1) {
      const off = OFF.has(k) || k === 'kitchen_pro' || r.kind === 'stage' ? 60 : 0;
      score = [0, 80, 10, 0][own] + off + (rank >= 0 ? rank * 4 : 30) - size;
    } else if (OFF.has(k) || (r.unit && !r.tenant) || r.kind === 'stage') continue;
    else if (rank >= 0 && !r.tenant && !/circulation|nurse/.test(r.kind)) score = 300 + Math.abs(f.level - want) * 80 + gapTo(r, a.at) + rank * 8 - size;
    else if (RANK[k] !== undefined || f.level === want) score = (f.level === want ? 600 : 900 + Math.abs(f.level - g) * 50) + (RANK[k] ?? 30) * 3 + Math.min(60, gapTo(r, a.at)) - size + (r.tenant ? 40 : 0);
    else continue;
    out.push({ level: f.level, room: r, score });
  }
  return out.sort((m, n) => m.score - n.score);
}

const SHRINE = /statue|bust|sculpture|monument|plaque|memorial/i;
const hasShrine = (r: InteriorRoom, re: RegExp) => (Array.isArray(r.furnishings) && r.furnishings.some((f) => re.test(f?.item))) || (Array.isArray(r.furniture) && r.furniture.some((f) => re.test(f?.kind)));

function riteChoices(a: RiteAnchor, L: InteriorLayout, kindOf: (r: InteriorRoom) => string): Choice[] {
  const g = ground(L), text = `${a.name} ${a.text}`.toLowerCase(), act = a.act.toLowerCase();
  const rub = /^rub/.test(act), song = /song|sing/.test(act), cheer = /cheer/.test(act);
  const subject = words(/^rub (.+?)['’ ]s? /.exec(act)?.[1] ?? '').filter((w) => w.length > 3 && !L.name?.toLowerCase().includes(w));
  const said = ['lobby', 'atrium', 'foyer', 'lounge', 'theater', 'theatre', 'rotunda', 'courtyard', 'reading room', 'chapel'].filter((w) => new RegExp(`\\b${w}\\b`).test(text));
  const out: Choice[] = [];
  for (const f of L.floors) for (const r of f.rooms ?? []) {
    const k = kindOf(r);
    if (!usable(r, k) || OFF.has(k) || r.unit || r.kind === 'stage') continue;
    let score: number;
    if (rub) score = ({ lobby: 10, gallery: 14, concourse: 18, corridor: 20, lounge: 24, library: 30 } as Record<string, number>)[k] ?? 60;
    else if (song) score = ({ lobby: 5, concourse: 15, lounge: 18, corridor: 25, music: 26 } as Record<string, number>)[k] ?? 60;
    else if (cheer) score = ({ concourse: 0, stands: 4, gym: 6, theater: 8, lobby: 12, lounge: 18, corridor: 24 } as Record<string, number>)[k] ?? 60;
    else score = ({ lounge: 4, library: 8, lobby: 10, gallery: 12, theater: 14, concourse: 20, corridor: 32 } as Record<string, number>)[k] ?? 60;
    if (rub) {
      if (hasShrine(r, /statue|bust/i)) score -= 40; else if (hasShrine(r, SHRINE)) score -= 20;
      if (SHRINE.test(`${r.name} ${r.finish} ${r.use}`)) score -= 10;
      if (subject.some((w) => `${r.name} ${r.use}`.toLowerCase().includes(w))) score -= 30;
    }
    const about = `${k} ${r.kind} ${(r.name ?? '').toLowerCase()}`.replace('theatre', 'theater');
    if (said.some((w) => about.includes(w.replace('theatre', 'theater')))) score -= 15;
    if (/vestibule/.test(r.kind) && area(r) < 40) score += 15;
    if (r.tenant) score += 15;
    if (area(r) < 15) score += 20;
    score += Math.abs(f.level - g) * (rub ? 12 : 15) - Math.min(k === 'corridor' ? 0 : 10, area(r) / (cheer ? 150 : 40));
    out.push({ level: f.level, room: r, score });
  }
  return out.sort((m, n) => m.score - n.score);
}

const OFFBEAT = (it: SurveyItem) => /salad_bar|beverage/.test(it.src ?? '');

export function spotFor(a: Anchor, hall: Hall, p: Place, from?: number): NonNullable<AnchorPlace['spot']> | null {
  const W = hall.W, part = from ?? W.partAt(p.info.spot.at);
  const shadowed = (q: XZ) => hall.survey.ways.some((w) => dist(w.at, q) < w.radius + 0.3);
  const okCell = (k: number) => (!part || W.part[k] === part) && hall.survey.reached(W.g.room[k]);
  type Spot = NonNullable<AnchorPlace['spot']>;
  const make = (at: XZ, look: XZ, radius = 2.6): Spot => {
    const r = W.roomAt(at), o = hall.places[r];
    return { at, y: p.info.floorY, yaw: dist(at, look) > 0.1 ? yawTo(at, look) : p.info.spot.yaw, look, radius, from: o && o !== p ? [o.info.room.id] : [] };
  };
  const claim = (s: Spot) => {
    const w = hall.survey.ways.find((q) => dist(q.at, s.at) < q.radius + 0.3);
    if (w && dist(w.at, s.at) > 1.6) { s.fore = true; s.radius = 1.5; }
  };
  const facing = (it: SurveyItem, gap: number, round = false): Spot | null => {
    let fallback: Spot | null = null;
    const near = hall.places[it.room];
    for (const turn of round ? [0, 1, 3, 2] : [0, 2]) {
      const yaw = it.yaw + (turn * Math.PI) / 2, w = it.size[turn % 2 ? 2 : 0], d = it.size[turn % 2 ? 0 : 2];
      for (const s of w > 1.5 ? [0, -0.25, 0.25] : [0]) {
        const look = beside(it.at, yaw, 0, s * w);
        const k = W.near(beside(look, yaw, d / 2 + gap), 1.3, okCell);
        if (k < 0) continue;
        const at = W.at(k), r = W.g.room[k];
        if (r !== near.i && r !== p.i && !hall.next(near).includes(r)) continue;
        if (!W.sight(at, beside(look, yaw, d / 2 + Math.min(0.55, gap)))) continue;
        const spot = make(at, look);
        if (!shadowed(at)) return spot;
        fallback ??= spot;
      }
      if (fallback && !round) return fallback;
    }
    return fallback;
  };

  type Thing = [SurveyItem, number, boolean?];
  let things: Thing[];
  const of = (re: RegExp, gap: number, round = false): Thing[] => p.items.filter((it) => re.test(`${it.kind} ${it.src ?? ''}`) && it.y < 1.8).slice(0, 4).map((it) => [it, gap, round]);
  if (a.type === 'shop') {
    const door = hall.survey.ways[0]?.land ?? p.ways[0]?.at ?? p.info.spot.at, toward = gapTo(p.info.room, a.at) === 0 || p.info.area > 400 ? a.at : door;
    const host = (it: SurveyItem) => (hall.places[it.room].hosts.some((h) => dist(h.at, it.at) < it.size[0] / 2 + 1.6) ? 0 : 15);
    const rank = (it: SurveyItem) => host(it) + (OFFBEAT(it) || it.kind === 'serve_station' ? 30 : 0) + (it.kind === 'reception' && a.trade === 'food' ? 10 : 0) + dist(it.at, toward) * 0.3 - it.size[0];
    let desks = p.items.filter(isCounter);
    if (!desks.length) {
      for (const o of p.ways) {
        const q = hall.places[o.a === p.i ? o.b : o.a];
        if (!q || !['counter', ...(TRADE[a.trade ?? 'goods'] ?? TRADE.goods)].includes(q.info.kind)) continue;
        const serves = q.info.kind === 'counter' && !!p.info.room.name && p.info.room.name.length > 5 && (q.info.room.use ?? '').toLowerCase().includes(p.info.room.name.toLowerCase());
        if (q.info.room.tenant && !owns(q.info.room, a.id, a.name) && !serves) continue;
        if (p.info.kind !== 'counter' && !q.info.room.tenant && !(q.info.kind === 'counter' && p.joins.includes(q.i))) continue;
        desks = [...desks, ...q.items.filter((it) => isCounter(it) && dist(it.at, serves ? o.at : p.info.spot.at) < 15)];
      }
    }
    things = [
      ...desks.sort((m, n) => rank(m) - rank(n)).slice(0, 6).map((it): Thing => [it, 0.8]),
      ...(a.trade === 'care' ? of(/desk|exam/, 0.8) : a.trade === 'fitness' ? [] : of(/^atm|kiosk|display|kitchen_counter|coffee/, 0.8)),
    ];
  } else if (/^rub/i.test(a.act)) things = [...of(/statue|bust|sculpture|monument/, 1.0, true), ...of(/plaque|display_case|art/, 1.1)];
  else if (/song|sing/i.test(a.act)) things = [...p.items.filter(isCounter).map((it): Thing => [it, 0.9]), ...of(/piano/, 0.9)];
  else if (!/cheer/i.test(a.act)) things = [...of(/fireplace/, 1.3), ...of(/coffee_table|piano/, 1.1, true)];
  else things = [];

  for (let i = 0; i < things.length; i++) {
    const [it, gap, round] = things[i], s = facing(it, gap, round);
    if (!s) continue;
    const pick = shadowed(s.at) ? things.slice(i + 1, i + 4).filter(([o]) => isCounter(o) === isCounter(it) && a.type === 'shop').map(([o, g]) => facing(o, g)).find((q) => q && !shadowed(q.at)) ?? s : s;
    claim(pick);
    return pick;
  }

  for (const [it, gap, round] of things.slice(0, 2)) {
    const s = !round && isCounter(it) ? facing(it, gap, true) : null;
    if (s && !shadowed(s.at)) return s;
  }

  const ways = hall.survey.ways.filter((w) => dist(w.at, p.info.spot.at) < p.info.box.width + p.info.box.depth + 30);
  const aim = a.at && inPolygon(p.info.room.polygon, a.at[0], a.at[1]) ? a.at : p.info.spot.at;
  const reach = Math.max(6, p.info.box.width, p.info.box.depth);
  let k = W.near(aim, Math.min(reach, 14), (c) => W.g.room[c] === p.i && okCell(c) && W.room(c) >= 0.2 && (!ways.length || !ways.some((w) => dist(w.at, W.at(c)) < w.radius + 0.3)));
  if (k < 0) k = W.near(aim, reach, (c) => W.g.room[c] === p.i && okCell(c));
  if (k < 0) { k = W.cellIn(p.i, part); if (k >= 0 && !okCell(k)) k = -1; }
  if (k < 0) return null;
  const at = W.at(k);
  if (a.type === 'shop') {
    for (let i = 0; i < 12; i++) {
      const q = beside(at, p.info.spot.yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.52, 1.3), c = W.idx(q[0], q[1]);
      if (!W.open(c) || W.taken(c) || W.g.room[c] !== p.i || !W.clear(at, q)) continue;
      const face = yawTo(q, at);
      if (W.across(q, face) < 1.2 || hall.busy(q, p, -0.8)) continue;
      const s = make(at, q, 2.8);
      s.host = { at: q, yaw: face, room: p.info.room.id };
      claim(s);
      return s;
    }
  }
  const s = make(at, beside(at, p.info.spot.yaw, 1), a.type === 'rite' ? 3.2 : 2.8);
  claim(s);
  return s;
}

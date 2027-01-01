import type { AssetEntry } from '../../../core/assets.ts';
import { yawForward } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { Quality } from '../../../core/types.ts';
import { CATALOG } from '../catalog.ts';
import type { Item } from '../furnish.ts';
import { clamp } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import { byAtlas, suited } from '../kits2/mix-fit.ts';
import type { Choice, Style } from '../match.ts';
import { alike, type Families, type Family } from './families.ts';
import { Budget, atWall, beside, gapTo, spaceOf, swap, type Floor, type Room } from './floor.ts';

export { Families } from './families.ts';

const LIMIT: Record<Quality, [number, number, number]> = { low: [0, 0, 0], medium: [14, 2.5, 6], high: [32, 6, 18], ultra: [48, 10, 32] };


const RUNS = new Set(['stacks', 'serving_counter', 'seat_row', 'kitchen_counter', 'gondola', 'wall_shelf', 'cooler', 'bar_counter']);
const SEATS = new Set(['chair', 'office_chair', 'stool', 'armchair', 'sofa', 'bench']);
const HOSTS = new Set(['table', 'cafe_table', 'high_table', 'round_table', 'conference_table', 'reading_table', 'coffee_table', 'desk', 'student_desk', 'cubicle', 'lab_bench', 'workbench', 'bar_counter', 'counter', 'reception', 'instructor']);
export const isHost = (it: Item) => it.y < 0.1 && (HOSTS.has(it.kind) || (it.kind === 'custom' && /table/.test(it.src ?? '')));
export const isSeat = (it: Item) => SEATS.has(it.kind) || (!!it.seat && it.y < 0.1);

interface Group { x: number; z: number; host?: Item; items: Item[] }

export function groupsOf(items: Item[]): Group[] {
  const hosts: Group[] = [], rest: Group[] = [], cells = new Map<number, Group[]>(), C = 4, key = (i: number, j: number) => i * 4096 + j;
  for (const it of items) if (isHost(it)) {
    const g = { x: it.x, z: it.z, host: it, items: [it] };
    hosts.push(g);
    const k = key(Math.floor(it.x / C), Math.floor(it.z / C)), l = cells.get(k);
    if (l) l.push(g); else cells.set(k, [g]);
  }
  for (const it of items) {
    if (isHost(it)) continue;
    const seat = isSeat(it), top = it.kind === 'computer' || (it.y > 0.3 && it.y < 1.4 && !it.solid && CATALOG[it.kind]?.y === undefined), flat = it.kind === 'rug';
    let best: Group | undefined, bd = Infinity;
    if ((seat || top || flat) && hosts.length) {
      const reach = top ? 0.05 : flat ? 0.5 : it.kind === 'sofa' || it.kind === 'armchair' ? 1.4 : 1.0, [fx, fz] = yawForward(it.yaw);
      const ci = Math.floor(it.x / C), cj = Math.floor(it.z / C);
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const g of cells.get(key(i, j)) ?? []) {
        const gap = gapTo(g.host!, it.x, it.z);
        if (gap > reach) continue;
        const dx = g.x - it.x, dz = g.z - it.z, facing = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1);
        const score = gap + (seat ? (1 - facing) * 0.5 : 0);
        if (score < bd) { bd = score; best = g; }
      }
    }
    if (best) best.items.push(it); else rest.push({ x: it.x, z: it.z, items: [it] });
  }
  return [...hosts, ...rest];
}


interface Piece { it: Item; c: Choice; f: Family }

function shuffled<T>(a: T[], R: () => number) {
  const out = a.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

function siblings(room: Room, c: Choice, cache: Map<string, Family | null>) {
  const lead = (c.e.extra?.local_kinds as string[] | undefined)?.[0];
  if (!c.local || typeof lead !== 'string') return null;
  const k = `${c.e.id}@${room.r.i}`;
  if (cache.has(k)) return cache.get(k)!;
  const kin = (room.local ?? []).map((l) => l.m.e).filter((e) => e === c.e || ((e.extra?.local_kinds as string[] | undefined)?.[0] === lead && e.subcategory === c.e.subcategory && alike(c.e, e, 0.15)));
  let f: Family | null = null;
  if (kin.length > 1) {
    const id = `local:${c.e.id}`;
    f = cache.get(id) ?? { id, mix: 'group', by: new Map(kin.sort((a, b) => +(b === c.e) - +(a === c.e)).map((e, i) => [i ? String.fromCharCode(96 + i) : '', e])) };
    cache.set(id, f);
  }
  cache.set(k, f);
  return f;
}

export function mix(F: Floor, fams: Families) {
  const [calls, mb, pics] = LIMIT[F.o.quality] ?? LIMIT.medium;
  const pieces = new Map<Item, Piece>(), cache = new Map<string, Family | null>();
  const spread = new Map<Family, { weight: number; units: Set<string>; now: Map<string, number> }>();
  const plan = F.rooms.map((room) => {
    const whole: Piece[] = [], groups: { g: Group; p: Piece[] }[] = [], mine: Piece[] = [];
    for (const it of room.items) {
      const c = room.choice(it);
      if (!c || c.top || c.lift || room.kept(it)) continue;
      const f = suited(fams.get(c.e.id), F.lib.match, room.style) ?? siblings(room, c, cache);
      if (!f) continue;
      const p = { it, c, f };
      pieces.set(it, p); mine.push(p);
      if (f.mix === 'room') whole.push(p);
      let s = spread.get(f);
      if (!s) spread.set(f, (s = { weight: 0, units: new Set(), now: new Map() }));
      const was = [...f.by].find(([, e]) => e === c.e)?.[0] ?? [...f.by.keys()][0];
      s.weight += (f.mix === 'room' ? 0.6 : 1) * (isSeat(it) || isHost(it) ? 2 : 1); s.units.add(room.unit); s.now.set(was, (s.now.get(was) ?? 0) + 1);
    }
    if (mine.length > whole.length) for (const g of groupsOf(room.items)) {
      const p = g.items.map((it) => pieces.get(it)).filter((q): q is Piece => q?.f.mix === 'group');
      if (p.length) groups.push({ g, p });
    }
    return { room, whole, groups };
  });

  const units = new Map<string, Piece[]>();
  for (const { room, whole } of plan) if (whole.length) { const l = units.get(room.unit); if (l) l.push(...whole); else units.set(room.unit, whole.slice()); }
  const bundle = new Map<Family, Family[]>();
  for (const f of spread.keys()) bundle.set(f, [f]);
  for (const ps of [...units.values(), ...plan.flatMap((q) => q.groups.map((g) => g.p))]) for (const p of ps) {
    const a = bundle.get(ps[0].f)!, b = bundle.get(p.f)!;
    if (a !== b) { a.push(...b); for (const f of b) bundle.set(f, a); }
  }

  const all = [...new Set([...spread.keys()].flatMap((f) => [...f.by.keys()]))].sort();
  const order = shuffled(all, makeRng(F.seed, 'letters'));
  const allowed = new Map<Family, Set<string>>(), budget = new Budget(calls, mb);
  const weight = (b: Family[]) => b.reduce((n, f) => n + spread.get(f)!.weight, 0);
  const buy = (e: AssetEntry) => budget.take(e, 0.6);
  const ranked: { b: Family[]; next: string[] }[] = [];
  for (const b of new Set(bundle.values())) {
    b.sort((p, q) => spread.get(q)!.weight - spread.get(p)!.weight);
    const lead = spread.get(b[0])!.now, first = [...lead].sort((p, q) => q[1] - p[1])[0][0];
    for (const f of b) allowed.set(f, new Set([first]));
    const seen = new Set(b.flatMap((f) => [...spread.get(f)!.units]));
    if (b[0].mix === 'room' && seen.size === 1) for (const f of b) allowed.set(f, new Set(f.by.keys()));
    else ranked.push({ b, next: order.filter((l) => l !== first && b[0].by.has(l)) });
  }
  ranked.sort((p, q) => weight(q.b) - weight(p.b));
  for (let round = 0; round < 4; round++) for (const [i, { b, next }] of ranked.entries()) {
    for (const l of next.splice(0, i === 0 && round === 0 && b[0].mix === 'group' ? 2 : 1)) for (const f of b) {
      const e = f.by.get(l);
      if (e && buy(e)) allowed.get(f)!.add(l); else if (f === b[0]) break;
    }
  }
  const put = (p: Piece, l: string) => {
    const own = allowed.get(p.f)!, e = (own.has(l) ? p.f.by.get(l) : undefined) ?? p.f.by.get([...own][0]) ?? p.f.by.get('');
    if (!e || e === p.c.e) return;
    const c = F.use(swap(p.c, e));
    if (!c) return;
    const a = p.c.def.size, b = c.def.size, { it } = p;
    if (p.c.repeat === 1 && !p.c.def.run && !RUNS.has(it.kind)) it.w *= b[0] / a[0];
    it.h *= b[1] / a[1];
    const d = it.d * (b[2] / a[2]);
    if (atWall(F.plan.rooms[it.room], it)) [it.x, it.z] = beside(it, 0, (d - it.d) / 2);
    it.d = d; it.model = c.key;
  };

  let dealt = Math.floor(makeRng(F.seed, 'deal')() * 60);
  for (const ps of units.values()) {
    const can = order.filter((l) => ps.some((p) => allowed.get(p.f)!.has(l)));
    const l = can[dealt++ % Math.max(1, can.length)] ?? '';
    for (const p of ps) put(p, l);
  }

  for (const { room, groups } of plan) {
    const R = room.rng('mix'), done: { g: Group; l: string }[] = [];
    for (const { g, p } of groups) {
      const can = order.filter((l) => p.some((q) => allowed.get(q.f)!.has(l)));
      if (can.length < 2) { for (const q of p) put(q, can[0] ?? ''); continue; }
      let best = '', bs = Infinity;
      for (const l of can) {
        let s = R() * 0.5;
        for (const d of done) if (d.l === l) s += 1 / (1 + ((d.g.x - g.x) ** 2 + (d.g.z - g.z) ** 2) / 9) + 0.05;
        if (s < bs) { bs = s; best = l; }
      }
      done.push({ g, l: best });
      for (const q of p) put(q, best);
    }
  }
  if (pics) hangArt(F, new Budget(pics, mb));
}

function hangArt(F: Floor, budget: Budget) {
  const decks = new Map<Style, Choice[]>(), paid = new Set(F.plan.items.map((it) => it.model));
  const deckOf = (s: Style) => {
    let d = decks.get(s);
    if (!d) {
      d = [];
      for (const c of byAtlas(shuffled(F.lib.match.pictures(s), makeRng(F.seed, s)), paid, budget.calls)) {
        if (paid.has(c.key) || budget.take(c.e, 0.2)) { const u = F.use(c); if (u) { d.push(u); paid.add(c.key); } }
      }
      decks.set(s, d);
    }
    return d;
  };
  const turn = new Map<Style, number>();
  for (const room of F.rooms) for (const it of room.items) {
    if (it.kind !== 'art' || (it.src && !/^(art|artwork|painting|picture|frame|wall_art)$/.test(it.src))) continue;
    const c = room.choice(it);
    if ((c ? c.local || c.def.y === undefined : it.model) || room.kept(it)) continue;
    const deck = deckOf(room.style);
    if (deck.length < 2) continue;
    const n = turn.get(room.style) ?? 0;
    turn.set(room.style, n + 1);
    rehang(it, c ?? deck[0], deck[n % deck.length]);
  }
}

export function rehang(it: Item, from: Choice, to: Choice) {
  const a = from.def.size, b = to.def.size, k = clamp(Math.sqrt((it.w * it.h) / (a[0] * a[1])), 0.7, 1.8);
  const s = Math.min(k, (it.w * 1.3) / b[0]), mid = it.y + it.h / 2;
  [it.x, it.z] = beside(it, 0, (b[2] - it.d) / 2);
  it.w = b[0] * s; it.h = b[1] * s; it.d = b[2]; it.y = Math.max(0.3, mid - it.h / 2); it.model = to.key;
}


const LOOSE: Partial<Record<Kind, number>> = { cafe: 1, restaurant: 0.8, bar: 1, dining: 1, lounge: 1, library: 0.7, lobby: 0.7, counter: 0.9, game_room: 1, classroom: 0.6, meeting: 0.6, office: 0.8, open_office: 0.8, computer_lab: 0.8, lab: 0.7, studio: 1, dorm: 1, bedroom: 1, living: 1, apartment: 1, kitchen: 0.9, dining_room: 0.8, clinic: 0.6, ballroom: 0.4 };
const STRAY: Record<string, [number, number]> = { chair: [0.11, 0.04], office_chair: [0.25, 0.06], stool: [0.2, 0.05], armchair: [0.07, 0.02], computer: [0.08, 0.03] };

export function loosen(F: Floor) {
  const seated = new Map(F.npcs.filter((n) => n.role === 'sit').map((n) => [`${n.x},${n.z}`, n]));
  for (const room of F.rooms) {
    const arr = spaceOf(room.r)?.layout, k = arr === 'rows' || arr === 'banquet' ? 0.3 : arr === 'informal' ? 1.3 : LOOSE[room.r.kind] ?? 0;
    if (!k || !room.items.length) continue;
    const R = room.rng('loosen'), off = (m: number) => (R() * 2 - 1) * m * k;
    for (const g of groupsOf(room.items)) {
      const h = g.host;
      if (h && (h.kind === 'cafe_table' || h.kind === 'high_table') && h.w < 1.3 && !atWall(room.r, h, 0.5)) {
        const dx = off(0.05), dz = off(0.05);
        for (const it of g.items) if (it === h || it.y > 0.3) { it.x += dx; it.z += dz; }
      }
      for (const it of g.items) {
        const s = STRAY[it.kind];
        if (!s || (!h && (it.kind === 'computer' || room.r.area > 60)) || (it.kind !== 'computer' && atWall(room.r, it, it.solid ? 0.4 : 0.25))) continue;
        const n = seated.get(`${it.x},${it.z}`);
        it.yaw += off(s[0]);
        [it.x, it.z] = beside(it, off(s[1]), -Math.abs(off(s[1] * 1.6)) + s[1] * 0.4 * k * (h ? 1 : 2));
        if (n) { n.x = it.x; n.z = it.z; n.yaw = it.yaw; }
      }
    }
  }
}

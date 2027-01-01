
import type { XZ } from '../../../core/data.ts';
import { wellsOn } from '../climb/walkstair-plan.ts';
import { anchors, CUSTOM, itemRect, stairRect, stamp, type Item } from '../furnish.ts';
import { adoptPart, partOf, type Part } from '../gen/apartments.ts';
import * as K from '../gen/apartments-furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { leavesOf } from '../gen/wayfinding.ts';
import { Grid, inPoly, inRect, inset, maxRect, overlaps, rArea, rCenter, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, Plan, PRoom, Wall } from '../plan.ts';
import type { Shut } from '../v2/doors-plan.ts';
import { filler, odd } from '../v2/homes-furnish.ts';
import { hold } from '../v2/kits-held.ts';
import type { Floor } from '../v2/pass.ts';
import { ahead, isCook, isIsland, named } from '../v2/rule-living-floor.ts';

type Filler = K.Filler;
type At = K.At;
type Piece = K.Piece;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const across = (P: Plan, d: Door, i: number): PRoom | undefined => P.rooms[d.a === i ? d.b : d.a];
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const sleeps = (r: PRoom) => r.kind === 'bedroom' || r.kind === 'dorm';
const washes = (r: PRoom) => r.kind === 'bathroom' || r.kind === 'restroom';
const LIVES = new Set<Kind>(['living', 'apartment', 'kitchen', 'dining_room']);

const housed = (f: Floor) => f.use === 'house' || f.use === 'apartments';
function homesOf(P: Plan, housed: boolean): PRoom[][] {
  const units = new Map<string, PRoom[]>(), out: PRoom[][] = [], seen = new Set<number>();
  for (const r of P.rooms) if (r.reached && r.src.unit) (units.get(r.src.unit) ?? units.set(r.src.unit, []).get(r.src.unit)!).push(r);
  for (const list of units.values()) if (list.some((r) => LIVES.has(r.kind) || sleeps(r))) out.push(list);
  if (!housed) return out;
  const homely = (r: PRoom | undefined): r is PRoom => !!r && r.reached && !r.src.unit && (LIVES.has(r.kind) || sleeps(r) || r.kind === 'bathroom' || r.kind === 'hall' || r.kind === 'dining');
  for (const r of P.rooms) {
    if (seen.has(r.i) || !homely(r)) continue;
    const list = [r];
    seen.add(r.i);
    for (let n = 0; n < list.length; n++) for (const d of list[n].doors) { const o = across(P, d, list[n].i); if (homely(o) && !seen.has(o.i)) { seen.add(o.i); list.push(o); } }
    if (list.some((q) => sleeps(q) || q.kind === 'bathroom' || q.kind === 'apartment')) out.push(list);
  }
  return out;
}

function rectsOf(r: PRoom): Rect[] {
  const out = [r.inner];
  if (rArea(r.inner) > r.area * 0.88) return out;
  const cell = Math.max(0.25, Math.sqrt(rArea(r.box) / 6000)), g = new Grid(r.box, cell, 0), m = new Uint8Array(g.n);
  g.fill(r.poly, (k) => (m[k] = 1));
  g.forRect(r.inner, (k) => (m[k] = 0));
  for (let i = 0; i < 3; i++) {
    const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
    if (!q) break;
    const b = { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: Math.min(r.box.x1, g.x0 + q[2] * cell), z1: Math.min(r.box.z1, g.z0 + q[3] * cell) };
    if (rArea(b) < 6) break;
    for (let j = q[1]; j < q[3]; j++) m.fill(0, j * g.w + q[0], j * g.w + q[2]);
    if (Math.min(rw(b), rd(b)) >= 2) out.push(b);
  }
  return out;
}

function frontDoor(r: PRoom, s: Shut): Door | undefined {
  let wall: Wall | undefined, low = 0.5;
  for (const w of r.walls) { const d = segDist(s.at[0], s.at[1], w.a, w.b).d; if (d < low) { low = d; wall = w; } }
  return wall && { at: s.at, n: s.n, w: s.w, h: s.h, kind: 'door', a: r.i, b: -1, wall, gap: 0 };
}

export function knowHomes(f: Floor, backs: Shut[]) {
  const P = f.plan;
  for (const home of homesOf(P, housed(f))) {
    const mine = new Set(home.map((r) => r.i));
    for (const r of home) {
      const raw = String(r.src.kind ?? '').toLowerCase();
      if (r.kind === 'dining' && raw !== 'dining_hall' && r.area < 60) { r.kind = 'dining_room'; if (!r.src.name) r.label = 'Dining Room'; }
      if (r.kind === 'kitchen_pro' && raw === 'kitchen' && r.area < 60) r.kind = 'kitchen';
    }
    const beds = home.filter(sleeps), baths = home.filter(washes), cooks = home.some((r) => r.kind === 'kitchen');
    for (const r of home) {
      if (r.kind !== 'apartment' || partOf(r) || !beds.length) continue;
      if (cooks) { r.kind = 'living'; continue; }
      const back = backs.find((s) => s.room === r.i), out = r.doors.filter((d) => { const o = across(P, d, r.i); return d.kind === 'exit' || (o && !mine.has(o.i)); });
      const entry = out.find((d) => wellsOn(P.floor).some((w) => w.hall === across(P, d, r.i)?.src.id)) ?? out.find((d) => { const o = across(P, d, r.i); return !o || isCirculation(o.kind); }) ?? out[0] ?? (back && frontDoor(r, back));
      const part: Part = { main: r, unit: r.src, use: 'shared', n: 0, of: 1, prog: { beds: beds.length, baths: Math.max(1, baths.length), shared: false, told: true }, made: [beds.length, baths.length], entry, rects: rectsOf(r), inner: r.doors.filter((d) => mine.has(d.a === r.i ? d.b : d.a)), seed: hash(r.src.id) };
      adoptPart(r, part);
      beds.forEach((q, n) => adoptPart(q, { ...part, use: 'bedroom', n, of: beds.length, entry: q.doors[0], rects: [q.inner], inner: [] }));
      baths.forEach((q, n) => adoptPart(q, { ...part, use: 'bathroom', n, of: baths.length, entry: q.doors[0], rects: [q.inner], inner: [] }));
      break;
    }
  }
}

const isTable = (i: Item) => i.y < 0.3 && (/^(table|cafe_table|round_table|high_table)$/.test(i.kind) || (i.kind === CUSTOM && /dining_table|bistro/.test(named(i))));
const isChair = (i: Item) => i.y < 0.3 && (i.kind === 'chair' || i.kind === 'stool');
const near = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
function eats(items: Item[]) {
  const seats = items.filter(isChair).map(itemRect);
  return items.some((i) => (isTable(i) || isIsland(i) || isCook(i)) && seats.filter((s) => near(s, itemRect(i)) < 0.6).length >= (isTable(i) ? 1 : 2));
}
const SPARE = /^(plant|bookshelf|cabinet|nightstand|lamp|trash|armchair|dresser|desk)$/;
const onFloor = (i: Item) => i.y < 0.3 && i.h > 0.1;

function model(f: Floor, F: Filler, role: string, kind: string, ...ids: string[]) {
  for (const id of ids) { const m = f.exact(`furn_${id}`, kind); if (m) { F.specs.set(role, { kind, model: m.key, def: m.def, src: kind === CUSTOM ? id : kind }); return true; } }
  return false;
}

function around(f: Floor, r: PRoom, had: Item[], tight: boolean): Filler {
  const P = f.plan, F = filler(f, r, 'shared', false, 2);
  F.keep.length = 0;
  for (const d of r.doors) {
    if (d.kind === 'window') continue;
    F.keep.push(approach(d, r.i, d.gap + (tight ? 1 : 1.3), 0.1, tight ? 1.2 : 2));
    if (d.wall && d.kind === 'door') for (const l of leavesOf(P, d)) F.keep.push(inset(rectOf([l.a, l.b]), -0.1));
  }
  for (const p of anchors(P, r, f.keep)) F.keep.push({ x0: p[0] - 0.5, x1: p[0] + 0.5, z0: p[1] - 0.5, z1: p[1] + 0.5 });
  for (const s of f.stairs) if (s.link.room === r.i) F.keep.push(stairRect(s, 0.4));
  model(f, F, 'table', 'table', 'home_dining_table');
  model(f, F, 'round', 'cafe_table', 'home_dining_table_round');
  model(f, F, 'chair', 'chair', 'home_dining_chair');
  if (!model(f, F, 'two', 'cafe_table', 'hd_var_com_table_two_top_b', 'hd_var_com_table_bistro_round_a')) F.specs.set('two', F.spec('round'));
  model(f, F, 'fruit', CUSTOM, 'hd_clutter_kitchen_fruit');
  for (const i of had) {
    const q = itemRect(i);
    if (i.solid) { F.claimed.push(q); F.taken.push(q); F.cells(inset(q, -0.3), (c) => { if (!F.fixed[c]) F.free[c] = 0; }); }
    else if (onFloor(i)) F.chairs.push(q);
    if (i.solid && /^(sofa|armchair|fridge|stove|kitchen_counter|bookshelf|washer|cabinet|dresser|fireplace|bed|desk)$/.test(i.kind)) F.soft.push(ahead(i, isCook(i) ? (tight ? 0.85 : 1.1) : tight ? 0.45 : 0.7));
    if (i.kind === 'tv' || i.kind === 'wall_tv') F.soft.push(ahead(i, 2.2));
    if (i.kind === 'rug' && !tight) F.soft.push(inset(q, 0.1));
    if (i.kind === 'coffee_table') F.soft.push(inset(q, -0.4));
  }
  if (F.goal.length) { F.base = F.walk(); F.goal = F.goal.filter((c) => F.seen[c] === F.stampN); if (F.goal.length) F.base = F.walk(); }
  return F;
}

const O = 0.16;
function settings(F: Filler, beds: number): { k: string; need: number; at: (p: At) => Piece[] }[] {
  const make = (k: string, sides: number[], ends: boolean, need: number) => ({ k, need, at: (p: At): Piece[] => {
    const [w, , d] = F.sz(k), o = d / 2 + O, e = w / 2 + O;
    const end: Piece[] = ends ? [['chair', K.move(p, 0, e, 3)], ['chair', K.move(p, 0, -e, 1)]] : [];
    const side = sides.flatMap((s): Piece[] => [['chair', K.move(p, o, s * w, 2)], ['chair', K.move(p, -o, s * w)]]);
    return [[k, p], ...(sides.length ? [...side, ...end] : end)];
  } });
  const four = make('table', [0], true, 4), round = make('round', [0], true, 4), two = make('two', [], true, 3), pair = make('table', [0], false, 3);
  return beds > 1 ? [four, round, pair, two] : [round, four, pair, two];
}

function seat(F: Filler, by: XZ, beds: number, air: number, small = false) {
  const r = F.r, b = r.box, step = Math.max(0.25, Math.sqrt(rArea(b) / 900)), spots: { x: number; z: number; c: number }[] = [];
  for (let x = b.x0 + 0.4; x < b.x1 - 0.4; x += step) for (let z = b.z0 + 0.4; z < b.z1 - 0.4; z += step) if (inPoly(r.poly, x, z)) spots.push({ x, z, c: Math.abs(gap([x, z], by) - 2.4) });
  spots.sort((m, n) => m.c - n.c);
  const all = settings(F, beds);
  for (const s of small ? all.slice(2) : all.slice(0, 2)) {
    let tries = 30;
    for (const q of spots) {
      for (const dir of [0, 1] as const) {
        const list = s.at({ x: q.x, z: q.z, f: dir }), its = list.map((p) => F.make(p)!), t = itemRect(its[0]);
        if (!F.fits(its[0]) || F.taken.some((o) => overlaps(o, inset(t, -air))) || !F.inside(inset(t, -air * 0.8))) continue;
        const clear = (i: Item) => { const q = inset(itemRect(i), 0.15); return F.fits(i) && !F.soft.some((o) => overlaps(o, q)) && !F.keep.some((o) => overlaps(o, q)); };
        if (!its.slice(1, s.need).every(clear)) continue;
        if (tries-- <= 0) break;
        if (F.put(list.filter((_, n) => n < s.need || clear(its[n])), s.need)) { if (F.specs.get('fruit')) F.deco('fruit', list[0][1], its[0].h); return true; }
      }
      if (tries <= 0) break;
    }
  }
  return false;
}

function tuck(F: Filler, by: XZ) {
  for (const [k, front] of [['table', true], ['two', false], ['two', true]] as const) {
    const [w, , d] = F.sz(k);
    const more = (p: At): Piece[] => [...(front ? [['chair', K.move(p, d / 2 + O, 0, 2)] as Piece] : []), ['chair', K.move(p, 0, w / 2 + O, 3)], ['chair', K.move(p, 0, -w / 2 - O, 1)]];
    const got = F.along(k, F.edges, (_e, _t, p) => -gap([p.x, p.z], by), { more, need: 3, top: 0.8, step: 0.2, tries: 20, w: w + 0.9 });
    if (got) { if (F.specs.get('fruit')) F.deco('fruit', got.p, F.sz(k)[1]); return true; }
  }
  return false;
}

export function seatHomes(f: Floor) {
  const P = f.plan, homes = homesOf(P, housed(f)).filter((h) => h.some((r) => LIVES.has(r.kind)));
  if (!homes.length) return;
  const by = new Map<number, Item[]>(P.rooms.map((r) => [r.i, []]));
  for (const i of P.items) by.get(i.room)?.push(i);
  const block = P.block.slice(), reach = P.reach;
  for (let k = 0; k < block.length; k++) if (P.block[k] === 2) P.block[k] = 0;
  P.reach = P.flood(P.starts());
  const changed = new Map<number, Item[]>();
  try {
    for (const home of homes) {
      const rooms = home.filter((r) => LIVES.has(r.kind) && !odd(r) && !Array.isArray(r.src.furniture));
      if (!rooms.length || rooms.reduce((s, r) => s + r.area, 0) < 12 || eats(rooms.flatMap((r) => by.get(r.i)!))) continue;
      const beds = home.filter(sleeps).length, cook = rooms.find((r) => r.kind === 'kitchen');
      const asked = (r: PRoom) => (r.kind === 'dining_room' || /dining|breakfast|eat/i.test(r.src.name ?? '') ? 0 : 1);
      const rank = (r: PRoom) => asked(r) * 10 + (r.kind === 'kitchen' ? (r.area >= 16 && Math.min(rw(r.inner), rd(r.inner)) >= 3.2 ? 0 : 2) : 1);
      const order = rooms.filter((r) => r.area >= 7).sort((m, n) => rank(m) - rank(n) || n.area - m.area);
      const anchor = (r: PRoom): XZ => {
        const c = by.get(r.i)!.find(isCook);
        if (c) return [c.x, c.z];
        const d = cook && r.doors.find((q) => across(P, q, r.i) === cook);
        return d ? d.at : cook ? cook.spot : partOf(r)?.entry?.at ?? r.doors[0]?.at ?? r.spot;
      };
      const attempt = (r: PRoom, how: number) => {
        const had = by.get(r.i)!, tight = how > 0, spare = how > 1 ? had.filter((i) => SPARE.test(i.kind) && i.y < 0.3 && !(i.kind === 'armchair' && !had.some((q) => q.kind === 'sofa'))) : [];
        const gone = new Set(spare);
        for (const i of had) if (!gone.has(i) && spare.some((s) => (i.y > 0.2 && i.y <= s.h + 0.15 && inRect(itemRect(s), i.x, i.z)) || (s.kind === 'desk' && i.seat && near(itemRect(s), itemRect(i)) < 0.5))) gone.add(i);
        const F = around(f, r, had.filter((i) => !gone.has(i)), tight), at = anchor(r);
        const ok = how === 0 ? seat(F, at, beds, 0.8) : how === 1 ? seat(F, at, beds, 0.6) || seat(F, at, beds, 0.6, true) : seat(F, at, beds, 0.6) || seat(F, at, beds, 0.5, true) || tuck(F, at);
        if (!ok) return false;
        const zone = inset(rectOf(F.items.flatMap((i) => { const q = itemRect(i); return [[q.x0, q.z0], [q.x1, q.z1]] as XZ[]; })), -0.5);
        const out = spare.filter((s) => overlaps(itemRect(s), zone) || overlaps(ahead(s, 0.4), zone));
        const kept = had.filter((i) => !gone.has(i) || !out.some((s) => s === i || inRect(itemRect(s), i.x, i.z) || (s.kind === 'desk' && i.seat && near(itemRect(s), itemRect(i)) < 0.5)));
        changed.set(r.i, [...kept, ...F.items]);
        for (const i of F.items) if (i.model) hold(P, r.i, i.model);
        return true;
      };
      [0, 1, 2].some((how) => order.some((r) => attempt(r, how)));
    }
  } finally { P.block.set(block); P.reach = reach; }
  if (!changed.size) return;
  const before = P.items, relay = () => {
    P.items = [...before.filter((i) => !changed.has(i.room)), ...[...changed.values()].flat()];
    for (let k = 0; k < P.block.length; k++) if (P.block[k] === 2) P.block[k] = 0;
    stamp(P);
    return P.flood(P.starts());
  };
  const ways = [...changed.keys()].flatMap((i) => anchors(P, P.rooms[i], f.keep).map((q) => P.grid.idx(q[0], q[1])));
  let got = relay();
  const cut = () => { if (ways.some((k) => reach[k] && !got[k])) return true; for (let k = 0; k < got.length; k++) if (reach[k] && !got[k] && !changed.has(P.cellRoom[k])) return true; return false; };
  if (cut()) {
    const all = [...changed];
    changed.clear();
    for (const [i, l] of all) { changed.set(i, l); got = relay(); if (cut()) changed.delete(i); }
    got = relay();
  }
  P.reach = got;
  for (const i of changed.keys()) { const r = P.rooms[i], c = rCenter(r.inner); if (!got[P.grid.idx(r.spot[0], r.spot[1])]) r.spot = P.spotNear(c[0], c[1], i, Math.max(rw(r.box), rd(r.box))) ?? r.spot; }
}

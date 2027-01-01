import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Item, Npc } from '../furnish.ts';
import { zoneOf } from '../gen/spacing.ts';
import { curated, ware, type Goods, type Trade, type Ware, type Wared } from '../gen/wares.ts';
import { edgeDist, inset, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { B, Ground, Stock, covered, dist, group, square, stands } from './fill-floor.ts';
import type { Floor } from './pass.ts';
import type { Line } from './stock-goods.ts';

type Size = [number, number, number];
export const built = (what: string, l: Line, c: number, kind: string, [w, h, d]: Size, more = ''): Wared =>
  ({ kind, src: kind, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: true, tint: 0, room: 0, fix: `stock:${what}:${l}:${c.toString(16)}${more}` });

const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);

export const kept = (f: Floor) => SKIP.has(f.b.id);

export function fillable(f: Floor, r: PRoom, items: Item[]) {
  const s = r.src, sp = s.space;
  if (!r.reached || r.area < 16 || r.area > 900 || SKIP.has(f.b.id) || (f.opts.density ?? 1) < 0.8) return false;
  if (Array.isArray(s.furniture) || r.look?.set || r.faces || zoneOf(r) || curated(f.plan, r)) return false;
  if (sp && (sp.layout === 'open' || sp.density === 'sparse' || sp.look?.set)) return false;
  return !items.some((i) => i.y < 0.3 && i.w * i.d > 8 && i.kind !== 'rug');
}

const MORE: Partial<Record<Trade, [Ware[], Ware[]]>> = {
  smoke: [['cabinet', 'shelving'], ['showcase', 'island']],
  jewelry: [['cabinet'], ['showcase']],
  pawn: [['guitars', 'screens', 'shelving'], ['showcase', 'amps', 'aisle']],
  liquor: [['shelving', 'beerwall'], ['aisle', 'cases']],
  records: [['sleeves'], ['crates']],
  music: [['guitars', 'shelving'], ['keys', 'amps']],
  games: [['shelving'], ['aisle', 'island']],
  gifts: [['shelving'], ['island', 'aisle']],
  gourmet: [['shelving'], ['island']],
  yarn: [['shelving'], ['island', 'aisle']],
  beauty: [['shelving'], ['aisle', 'showcase']],
  health: [['shelving'], ['aisle', 'island']],
  tech: [['screens', 'shelving'], ['island']],
  locksmith: [['keywall', 'shelving'], ['showcase']],
  hats: [['shelving'], ['island']],
  skate: [['decks'], ['island']],
  paint: [['shelving', 'chips'], ['aisle', 'island']],
  hardware: [['shelving'], ['aisle', 'island']],
  thrift: [['shelving'], ['island']],
  plants: [['shelving'], ['island']],
  drapes: [['curtains'], ['drapebay']],
};

export function moreOf(trade: Trade, items: Wared[]): { wall: Wared[]; floor: Wared[] } | undefined {
  const m = MORE[trade];
  if (!m) return undefined;
  const own = items.filter((i) => i.fix?.includes('~') && !i.model);
  const plain = own.find((i) => /^(shelving|cabinet|showcase|aisle|island)~/.test(i.fix!)) ?? own.find((i) => !/till~|desk~/.test(i.fix!)) ?? own[0];
  if (!plain) return undefined;
  const make = (what: Ware): Wared => {
    const like = own.find((i) => i.fix!.startsWith(`${what}~`)), [, g, hex, tag] = (like ?? plain).fix!.split('~');
    const it = ware(what, 0, g as Goods, parseInt(hex, 16));
    if (tag && tag !== 'bare') it.fix += `~${tag}`;
    return it;
  };
  const floor = m[1].map(make);
  if (trade === 'pawn') floor.splice(1, 0, ware('showcase', 0, 'jewelry', parseInt(plain.fix!.split('~')[2], 16)));
  return { wall: m[0].map(make), floor };
}

export function topUp(f: Floor, r: PRoom, items: Item[], npcs: Npc[], more: { wall: Wared[]; floor: Wared[] }, goal: number, near = 0): Wared[] {
  const had = covered(items);
  if (had >= r.area * goal) return [];
  const S = new Stock(f, [], 1e7), G = new Ground(f, r, S, items, npcs);
  for (const n of npcs) G.hold(inset({ x0: n.x, x1: n.x, z0: n.z, z1: n.z }, -0.35));
  if (r.spot) G.hold(inset({ x0: r.spot[0], x1: r.spot[0], z0: r.spot[1], z1: r.spot[1] }, -0.8));
  G.sp.widen(Math.min(G.sp.width, 1.15));
  const one = (it: Wared) => group(S, [B(S.fixture(it.kind, it.fix!, [it.w, it.h, it.d]))]);
  const short = () => had + G.got < r.area * goal;
  const most = near || Math.max(3, Math.min(14, Math.round(r.area / 16)));
  const slim = more.wall.filter((i) => i.w > 1.3 && /^(shelving|cabinet|sleeves|keywall)~|^stock:|^shop:bookwall/.test(i.fix!)).slice(0, 1).map((i) => ({ ...i, w: 1.1 }));
  const under = more.floor.filter((i) => i.kind === 'display_case').slice(0, 1);
  const walls: XZ[] = items.filter((i) => stands(i) && edgeDist(r.poly, i.x, i.z) < 1).map((i) => [i.x, i.z]);
  const dead = new Set<Wared>();
  const line = (k: number) => {
    const tries = [...more.wall.map((_, t) => more.wall[(k + t) % more.wall.length]), ...slim, ...under];
    for (const it of tries) {
      if (dead.has(it)) continue;
      const put = G.wall(one(it), { gap: 0.05, front: 0.9, score: (p) => (walls.length ? Math.min(6, ...walls.map((q) => dist(p, q))) * 0.6 : 0) });
      if (put) { walls.push(put.p); return true; }
      dead.add(it);
    }
    return false;
  };
  let w = 0;
  while (w < Math.ceil(most * 0.6) && short() && line(w)) w++;
  if (more.floor.length && Math.min(rw(r.inner), rd(r.inner)) > 3.6) {
    const free = items.filter((i) => stands(i) && /gondola|display_|stacks/.test(i.kind) && edgeDist(r.poly, i.x, i.z) > 1.2);
    const lead = free.find((i) => i.kind === 'gondola') ?? free[0], along = lead ? square(yawForward(lead.yaw)) : undefined;
    const gap = r.area < 120 ? 1.05 : 1.2, tall = (i: Item) => i.h > 1.3;
    let n = 0;
    const run = more.floor.find(tall);
    if (run && lead && !near) {
      const [fx, fz] = along!, kin = free.filter((i) => i.kind === lead.kind), g = one(run), cells: { p: XZ; d: number }[] = [];
      const across = Math.max(run.d, lead.d) + 1.8, len = Math.max(run.w, lead.w) + 1.5;
      for (const o of kin) for (const [x, z] of [[0, across], [0, -across], [len, 0], [-len, 0]]) {
        const p: XZ = [o.x + fz * x + fx * z, o.z - fx * x + fz * z];
        cells.push({ p, d: dist(p, G.entry) });
      }
      cells.sort((m, q) => q.d - m.d);
      const runs = more.floor.filter(tall).map(one);
      for (const { p } of cells) {
        if (n >= Math.ceil(most / 2) || !short()) break;
        if (G.at(runs.length > 1 ? runs[n % runs.length] : g, p, along!, { gap: 1.3, wall: 2.0 })) n++;
      }
    }
    const low = more.floor.filter((i) => !tall(i)), mix = (low.length ? low : more.floor).map(one), margin = low.length ? (r.area < 120 ? 1.1 : 1.4) : 2.0;
    if (!near) n += G.rows(mix, most - n, () => !short(), { gap, wall: margin + 0.2, along });
    while (n < most && short()) {
      const put = G.floor(mix[n % mix.length], { gap, wall: margin, face: along, score: (p) => (near ? Math.abs(dist(p, G.entry) - 4.5) : -Math.min(5, dist(p, G.entry))) });
      if (!put) break;
      n++;
    }
  }
  return G.added.map((it, k) => ({ ...it, src: it.kind, tint: (k * 7 + 3) % 12 }));
}

export function lounge(f: Floor, r: PRoom, items: Item[], npcs: Npc[]): Item[] {
  const S = new Stock(f, [], 1e7), chair = S.exact('armchair', 'furn_home_armchair') ?? S.get('armchair', r), table = S.exact('nightstand', 'furn_home_end_table_glass') ?? S.get('nightstand', r);
  if (!chair.model) return [];
  const off = table.w / 2 + chair.w / 2 + 0.1, g = group(S, [B(table), B(chair, -off, 0.1, 0.3), B(chair, off, 0.1, -0.3)]);
  for (const tight of [1, 2]) {
    const G = new Ground(f, r, S, items, npcs, tight);
    if (G.wall(g, { far: G.entry, front: 0.6 }) ?? G.floor(g, { far: G.entry })) return G.added;
  }
  return [];
}

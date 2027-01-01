import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { inward, type Item } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { clamp } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { accentWall } from '../trim-rules.ts';
import { eraOf } from './kits.ts';
import type { Floor } from './pass.ts';
import { householdOf } from './tpl-home-household.ts';
import { kit, type Kit, type KitName } from './tpl-home-stock.ts';
import { along, at, by, daylit, dist, dot, facing, glazed, idOf, isArt, isBed, isDesk, isSeat, isStore, on, out, Room, sized, type Piece, type Score, type Side, type Walling } from './wide-bed-fit.ts';

const CALM = ['home_cove', 'home_lake_dusk', 'home_cranes', 'home_monstera', 'home_bouquet', 'home_blush_abstract', 'cafe_tulips', 'academic_coneflowers', 'academic_ink_mountains', 'cafe_sidewalk'];
const YOUNG = ['home_lake_dusk', 'academic_nebula', 'bar_night_street', 'academic_star_chart', 'home_cranes', 'home_monstera', 'academic_ink_mountains', 'home_cove', 'cafe_sidewalk', 'home_blush_abstract'];
const OLD = ['academic_river_valley', 'cafe_still_life', 'bar_tall_ships', 'bar_farm_sunset', 'home_cove', 'academic_coneflowers', 'home_bouquet'];
const RUGS = ['hd_var_home_rug_a', 'hd_var_home_rug_b', 'home_rug'];

function slotOf(kind: string, id: string): KitName | null {
  if (/bunk|crib|hospital|loft/.test(id)) return null;
  if (kind === 'bed') return /queen|king/.test(id) ? 'queen' : 'full';
  if (kind === 'twin_bed') return 'twin';
  if (/desk/.test(kind)) return 'desk';
  if (kind === 'office_chair' || kind === 'chair') return 'deskChair';
  if (kind === 'lamp') return /floor/.test(id) ? 'floorLamp' : /table/.test(id) ? 'lamp' : null;
  return ({ rug: 'rug', dresser: 'dresser', nightstand: 'nightstand', wardrobe: 'wardrobe', bookshelf: 'bookcase', plant: 'plant', armchair: 'armchair', art: 'art' } as Record<string, KitName>)[kind] ?? null;
}

export const ordinary = (r: PRoom) => (r.src.space?.furniture ?? []).every((q) => !!slotOf(q.kind, q.asset ?? '') && (q.count ?? 1) <= 2);

interface Taste { R: () => number; young: boolean; art: Kit[]; asked: Set<KitName>; lean: boolean; accent?: Side }

function taste(F: Room, had: Item[]): Taste {
  const { f, r } = F, R = makeRng(61, `bed:${f.b.id}:${r.src.id}`), house = Math.floor(makeRng(67, f.b.id)() * 1000);
  const who = householdOf(f, r), young = who === 'students', classic = eraOf(f) === 'classic' || who === 'retired';
  const use = (n: KitName, id: string) => { const k = kit(f, r, n, id); if (k) F.prefer.set(n, { ...k, top: k.top === undefined ? undefined : k.h }); return k; };
  const v = classic ? 'a' : house % 2 ? 'b' : 'a';
  use('full', `hd_var_home_bed_full_${v}`); use('queen', `hd_var_home_bed_queen_${v}`);
  use('dresser', `hd_var_home_dresser_${classic ? 'b' : v}`); use('rug', RUGS[(house + (R() < 0.5 ? 1 : 0)) % 3]);
  use('deskChair', `hd_var_home_desk_chair_${classic ? 'b' : 'a'}`); use('armchair', 'hd_soft_channel_armchair');
  for (const i of had) {
    const id = idOf(i), n = id && slotOf(i.kind, id);
    if (n && n !== 'art' && n !== 'deskChair' && /home_|hd_apt/.test(id) && !/closet/.test(id)) use(n, id);
  }
  const asked = new Set<KitName>(), named: string[] = [];
  for (const q of r.src.space?.furniture ?? []) {
    const id = (q.asset ?? '').replace(/^furn_/, ''), n = slotOf(q.kind, id);
    if (!n) continue;
    asked.add(n);
    if (!id) continue;
    if (n === 'art') { if (id.startsWith('hd_art_')) named.push(id); continue; }
    if (/desk_student|com_chair/.test(id)) continue;
    const k = use(n, id);
    if (k && n === 'deskChair' && q.kind === 'chair') F.prefer.set(n, { ...k, kind: 'chair', src: 'chair' });
    if (k && n === 'desk' && /desk_office/.test(id)) F.prefer.set(n, { ...k, top: 0.745 });
  }
  const pool = classic ? OLD : young ? YOUNG : CALM;
  const some = Array.from({ length: 6 }, (_, i) => `hd_art_${pool[(house + i) % pool.length]}`);
  const start = Math.floor(R() * some.length), ids = [...new Set([...(R() < 0.5 ? named : []), ...some.slice(start), ...some.slice(0, start), ...named])];
  const art = ids.map((id) => kit(f, r, 'art', id)).filter((k): k is Kit => !!k);
  const acc = accentWall(r), accN: XZ | null = acc ? [-acc.w.dz * acc.sg, acc.w.dx * acc.sg] : null;
  const accent = acc && accN ? F.sides.find((s) => dot(accN, s.n) > 0.99 && Math.abs(out(s, acc.w.a)) < 0.2) : undefined;
  return { R, young, art, asked, accent, lean: (f.opts.density ?? 1) < 0.8 };
}

interface Spot { k: Kit; x: number; z: number; n: XZ; wall?: Walling; cost: number; stands: [number, number][] }

function spots(F: Room, T: Taste, beds: Kit[], ns: Kit | null, old?: Item): Spot[] {
  const into = F.door ? inward(F.door, F.r.i) : null, all: Spot[] = [];
  const doorGap = (x: number, z: number) => Math.min(9, ...F.r.doors.map((d) => Math.hypot(d.at[0] - x, d.at[1] - z)));
  beds.forEach((k, rank) => {
    for (const s of F.sides) {
      if (s.len < k.w) continue;
      const deep = s.deep;
      const facingIn = into ? -dot(into, s.n) : 0;
      const common = rank * 6 + (s.entry ? 4 : 0) - (s === T.accent ? 2 : 0) - facingIn * 1.2;
      if (deep >= k.d + 0.35) {
        const ts = new Set([k.w / 2 + 0.03, s.len - k.w / 2 - 0.03, s.len / 2]);
        if (ns) { const o = ns.w + 0.1; ts.add(k.w / 2 + o); ts.add(s.len - k.w / 2 - o); }
        if (old && F.wallOf([old.x, old.z], yawForward(old.yaw), old.d)?.side === s) ts.add(clamp(along(s, [old.x, old.z]), k.w / 2 + 0.03, s.len - k.w / 2 - 0.03));
        for (const t of ts) {
          if (t < k.w / 2 || t > s.len - k.w / 2) continue;
          const [x, z] = on(s, t, k.d / 2 + 0.03), left = t - k.w / 2, right = s.len - t - k.w / 2;
          const head = glazed(s, t, k.w);
          const shade = F.shaded(x, z, s.n, k.w, k.d, 0.35);
          const stands: [number, number][] = [];
          if (ns) for (const g of left < right ? [1, -1] : [-1, 1]) {
            const u = t + g * (k.w / 2 + ns.w / 2 + 0.05);
            if (u - ns.w / 2 >= 0 && u + ns.w / 2 <= s.len) stands.push(on(s, u, ns.d / 2 + 0.03));
          }
          const both = left > 0.5 && right > 0.5, gapLeft = Math.min(left, right);
          const cost = common + head * 4 + Math.max(0, shade - head) * 1.5 + (deep < k.d + 0.7 ? 1.5 : 0) - Math.min(doorGap(x, z), 3.5) * 0.8
            + (stands.length ? 0 : 2) + (both ? -0.8 : gapLeft > 0.15 ? 1 : 0);
          all.push({ k, x, z, n: s.n, wall: { side: s, t }, cost, stands });
        }
      }
      if (s.len >= k.d + 0.05 && deep >= k.w + 0.8) for (const end of [0, 1]) {
        const t = end ? s.len - k.d / 2 - 0.04 : k.d / 2 + 0.04, [x, z] = on(s, t, k.w / 2 + 0.04);
        const n: XZ = end ? [-s.dir[0], -s.dir[1]] : s.dir;
        const wall = F.wallOf([x, z], n, k.d);
        if (!wall) continue;
        const shade = F.shaded(x, z, n, k.w, k.d, 0.35);
        const stands: [number, number][] = [];
        if (ns) { const u = wall.t + ((on(s, t, k.w + ns.w)[0] - x) * wall.side.dir[0] + (on(s, t, k.w + ns.w)[1] - z) * wall.side.dir[1] > 0 ? 1 : -1) * (k.w / 2 + ns.w / 2 + 0.05); stands.push(on(wall.side, u, ns.d / 2 + 0.03)); }
        all.push({ k, x, z, n, wall, cost: common + 3.5 + shade * 2 - Math.min(doorGap(x, z), 3.5) * 0.8, stands });
      }
    }
  });
  if (old) for (const s of all) if (Math.hypot(s.x - old.x, s.z - old.z) < 0.3 && dot(s.n, yawForward(old.yaw)) > 0.9) s.cost -= 1.5;
  return all.sort((a, b) => a.cost - b.cost);
}

function desk(F: Room, score: Score): Piece | null {
  const main = F.k('desk'), c = F.k('deskChair');
  if (!main || !c) return null;
  const tries: [Kit, Kit][] = [[main, c]];
  const small = kit(F.f, F.r, 'chair', 'hd_var_home_dining_chair_a');
  if (small) tries.push([main.w > 1.3 ? kit(F.f, F.r, 'desk')! : main, { ...small, name: 'deskChair' }]);
  for (const [d, ch] of tries) {
    const off = d.d / 2 + ch.d / 2 - 0.12;
    const p = F.one(d, score, { front: 0, gap: 0.05, ok: (x, z, n) => F.vacant(x + n[0] * off, z + n[1] * off, ch.w, ch.d, n) });
    if (p && F.set(ch, ...by(p, 0, off), [-p.n[0], -p.n[1]], 0, undefined, p)) return p;
  }
  return null;
}

function around(F: Room, T: Taste, bed: Piece, deskFirst: boolean): number {
  const across = facing(bed), head = bed.side;
  const edge = (s: Side, t: number, w: number) => Math.min(1.5, Math.min(t - w / 2, s.len - t - w / 2));
  let got = 0;
  const study: Score = (s, t) => Math.min(daylit(s, t), 3) * 0.5 + (s === head ? 1.5 : 0) + (s.entry ? 1 : 0) + edge(s, t, 1.2) * 0.4;
  const keep = (w: number): Score => (s, t) => { const v = across(s, t); return (v < Infinity ? Math.min(v, 2) * 0.5 : 1.2) + (s === head ? 3 : 0) + edge(s, t, w) * 0.5; };
  const work = () => { if (desk(F, study)) got += 12; };
  const drawers = () => { const k = keep(0.8); if (F.one(F.k('dresser'), (s, t) => k(s, t) + (F.plainWall(s, t, 0.8, 0.1) ? 0 : 4), { front: 0.45, gap: 0.03 })) got += 3.5; };
  const hang = () => {
    const robe = F.k('wardrobe'), flat = F.k('closet');
    const order = T.asked.has('wardrobe') && F.area >= 14 ? [robe, flat] : [flat, robe];
    for (const k of order) if (k && F.one(k, (s, t) => (F.plainWall(s, t, k.w, 0.3) ? keep(k.w)(s, t) + Math.abs(dist(on(s, t), F.entry) - 2.5) * 0.3 : Infinity), { front: 0.5, gap: 0.05 })) { got += 2.5; return; }
  };
  if (deskFirst) { work(); drawers(); hang(); } else { drawers(); work(); hang(); }
  return got;
}

function relay(F: Room, T: Taste, had: Item[]): boolean {
  const part = partOf(F.r), full = F.k('full'), queen = F.k('queen'), twin = F.k('twin'), ns = F.k('nightstand');
  if (!full) return false;
  const main = !part || part.n === 0 || part.of === 1;
  const old = had.find(isBed);
  const big = !!queen && (old ? /queen/.test(idOf(old)) : !T.asked.has('full') && F.short >= 3.2 && F.area >= (main || T.asked.has('queen') ? 12 : 15));
  const beds = [...(big ? [queen!] : []), full, ...(twin && old?.kind !== 'bed' ? [twin] : [])];
  const list = spots(F, T, beds, ns, old);
  let best: { m: ReturnType<Room['save']>; v: number } | null = null, tried = 0;
  const used: Spot[] = [];
  const empty = F.save();
  for (const sp of list) {
    if (tried >= (best && best.v > 15 ? 4 : 7)) break;
    if (used.some((u) => u.k === sp.k && u.wall?.side === sp.wall?.side && Math.hypot(u.x - sp.x, u.z - sp.z) < 0.7)) continue;
    F.restore(empty);
    const bed = F.set(sp.k, sp.x, sp.z, sp.n, 0, sp.wall);
    if (!bed) continue;
    tried++; used.push(sp);
    let stands = 0;
    for (const [x, z] of sp.stands) if (F.set(ns!, x, z, sp.n, 0.3, F.wallOf([x, z], sp.n, ns!.d))) stands++;
    const base = F.save();
    const attempt = (first: boolean) => {
      const v = around(F, T, bed, first) + Math.min(stands, 1) * 7 + Math.max(0, stands - 1) - sp.cost;
      if (!best || v > best.v) best = { m: F.save(), v };
      return F.of('desk').length > 0 && F.of('dresser').length > 0;
    };
    if (!attempt(true)) {
      F.restore(base);
      if (!attempt(false) && stands > 1 && !F.of('desk').length) {
        F.restore(empty);
        const b2 = F.set(sp.k, sp.x, sp.z, sp.n, 0, sp.wall)!;
        for (const [x, z] of sp.stands) if (F.set(ns!, x, z, sp.n, 0.3, F.wallOf([x, z], sp.n, ns!.d))) break;
        const v = around(F, T, b2, true) + 7 - sp.cost;
        if (v > best!.v) best = { m: F.save(), v };
      }
    }
    if (tried >= 2 && sp.k === beds[0] && best!.v > 23) break;
  }
  if (!best) { F.restore(empty); return false; }
  F.restore(best.m);
  return true;
}

export function worth(F: Room, items: Item[]) {
  const beds = items.filter(isBed);
  if (!beds.length) return -100;
  let v = 0;
  for (const b of beds) {
    const n = yawForward(b.yaw), w = F.wallOf([b.x, b.z], n, b.d);
    const head = w ? glazed(w.side, w.t, b.w) : 0;
    v -= head * 4 + Math.max(0, F.shaded(b.x, b.z, n, b.w, b.d, 0.35) - head) * 1.5 + (w?.side.entry ? 4 : 0) + (b.kind === 'twin_bed' ? 6 : 0) - (/queen/.test(idOf(b)) ? 6 : 0);
  }
  const stands = items.filter((i) => i.kind === 'nightstand').length;
  v += (stands ? 7 : 0) + (stands > 1 ? 1 : 0);
  if (items.some((d) => isDesk(d) && items.some((c) => isSeat(c) && Math.hypot(c.x - d.x, c.z - d.z) < 1.3))) v += 12;
  if (items.some((i) => i.kind === 'dresser')) v += 3.5;
  if (items.some((i) => isStore(i) && i.kind !== 'dresser')) v += 2.5;
  return v;
}

function extras(F: Room, T: Taste, bed: Piece) {
  const head = bed.side, corner = (w: number): Score => F.tucked(w, (s, t) => Math.min(daylit(s, t), 3) * 0.5 + (s === head ? 1 : 0) + (s.entry ? 1.5 : 0), 1);
  if (F.area >= 12.5 && !F.of('armchair', 'sofa').length) {
    const a = F.k('armchair'), seat = a && F.one(a, corner(a.w), { front: 0.4, gap: 0.1 });
    if (seat && !F.of('floorLamp').length) F.one(F.k('floorLamp'), F.near(seat, 1.3), { gap: 0.05 });
  }
  if ((F.area >= 14 || T.asked.has('bookcase')) && !F.of('bookcase').length) F.one(F.k('bookcase'), F.tucked(0.8, (s, t) => (s === head ? 2 : 0), 1), { front: 0.6, gap: 0.05 });
  if (F.area >= 20 && !F.of('sofa', 'console').length) {
    const c = F.one(F.k('console'), facing(bed), { front: 0.6 });
    if (c) F.top(c, F.k('tv'), 0, -0.05);
  }
  if (T.asked.has('floorLamp') && !F.of('floorLamp').length) F.one(F.k('floorLamp'), F.near(bed), { gap: 0.05 });
  if (!T.lean && !F.of('plant').length && (T.asked.has('plant') || F.area >= 14 || (F.area >= 11 && T.R() < 0.4))) { const p = F.k('plant'); if (p) F.one(p, corner(p.w), { gap: 0.05 }); }
}

function dress(F: Room, T: Taste, fresh: boolean) {
  const { R, young } = T, pick = <V>(l: V[]) => l[Math.floor(R() * l.length)], j = (m: number) => (R() - 0.5) * 2 * m;
  const beds = F.of('full', 'queen', 'twin'), bed = beds[0], stands = F.of('nightstand'), desks = F.of('desk'), drawers = F.of('dresser');
  const used = new Set<string>();
  const thing = (l: KitName[], scale = 1) => { const free = l.filter((n) => !used.has(n)); if (!free.length) return null; const n = pick(free); used.add(n); const k = F.k(n); return k && (scale === 1 ? k : sized(k, scale)); };

  const rug = F.k('rug');
  if (rug && !F.items.some((i) => i.kind === 'rug')) {
    const flank = F.flankOf(bed);
    search: for (const s of [1.1, 1, 0.9, 0.8]) for (const f of [0.55, 0.35, 0.15]) {
      const k = sized(rug, s, 1, s);
      if (flank ? F.lay(k, ...on(flank.side, flank.t, bed.k.w + f * 0.5), flank.side.n) : F.lay(k, ...by(bed, 0, bed.k.d / 2 - 0.9 + f), bed.n)) break search;
    }
  }
  stands.forEach((s, i) => { if (!F.laden(s)) F.top(s, i === 0 || !young || R() < 0.5 ? F.k('lamp') : thing(['books', 'potPlant'], 0.8), 0, -0.02); });
  for (const d of desks) {
    if (F.laden(d) || T.lean) continue;
    const g = R() < 0.5 ? 1 : -1;
    const what = F.k(young && R() < 0.3 ? 'computer' : R() < 0.75 ? 'laptop' : 'textbook');
    if (what) used.add(what.name);
    F.top(d, what, -g * 0.12, 0.05);
    F.top(d, stands.length ? (R() < 0.5 ? F.k('deskLamp') : thing(['books', 'potPlant', 'takeaway'], 0.8)) : F.k('lamp'), g * 0.6, -0.2);
  }
  for (const d of drawers) if (!F.laden(d) && !T.lean) F.top(d, stands.length ? thing(['potPlant', 'books', 'boardGames', 'laundry']) : F.k('lamp'), j(0.1), 0, stands.length ? j(0.15) : 0);

    const hung = () => F.pieces.filter((p) => p.it.y > 0.9 && p.k.d < 0.35);
  const next = (w: number, most = 0.8) => { const k = T.art.find((a) => !F.items.some((i) => i.model === a.model)); if (!k) return null; const s = Math.min(w / k.w, most / k.h, 1.15); return sized(k, s, s, 1); };
  const over = (s: Side, t: number, w: number, low: number) => {
    for (const k of [next(w), next(w * 0.75)]) {
      if (!k) return false;
      const y = clamp(Math.max(low, 1.2), 1.2, Math.max(1.2, F.r.h - k.h - 0.2));
      for (const o of [0, 0.2, -0.2, 0.4, -0.4]) if (F.fix(k, s, t + o, y)) return true;
    }
    return false;
  };
  const clearOver = (s: Side, t: number) => !hung().some((p) => p.side === s && Math.abs(p.t! - t) < 1.2);
  for (const b of beds) {
    const fl = F.flankOf(b), w = fl ?? (b.side && { side: b.side, t: b.t! });
    if (w && b.k.h < 1.5 && clearOver(w.side, w.t)) over(w.side, w.t, fl ? 1.2 : Math.min(1.15, b.k.w * 0.75), b.k.h + 0.22);
  }
  const A = T.accent;
  if (A && !hung().some((p) => p.side === A)) for (const u of [0.5, 0.35, 0.65, 0.25, 0.75]) {
    const k = next(1.0, 0.75);
    if (k && F.fix(k, A, A.len * u, 1.3)) break;
  }
  for (const d of desks) if (d.side && d.k.h < 1 && clearOver(d.side, d.t!)) {
    const cork = young && R() < 0.3 ? F.k('cork') : null;
    if (!(cork && F.fix(sized(cork, 0.9, 0.9, 1), d.side, d.t!, 1.35))) over(d.side, d.t!, 0.8, 1.4);
  }
  for (const d of drawers) if (d.side && clearOver(d.side, d.t!) && hung().length < 2) {
    const k = next(0.7, 0.6), y = Math.max(1.25, d.k.h + (F.laden(d) ? 0.42 : 0.2));
    F.fix(k, d.side, d.t!, y);
  }
  const arts = () => F.pieces.filter((p) => isArt(p.it)).length;
  for (const [w, pad] of [[0.85, 0.45], [0.65, 0.2], [0.55, 0.05]]) {
    if (arts() && hung().length >= (F.area > 13 ? 3 : 2)) break;
    const k = next(w, w * 0.8);
    const now = hung();
    if (k && F.hang(k, (s, t) => Math.abs(t - s.len / 2) * 0.3 + now.reduce((c, p) => c + (dist(at(p), on(s, t)) < 1.8 ? 6 : 0), 0) + (s.entry ? 2 : 0), 1.3, pad)) break;
  }
  if (T.lean) return;

  const drop = (host: Piece | undefined, k: Kit | null) => {
    if (!host || !k) return;
    const m = Math.max(k.w, k.d) / 2 + 0.05, sx = host.k.w / 2 + m, g = R() < 0.5 ? 1 : -1;
    for (const [a, f] of [[g * sx, 0.05], [-g * sx, 0.05], [g * sx, host.k.d * 0.3], [-g * sx, host.k.d * 0.3]]) {
      const p = by(host, a, f);
      if (F.leave(k, p[0], p[1], 0, host.n, undefined, j(0.5))) return;
    }
  };
  const loose = F.pieces.filter((p) => p.it.y < 0.2 && !p.it.solid && !p.it.seat).length;
  if (loose < 1) drop(drawers[0] ?? F.of('wardrobe', 'closet')[0] ?? bed, thing(young ? ['shoes', 'shoes', 'basket', 'backpack'] : ['shoes', 'basket'], 0.9));
  else if (young && desks[0] && R() < 0.5) drop(desks[0], thing(['backpack'], 0.9));
  if (R() < 0.25 && bed.k.name === 'full' && /home_bed_full/.test(bed.k.model ?? '')) {
    const k = thing(['textbook', 'notebook'], 0.9);
    if (k) F.leave(k, ...by(bed, j(0.3), 0.35 + j(0.15)), 0.56, bed.n, bed, j(0.6));
  }
  for (const c of F.of('deskChair')) {
    const d = desks.find((q) => dist(at(q), at(c)) < 1.3);
    if (fresh && d && R() < 0.7) { const [x, z] = by(c, j(0.08), -0.08); F.nudge(c, x, z, (R() < 0.5 ? 1 : -1) * 0.25, d); }
  }
}

export function arrange(f: Floor, r: PRoom, had: Item[]): { items: Item[]; how: 'laid' | 'dressed' } | null {
  if (had.filter(isBed).length > 1 || partOf(r)?.prog.shared) return null;
  const F = new Room(f, r);
  if (!F.open) return null;
  const T = taste(F, had), was = worth(F, had);
  let ok = relay(F, T, had);
  if (!ok || worth(F, F.items) < was - 2) {
    F.reset(); F.freeLeaves();
    ok = relay(F, T, had);
  }
  let how: 'laid' | 'dressed' = 'laid';
  if (!ok || worth(F, F.items) < was) {
    if (was < -50) return null;
    F.reset(); F.holdLeaves(); F.adopt(had); how = 'dressed';
  }
  extras(F, T, F.of('full', 'queen', 'twin')[0]);
  dress(F, T, how === 'laid');
  return { items: F.items, how };
}

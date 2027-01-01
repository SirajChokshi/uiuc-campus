
import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { Item } from '../furnish.ts';
import { clamp } from '../geom.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { shade, type Mat } from '../mesher.ts';
import { disc } from '../ornament.ts';
import type { Plan, PRoom, Wall } from '../plan.ts';
import { accentWall } from '../trim-rules.ts';
import { shared } from './adopt-on.ts';
import type { Floor } from './pass.ts';
import { pass as surfaces } from './surfaces.ts';
import { detailCeiling } from './surfaces-detail.ts';
import { applyFinishSet, wornByDefault, wornFinishSet } from './surfaces-sets.ts';
import { blend } from './surfaces-tone.ts';
import { kit, type Kit, type KitName } from './tpl-home-stock.ts';
import { along, at, by, dist, dot, facing, glazed, idOf, isArt, isBed, isDesk, isLamp, isSeat, on, out, overlap, Room, sized, type Piece, type Side } from './wide-bed-fit.ts';

const ART = ['home_cove', 'home_lake_dusk', 'home_cranes', 'academic_ink_mountains', 'home_blush_abstract', 'academic_coneflowers', 'home_bouquet', 'home_monstera', 'academic_river_valley', 'cafe_tulips'];
const SEATS = ['hd_soft_channel_loveseat', 'hd_soft_club_loveseat'];
const BRASS = 0xb08d57;

interface Board { room: number; o: XZ; dir: XZ; a: number; b: number; top: number; pads: [number, number][]; lights: number[]; bed: XZ; wall?: Wall; moved?: boolean }
const boards = new WeakMap<Plan, Map<number, Board>>();

const isScreen = (i: Item) => i.kind === 'tv' || i.kind === 'wall_tv';
const near = (a: Item, b: Item, d: number) => Math.hypot(a.x - b.x, a.z - b.z) < d;

export function lackingHotel(r: PRoom, items: Item[]): string[] {
  const beds = items.filter(isBed);
  if (!beds.length) return ['bed'];
  const miss: string[] = [];
  if (!items.some((i) => i.kind === 'nightstand' && beds.some((b) => near(i, b, 2)))) miss.push('nightstand');
  if (!items.some(isScreen)) miss.push('tv');
  if (!items.some((d) => isDesk(d) && items.some((c) => isSeat(c) && near(c, d, 1.3)))) miss.push('desk');
  if (!items.some(isArt)) miss.push('art');
  if (!items.some(isLamp)) miss.push('lamp');
  const cover = items.filter((i) => i.solid).reduce((s, i) => s + i.w * i.d, 0) / r.area;
  if (cover < 0.14 || cover > 0.55) miss.push('cover');
  return miss;
}

function wallBehind(r: PRoom, s: Side, a: number, b: number) {
  return r.walls.find((w) => {
    const sg = w.left === r.i ? 1 : -1;
    if (w.gap || dot([-w.dz * sg, w.dx * sg], s.n) < 0.99 || Math.abs(out(s, w.a)) > 0.2) return false;
    const p = along(s, w.a), q = along(s, w.b);
    return Math.min(p, q) <= a + 0.1 && Math.max(p, q) >= b - 0.1;
  });
}

export function hotel(f: Floor, r: PRoom, had: Item[]): Item[] | null {
  if (lackingHotel(r, had).some((m) => m !== 'art' && m !== 'lamp')) return null;
  const F = new Room(f, r);
  if (!F.open) return null;
  F.adopt(had);
  let beds = F.of('full', 'queen', 'twin').sort((p, q) => (p.t ?? 0) - (q.t ?? 0));
  const head = beds[0]?.side;
  if (!head || beds.length > 2 || beds.some((b) => b.side !== head || b.k.name === 'twin')) return null;
  if (beds.length === 2 && beds[1].t! - beds[0].t! > beds[0].k.w + 1.2) return null;

  const own = (n: KitName, id: string) => { const k = kit(f, r, n, id); return k?.model?.startsWith(`furn_${id}|`) ? k : null; };
  const made = own('queen', 'sc_luxury_bed_platform'), lit = own('nightstand', 'sc_luxury_nightstand_lamp');
  let suite = false;
  if (made && lit) {
    const m = F.save(), stand = { ...lit, top: undefined };
    const now = beds.map((b) => F.swap(b, sized(made, clamp(b.k.w / made.w, 0.95, 1.08), 1, clamp(b.k.d / made.d, 0.95, 1.08))));
    if (now.every(Boolean) && F.of('nightstand').every((s) => !!F.swap(s, stand))) { beds = now as Piece[]; suite = true; } else F.restore(m);
  }
  const house = Math.floor(makeRng(71, f.b.id)() * 1000), R = makeRng(73, `hotel:${f.b.id}:${r.src.id}`);
  const lean = (f.opts.density ?? 1) < 0.8;
  const beside = () => F.of('nightstand').filter((s) => s.side === head && beds.some((b) => Math.abs(s.t! - b.t!) < b.k.w / 2 + 0.6));
  const mid = (beds[0].t! + beds[beds.length - 1].t!) / 2, [mx, mz] = on(head, mid, beds[0].k.d / 2);
  const lead: Piece = { ...beds[0], t: mid, it: { ...beds[0].it, x: mx, z: mz } };

  const ns = beside()[0]?.k;
  if (ns && !lean) for (const b of beds) for (const g of [-1, 1]) {
    const t = b.t! + g * (b.k.w / 2 + ns.w / 2 + 0.06);
    if (t - ns.w / 2 < 0.02 || t + ns.w / 2 > head.len - 0.02 || beside().some((s) => Math.abs(s.t! - t) < 0.4) || beds.some((o) => Math.abs(o.t! - t) < o.k.w / 2 + ns.w / 2)) continue;
    F.set(ns, ...on(head, t, out(head, at(b)) - b.k.d / 2 + ns.d / 2), head.n, 0.4, { side: head, t });
  }
  const stands = beside(), group = [...beds, ...stands];
  let a = Math.min(...group.map((p) => p.t! - p.k.w / 2)), b = Math.max(...group.map((p) => p.t! + p.k.w / 2));
  let lo = 0.02, hi = head.len - 0.02;
  for (const p of F.pieces) {
    if (group.includes(p) || p.it.y > 0.3 || out(head, at(p)) < 0) continue;
    const t = along(head, at(p)), sq = Math.abs(dot(p.n, head.n)) > 0.7, w = (sq ? p.k.w : p.k.d) / 2;
    if (out(head, at(p)) - (sq ? p.k.d : p.k.w) / 2 > 0.4) continue;
    if (t < mid) lo = Math.max(lo, t + w + 0.03); else hi = Math.min(hi, t - w - 0.03);
  }
  for (const [g0, g1] of head.glass) { if ((g0 + g1) / 2 < mid) lo = Math.max(lo, g1 + 0.35); else hi = Math.min(hi, g0 - 0.35); }
  const clear = glazed(head, (a + b) / 2, b - a) <= 0 && lo <= a + 0.1 && hi >= b - 0.1;
  a = Math.max(lo, a - 0.08); b = Math.min(hi, b + 0.08);
  const top = clamp(Math.max(...beds.map((p) => p.k.h)) + (suite ? 0.1 : 0.16), 1.3, 1.42);
  const ceil = r.h >= 3 ? Math.max(2.35, r.h - 0.55) - 0.06 : r.h - 0.22;

  const start = house + (r.i % 3) * 2;
  const pics = Array.from({ length: 6 }, (_, i) => kit(f, r, 'art', `hd_art_${ART[(start + i) % ART.length]}`)).filter((k): k is Kit => !!k);
  const fit = (k: Kit, w: number, h: number) => { const s = Math.min(w / k.w, h / k.h, 1.3); return sized(k, s, s, 1); };
  const next = (w: number, h: number) => { const k = pics.find((q) => !F.items.some((i) => i.model === q.model)); return k ? fit(k, w, h) : null; };
  const hung = () => F.pieces.filter((p) => p.it.y > 0.9 && p.k.d < 0.35);
  const bare = (s: Side, t: number, d = 1.5) => !hung().some((p) => p.side === s && Math.abs(p.t! - t) < d);

  if (clear) {
    const m = F.save(), old = F.pieces.filter((p) => isArt(p.it) && p.side === head && overlap(p.t! - p.k.w / 2, p.t! + p.k.w / 2, a - 0.3, b + 0.3) > 0);
    for (const p of old) F.remove(p);
    const y = top + 0.14, h = Math.min(0.8, ceil - y);
    const kept = old.map((p) => kit(f, r, 'art', idOf(p.it))).filter((k): k is Kit => !!k);
    const ok = h > 0.45 && beds.every((p, i) => !!F.fix(kept[i] ? fit(kept[i], beds.length > 1 ? 1.15 : 1.4, h) : next(beds.length > 1 ? 1.15 : 1.4, h), head, p.t!, y, 0.2));
    if (!ok) F.restore(m);
    for (const s of stands) for (const p of F.pieces.filter((p) => isLamp(p.it) && p.it.y > 0.3 && dist(at(p), at(s)) < 0.3)) F.remove(p);
  } else if (!suite) for (const s of stands) if (!F.laden(s)) F.top(s, F.k('lamp'), 0, -0.02);

  if (beds.length === 2) {
    const m0 = F.save(), old = F.lift(...by(lead, 0, beds[0].k.d / 2 - 0.2));
    const k = old && kit(f, r, 'rug', idOf(old));
    let laid = false;
    if (k) for (const s of [1.6, 1.45, 1.3]) if (F.lay(sized(k, s, 1, s * 0.95), ...by(lead, 0, beds[0].k.d / 2 - 0.45), head.n)) { laid = true; break; }
    if (!laid) F.restore(m0);
  }

  const bench = (suite && own('footBench', 'sc_luxury_lobby_bench')) || kit(f, r, 'footBench', 'hd_soft_cushion_bench');
  if (bench && beds.length === 1 && r.area >= 18 && !lean) {
    const k = sized(bench, 0.8, 1, 1), p = beds[0];
    F.set(k, ...by(p, 0, p.k.d / 2 + k.d / 2 + 0.06), p.n, 0.6);
  }
  const tv = F.of('tv')[0], across = facing(lead, 7);
  if (tv && across(tv.side ?? head, tv.t ?? 0) > 1.6) {
    const m = F.save();
    F.remove(tv);
    if (!F.one(tv.k, (s, t) => { const v = across(s, t); return v < 1.2 ? v : Infinity; }, { front: 1 })) F.restore(m);
  }
  for (const s of F.of('sofa')) if (idOf(s.it) === 'home_loveseat') {
    const k = kit(f, r, 'loveseat', SEATS[house % 2]);
    if (k) F.swap(s, sized(k, 1, 1, Math.min(1, s.k.d / k.d)));
  }
  if (suite) for (const s of F.of('armchair')) F.swap(s, own('armchair', 'sc_luxury_lounge_chair_leather'));

  const d = F.of('dresser')[0], desk = F.of('desk')[0];
  if (d && !F.laden(d)) F.top(d, F.k(R() < 0.5 ? 'takeaway' : 'potPlant'), 0, 0);
  for (const low of F.of('coffee_table')) if (!F.laden(low)) F.top(low, F.k('reading'), 0.1, 0, (R() - 0.5) * 0.3);
  for (const t of F.of('cafe_table', 'table')) if (!F.laden(t)) F.top(t, F.k((['breakfast', 'pastry', 'fruit'] as KitName[])[Math.floor(R() * 3)]), 0, 0, R() * 3);
  if (desk && !F.items.some(isLamp)) F.top(desk, F.k('lamp'), 0.5, -0.1);

  const over = (p: Piece | undefined, w: number, h: number, y: number) => {
    if (!p?.side || !bare(p.side, p.t!) || (clear && p.side === head && p.t! > a - 0.8 && p.t! < b + 0.8)) return;
    const k = next(w, Math.min(h, ceil - y));
    if (k && k.h > 0.45) F.fix(k, p.side, p.t!, y, 0.35);
  };
  for (const s of F.of('sofa')) over(s, 1.25, 0.85, 1.25);
  over(desk, 0.9, 0.7, 1.4);
  const want = r.area > 30 ? 4 : 3;
  for (let i = 0; i < 2 && F.items.filter(isArt).length < want; i++) {
    const now = hung();
    const got = F.hang(next(1.1, 0.85), (s, t) => {
      if (clear && s === head && t > a - 1 && t < b + 1) return Infinity;
      if (now.some((p) => dist(at(p), on(s, t)) < 2.4) || F.of('tv').some((p) => dist(at(p), on(s, t)) < 1.6)) return Infinity;
      return Math.abs(t - s.len / 2) * 0.3 + (s.entry ? 1 : 0);
    }, 1.25, 0.4);
    if (!got) break;
  }

  let list = boards.get(f.plan);
  if (!list) boards.set(f.plan, (list = new Map()));
  list.delete(r.i);
  if (clear) list.set(r.i, { room: r.i, o: head.a, dir: head.dir, a, b, top, bed: at(beds[0]), wall: wallBehind(r, head, a, b), pads: suite ? [] : beds.map((p) => [Math.max(a + 0.03, p.t! - p.k.w / 2 - 0.03), Math.min(b - 0.03, p.t! + p.k.w / 2 + 0.03)]), lights: suite ? [] : stands.map((s) => s.t!) });
  return F.items;
}

export const unboard = (f: Floor, r: PRoom) => boards.get(f.plan)?.delete(r.i);

export function finishHotel(f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  const q = boards.get(f.plan)?.get(r.i);
  if (!q?.wall || !shared('surfaces') || wornFinishSet(r) || accentWall(r)?.w === q.wall || q.wall.len > 12) return undefined;
  const I = r.inner, W = I.x1 - I.x0, D = I.z1 - I.z0;
  if (r.h >= 3 && Math.abs(W * D - r.area) < r.area * 0.03 && Math.min(W, D) >= 4.5 && r.area >= 28) return undefined;
  const got = surfaces.finish!(f, r, fin, finishFor), set = wornFinishSet(r);
  if (!got || !set?.accent || set.accent.kit || !wornByDefault(r)) return undefined;
  applyFinishSet(r, set, fin, finishFor, { accent: q.wall });
  q.moved = true;
  return got;
}

export function drawBoards(f: Floor, st: Stage) {
  const list = boards.get(f.plan);
  if (!list?.size) return;
  const M = st.M;
  for (const q of list.values()) {
    const r = f.plan.rooms[q.room], set = wornFinishSet(r);
    if (q.moved && set && st.fin?.[r.i]) detailCeiling(st, r, set.type, st.fin[r.i]);
    if (!f.plan.items?.some((i) => i.room === q.room && isBed(i) && Math.hypot(i.x - q.bed[0], i.z - q.bed[1]) < 0.15)) continue;
    const pal = set?.palette, accent = pal?.accent ?? 0x6a7880;
    const wood = shade(pal?.wood ?? 0x7e5a3c, 0.7), cloth = blend(accent, 0xd2c8b8, 0.6);
    M.place(q.o[0], 0, q.o[1], Math.atan2(-q.dir[1], q.dir[0]));
    const bar = (m: Mat, c: number, a: number, b: number, y: number, h: number, d: number, z = 0) => M.box(m, c, (a + b) / 2, y, z + d / 2, b - a, h, d, y < 0.01 ? 'b' : '');
    bar('wood', wood, q.a, q.b, 0, q.top, 0.04);
    bar('wood', shade(wood, 0.85), q.a - 0.01, q.b + 0.01, q.top, 0.035, 0.075);
    if (!q.pads.length && !st.low) {
      const n = Math.max(2, Math.round((q.b - q.a) / 0.6));
      for (let i = 1; i < n; i++) M.quad('wood', shade(wood, 0.7), [q.a + ((q.b - q.a) * i) / n, 0, 0.042], [0.012, 0, 0], [0, q.top, 0]);
    }
    for (const [a, b] of q.pads) {
      const y = 0.5, h = q.top - y - 0.06;
      if (st.low) { bar('fabric', cloth, a, b, y, h, 0.06); continue; }
      const n = Math.max(4, Math.round((b - a) / 0.28)), w = (b - a) / n;
      for (let i = 0; i < n; i++) M.soft('fabric', cloth, a + (i + 0.5) * w, y, 0.045, w - 0.008, h, 0.045, 0.02);
    }
    for (const t of q.lights) {
      const y = q.top - 0.38, seg = st.low ? 8 : 14;
      bar('metal', BRASS, t - 0.04, t + 0.04, y - 0.06, 0.32, 0.015, 0.04);
      M.rod('metal', BRASS, [t, y + 0.1, 0.05], [t, y + 0.1, 0.18], 0.025);
      M.cyl('glow', 0xf2cf9c, t, y, 0.18, 0.1, 0.22, 0.09, seg);
      disc(M, 'glow', 0xffe0b0, t, y - 0.002, 0.18, 0.1, seg);
    }
  }
  M.place();
}

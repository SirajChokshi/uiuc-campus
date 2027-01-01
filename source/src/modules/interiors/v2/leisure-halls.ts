import type { XZ } from '../../../core/data.ts';
import { itemRect, type Item } from '../furnish.ts';
import { clamp, inset, rArea, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { THEMES } from './leisure-themes.ts';
import { Frame, Room, tableSet, type Dir, type Piece } from './leisure-kit.ts';
import type { Floor, Laid } from './pass.ts';

const lengthwise = (r: PRoom) => new Frame(r.inner, rw(r.inner) > rd(r.inner) ? [1, 0] : [0, 1]);

function fill(R: Room, F: Frame, make: (u: number, v: number, i: number) => Item[], su: number, sv: number, most: number, gap: number, from = 0) {
  let best: Item[][] = [];
  for (const [a, b] of [[0.5, 0.5], [0, 0], [0, 0.5], [0.5, 0], [0.25, 0.25], [0.75, 0.75]]) {
    const got: Item[][] = [], mark = R.taken.length, had = R.items.length;
    const nu = Math.ceil(F.W / su) + 1, nv = Math.ceil(F.D / sv) + 1, u0 = (F.W - (nu - 1) * su) / 2 + (a - 0.5) * su, v0 = (F.D - (nv - 1) * sv) / 2 + (b - 0.5) * sv;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const v = v0 + j * sv;
      if (v < from || got.length >= most) continue;
      const g = make(u0 + i * su, v, got.length);
      if (R.try(g, gap)) got.push(g);
    }
    R.taken.length = mark; R.items.length = had;
    if (got.length > best.length) best = got;
    if (best.length >= most) break;
  }
  for (const g of best) R.try(g, gap);
  return best;
}

export function hall(f: Floor, r: PRoom): Laid | undefined {
  const R = new Room(f, r, 1.3), dining = r.kind === 'dining', small = r.area < 60;
  const F = R.facing((G) => (G.D >= G.W ? 3 : 0));
  const formal = String(f.L.kind) === 'event_venue' && !!R.has.size;
  const round = !dining && R.has.has('banquet_table') && Math.min(F.W, F.D) > 6;
  const chair = dining ? R.get('chair', 'chair', 'furn_com_chair_wood_slat') : R.get('chair', 'chair', 'furn_hd_venues_banquet_chair');
  const table = round ? R.get('round_table', 'banquet_table', 'furn_com_table_banquet') : R.has.has('dining_table') || dining ? R.get('table', 'dining_table') : R.get('table', 'folding_table', 'furn_util_folding_table');
  const T = !round && (table.w > 2.6 || table.d > 1.3) ? R.get('table', 'folding_table', 'furn_util_folding_table') : table;
  R.walks(0.9);

  let from = 0;
  if (R.has.has('fireplace')) R.against(R.get('fireplace'), F.at(F.W / 2, 0));
  if (R.has.has('stage_platform') && F.D > 10) { const w = Math.min(F.W * 0.5, 7); if (R.one(R.put(F, R.own('dais', w, 0.35, 2.6), F.W / 2, 1.4, 0, { tint: 2 }))) from = 3.5; }
  const show = (p: Piece, y: number, o: { w?: number; h?: number } = {}) => {
    if (R.mount(F, p, F.W / 2, y, o)) return;
    for (const s of [...R.sides].sort((a, b) => b.len - a.len)) for (const q of [0.5, 0.3, 0.7]) if (R.hang(s, p, s.len * q, y, o)) return;
  };
  if (R.has.has('projection_screen')) {
    const sc = R.get('screen', 'projection_screen', 'furn_acad_projection_screen'), k = Math.min(1, (r.h - 1.3) / sc.h, (F.W * 0.4) / sc.w);
    show(sc, 1.1, { w: sc.w * k, h: sc.h * k }); from = Math.max(from, 2.0);
  } else if (!dining && !formal && !R.has.has('fireplace')) show(R.get('wall_tv'), 1.3);
  const sp = R.has.has('speaker') ? R.extra('furn_util_speaker', 'speaker') : null;
  if (sp) for (const s of [-1, 1]) R.against(sp, F.at(F.W / 2 + s * 3, 0), { front: 0.5 });
  if (R.has.has('lectern')) R.one(R.put(F, R.get('lectern'), F.W / 2 + 1.5, 1.6, 0));
  if (R.has.has('bar_counter')) R.against(R.get('bar_counter'), F.at(0, F.D / 2));
  if (R.has.has('serving_counter')) R.against(R.get('serving_counter'), F.at(F.W, F.D / 2));
  else if (r.area > 40 && !formal) R.against(R.own('buffet', 2.0, 0.76, 0.7), F.at(F.W, F.D * 0.5), { front: 0.9 });
  if (R.has.has('kitchenette')) R.against(R.get('kitchen_counter', 'kitchenette'));
  if (R.has.has('ping_pong_table')) fill(R, F, (u, v) => [R.put(F, R.get('ping_pong', 'ping_pong_table'), u, v, 0)], 5, 4, 1, 1.2, F.D / 2);

  const most = clamp(Math.round(r.area / (round ? 22 : 13)), 2, R.low ? 8 : 16);
  const ring = (u: number, v: number): Item[] => {
    const t = R.put(F, T, u, v, 0), e = T.w / 2 + 0.15, out = [t];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, d: XZ = [Math.cos(a), Math.sin(a)]; out.push(R.make(chair, [t.x + d[0] * e, t.z + d[1] * e], [-d[0], -d[1]])); }
    return out;
  };
  const deep = T.d + chair.d * 2;
  const lay = (f: Dir) => {
    const [su, sv] = round ? [T.w + 2.0, T.w + 2.0] : f === 0 ? [T.w + 1.2, deep + 0.8] : [deep + 0.8, T.w + 1.2];
    return { su, sv, make: (u: number, v: number) => (round ? ring(u, v) : tableSet(R, F, T, chair, u, v, f)) };
  };
  const mark = R.taken.length, had = R.items.length;
  const A = lay(0), a = fill(R, F, A.make, A.su, A.sv, most, 0.6, from);
  let sets = a;
  if (!round && a.length < most) {
    R.taken.length = mark; R.items.length = had;
    const B = lay(1), b = fill(R, F, B.make, B.su, B.sv, most, 0.6, from);
    if (b.length > a.length) sets = b;
    else { R.taken.length = mark; R.items.length = had; for (const g of a) R.try(g, 0.6); }
  }
  if (!sets.length) {
    const t4 = R.get('cafe_table', 'cafe_table', 'furn_com_table_four_top');
    sets = fill(R, F, (u, v) => tableSet(R, F, t4, chair, u, v, 0, true), 3.0, 3.0, most, 0.5);
  }
  if (!sets.length) return undefined;
  if (R.has.has('piano') || (!dining && !small && !R.has.size && f.use === 'worship')) R.against(R.get('piano', 'piano', 'furn_acad_piano_upright'), F.at(0, 0));
  if (R.has.has('bookshelf') || R.has.has('book_cart')) R.against(R.get('bookshelf'));
  if (R.has.has('chandelier') && r.h > 3.4) R.add(R.put(F, R.get('chandelier'), F.W / 2, F.D / 2, 0));
  R.against(R.get('plant'), F.at(0, F.D), { front: 0.3 });
  if (dining) R.against(R.get('trash'), R.door?.at, { front: 0.3 });
  if (!dining && !formal) for (const s of R.sides) if (R.hang(s, R.get('board'), s.len / 2)) break;
  R.spread(() => R.get('art'), 5, small ? 2 : 4);
  const seats = sets.flat().filter((i) => i.seat);
  for (let i = 0; i < Math.min(3, sets.length); i++) R.sit(seats[Math.floor(((i + R.R() * 0.8) / 3) * seats.length)]);
  return R.done();
}

const PAINTINGS = ['academic_river_valley', 'home_cove', 'academic_ember_abstract', 'home_lake_dusk', 'cafe_still_life', 'academic_ink_mountains', 'bar_tall_ships', 'home_cranes', 'academic_coneflowers', 'bar_farm_sunset', 'home_blush_abstract', 'home_canyon'];
const PRINTS = ['academic_colonnade', 'bar_night_street', 'cafe_sidewalk', 'home_canyon', 'cafe_coffee_hills'];

export function gallery(f: Floor, r: PRoom): Laid | undefined {
  const R = new Room(f, r, 1.8), F = lengthwise(r), name = (r.src.name ?? '').toLowerCase();
  const photo = /photograph/.test(R.text), exhibit = !photo && (r.src.kind === 'exhibit' || R.asks(/exhibit_panel|display_case/) || /museum|ancient|histor|archiv|memorial|collection/.test(name));
  const cases = exhibit || !R.has.size;
  const names = photo ? PRINTS : PAINTINGS, start = Math.floor(R.R() * names.length);
  const arts: Piece[] = Array.from({ length: 6 }, (_, i) => R.get('art', 'artwork', `furn_hd_art_${names[(start + i) % names.length]}`));
  const panel = R.get('art', 'exhibit_panel', 'furn_acad_exhibit_panel');
  const work = (i: number) => (exhibit && (R.has.has('exhibit_panel') || !R.has.has('artwork') ? i % 3 !== 2 : i % 3 === 2) ? panel : arts[i % arts.length]);
  const scale = (p: Piece, i: number) => (!p.model ? 1 : p === panel ? 1.1 : [1.5, 1.15, 1.8, 1.3][i % 4]);
  const vitrine = R.get('display_case', 'display_case', 'furn_acad_vitrine_museum'), bust = R.get('statue', 'statue', 'furn_util_statue'), bench = R.get('bench', 'bench', 'furn_acad_bench_corridor');
  const plinth = R.own('plinth', 0.8, 1.7, 0.8);
  R.walks(1.5);

  let n = 0;
  const H = Math.min(3.0, r.h - 0.6), bays = clamp(Math.round(F.D / 7.5), 1, 5), cols = F.W >= 19 ? 2 : 1;
  if (F.W >= 9.5 && F.D >= 13 && H > 2.4) {
    const len = cols === 2 ? 5 : clamp(F.W - 6, 3.2, 5);
    for (let j = 1; j < bays; j++) for (let i = 0; i < cols; i++) {
      const u = (F.W * (i + 0.5)) / cols, v = (F.D * j) / bays;
      let wall: Item | null = null;
      for (const [a, b] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1], [0, -1]]) if (!wall) {
        const it = R.put(F, R.own('gallerywall', len, H, 0.3), u + a, v + b, 0, { tint: (j + i) % 3 === 2 ? 2 + (start % 2) : 0 });
        if (R.holds(inset(itemRect(it), -2.0))) wall = R.one(it, 2.0);
      }
      if (!wall) continue;
      const [wu, wv] = F.of([wall.x, wall.z]), two = len > 4.2;
      for (const s of [1, -1]) for (const q of two ? [-1, 1] : [0]) {
        const p = work(n), k = Math.min(scale(p, n), (len / (two ? 2 : 1) - 0.6) / p.w, 1.7 / p.h);
        R.add(R.put(F, p, wu + (q * len) / 4, wv + s * (0.15 + p.d / 2 + 0.01), s > 0 ? 0 : 2, { y: 1.55 - (p.h * k) / 2, w: p.w * k, h: p.h * k, tint: n, solid: false }));
        n++;
      }
    }
  }
  let placed = 0, people = 0;
  const roomy = F.W / cols > 8;
  for (let j = 0; j < bays; j++) for (let i = 0; i < cols; i++) {
    const u = (F.W * (i + 0.5)) / cols, v = (F.D * (j + 0.5)) / bays, k = (j + i) % 3;
    const group = (a: number, b: number): Item[] => {
      if (cases) return k === 2 && placed ? [R.put(F, bench, a, b, 0)] : roomy ? [R.put(F, vitrine, a - 1.4, b, 0), R.put(F, vitrine, a + 1.4, b, 0)] : [R.put(F, vitrine, a, b, 1)];
      if (k === 1) return [R.put(F, bench, a, b, 0)];
      if (k === 2 && roomy) return [R.put(F, plinth, a - 1.1, b - 0.4, 0, { tint: start + j }), R.put(F, bust, a + 1.1, b + 0.4, 2)];
      return [R.put(F, (j + i) % 2 ? bust : plinth, a, b, 0, { tint: start + i + j })];
    };
    for (const [a, b] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 0.8], [0, -0.8], [2.2, 0.6], [-2.2, -0.6]]) if (R.try(group(u + a, v + b), 1.5)) {
      placed++;
      if (placed % 2 === 1 && people < 3 && R.stand(F.at(u + a + 0.4, v + b + 1.5), F.dir(2))) people++;
      break;
    }
  }
  const G = new Frame(r.box, F.n);
  if (rArea(r.inner) < r.area * 0.7) fill(R, G, (u, v, i) => [R.put(G, cases ? vitrine : i % 2 ? bench : plinth, u, v, 1, { tint: i })], 6, 6, 6, 2.5);
  let hung = 0;
  for (const s of R.sides) for (const [a, b] of R.clear(s, 0.9, 2.2, 0.4)) {
    const m = Math.round((b - a) / 2.9) || (b - a > 1.6 ? 1 : 0);
    for (let i = 0; i < m && hung < 40; i++) {
      const p = work(n + 1), k = Math.min(scale(p, n), ((b - a) / m - 0.5) / p.w), w = p.w * k, h = p.h * k;
      if (k > 0.7 && R.hang(s, p, a + ((i + 0.5) * (b - a)) / m, 1.55 - h / 2, { w, h, tint: n })) { hung++; n++; }
    }
  }
  return hung >= 4 && placed >= 1 ? R.done() : undefined;
}

export function exhibit(f: Floor, r: PRoom, theme: number, was: Laid): Laid | undefined {
  const R = new Room(f, r, 1.5), F = lengthwise(r);
  const topic = R.own('topic', 1.0, 1.25, 0.05, true), box = R.own('case', 1.6, 1.4, 0.8), T = (i: number) => theme * 8 + (i % 6), bees = THEMES[theme].id === 'bees';
  for (const it of was.items) if (['piano', 'lectern', 'bookshelf', 'wall_tv', 'display_table'].includes(it.kind) || (it.kind === 'custom' && it.model)) R.add(it);
  R.walks(1.3);
  const centre = R.own('centrepiece', 1.8, 1.6, 1.1);
  let shown = false;
  if (F.W >= 5 && r.area >= 40) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1.2], [0, -1.2], [0, 2.5], [0, -2.5], [1.8, 1], [-1.8, -1]]) if (!shown) {
    const it = R.put(F, centre, F.W / 2 + a, F.D / 2 + b, 0, { tint: T(0) });
    if (R.holds(inset(itemRect(it), -1.3))) shown = !!R.one(it, 1.3);
  }
  const most = clamp(Math.round(r.area / 28), 1, 6);
  let cases = 0;
  for (const it of was.items) if (it.kind === 'display_case' && cases < most && R.one(R.make(box, [it.x, it.z], [-Math.sin(it.yaw), -Math.cos(it.yaw)], { tint: T(cases) }), 1.3)) cases++;
  if (cases < most) cases += fill(R, F, (u, v, i) => [R.put(F, box, u, v, F.W > 7 ? 0 : 1, { tint: T(cases + i) })], 3.6, 3.4, most - cases, 1.4).length;
  if (!cases) for (const s of R.sides) if (cases < 1 && R.against(box, s.at(s.len / 2), { front: 0.8 })) { R.items[R.items.length - 1].tint = T(0); cases++; }
  if (bees) for (let i = 0; i < 2; i++) { const it = R.against(R.own('hive', 0.6, 1.22, 0.55), F.at(i ? F.W : 0, 0.5), { front: 0.8, gap: 0.4 }); if (it) it.tint = T(i); }
  if (r.area > 80) R.against(R.get('bench', 'bench', 'furn_acad_bench_corridor'), F.at(0, F.D / 2), { front: 0.6 });
  const mural = R.own('mural', 3.0, 1.5, 0.06, true);
  if (r.src.kind === 'exhibit') for (const s of [...R.sides].sort((a, b) => b.len - a.len)) if (R.hang(s, mural, s.len / 2, 0.95, { tint: T(0) }) || R.hang(s, mural, s.len * 0.3, 0.95, { tint: T(0) })) break;
  let n = 0;
  for (const s of R.sides) for (const [a, b] of R.clear(s, 0.9, 2.3, 0.4)) {
    const m = Math.max(1, Math.round((b - a) / (r.src.kind === 'exhibit' ? 2.6 : 4)));
    for (let i = 0; i < m && n < 12; i++) if (R.hang(s, topic, a + ((i + 0.5) * (b - a)) / m, 1.0, { tint: T(n) })) n++;
  }
  if (n < 2) return undefined;
  if (shown) R.stand(F.at(F.W / 2 + 0.3, F.D / 2 + 1.5), F.dir(2));
  return R.done();
}

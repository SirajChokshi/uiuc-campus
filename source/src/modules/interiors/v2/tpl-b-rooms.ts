import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { clamp, inset } from '../geom.ts';
import { B, G, both, O, PI, Q, T, deep, dist, flip, scaled, shift, turn, wide, world, type Bit, type Group, type Piece, type Put, type Room, type Shelf, type Where } from './tpl-b-room.ts';
import type { Style, Type } from './tpl-b-style.ts';

const DIRS: XZ[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const KIND: Record<string, string> = { sofa: 'sofa', arm: 'armchair', low: 'coffee_table', rug: 'rug', desk: 'desk', task: 'office_chair', pc: 'computer', chair: 'chair', pupil: 'chair', sdesk: 'student_desk', table: 'table', small: 'cafe_table', shelf: 'bookshelf', side: 'nightstand' };

class Kit {
  R: Room; S: Shelf; st: Style; n = 0;
  constructor(R: Room, S: Shelf, st: Style) { this.R = R; this.S = S; this.st = st; this.n = Math.floor(R.rand() * 7); }
  k(slot: string) {
    if (slot === 'side' && this.R.r.kind === 'office') return null;
    if (slot === 'side' && this.R.r.kind === 'lobby') return this.S.get('cafe_table', 'uiuc_intermezzo_table');
    return this.S.get(KIND[slot], this.st.kit[slot]);
  }
  m(kind: string, ...ids: string[]) { return this.S.get(kind, ...ids); }
  bit(id: string) { return this.S.get('custom', `hd_clutter_${id}`); }
  art() { return this.m('art', this.st.art[this.n++ % this.st.art.length]); }
  is(...t: string[]) { return t.includes(this.st.trade); }
  get plant() { return this.m('plant', 'home_plant'); }
  get lamp() { return this.m('lamp', 'home_floor_lamp'); }
  get bin() { return this.m('trash', 'acad_trash_bin'); }
  get rug() { const r = this.k('rug'); return r && { ...r, w: r.w * 1.3, d: r.d * 1.3 }; }

  top?: string;
  get meal() { return this.st.kit.meal ?? 'kitchen_fruit'; }
  desk(o: { guests?: number; d?: Piece | null; c?: Piece | null } = {}): Group | null {
    const d = o.d ?? this.k('desk'), c = o.c ?? this.k('task'), g = this.k('chair');
    if (!d || !c) return null;
    const n = o.guests ?? 0, bits: (Bit | null)[] = [B(d), B(c, 0, d.d / 2 + c.d / 2 - 0.04, PI)];
    if (this.R.r.kind === 'office' && d.w > 1.4) {
      const y = Math.min(d.h, 0.75), top = this.top === 'study_book_stack' ? 'study_textbook' : this.top ?? 'office_paperwork';
      bits.push(T(this.k('pc'), y, -0.1, -0.06), T(this.bit(top), y, 0.5, 0.04, 0.12), T(this.m('custom', 'home_desk_lamp'), y, -0.62, -0.14, 0.5));
    } else bits.push(T(this.k('pc'), d.h, -0.12, -0.06), T(this.bit(this.top ?? 'office_paperwork'), d.h, d.w / 2 - 0.26, 0));
    for (let i = 0; i < n; i++) if (g) bits.push(B(g, (i - (n - 1) / 2) * 0.75, -d.d / 2 - g.d / 2 - 0.12));
    return G(bits);
  }
  table(t: Piece | null, c: Piece | null, o: { per?: number; one?: boolean; ends?: boolean; top?: string } = {}): Group | null {
    if (!t || !c) return null;
    const k = c.d / 2 - 0.08, n = o.per ?? Math.max(1, Math.floor((t.w + 0.1) / 0.7)), bits: (Bit | null)[] = [B(t)];
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * t.w;
      bits.push(B(c, x, t.d / 2 + k, PI));
      if (!o.one) bits.push(B(c, x, -t.d / 2 - k, 0));
    }
    if (o.ends) bits.push(B(c, t.w / 2 + k, 0, -Q), B(c, -t.w / 2 - k, 0, Q));
    if (o.top && t.d > 0.5) bits.push(T(this.bit(o.top), t.h, t.w > 1.3 ? (this.R.rand() - 0.5) * 0.6 : 0, 0, this.R.rand() * 0.6));
    return G(bits);
  }
  club(arms: number, sofa = this.k('sofa'), o: { facing?: boolean; lamp?: boolean } = {}): Group | null {
    const t = this.k('low'), a = this.k('arm'), s = this.k('side');
    if (!t || !sofa || !a) return null;
    const back = -(t.d / 2 + 0.42 + sofa.d / 2), out = t.w / 2 + 0.45 + a.d / 2, sx = sofa.w / 2 + (s?.w ?? 0.5) / 2 + 0.06;
    return G(B(sofa, 0, back), B(t), B(this.rug, 0, 0.05), T(this.bit(this.st.kit.top ?? 'living_coffee_table'), t.h, 0.1, 0, 0.2),
      arms > 0 && B(a, out, 0.15, -Q), arms > 1 && B(a, -out, 0.15, Q),
      o.facing && B(sofa, 0, -back, PI),
      s && O(s, sx, back - 0.1), s && arms === 0 && O(s, -sx, back - 0.1),
      o.lamp !== false && arms > 0 && O(this.lamp, -sx, back));
  }
  pair(a = this.k('arm')): Group | null {
    const s = this.k('side') ?? this.S.get('cafe_table', 'uiuc_intermezzo_table');
    if (!a || !s) return null;
    const x = s.w / 2 + a.w / 2 + 0.1;
    return G(B(a, -x), B(a, x), B(s, 0, -0.1), T(this.m('custom', 'home_table_lamp'), s.h, 0, -0.1));
  }
  facing(): Group | null {
    const t = this.k('low'), a = this.k('arm');
    if (!t || !a) return null;
    const x = t.w / 2 + 0.4 + a.d / 2;
    return G(B(t), B(a, x, 0, -Q), B(a, -x, 0, Q), B(this.k('rug')), T(this.bit(this.st.kit.top ?? 'living_coffee_table'), t.h));
  }
  row(p: Piece | null, n: number, gap = 0.02): Group | null { return p && G(Array.from({ length: n }, (_, i) => B(p, (i - (n - 1) / 2) * (p.w + gap)))); }
  one(p: Piece | null) { return G(B(p)); }
  any(l: (Group | null)[], how: (g: Group) => Put | null) { for (const g of l) if (g) { const p = how(g); if (p) return p; } return null; }
  dress(n: number, extra: (Piece | null)[] = []) {
    const R = this.R, done: XZ[] = R.items.filter((i) => i.y > 0.6 && i.d < 0.35).map((i) => [i.x, i.z]);
    for (let i = 0; i < n; i++) {
      const p = extra[i] ?? this.art();
      const got = R.hang(p, { y: 1.6, over: true, pad: 0.5, score: (q) => -Math.min(6, done.reduce((m, d) => Math.min(m, dist(d, q)), 6)) });
      if (!got) break;
      done.push([got.x, got.z]);
    }
  }
  vary(pool: string[]) {
    const R = this.R, seen = new Set<string>(), k = Math.floor(R.rand() * pool.length);
    const spare = [...pool.slice(k), ...pool.slice(0, k)].map((id) => (id.startsWith('home_') ? this.m('custom', id) : this.bit(id))).filter((p): p is Piece => !!p);
    const small = (s = '') => /hd_clutter_|home_(table|desk)_lamp|home_laptop|home_coffee_maker/.test(s) && !/boxes/.test(s);
    const art = (s = '') => /hd_art_|home_portrait|home_wall_art|hall_framed_print/.test(s);
    const more = ['hd_art_home_lake_dusk', 'hd_art_academic_ink_mountains', 'hd_art_home_cove', 'hd_art_academic_coneflowers', 'hd_art_home_monstera', 'hd_art_academic_colonnade'].map((id) => this.m('art', id)).filter((p): p is Piece => !!p);
    const taken = new Set(R.items.map((i) => i.src ?? ''));
    for (const i of [...R.items]) {
      const s = i.src ?? '';
      if (!small(s) && !art(s)) continue;
      if (!seen.has(s) && !/book_stack/.test(s)) { seen.add(s); continue; }
      const under = art(s) ? undefined : R.items.find((o) => o !== i && o.y < 0.3 && o.h > 0.3 && Math.abs(o.x - i.x) < o.w / 2 + 0.1 && Math.abs(o.z - i.z) < o.w / 2 + 0.1);
      const p = (art(s) ? more : spare).find((q) => !seen.has(q.src!) && !taken.has(q.src!) && (art(s) ? q.w < i.w + 0.3 : q.w <= Math.max(i.w + 0.1, 0.36) && (!under || q.d < Math.min(under.w, under.d) + 0.05)));
      if (p) seen.add(p.src!);
      R.swap(i, p);
    }
  }
  sign(p: Put | null) {
    const R = this.R, t = this.st.work.tenant, name = (t?.name || (this.is('campus', 'science', 'dorm', 'school', 'civic') ? '' : R.f.b.name) || '').replace(/\s*[-–(].*$/, '').trim();
    if (!name || /^\d/.test(name) || name.length > 34 || R.r.area < 16 || this.is('greek', 'home')) return;
    const h = 0.42, w = clamp(name.length * 0.13, 1.4, 2.8);
    const ghost: Piece = { kind: 'custom', src: 'sign', x: 0, z: 0, y: 0, yaw: 0, w, h, d: 0.04, solid: false, tint: 0, room: 0, cost: 0 };
    const y = Math.min(2.05, R.r.h - 0.5);
    const at = p ? R.hang(ghost, { near: p.c, face: p.f, y, over: true, pad: 0.2 }) : R.hang(ghost, { y, pad: 0.2, score: (q, f) => (dist(f, flip(R.into)) < 0.1 ? -4 : dist(f, R.into) < 0.1 ? 6 : 0) + Math.abs(dist(q, R.entry) - 6) * 0.3 });
    if (!at) return;
    R.items.splice(R.items.indexOf(at), 1);
    if (p && dist([at.x, at.z], p.c) > 3) return;
    const [fx, fz] = yawForward(at.yaw);
    R.sign = { text: name, x: at.x - fx * 0.03, z: at.z - fz * 0.03, y: at.y, f: [fx, fz], w, h };
  }
  over(p: Put | null, it = this.art(), y = 1.65) { if (p) this.R.hang(it, { near: p.p, face: p.f, y, over: true }); }
  spread(l: (Group | null)[], most: number, by = 5, w: Where = {}) {
    const out: Put[] = [];
    for (let i = 0; i < most; i++) {
      const was = this.R.puts.map((p) => p.c);
      const score = (p: XZ, f: XZ) => Math.abs(Math.min(12, was.reduce((m, q) => Math.min(m, dist(p, q)), 12)) - by) + (w.score?.(p, f) ?? 0);
      const p = this.any([...l.slice(i % l.length), ...l.slice(0, i % l.length)], (g) => this.R.floor(g, { gap: 1.1, wall: 0.8, ...w, score }));
      if (!p) break;
      out.push(p);
    }
    return out;
  }
}

interface Gear {
    desk?: string;
    store?: 'books' | 'files' | 'steel' | 'stock';
    tools?: (Group | null)[];
    spare?: Piece | null;
    wall?: Piece | null;
    plain?: boolean;
}

function gearOf(K: Kit): Gear {
  const c = (id: string) => K.m('custom', id), one = (id: string) => K.one(c(id));
  const bench = (top: (Piece | null)[], stool = false) => {
    const t = K.m('table', 'uiuc_ike_dining_table', 'home_dining_table'), s = stool ? K.m('stool', 'acad_stool_lab') : null;
    return t && G(B(t), top.map((p, i) => T(p, t.h, (i - (top.length - 1) / 2) * 0.6, 0)), s && B(s, 0, t.d / 2 + 0.25, PI));
  };
  const seated = (id: string, seat: Piece | null) => { const t = c(id); return t && G(B(t), seat && B(seat, 0, t.d / 2 + seat.d / 2, PI)); };
  const white = (id?: string) => (id ? scaled(K.m('whiteboard', id, 'acad_whiteboard'), 0.6) : scaled(K.m('board', 'acad_bulletin_board'), 0.7));
  const screen = K.m('wall_tv', 'hd_var_acad_wall_display_b', 'acad_wall_display'), cork = scaled(K.m('board', 'home_dorm_board'), 1.2), notice = scaled(K.m('board', 'acad_bulletin_board'), 0.75);
  const cart = one('util_book_cart'), boxes = one('hd_clutter_office_boxes'), stock = one('hd_clutter_shop_stock_boxes'), flat = one('util_flat_file');
  const house = `${K.R.f.b.name ?? ''}`.toLowerCase();
  switch (K.st.line) {
    case 'faculty': return { desk: 'study_book_stack', store: 'books', tools: [cart], wall: /math|statist/.test(`${house} ${K.R.r.src.use ?? ''}`.toLowerCase()) ? scaled(K.m('chalkboard', 'acad_chalkboard'), 0.6) : cork };
    case 'lab': {
      const kit = /astronom|observator|physic|superconduct|aerodynam|mechan/.test(house) ? [c('acad_lab_oscilloscope'), K.bit('study_laptop')] : [c('acad_lab_microscope'), c('acad_lab_glassware')];
      return { desk: 'study_textbook', store: 'books', tools: [bench(kit, true)], spare: kit[0], wall: white('hd_var_acad_whiteboard_a') };
    }
    case 'tech': return { desk: 'study_laptop', store: 'files', tools: [/engineer|robot|mechan|fabricat|machin/.test(`${house} ${K.st.work.tenant?.subcategory ?? ''}`.toLowerCase()) ? bench([c('acad_lab_oscilloscope'), c('util_3d_printer')], true) : seated('acad_computer_workstation', K.k('chair'))], wall: white() };
    case 'design': return { desk: 'office_meeting', store: 'books', tools: [seated('util_drafting_table', K.k('chair')), flat, K.one(K.m('custom', 'util_easel'))], wall: cork };
    case 'media': return /press|publish|print|graphic/.test(`${house} ${K.st.work.tenant?.name ?? ''}`.toLowerCase())
      ? { desk: 'study_book_stack', store: 'books', tools: [cart, K.one(K.m('printer', 'acad_printer_mfp')), boxes], wall: cork }
      : { desk: 'dorm_headphones', store: 'files', tools: [seated('util_mixing_console', K.k('chair')), one('util_microphone'), one('util_speaker')], wall: screen };
    case 'music': return { desk: 'study_book_stack', store: 'books', tools: [K.one(K.m('custom', 'acad_piano_upright')), one('util_music_stand')], wall: cork };
    case 'law': return { desk: 'office_binders', store: 'books', tools: [cart], wall: K.m('art', 'home_portrait') };
    case 'finance': return { desk: 'office_paperwork', store: 'files', tools: [K.one(K.m('printer', 'acad_printer_mfp'))], wall: screen };
    case 'realty': return { desk: 'office_meeting', store: 'files', tools: [K.one(K.m('counter', 'com_coffee_bar'))], wall: notice };
    case 'counsel': return { desk: 'office_plant', store: 'books', wall: cork };
    case 'admin': return { desk: 'office_binders', store: 'files', tools: [K.one(K.m('printer', 'acad_printer_mfp')), boxes], wall: notice };
    case 'records': return { desk: 'office_binders', store: 'files', tools: [flat, boxes, K.row(K.m('cabinet', 'acad_filing_cabinet'), 3)], wall: cork, plain: true };
    case 'medical': return { desk: 'office_paperwork', store: 'files', tools: [one('hd_clinic_cart')], wall: cork };
    case 'vet': return { desk: 'study_textbook', store: 'books', tools: [one('hd_clinic_cart')], wall: cork };
    case 'therapy': return { desk: 'office_meeting', store: 'files', tools: [K.one(c('com_massage_table')) && G(B(c('com_massage_table'), 0, 0, Q))], wall: cork };
    case 'kids': return { desk: 'study_book_stack', store: 'books', tools: [K.one(K.m('bookshelf', 'util_toy_shelf'))], wall: notice };
    case 'faith': return { desk: 'study_book_stack', store: 'books', wall: K.m('art', 'home_portrait') };
    case 'civic': return { desk: 'office_binders', store: 'files', tools: [boxes], wall: notice };
    case 'safety': return { desk: 'office_binders', store: 'steel', tools: [boxes], wall: white(), plain: true };
    case 'sport': return { desk: 'office_meeting', store: 'steel', tools: [K.one(K.m('display_case', 'acad_trophy_case'))], wall: white() };
    case 'auto': return /dealer|sales/.test(`${K.st.work.purpose.trade} ${house}`) ? { desk: 'office_meeting', store: 'files', tools: [K.one(K.m('counter', 'com_coffee_bar'))], wall: screen } : { desk: 'office_paperwork', store: 'steel', tools: [one('util_tool_cabinet'), stock], wall: cork, plain: true };
    case 'shopfloor': return { desk: 'office_binders', store: 'stock', tools: /print/.test(house) ? [K.one(K.m('printer', 'acad_printer_mfp')), flat] : [one('util_tool_cabinet'), stock], wall: white(), plain: true };
    case 'farm': return { desk: 'office_meeting', store: 'stock', tools: [bench([c('acad_lab_glassware'), K.bit('office_binders')])], wall: cork, plain: true };
    case 'retail': return { desk: 'office_paperwork', store: 'stock', tools: [/cloth|apparel|tailor|alter|fashion/.test(`${K.st.work.purpose.trade} ${K.st.work.tenant?.name ?? ''}`.toLowerCase()) ? one('util_coat_rack') : K.st.work.purpose.trade === 'jewelry' ? K.one(K.m('display_case', 'acad_vitrine_museum')) : stock, stock], wall: cork, plain: true };
    case 'grocery': case 'food': return { desk: 'office_binders', store: 'stock', tools: [stock, boxes], wall: cork, plain: true };
    case 'post': return { desk: 'office_paperwork', store: 'stock', tools: [stock], wall: notice, plain: true };
    case 'beauty': return { desk: 'office_plant', store: 'books', tools: [bench([K.bit('office_meeting'), K.m('custom', 'home_table_lamp')])], wall: cork };
    case 'culture': return { desk: 'office_meeting', store: 'books', tools: [flat, one('util_camera')], wall: K.m('art', 'acad_exhibit_panel') };
    case 'lodging': return { desk: 'office_paperwork', store: 'files', wall: cork };
    case 'plain': return { desk: 'office_paperwork', store: K.is('campus', 'science', 'church', 'civic', 'culture') ? 'books' : 'files', wall: cork };
    default: { const never: never = K.st.line; return never; }
  }
}

function office(K: Kit): boolean {
  const R = K.R, a = R.r.area, gear = gearOf(K), books = gear.store === 'books', id = K.st.work.purpose.id;
  K.top = gear.desk;
  const file = K.m('cabinet', gear.store === 'steel' ? 'acad_storage_cabinet' : 'acad_filing_cabinet_lateral'), shelf = K.k('shelf');
  const stock = K.m('custom', 'util_storage_shelf'), printer = K.m('printer', 'acad_printer_mfp');
  const has = (p: Piece | null) => !!p && R.items.some((i) => i.src === p.src);
  let main: Put | null = null, front: XZ | undefined;
  const order = [...DIRS].map((f) => {
    const F = R.frame(f), b = R.back(f), door = dist(f, flip(R.into)) < 0.1 ? 3 : dist(f, R.into) < 0.1 ? -3 : 0;
    return { f, s: door + (b ? Math.min(b[1] - b[0], 4) : 0) * 0.6 + (F.D >= F.W ? 0.8 : 0) };
  }).sort((p, q) => q.s - p.s);
  const counts = a > 13 ? [2, 1, 0] : [1, 0];
  if (a >= 9) for (const [guests, edge] of [...counts.filter((n) => n > 0).map((n) => [n, 0]), ...counts.map((n) => [n, 1])]) {
    const g = K.desk({ guests });
    if (!g) break;
    for (const { f } of order) {
      const F = R.frame(f);
      if (F.D < deep(g) + 0.5 || F.W < wide(g) + 0.3) continue;
      const out = F.D > 5.5 ? clamp(F.D - deep(g) - 3.2, 0.9, 3) : 0.25;
      for (const x of edge ? [0, -0.6, 0.6, -(F.W - wide(g)) / 2 + 0.15, (F.W - wide(g)) / 2 - 0.15] : [0, -0.6, 0.6]) for (const z of [out, 0.25, 0.6, 1.1]) {
        if (main) break;
        main = R.at(g, F.at(x, z + g.z1), flip(f), { gap: 0.2, free: true });
        if (main) break;
      }
      if (main) { front = f; break; }
    }
    if (main) break;
  }
  const slim = K.m('desk', 'home_desk'), control = id === 'control_room' || /control room/i.test(`${R.r.src.name ?? ''} ${R.r.src.use ?? ''}`);
  main ??= R.wall(K.desk(), { far: R.entry, front: 0.5 }) ?? R.wall(K.desk({ d: slim, c: K.k('chair') }), { far: R.entry, front: 0.4, gap: 0.1 }) ?? R.floor(K.desk({ d: slim, c: K.k('chair'), guests: 1 }), { gap: 0.4, wall: 0.2 });
  if (!main) return false;
  const M = main;
  if (front && a > 16) {
    const [x, z] = world(M.c, M.f, 0, -2.2);
    R.hold({ x0: x - 0.9, x1: x + 0.9, z0: z - 0.9, z1: z + 0.9 });
  }
  if (R.rand() < 0.3) R.settle(M.items.filter((i) => i.kind === 'office_chair'), 1);
  let tools = 0;
  for (const g of gear.tools ?? []) if (g && tools < (a > 24 ? 2 : 1) && R.wall(g, { near: M.c, gap: 0.2, front: 0.45 })) tools++;
  const papers = M.items.find((i) => i.src === `furn_hd_clutter_${gear.desk}`);
  if (!tools && gear.spare && papers) {
    const [x, z] = world([papers.x, papers.z], M.f, 0.24 - gear.spare.w / 2, 0);
    R.swap(papers, gear.spare); papers.x = x; papers.z = z;
  }
  const unit = gear.store === 'stock' ? stock : books ? shelf : file;
  const files = gear.store === 'files' && !gear.plain && K.st.line !== 'admin';
  const store = [...(books && a > 22 ? [K.row(unit, 3)] : []), ...(files && a < 20 ? [] : [K.row(unit, 2)]), K.one(unit)];
  const kept = front && K.any(store, (g) => R.wall(g, { face: front, near: M.p, gap: 0.15, front: 0.4 }));
  if (!(files && kept)) K.any((a > 20 && gear.store !== 'stock') || (!front && books) ? [K.row(unit, 2), K.one(unit)] : [K.one(unit)], (g) => R.wall(g, { near: M.p, front: 0.5 }));
  if (books && a > 14) R.wall(K.one(file), { near: M.p, front: 0.5 });

  const meet = K.table(K.k('small'), K.k('chair'), { ends: true, top: 'office_meeting' }), big = K.table(K.k('table'), K.k('chair'), { per: 2, top: 'study_laptop' });
  if (control || a > 60 || (a > 28 && (id === 'shared_office' || id === 'open_office' || /grad|shared|offices|staff|suite|team|admin/i.test(`${R.r.src.name ?? ''} ${R.r.src.use ?? ''}`)))) {
    const g = K.desk({ guests: K.st.line === 'finance' || K.st.line === 'realty' ? 2 : 0 });
    for (let i = 0; i < clamp(Math.floor(a / 16) - 1, 1, 8); i++) {
      const p = (control ? R.floor(g, { face: M.f, near: M.c, gap: 0.9, wall: 0.8 }) : null) ?? R.wall(g, { near: R.puts.at(-1)!.p, gap: 0.5, front: 0.6 }) ?? R.floor(g, { gap: 1.0, wall: 0.6 });
      if (!p) break;
    }
  }
  const pool = ['office_paperwork', 'office_binders', 'office_meeting', 'office_plant', 'study_laptop', 'study_textbook', 'cafe_takeaway', 'home_laptop', 'home_desk_lamp'];
  if (control) {
    const screen = K.m('wall_tv', 'acad_wall_display');
    K.any([K.row(K.m('cabinet', 'acad_storage_cabinet'), 2), K.one(file)], (g) => R.wall(g, { gap: 0.3, front: 0.5 }));
    K.dress(4, [screen, screen, screen, K.m('board', 'acad_bulletin_board')]);
    K.vary(pool);
    return true;
  }
  const chest = K.m('cabinet', 'home_tv_stand'), low = K.m('bookshelf', 'home_dorm_shelf');
  const topped = (p: Piece | null, y: number, ...l: (Piece | null)[]) => { const g = p && G(B(p), l.map((q, i) => T(q, y, (i - (l.length - 1) / 2) * 0.75, 0))); return g && { ...g, top: 2 }; };
  const credenza = topped(chest, chest?.h ?? 0, K.m('custom', 'home_table_lamp'), K.bit('office_plant'));
  const bookcase = topped(low, 0.7, K.bit('office_binders'));
  const boxes = K.one(K.m('custom', 'hd_clutter_office_boxes'));
  const board = gear.wall ?? null, clock = K.m('clock', 'acad_wall_clock');
  const fill = (l: (Group | null)[], upTo: number) => { for (const g of l) { if (R.filled >= upTo) break; if (g && !g.bits.every((b) => b.y !== undefined || has(b.it))) R.wall(g, { gap: 0.15, front: 0.4, near: M.c }); } };

  if (gear.plain) {
    if (a > 22) K.any([...(a > 30 ? [big] : []), meet], (g) => R.floor(g, { far: M.p, gap: 0.7, wall: 0.4 }));
    if (a > 30) K.any([K.row(unit, 2), K.one(unit)], (g) => R.wall(g, { gap: 0.3, front: 0.5 }));
    fill([K.one(K.m('cabinet', 'acad_filing_cabinet')), boxes, a > 16 ? K.one(printer) : null, K.one(K.k('chair'))], 0.24);
    R.wall(K.one(K.bin), { near: M.c, gap: 0.1, front: 0.2 });
    K.dress(clamp(Math.round(a / 10), 2, 4), [board, K.m('board', 'acad_bulletin_board'), clock]);
    K.vary(pool);
    return true;
  }
  const F0 = R.frame(M.f);
  const guests = K.row(K.k('chair'), 2, 0.15);
  if (a <= 26 && F0.D > 5.5 && F0.W < 4.5) K.any([guests, K.one(K.k('arm'))], (g) => R.wall(g, { near: M.c, gap: 0.3, front: 0.7 }));
  if (a > 20) {
    if (!K.any(a > 40 ? [big, meet] : [meet, K.table(K.k('small'), K.k('chair'), { per: 1, top: 'office_meeting' })], (g) => R.floor(g, { far: M.p, gap: 0.7, wall: 0.45 }))) K.over(R.wall(K.pair(), { far: M.p, gap: 0.4 }));
  } else if (!front) R.wall(K.one(K.k('chair')), { near: M.p, front: 0.5 });
  if (a > 34) K.over(K.any([K.club(0), K.pair()], (g) => R.wall(g, { far: M.p, gap: 0.6 })));
  if (a > 55) K.spread([big, meet], clamp(Math.floor(a / 40) - 1, 1, 4));
  if (a > 30 && !has(printer)) R.wall(K.one(printer), { gap: 0.3 });
  if (a > 24 && files) { if (credenza) K.over(R.wall(credenza, { gap: 0.3, front: 0.5 }), K.art(), 1.6); }
  else if (a > 24) K.any([K.row(unit, 2), K.one(file)], (g) => R.wall(g, { gap: 0.3, front: 0.5 }));
  R.wall(K.one(K.plant), { gap: 0.1, front: 0.3 });
  fill([credenza, K.one(books ? K.m('bookshelf', 'home_bookshelf') : shelf), bookcase, a > 18 ? K.one(K.k('arm')) : K.one(K.k('chair')), a > 14 ? K.one(printer) : null, boxes, K.one(K.m('cabinet', 'acad_filing_cabinet'))], 0.26);
  if (a > 12 && R.rand() < 0.6) R.wall(K.one(K.lamp), { gap: 0.1, front: 0.2 });
  R.wall(K.one(K.bin), { near: M.c, gap: 0.1, front: 0.2 });
  const hung = [turn(M.f), flip(turn(M.f))].some((s) => R.hang(board, { face: s, near: M.c, y: 1.6, over: true }));
  if (front) R.hang(K.art(), { face: front, near: M.c, y: 1.75, over: true });
  K.dress(clamp(Math.round(a / 7), 2, 5), hung ? [] : [board]);
  if (R.rand() < 0.5) R.hang(clock, { y: Math.min(R.r.h - 0.35, 2.3), over: true });
  K.vary(pool);
  return true;
}

function classroom(K: Kit, pick = 0): number {
  const R = K.R, r = R.r, a = r.area, text = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
  const listed = Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => String(q?.item ?? '')).join(' ') : '';
  const tiny = K.is('nursery'), kids = tiny || K.is('school'), church = K.is('church') || /sunday|sabbath|bible/.test(text), line = K.st.line;
  const hall = K.is('campus', 'science') || /^(academic|research|school|union)$/.test(K.st.work.purpose.building) || /teaching space/.test(text);

  const c = K.k('pupil'), t = K.k('table');
  const pods = tiny || /gather|group|cluster|collaborat|active/.test(text) || (kids && /child|primary/.test(text)) || (a > 150 && !K.is('campus')) || (!kids && !hall && !church && /design|kids|counsel|food|farm/.test(line) && !/tablet|table/.test(text));
  const arms = /tablet/.test(`${text} ${listed}`);
  const pews = church && !pods && !arms && !/table/.test(text);
  const rows = !pods && !arms && !pews && (/table/.test(`${text} ${listed}`) || !K.is('campus', 'science', 'school'));
  const recorded = Number(r.src.capacity) || 0, cap = clamp(recorded || Math.round(a / 2.6), 6, 60);
  const dense = !pods && recorded > a / 2.4;
  const arm = arms ? K.m('chair', 'acad_chair_tablet_arm') : null;
  const block = (u: Group | null, k: number, pitch: number) => u && G(Array.from({ length: k }, (_, i) => shift(u, (i - (k - 1) / 2) * pitch, 0)));
  let g: Group | null, one: Group | null, gx: number, gz: number;
  const k = dense ? 3 : 2;
  if (tiny) { g = K.table(K.m('cafe_table', 'home_dining_table_round'), c, { ends: true, top: 'living_board_games' }); one = null; gx = 0.9; gz = 0.9; }
  else if (pods) { g = K.table(t, c, { per: 2, top: 'study_textbook' }); one = null; gx = 1.0; gz = 0.8; }
  else if (arms) { one = arm && G(B(arm, 0, 0, PI)); g = block(one, k, dense ? 0.66 : 0.72); gx = 0.7; gz = dense ? 0.28 : 0.35; }
  else if (pews) { const u = c && G(B(c, 0, 0, PI)); g = block(u, 3, 0.6); one = block(u, 2, 0.6); gx = 0.8; gz = dense ? 0.45 : 0.55; }
  else if (rows) { g = K.table(K.m('table', 'uiuc_ike_dining_table', 'home_weston_table'), c, { per: 2, one: true, top: church ? 'study_book_stack' : R.rand() < 0.5 ? 'study_laptop' : 'study_textbook' }); one = null; gx = dense ? 0.6 : 0.8; gz = dense ? 0.4 : 0.5; }
  else {
    const d = K.k('sdesk');
    one = K.table(d, c, { per: 1, one: true });
    g = d && block(one, k, d.w + (dense ? 0.02 : 0.06)); gx = 0.65; gz = dense ? 0.32 : 0.4;
  }
  if (!g) return 0;
  one ??= K.table(K.m('cafe_table', 'uiuc_intermezzo_table'), c, { per: 1, one: true });
  const seats = (q: Group) => q.bits.filter((b) => b.it.seat).length;
  const G0 = g, W = wide(g), D = deep(g), per = seats(g), near = { gap: dense ? 0.25 : 0.3, wall: 0.25 };
  if (dense) R.cap = Math.max(R.cap, Math.min(420000, cap * 7500));
  const zoneOf = (depth: number) => (dense ? clamp(depth * 0.22, 1.7, 2.2) : clamp(depth * 0.25, 1.7, 2.6)) - (depth < 6.5 ? 0.3 : 0);
  const grid = (F: ReturnType<Room['frame']>) => {
    const zone = zoneOf(F.D), edge = 0.35, room = F.W - edge * 2, len = F.D - zone - 0.35;
    const nx = Math.max(1, Math.floor((room + gx) / (W + gx))), nz = Math.max(1, Math.floor((len + gz) / (D + gz)));
    const px = nx > 1 ? Math.min((room - W) / (nx - 1), W + gx + (pods ? 0.8 : 0.3)) : 0, pz = nz > 1 ? Math.min((len - D) / (nz - 1), D + gz + (pods ? 0.8 : 0.15)) : 0;
    const slack = Math.max(0, (room - W - (nx - 1) * px) / 2), back = Math.max(0, len - D - (nz - 1) * pz);
    let best: { p: XZ; s: number }[] = [], most = -1;
    for (const dz of back > 0.3 ? [0, Math.min(back, 0.8)] : [0]) for (const k of [0, -1, 1, -0.5, 0.5]) {
      const cells: { p: XZ; s: number }[] = [];
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) cells.push({ p: F.at((i - (nx - 1) / 2) * px + k * slack, zone + dz + D / 2 + j * pz), s: j + Math.abs(i - (nx - 1) / 2) * 0.3 });
      const open = cells.filter((q) => R.fits(G0, q.p, F.f, near));
      if (open.length > most) { most = open.length; best = open; }
      if (most >= cells.length * 0.85 || slack < 0.15) break;
    }
    return best.sort((p, q) => p.s - q.s);
  };

  const fronts = DIRS.map((f) => {
    const F = R.frame(f), b = R.back(f, 0.8, 2.2), len = b ? b[1] - b[0] : 0;
    return { f, F, b, len, s: Math.min(len, 6) * 1.5 + (F.D >= F.W * 0.9 ? 2 : 0) + (F.W > F.D * 1.4 ? -4 : 0) + (F.D < 5.5 ? (F.D - 5.5) * 2 : 0) + (dist(f, R.into) < 0.1 ? -3 : 0) };
  }).filter((q) => q.len >= 1.9).map((q) => { const cells = grid(q.F); return { ...q, cells, s: q.s + (dense ? 16 : 10) * Math.min(1, (cells.length * per) / (dense ? cap : Math.min(cap, a / 3.2))) }; }).sort((p, q) => q.s - p.s);
  const A = fronts[pick];
  if (!A) return 0;
  const { F, f } = A, [lo, hi] = A.b!, mid = clamp(0, lo + Math.min(A.len, 3.7) / 2, hi - Math.min(A.len, 3.7) / 2);
  const chem = /chem|biolog|life sci|genom|morrill|burrill|roger adams|natural|animal|physiol|entomol/.test(`${R.f.b.name ?? ''} ${text}`.toLowerCase());
  const full = K.is('science') ? K.m('whiteboard', chem ? 'hd_var_acad_whiteboard_a' : 'hd_var_acad_whiteboard_b', 'acad_whiteboard') : K.is('campus') && !/tablet|table/.test(text) ? K.m('chalkboard', 'acad_chalkboard') : K.m('whiteboard', K.is('campus') ? 'hd_var_acad_whiteboard_b' : 'acad_whiteboard', 'acad_whiteboard');
  const screen = K.m('wall_tv', 'hd_var_acad_wall_display_a', 'acad_wall_display');
  const board = full && A.len > full.w + 0.5 ? full : full && A.len > 2.9 ? scaled(full, 0.7) : screen;
  const hung = R.hang(board, { face: f, near: F.at(mid, 0), y: 1.5, pad: 0.2 });
  if (!hung) return 0;
  const bx = F.local([hung.x, hung.z])[0];
  if (A.len > hung.w + 2.6) R.hang(kids ? K.m('board', 'acad_bulletin_board') : screen, { face: f, near: F.at(bx + hung.w, 0), y: 1.55 });
  R.hang(K.m('clock', 'acad_wall_clock'), { face: f, near: [hung.x, hung.z], y: Math.min(r.h - 0.3, 2.45) });

  const zone = zoneOf(F.D), side = F.local(R.entry)[0] > 0 ? -1 : 1, lectern = K.m('lectern', 'acad_lectern');
  const teach = K.is('campus', 'science') && a > 70 ? K.m('instructor', 'acad_podium_instructor') : church || !K.is('campus', 'science', 'school', 'dorm', 'clinic', 'civic', 'works', 'police', 'culture') ? lectern : K.m('instructor', 'acad_instructor_desk');
  let lead: Put | null = null;
  if (!tiny) for (const p of [teach, lectern]) for (const z of [Math.min(1.5, zone * 0.6), zone - 0.4]) for (const x of [0.28, -0.28, 0.15, -0.15, 0, 0.38, -0.38]) lead ??= R.centre(K.one(p), F.at(x * side * F.W, z), f, { gap: 0.3, wall: 0.3 });

  let n = 0;
  const want = dense ? Math.round(cap * 0.85) : Math.min(cap, Math.max(6, Math.round(a / 3.8)));
  for (const q of A.cells) { if (n >= cap) break; if (R.centre(g, q.p, f, near)) n += per; }
  const [u0, v0] = F.local([r.box.x0, r.box.z0]), [u1, v1] = F.local([r.box.x1, r.box.z1]);
  const x0 = Math.max(Math.min(u0, u1), -F.W / 2 - 2), x1 = Math.min(Math.max(u0, u1), F.W / 2 + 2), z1 = Math.min(Math.max(v0, v1), F.D + 2), dir = side;
  if (n < want) for (const q of [g, one]) {
    if (!q) continue;
    const w = wide(q), d = deep(q), by = { gap: dense ? 0.28 : 0.35, wall: 0.25 };
    for (let z = zone + d / 2; z < z1 - d / 2 - 0.25 && n < want; z += d + Math.max(by.gap + 0.02, dense ? gz : 0.4)) for (let x = w / 2 + 0.3; x < x1 - x0 - w / 2 - 0.25 && n < want; x += 0.25) {
      const p = F.at(dir > 0 ? x1 - x : x0 + x, z);
      if (R.fits(q, p, f, by) && R.centre(q, p, f, by)) { n += seats(q); x += w + 0.1; }
    }
  }
  if (n < 6) for (let i = 0; i < 8 && n < 8; i++) { if (!R.floor(one, { face: f, gap: 0.45, wall: 0.3, near: F.at(0, zone + 1.5) })) break; n++; }
  if (n < 4) return 0;
  R.sit(R.items, kids ? 0 : 0.35, 14);
  if (!kids && !church && a > 40 && board !== screen) R.dangle(K.m('projector', 'acad_projector_ceiling'), F.at(bx, Math.min(4.5, F.D / 2)), flip(f));

  const rear = F.at(0, F.D), notice = K.m('board', 'acad_bulletin_board');
  if (kids) {
    const toy = K.m('bookshelf', 'util_toy_shelf'), cubby = K.m('cabinet', 'util_cubbies');
    K.any([K.row(toy, 3), K.row(toy, 2), K.one(toy)], (q) => R.wall(q, { near: rear, front: 0.5 }));
    K.any([K.row(cubby, 2), K.one(cubby)], (q) => R.wall(q, { near: R.entry, front: 0.5 }));
    R.wall(K.one(K.m('easel', 'util_easel')), { near: F.at(side * F.W / 2, 1), front: 0.4 });
    if (tiny) R.wall(G(B(K.m('armchair', 'hd_var_home_armchair_a')), B(K.rug, 0, 1.4)), { far: R.entry, front: 1.6, gap: 0.4 });
    K.dress(4, [notice, scaled(notice, 0.8), K.m('board', 'home_dorm_board')]);
  } else {
    const cab = K.m('cabinet', 'acad_storage_cabinet');
    const gear = church || hall || /^(plain|faculty|admin|finance|realty|civic|law|records|safety|retail|grocery|food|post)$/.test(line) ? [] : gearOf(K).tools ?? [];
    let tools = 0;
    for (const q of gear) if (q && tools < 2 && R.wall(q, { near: rear, gap: 0.3, front: 0.5 })) tools++;
    if (!tools) K.any(church ? [K.row(K.k('shelf'), 2), K.one(K.k('shelf'))] : [K.one(cab)], (q) => R.wall(q, { near: rear, front: 0.5 }));
    if (church) R.wall(K.one(K.m('piano', 'acad_piano_upright')), { front: 0.6 });
    else if (A.len > 5 && !pods) for (const s of [turn(f), flip(turn(f))]) if (R.hang(scaled(full, 0.75), { face: s, y: 1.5 })) break;
    K.dress(clamp(Math.round(a / 20), 2, 4), [notice]);
  }
  R.wall(K.one(K.bin), { near: R.entry, front: 0.3, gap: 0.1 });
  return n;
}

function personal(K: Kit, L: Put) {
  const R = K.R, folk = K.st.folk, low = L.items.find((i) => i.kind === 'coffee_table'), by: XZ = low ? [low.x, low.z] : L.c;
  const beside = (p: Piece | null) => {
    if (!p || !low) return null;
    for (const s of [1, -1]) { const got = R.at(K.one(p), world(by, L.f, s * (low.w / 2 + 0.35 + p.d / 2), 0.1), s > 0 ? flip(turn(L.f)) : turn(L.f), { gap: 0, free: true }); if (got) return got; }
    return null;
  };
  const desk = () => { K.top = folk === 2 ? 'dorm_headphones' : 'study_textbook'; return R.wall(K.desk({ c: K.m('office_chair', folk === 2 ? 'hd_var_home_desk_chair_b' : 'hd_var_home_desk_chair_a') }), { far: L.c, front: 0.5, gap: 0.3 }); };
  const bag = K.m('custom', 'home_bean_bag'), bean = bag && { ...bag, kind: 'armchair' };
  if (folk === 1) { if (!beside(bean)) R.wall(K.one(bean), { near: by, gap: 0.15, front: 0.4, score: (p) => (dist(p, by) > 3.5 ? 20 : 0) }); desk(); R.hang(K.m('custom', 'home_string_lights'), { near: L.c, y: 2.3, over: true }); }
  else if (folk === 2) { desk() ?? beside(bean); }
  else if (folk === 3) { const rock = K.m('armchair', 'home_rocking_chair'); beside(rock) ?? R.wall(K.one(rock), { near: by, gap: 0.15, front: 0.4 }); K.any([K.row(K.k('shelf'), 2), K.one(K.k('shelf'))], (g) => R.wall(g, { near: L.c, gap: 0.25, front: 0.5 })); }
  else { const chest = K.m('cabinet', 'home_tv_stand'); if (chest) { const g = G(B(chest), T(K.m('custom', 'home_table_lamp'), chest.h, -0.45), T(K.bit('office_plant'), chest.h, 0.4)); if (g) K.over(R.wall({ ...g, top: 2 }, { gap: 0.3, front: 0.5 }), K.art(), 1.6); } }
}

function living(K: Kit): boolean {
  const R = K.R, a = R.r.area, grand = !K.is('home');
  const focus = grand ? K.m('fireplace', 'home_fireplace') : K.m('tv', 'home_tv_on_stand');
  const sofa = K.k('sofa'), love = grand ? sofa : K.m('sofa', 'home_loveseat');
  let main: Put | null = null;
  if (focus && sofa) {
    const tries: { f: XZ; x: number; s: number }[] = [];
    for (const f of DIRS) {
      const F = R.frame(f), b = R.back(f, 0, 2);
      if (!b || b[1] - b[0] < 1.8 || F.D < 3.2) continue;
      for (const o of [0, -0.8, 0.8, -1.6, 1.6]) {
        const x = (b[0] + b[1]) / 2 + o;
        if (x - 0.85 < b[0] || x + 0.85 > b[1]) continue;
        tries.push({ f, x, s: Math.abs(o) + (!grand && DIRS.indexOf(f) === K.st.folk ? -1.2 : 0) + Math.abs(F.D - 4.2) * 0.5 + (dist(f, R.into) < 0.1 ? 3 : 0) + (F.D > F.W + 2 ? 1 : 0) });
      }
    }
    tries.sort((p, q) => p.s - q.s);
    for (const [arms, s, gap] of [...(!grand && K.st.folk % 2 ? [] : [[2, sofa, 1.1]]), [1, sofa, 1.1], [0, sofa, 1.0], [1, sofa, 0.7], [0, sofa, 0.7], [0, love, 0.7]] as [number, Piece | null, number][]) {
      const g = K.club(arms, s);
      if (!g) continue;
      for (const { f, x } of tries.slice(0, 12)) {
        const F = R.frame(f), z = Math.min(F.D - 0.05, focus.d + gap + (grand ? 0.2 : 0) + deep(g));
        if (z - deep(g) < focus.d + 0.65) continue;
        const set = both(G(B(focus, 0, focus.d / 2 + 0.04)), G(shift(g, 0, z - g.z1, PI)));
        main = R.at(set, F.at(x, 0), f, { gap: 0.2 });
        if (main) break;
      }
      if (main) break;
    }
  }
  if (main && grand) R.hang(K.art(), { near: main.p, face: main.f, y: 1.85, over: true });
  if (!main) {
    main = K.any([K.club(2), K.club(1), K.club(0), K.club(0, love), K.one(love)], (g) => R.wall(g, { far: R.entry, gap: 0.3, front: 0.5 })) ?? R.floor(K.club(0, love), { gap: 0.5, wall: 0.3 });
    if (!main) return false;
    K.over(main);
    R.wall(K.one(focus), { face: flip(main.f), near: main.p, front: 0.8 }) ?? R.wall(K.one(focus), { front: 0.6 });
  }
  const arm = K.k('arm');
  if (arm && !R.items.some((i) => i.kind === 'armchair')) {
    const low = main.items.find((i) => i.kind === 'coffee_table');
    if (low) for (const s of [1, -1]) {
      const p = world([low.x, low.z], main.f, s * (low.w / 2 + 0.35 + arm.d / 2), 0.1), to: XZ = s > 0 ? flip(turn(main.f)) : turn(main.f);
      if (R.at(K.one(arm), p, to, { gap: 0, free: true })) break;
    }
  }
  const dine = K.table(K.k('table'), K.k('chair'), { per: 1, top: K.meal }), round = K.table(K.k('small'), K.k('chair'), { ends: true, per: 1, top: K.meal });
  const long = K.table(K.m('table', 'com_table_communal'), K.k('chair'), { per: 3, top: 'living_board_games' });
  if (grand) {
    const more = K.spread([K.club(2, sofa, { facing: true }), K.club(2), long, K.facing()], clamp(Math.floor((a - 20) / 20), 0, 6), 4.5, { gap: 0.9, wall: 0.6 });
    for (const p of more) R.sit(p.items, 0.3, 2);
    if (a > 45) R.wall(K.one(K.m('piano', 'acad_piano_upright')), { far: main.p, front: 0.8 });
    if (a > 40) K.any([K.club(0), K.pair()], (g) => R.wall(g, { far: main!.p, gap: 0.5, front: 0.6 }));
    K.any([K.row(K.k('shelf'), 3), K.row(K.k('shelf'), 2), K.one(K.k('shelf'))], (g) => R.wall(g, { gap: 0.4 }));
    if (a > 60) R.wall(K.row(K.k('shelf'), 2), { gap: 0.4 });
    const face = K.m('art', 'home_portrait'), first = R.hang(face, { y: 1.65, over: true });
    if (first) for (let i = 0; i < 4; i++) R.hang(face, { near: [first.x, first.z], face: yawForward(first.yaw), y: 1.65, over: true, pad: 0.1 });
  } else {
    if (a > 24) {
      const duo = K.table(K.k('small'), K.k('chair'), { per: 1, top: K.meal });
      K.any(a > 34 ? [dine, round, K.facing(), duo] : K.st.folk % 2 ? [duo, K.facing()] : [round, duo], (g) => R.floor(g, { far: main!.p, gap: 0.6, wall: 0.4 })) ?? R.floor(K.table(K.m('cafe_table', 'hd_var_com_table_bistro_round_a'), K.k('chair'), { per: 1, top: K.meal }), { far: main.p, gap: 0.4, wall: 0.2 }) ?? K.any([K.pair(), K.one(arm)], (g) => R.wall(g, { far: main!.p, gap: 0.3, front: 0.5 }));
    }
    personal(K, main);
    if (a > 50) K.spread([K.facing()], 1);
    if (K.st.folk !== 3) R.wall(K.one(K.k('shelf')), { gap: 0.3, front: 0.5 });
  }
  for (let i = 0; i < (a > 40 ? 2 : 1); i++) R.wall(K.one(K.plant), { gap: 0.15, front: 0.3 });
  K.dress(clamp(Math.round(a / 14), 1, 6));
  return true;
}

function flat(K: Kit, order: number): number {
  const R = K.R, r = R.r, a = r.area, part = R.part!, beds = part.made[0];
  const fridge = K.m('fridge', 'home_fridge'), stove = K.m('stove', 'home_stove'), run = K.m('kitchen_counter', K.st.kit.run ?? 'home_kitchen_run', 'home_kitchen_run');
  const sink = K.m('kitchen_counter', 'home_sink_kitchen'), hood = K.m('custom', 'home_range_hood'), plain = !K.st.kit.run || K.st.kit.run === 'home_kitchen_run';
  const upper = plain ? K.m('custom', 'home_cabinet_wall') : null;
  const TOP = 0.914;
  const line = (l: (Piece | null)[], flip: boolean): Group | null => {
    if (l.some((p) => !p)) return null;
    const row = (flip ? [...l].reverse() : l) as Piece[], len = row.reduce((s, p) => s + p.w + 0.02, 0), bits: (Bit | null)[] = [];
    let x = -len / 2;
    for (const p of row) {
      const c = x + p.w / 2;
      bits.push(B(p, c, p.d / 2));
      if (p === stove && hood) bits.push(T(hood, 1.62, c, hood.d / 2));
      if (p === run) bits.push(T(K.bit('kitchen_dishes'), TOP, c - 0.7, 0.03));
      if (upper && (p === run || p === sink)) {
        const n = Math.max(1, Math.floor((p.w + 0.1) / upper.w));
        for (let i = 0; i < n; i++) bits.push(T(upper, 1.45, c + (i - (n - 1) / 2) * upper.w, upper.d / 2));
      }
      x += p.w + 0.02;
    }
    bits.push(O(K.m('trash', 'home_trash_can'), (flip ? -1 : 1) * (len / 2 + 0.25), 0.25));
    const g = G(bits);
    return g && { ...g, top: 2 };
  };
  const outside = (p: XZ, f: XZ) => { const q = world(p, f, 0, -0.6), k = R.f.plan.roomAt(q[0], q[1]); return k < 0; };
  let cook: Put | null = null, seat: Put | null = null, eat: Put | null = null;
  const kitchen = (short: boolean) => {
    const sets = [...(short ? [] : [[fridge, run, stove]]), [fridge, sink, stove], [fridge, sink], [sink, stove]];
    for (const s of sets) {
      const g = line(s, R.rand() < 0.5);
      cook = R.wall(g, { each: true, gap: 0.15, front: short ? 0.8 : 0.95, score: (p, f) => dist(p, R.entry) * 0.5 + (outside(p, f) ? 3 : 0) + (seat ? -Math.min(dist(p, seat.c), 6) : 0) });
      if (cook && g) {
        R.screen(cook, g);
        if (!s.includes(stove)) R.wall(K.one(stove), { near: cook.c, gap: 0.02, front: 0.7 });
        if (!s.includes(fridge)) R.wall(K.one(fridge), { near: cook.c, gap: 0.02, front: 0.7 });
        return;
      }
    }
  };
  const tv = K.m('tv', 'home_tv_on_stand'), sofa = K.k('sofa'), love = K.m('sofa', 'home_loveseat');
  const main = part.rects[0], within = (p: XZ) => p[0] > main.x0 - 0.3 && p[0] < main.x1 + 0.3 && p[1] > main.z0 - 0.3 && p[1] < main.z1 + 0.3;
  const away = (p: XZ) => -Math.min(dist(p, cook?.c ?? R.entry), 7) * 0.7 + (within(p) ? 0 : 3) + (r.windows.length ? Math.min(...r.windows.map((w) => dist(w.at, p))) * 0.3 : 0);
  const living = (small: boolean) => {
    if (!tv || !sofa) return;
    const tries: [number, Piece | null, number][] = small ? [[0, sofa, 0.8], [0, love, 0.7]] : [[1, sofa, 1.1], [1, sofa, 0.8], [0, sofa, 1.0], [0, sofa, 0.7], [0, love, 0.7]];
    const low = K.k('low'), snugSet = love && low ? G(B(love), B(low, 0, love.d / 2 + 0.3 + low.d / 2), B(K.k('rug'), 0, 0.8)) : null;
    for (const [g, gap] of [...tries.map(([arms, s, gap]) => [K.club(arms, s), gap] as const), [snugSet, 0.65] as const]) {
      if (!g) continue;
      const set = both(G(B(tv, 0, tv.d / 2)), G(shift(g, 0, tv.d + gap + g.z1, PI)));
      seat = R.wall(set, { back: tv.w, gap: 0.2, front: 0, score: (p, f) => away(world(p, f, 0, 2)) });
      if (seat) return;
    }
    const across = (p: XZ, f: XZ) => { for (let d = 2.6; d < 6; d += 0.4) { const q = world(p, f, 0, d); if (R.f.plan.roomAt(q[0], q[1]) !== r.i) return d > 3 ? 0 : 4; } return 1; };
    const facing = (p: XZ, f: XZ) => away(p) + across(p, f);
    seat = K.any([K.club(0, sofa), K.club(0, love), snugSet], (g) => R.wall(g, { gap: 0.15, front: 0.2, score: facing })) ?? K.any([K.club(0, love), snugSet], (g) => R.floor(g, { gap: 0.3, wall: 0.15, score: away })) ?? R.wall(K.one(love), { gap: 0.2, front: 0.4, score: away });
    if (!seat) return;
    K.over(seat);
    const s = seat, off = (p: XZ) => Math.abs((p[0] - s.c[0]) * s.f[1] - (p[1] - s.c[1]) * s.f[0]) * 2 + dist(p, s.c) * 0.3;
    if (!R.wall(K.one(tv), { face: flip(s.f), gap: 0.15, front: 0.4, score: off }) && !R.hang(K.m('wall_tv', 'home_tv_wall'), { face: flip(s.f), y: 1.35, over: true, score: off }))
      R.wall(K.one(tv), { gap: 0.15, front: 0.4, score: (p, f) => (dist(f, s.f) < 0.1 ? 20 : 0) + dist(p, s.c) });
  };
  const t = K.k('table'), o = K.k('small'), c = K.k('chair'), top = K.meal;
  const four = K.table(t, c, { per: 1, ends: true, top }), round = K.table(o, c, { per: 1, ends: true, top }), two = K.table(o, c, { per: 1, top }), snug = K.table(K.m('cafe_table', 'uiuc_intermezzo_table') ?? o, c, { per: 1, top });
  const dining = (small: boolean) => {
    const by = cook?.c ?? R.entry, score = (p: XZ) => Math.abs(dist(p, by) - 2.8);
    const sets = small ? [two, snug] : beds > 1 ? [four, round, two] : [round, four, two];
    eat = K.any(sets, (g) => R.floor(g, { gap: small ? 0.35 : 0.55, wall: small ? 0.15 : 0.35, score }))
      ?? K.any([K.table(o, c, { per: 1, one: true, ends: true, top }), K.table(t, c, { per: 1, one: true, ends: true, top })], (g) => R.wall(g, { gap: 0.3, front: 0.3, score }));
  };
  if (order === 0) { kitchen(false); living(false); dining(false); }
  else if (order === 1) { living(false); kitchen(true); dining(true); }
  else { kitchen(true); dining(true); living(true); }
  const got = [cook, seat, eat].filter(Boolean).length;
  if (got < 3 && order < 2) return 0;
  const L = seat as Put | null, C = cook as Put | null, D = eat as Put | null;
  if (!L || !C) return 0;

  if (D) R.sit(D.items, 0.15, 1);
  const isle = K.m('kitchen_counter', 'home_kitchen_peninsula'), stool = K.m('stool', 'home_bar_stool');
  if (isle && stool && a > 60 && order === 0) {
    const g = G(B(isle), B(stool, -0.6, isle.d / 2 + 0.22, PI), B(stool, 0.6, isle.d / 2 + 0.22, PI));
    for (const x of [0, 0.6, -0.6, 1.2, -1.2]) if (R.at(g, world(C.p, C.f, x, 0.8 + 1.1 + isle.d / 2), C.f, { gap: 0.6, wall: 0.8, free: true })) break;
  }
  const want = Array.isArray(part.unit.furnishings) ? part.unit.furnishings.map((q) => String(q?.item ?? '')).join(' ') : '';
  if (/washer|dryer|laundry/.test(want)) R.wall(K.one(K.m('washer', 'home_washer_dryer_stack')), { near: C.c, front: 0.6 });
  if (a > 70) K.spread([K.facing()], 1, 4.5, { gap: 0.9, wall: 0.6 });
  personal(K, L);
  if (K.st.folk !== 3) R.wall(K.one(K.k('shelf')), { near: L.c, gap: 0.25, front: 0.5 });
  const chest = K.m('dresser', 'hd_var_home_dresser_b', 'home_dresser');
  if (chest && a > 60 && K.st.folk !== 0) R.wall(G(B(chest), T(K.m('custom', 'home_table_lamp'), chest.h)), { gap: 0.4, front: 0.5, near: R.entry });
  for (let i = 0; i < (a > 55 ? 2 : 1); i++) R.wall(K.one(K.plant), { gap: 0.15, front: 0.3 });
  K.dress(clamp(Math.round(a / 16), 1, 4));
  return got;
}

type Hall = 'lounge' | 'wait' | 'bench' | 'bank';
function hallOf(K: Kit): { hall: Hall; counter: Piece | null; serve: boolean; things: (Group | null)[]; walls: (Piece | null)[]; middle?: Group | null } {
  const c = (id: string) => K.m('custom', id), one = (id: string) => K.one(c(id));
  const rec = K.m('reception', 'acad_reception_desk'), till = K.m('counter', 'com_counter_service'), shop = K.m('counter', 'com_counter_retail');
  const notice = K.m('board', 'acad_bulletin_board'), screen = K.m('wall_tv', /tech|finance|media/.test(K.st.line) ? 'acad_wall_display' : 'home_tv_wall', 'acad_wall_display'), panel = K.m('art', 'acad_exhibit_panel');
  const coffee = K.one(K.m('counter', 'com_coffee_bar')), vitrine = K.one(K.m('display_case', 'acad_vitrine_museum')), trophy = K.one(K.m('display_case', 'acad_trophy_case'));
  const shelf = K.one(K.m('wall_shelf', 'com_shelf_wall')), kiosk = one('com_kiosk_order'), totem = one('util_wayfinding_sign');
  const table = (top: string, more?: string) => { const t = K.m('table', 'home_dining_table'); return t && G(B(t), T(K.bit(top), t.h, more ? -0.28 : 0), more ? T(K.bit(more), t.h, 0.3) : null); };
  const a = K.R.r.area, trade = String(K.st.work.purpose.trade ?? ''), house = `${K.R.f.b.name ?? ''}`.toLowerCase();
  const long = (top: string) => K.table(K.m('table', 'com_table_communal'), K.k('chair'), { per: 3, top });
  const H = (hall: Hall, things: (Group | null)[], walls: (Piece | null)[] = [], o: { counter?: Piece | null; serve?: boolean; middle?: Group | null } = {}) => ({ hall, counter: o.counter ?? rec, serve: o.serve ?? true, things, walls, middle: o.middle });
  if (K.is('bank') && K.R.f.plan.floor.level <= 0) return H('bank', [K.row(K.m('atm', 'com_atm'), 2, 0.3)], [screen], { counter: K.m('counter', 'com_teller_counter') });
  if (K.is('post') || K.is('police')) return H('wait', K.is('post') ? [table('shop_stock_boxes')] : [totem], [notice], { counter: K.m('counter', 'com_teller_counter') });
  if (K.is('greek')) return H('lounge', [K.one(K.m('fireplace', 'home_fireplace')), K.one(K.k('shelf'))], [K.m('art', 'home_portrait')], { serve: false });
  switch (K.st.line) {
    case 'medical': if (/dental|optom|eyewear/.test(trade)) return H('lounge', [trade === 'dental' ? table('office_meeting') : vitrine, coffee], [screen]);
      return H('wait', [...(a > 30 ? [kiosk] : []), ...(a > 50 ? [table('office_meeting')] : []), ...(a > 80 ? [K.one(K.m('vending', 'com_vending_machine'))] : [])], [notice, screen]);
    case 'vet': return H('wait', [shelf, one('hd_clinic_cart')], [notice]);
    case 'therapy': return H('wait', [table('office_meeting')], [notice]);
    case 'kids': return H('lounge', [K.row(K.m('bookshelf', 'util_toy_shelf'), 2), K.one(K.m('cabinet', 'util_cubbies'))], [notice], { middle: K.table(K.k('small'), K.k('chair'), { per: 1, ends: true, top: 'living_board_games' }) });
    case 'counsel': return H('lounge', [table('office_meeting'), K.one(K.k('shelf'))], [notice]);
    case 'law': return H('lounge', [K.row(K.k('shelf'), 2), coffee], [K.m('art', 'home_portrait')]);
    case 'finance': return H('lounge', [coffee], [screen]);
    case 'realty': return H('lounge', [coffee, table('office_meeting')], [screen, notice]);
    case 'admin': return H('lounge', [totem], [notice], { serve: a > 40 });
    case 'records': case 'civic': return H('wait', [kiosk, totem], [notice]);
    case 'safety': return H('wait', [trophy, totem], [notice]);
    case 'sport': return H('bench', [trophy, vitrine, K.one(K.m('vending', 'com_vending_machine'))], [screen, notice]);
    case 'auto': if (/dealer|sales/.test(`${trade} ${house}`)) return H('lounge', [coffee, table('office_meeting')], [screen], { middle: K.desk({ guests: 2 }) });
      return H('wait', [coffee, one('util_tool_cabinet'), shelf], [screen], { counter: till });
    case 'shopfloor': return H('bench', [one('util_tool_cabinet'), K.one(K.m('cabinet', 'acad_storage_cabinet'))], [notice], { counter: till });
    case 'farm': return H('bench', [table('office_binders'), K.one(K.m('cabinet', 'acad_storage_cabinet'))], [notice], { serve: false });
    case 'retail': return H('bench', trade === 'jewelry' ? [vitrine, table('office_meeting')] : /cloth|tailor/.test(trade) ? [one('com_mannequin'), one('util_coat_rack')] : trade === 'books' || trade === 'hobby' ? [K.row(K.k('shelf'), 2), one('util_book_cart')] : [shelf, vitrine], [], { counter: shop });
    case 'grocery': return H('bench', [K.row(c('com_shopping_cart'), 3, 0.05), shelf, K.one(K.m('atm', 'com_atm'))], [notice], { counter: till });
    case 'food': return H('bench', [coffee, table('cafe_pastry_board')], [], { counter: till, middle: K.table(K.m('cafe_table', 'hd_var_com_table_bistro_round_a'), K.m('chair', 'hd_var_com_chair_metal_cafe_b'), { per: 1, top: 'cafe_latte' }) });
    case 'beauty': return H('lounge', [shelf, table('shop_bags')], []);
    case 'music': return H('lounge', [K.one(K.m('piano', 'acad_piano_upright')), one('util_speaker')], [notice], { serve: a > 50 });
    case 'media': return H('lounge', [one('util_camera'), one('util_speaker')], [screen]);
    case 'design': return H('lounge', [K.one(K.m('custom', 'util_easel')), vitrine, one('util_flat_file')], [panel]);
    case 'culture': return H('bench', [vitrine, K.one(K.m('statue', 'util_statue')), table('office_meeting')], [panel], { counter: /theat/.test(`${house} ${trade}`) ? K.m('counter', 'com_teller_counter') : rec });
    case 'lab': return H('lounge', [vitrine, totem, ...(a > 80 ? [coffee] : [])], [panel, notice], { serve: a > 90, middle: a > 100 ? long('study_laptop') : null });
    case 'tech': return H('lounge', [coffee, totem], [screen], { middle: a > 100 ? long('study_laptop') : K.table(K.k('small'), K.k('chair'), { per: 1, ends: true, top: 'study_laptop' }) });
    case 'faith': return H('bench', [table('cafe_pastry_board', 'cafe_counter_cups'), K.one(K.k('shelf')), K.one(K.m('piano', 'acad_piano_upright'))], [notice], { serve: false, middle: a > 35 ? K.facing() : null });
    case 'faculty': return H('lounge', [trophy, one('util_book_cart')], [notice], { serve: false, middle: a > 100 ? long('study_textbook') : null });
    case 'lodging': return H('lounge', a > 40 ? [coffee] : [], [], { serve: K.is('hotel') || a > 80, middle: a > 40 ? K.table(K.k('small'), K.k('chair'), { per: 1, ends: true, top: 'cafe_latte' }) : null });
    case 'post': return H('wait', [], [notice]);
    case 'plain': return H('lounge', a > 50 ? [K.is('dorm') ? K.one(K.m('vending', 'com_vending_machine')) : totem] : [], K.is('dorm', 'campus', 'school') ? [notice] : [], { serve: a > 30 && !K.is('dorm', 'campus', 'school'), middle: K.is('dorm') && a > 40 ? K.table(K.k('small'), K.k('chair'), { per: 1, ends: true, top: 'study_laptop' }) : null });
    default: { const never: never = K.st.line; return never; }
  }
}

function lobby(K: Kit): boolean {
  const R = K.R, r = R.r, a = r.area, text = `${r.src.kind} ${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
  const H = hallOf(K), wait = /waiting/.test(text) || K.st.work.purpose.id === 'waiting_room', home = K.is('greek');
  const hall: Hall = wait && H.hall === 'lounge' && !/counsel|law|finance|beauty|kids|realty|medical|auto/.test(K.st.line) && !home ? 'wait' : H.hall;
  const service = !home && (wait || K.st.work.purpose.id === 'reception' || /recept|front desk|welcome|check|counter|info|service|regist/.test(text) || (H.serve && a > 24));
  let desk: Put | null = null;
  const c = H.counter;
  if (service && a > 14 && c) {
    const n = K.is('bank', 'post') ? clamp(Math.floor(a / 60), 1, 3) : 1;
    const seat = c.kind === 'reception' ? K.k('task') : null;
    const make = (n: number, back: number) => { const g = G(shift(K.row(c, n, 0.02), 0, back + c.d / 2), seat && B(seat, 0.2, back - seat.d / 2 + 0.05)); return g && { ...g, z0: 0 }; };
    const face = (p: XZ, f: XZ) => (dist(f, flip(R.into)) < 0.1 ? -4 : dist(f, R.into) < 0.1 ? 6 : 0) + Math.abs(dist(p, R.entry) - 7) * 0.3;
    const sets = [...(n > 1 ? [make(n, 1.0)] : []), make(1, 1.0)];
    desk = K.any(sets, (g) => R.wall(g, { score: face, front: 1.3, gap: 0.5 }));
    if (desk && c.h < 1.6) K.sign(desk);
    desk ??= R.floor(make(1, 0.9), { face: flip(R.into), far: R.entry, gap: 0.8 }) ?? (a > 30 ? R.floor(make(1, 0.9), { far: R.entry, gap: 0.6, wall: 0.3 }) : null);
    if (desk) {
      if (R.rand() < 0.4) R.settle(desk.items, 1);
      R.hold(inset(desk.box, -0.8));
      if (!R.sign && c.h < 1.6) R.hang(K.art(), { near: desk.p, face: desk.f, y: 1.9, over: true });
    }
  }
  if (!R.sign && !home) K.sign(null);

  const beam = K.m('bench', 'com_waiting_chairs'), bench = beam && { ...beam, seat: true }, wood = K.m('bench', hall === 'bench' && /food|retail|culture|music|beauty/.test(K.st.line) ? 'hd_var_com_bench_dining_a' : 'acad_bench_corridor');
  let seats = 0;
  const add = (p: Put | null) => { if (p) seats++; return p; };
  const within = (r.inner.x1 - r.inner.x0) * (r.inner.z1 - r.inner.z0) > a * 0.6 ? inset(r.inner, -0.3) : undefined;
  const put = (g: Group | null, w: Where = {}) => R.wall(g, { gap: 0.4, front: 0.7, within, ...w });
  const [lead, ...rest] = H.things;
  const narrow = Math.min(r.inner.x1 - r.inner.x0, r.inner.z1 - r.inner.z0) < 3.6;
  if (lead && a > 18 && !narrow) put(lead, { near: desk?.c ?? R.entry });
  if (hall === 'wait') {
    const line = (n: number) => K.row(bench, n, 0.4), most = clamp(Math.round(a / 12), 2, 10);
    for (let i = 0; i < most; i++) if (!add(K.any([line(2), line(1)], (g) => R.wall(g, { near: R.puts.at(-1)?.p, gap: 0.35, front: 0.7, within })))) break;
    if (bench && a <= 45) {
      for (let i = seats; i < 4; i++) if (!add(R.wall(K.row(K.k('chair'), 2, 0.1), { gap: 0.25, front: 0.6, within }))) break;
      if (seats < 3) K.spread([K.table(K.k('small'), K.k('chair'), { per: 1, ends: true, top: 'living_coffee_table' })], 1, 3, { gap: 0.8, wall: 0.5 }).forEach(add);
    }
    else if (bench && a > 45) K.spread([G(B(bench, 0, bench.d / 2 + 0.03), B(bench, 0, -bench.d / 2 - 0.03, PI))], clamp(Math.floor(a / 30), 1, 8), 4.5, { gap: 1.0, wall: 0.9 }).forEach(add);
  } else if (hall === 'bench') {
    for (let i = 0; i < clamp(Math.round(a / 22), 1, 5); i++) if (!add(R.wall(K.one(wood), { far: i ? R.puts.at(-1)?.c : undefined, gap: 0.6, front: 0.8, within }))) break;
  } else if (hall === 'lounge') {
    const most = clamp(Math.round(a / 30), 1, 10);
    if (a > 22) K.over(add(K.any([K.club(1), K.club(0), K.pair()], (g) => R.wall(g, { far: desk?.p ?? R.entry, gap: 0.8, front: 0.8, within }))));
    if (H.middle && a > 45) K.spread([H.middle], clamp(Math.floor(a / 70), 1, 2), 5, { within });
    if (a > 45) K.spread([K.club(2, K.k('sofa'), { facing: true }), K.facing(), K.club(2), K.club(1)], most - seats, 5, { gap: 1.0, wall: 0.7, within }).forEach(add);
    if (a > 40 && seats < 2) K.spread([K.club(0), K.facing()], 2 - seats, 5, { gap: 0.9, wall: 0.6, within }).forEach(add);
    for (let i = seats; a > 28 && i < 2; i++) if (!add(K.any([K.one(K.k('sofa')), K.pair(), K.one(wood)], (g) => R.wall(g, { far: R.puts.at(-1)?.c, gap: 0.8, front: 1.0, within })))) break;
  } else {
    const g = K.desk({ guests: 2 });
    K.spread([g], clamp(Math.floor(a / 50), 1, 3), 5, { gap: 1.4, wall: 1.0 }).forEach(add);
    K.over(add(R.wall(K.pair(), { near: R.entry, gap: 0.5 })));
  }
  if (H.middle && (hall !== 'lounge' || a <= 45) && a > 30) K.spread(a > 100 && K.is('church') ? [K.club(1), H.middle] : [H.middle], clamp(Math.floor(a / 40), 1, 3), 4.5);
  if (!seats) add(K.any([...(hall === 'lounge' ? [K.pair(), K.one(K.k('sofa'))] : []), K.one(hall === 'wait' ? bench : wood), K.row(K.k('chair'), 2, 0.1), K.one(K.k('arm'))], (g) => R.wall(g, { front: 0.6 })));
  if (!seats && !desk) return false;

  for (const g of narrow ? H.things : rest) put(g);
  const cat = K.st.work.tenant?.category;
  if (K.is('post') || (K.is('flats', 'dorm') && (!cat || cat === 'apartments'))) {
    const box = K.m('mailboxes', 'util_mailboxes');
    const first = R.hang(box, { near: R.entry, y: 1.2 }) ?? R.hang(scaled(box, 0.7), { near: R.entry, y: 1.3, over: true, pad: 0.05 });
    if (first && K.is('post')) for (let i = 0; i < 3; i++) R.hang(box, { near: [first.x, first.z], y: 1.2, pad: 0.02 });
    if (a > 40) put(K.one(K.m('lockers', 'util_parcel_pickup')));
  }
  if (hall !== 'bench' || K.is('church', 'culture')) for (let i = 0; i < clamp(Math.round(a / 60), 1, 2); i++) put(K.one(K.plant), { gap: 0.2, front: 0.3 });
  const chest = K.m('cabinet', 'home_tv_stand'), side = chest && G(B(chest), T(K.m('custom', 'home_table_lamp'), chest.h, -0.45), T(K.bit('office_plant'), chest.h, 0.4));
  const rack = K.m('bookshelf', 'home_dorm_shelf'), leaflets = rack && G(B(rack), T(K.bit('office_meeting'), 0.7));
  const homely = hall === 'lounge' || K.is('church', 'greek', 'culture');
  const extra = hall === 'wait' ? [leaflets, K.row(K.k('chair'), 2, 0.15), K.one(K.k('arm')), side && { ...side, top: 2 }]
    : homely ? [side && { ...side, top: 2 }, K.one(K.k('arm')), K.one(wood), K.one(K.k('shelf')), K.one(K.lamp)]
    : [leaflets, K.one(wood), K.row(K.k('chair'), 2, 0.15)];
  const enough = a > 150 ? 0.1 : 0.15;
  for (const g of extra) {
    if (R.filled >= enough) break;
    if (g && !R.items.some((i) => i.src === g.bits[0].it.src)) R.wall(g, { gap: 0.3, front: 0.6, far: R.puts.at(-1)?.c });
  }
  if (a > 40 && homely && R.filled < enough * 0.8) K.spread([K.facing(), K.club(0)], 2, 4.5, { gap: 0.9, wall: 0.6 });
  R.wall(K.one(K.bin), { near: R.entry, gap: 0.1, front: 0.2 });
  const seatsLeft = R.items.filter((i) => i.seat && i.kind !== 'office_chair').sort(() => R.rand() - 0.5);
  R.settle(seatsLeft, a < 20 || R.rand() < 0.4 ? 0 : clamp(Math.round(a / 80), 1, 2));
  K.dress(clamp(Math.round(a / 12), 2, 7), H.walls);
  K.vary(['living_coffee_table', 'office_meeting', 'office_plant', 'study_textbook', 'study_laptop', 'home_laptop', 'office_binders']);
  return true;
}

export const fitFlat = (R: Room, S: Shelf, st: Style, order: number) => flat(new Kit(R, S, st), order);

export const fitClass = (R: Room, S: Shelf, st: Style, pick: number) => classroom(new Kit(R, S, st), pick);

export function fit(R: Room, S: Shelf, st: Style, type: Type): boolean {
  const K = new Kit(R, S, st);
  switch (type) {
    case 'office': return office(K);
    case 'classroom': return classroom(K) > 0;
    case 'living': return living(K);
    case 'lobby': return lobby(K);
    default: { const never: never = type; return never; }
  }
}

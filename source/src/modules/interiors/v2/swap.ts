import { makeRng } from '../../../core/load.ts';
import type { Item, Npc } from '../furnish.ts';
import { brandById, familyOf, type Brand } from '../gen/brands.ts';
import type { Fixture } from '../gen/brands-fixtures.ts';
import { clamp, inPoly } from '../geom.ts';
import type { Choice } from '../match.ts';
import type { PRoom } from '../plan.ts';
import { reseated } from './diningscale-look.ts';
import { eraOf } from './kits.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { behind, beside, clash, gapTo, roomFor, within, type Here } from './props-fit.ts';
import { forChildren } from './sense-boards.ts';
import { afterMixing, type Lend } from './swap-after.ts';
import { drawBoards, showsOn } from './swap-boards.ts';
import { drawFittings } from './swap-draw.ts';
import { refit, refits, type Bench } from './swap-fit.ts';
import { restock } from './swap-goods.ts';
import { enliven, misfit, type Hands } from './swap-life.ts';
import { furnishBare, more as further, wholeRoom, type Tools } from './swap-more.ts';
import { clearTables, serveLater } from './tableware.ts';
import { ART, BACK, BUILT, chairFor, vivid, EATING, LIVING, MEETING, RICHER, SCIENCE, SCREENS, THEMED, WORKS, type Mood } from './swap-table.ts';

type Model = NonNullable<ReturnType<Floor['exact']>> & Partial<Pick<Choice, 'e' | 'turn' | 'repeat' | 'top' | 'lift'>>;
type Built = (typeof BUILT)[string];

const MOST_NEW = 10, MOST_ART = 8;

export const idOf = (it: Item) => (it.model ? it.model.split(/[|^+]/)[0].replace(/^furn_/, '') : '');
const simple = (it: Item) => !!it.model && it.model.endsWith('|0.00|1');
const hash = (s: string) => Math.floor(makeRng(29, s)() * 1e6);

class Stock {
  private f: Floor;
  private memo = new Map<string, Model | null>();
  private have = new Set<string>();
  private added = 0; private painted = 0;
  constructor(f: Floor, items: Item[]) {
    this.f = f;
    for (const it of items) if (it.model) this.have.add(idOf(it));
  }
  has(id: string) { return this.have.has(id); }
  learn(items: Item[]) { for (const it of items) if (it.model) this.have.add(idOf(it)); }
  get(id: string, kind = 'custom'): Model | null {
    const k = `${id}|${kind}`;
    let m = this.memo.get(k);
    if (m === undefined) {
      m = this.f.exact(`furn_${id}`, kind) as Model | null;
      if (m && (m.top || m.lift || m.turn || (m.repeat ?? 1) !== 1)) m = null;
      this.memo.set(k, m);
    }
    return m;
  }
  buy(id: string, kind = 'custom'): Model | null {
    const m = this.get(id, kind);
    if (!m || this.have.has(id)) return m;
    if (id.startsWith('hd_art_')) { if (this.painted >= MOST_ART) return null; this.painted++; }
    else { if (this.added >= MOST_NEW) return null; this.added++; }
    this.have.add(id);
    return m;
  }
}

interface Room extends Here { S: Stock; f: Floor; turn: number; classic: boolean; mood: Mood; about: string; seen: Set<string>; count: Map<string, number>; gone: Set<Item>; more: Item[]; again: boolean }

function become(R: Room, it: Item, m: Model, [w, h, d]: number[], o: Partial<Item> = {}) {
  Object.assign(it, { w, h, d, model: m.key, parts: undefined }, o);
  if (it.src?.startsWith('furn_')) it.src = m.key.split('|')[0];
  hold(R.f.plan, R.r.i, m.key);
  return true;
}

const onTop = (R: Room, it: Item) => R.items.filter((o) => {
  if (o === it || o.y < 0.3 || o.y > it.y + it.h + 0.1 || o.y < it.y + Math.min(0.3, it.h) || o.solid) return false;
  const [u, v] = within(it, o.x, o.z);
  return Math.abs(u) < it.w / 2 && Math.abs(v) < it.d / 2 - 0.02;
});
const under = (R: Room, it: Item) => R.items.find((o) => {
  if (o === it || o.y > 0.2 || o.h < it.y - 0.1 || o.h < 0.3) return false;
  const [u, v] = within(o, it.x, it.z);
  return Math.abs(u) < o.w / 2 && Math.abs(v) < o.d / 2;
});
const seated = (R: Room, it: Item) => R.npcs.some((n) => n.role === 'sit' && gapTo(it, n.x, n.z) < 0.2);
const tally = (R: Room, k: string) => { const n = R.count.get(k) ?? 0; R.count.set(k, n + 1); return n; };
const drop = (R: Room, it: Item) => { R.gone.add(it); return true; };

function alike(R: Room, it: Item, id: string, kind = it.kind) {
  const was = R.S.get(idOf(it), it.kind) ?? R.S.get(idOf(it));
  const m = was && R.S.buy(id, kind);
  if (!was || !m) return false;
  const a = was.def.size, b = m.def.size, w = it.w * (b[0] / a[0]), h = it.h * (b[1] / a[1]), d = it.d * (b[2] / a[2]);
  const [x, z] = (it.y > 0.3 && d < 0.2) || behind(R.r, it) < 0.35 ? beside(it, 0, (d - it.d) / 2) : [it.x, it.z];
  return become(R, it, m, [w, h, d], { x, z });
}

function stand(R: Room, it: Item, id: string, kind = it.kind, back = behind(R.r, it) < 0.35) {
  const m = !R.again && R.S.get(id, kind);
  if (!m || (seated(R, it) && !m.def.seat && !it.seat)) return false;
  const [w0, h, d0] = m.def.size;
  const w = clamp(it.w, w0 * 0.9, w0 * 1.08), d = clamp(it.d, d0 * 0.9, d0 * 1.05);
  const [x, z] = back ? beside(it, 0, (d - it.d) / 2) : [it.x, it.z];
  if (!roomFor(R, it, { ...it, x, z, w, h, d })) return false;
  if (h > it.h + 0.1 && R.items.some((o) => o !== it && o.y > 0.5 && o.y < it.y + h && clash({ ...it, x, z, w: w + 0.1, d: d + 0.3 }, o, 0))) return false;
  return become(R, it, m, [w, h, d], { x, z, kind, src: it.kind === kind ? it.src : `furn_${id}` });
}

function atop(R: Room, it: Item, id: string) {
  const m = R.S.get(id, it.kind), host = under(R, it);
  if (!m || !host) return false;
  const [w, h, d] = m.def.size;
  const turn = Math.abs(Math.sin(it.yaw - host.yaw)) > 0.7, hw = (turn ? d : w) / 2, hd = (turn ? w : d) / 2;
  if (hw * 2 > host.w || hd * 2 > host.d + 0.02) return false;
  const [u, v] = within(host, it.x, it.z);
  const [x, z] = beside(host, clamp(u, hw - host.w / 2, host.w / 2 - hw), clamp(v, Math.min(0, hd - host.d / 2), Math.max(0, host.d / 2 - hd)));
  const now = { ...it, x, z, w, h, d };
  if (R.items.some((o) => o !== it && o !== host && !R.gone.has(o) && Math.abs(o.y - it.y) < 0.1 && clash(now, o, 0.03))) return false;
  return become(R, it, m, [w, h, d], { x, z });
}

function lay(R: Room, it: Item, id: string, side = 0, turn = 0) {
  const m = !R.again && R.S.get(id);
  if (!m) return;
  const [x, z] = beside(it, side, 0), [w, h, d] = m.def.size;
  const o: Item = { kind: 'custom', src: `furn_${id}`, x, z, y: it.y + it.h, yaw: it.yaw + turn, w, h, d, solid: false, tint: 0, room: it.room, model: m.key };
  R.more.push(o); R.items.push(o);
}

function replace(R: Room, it: Item, id: string, kind: string) {
  const m = !R.again && R.S.get(id, kind);
  if (!m) return false;
  const [w0, h, d0] = m.def.size, w = clamp(it.w, w0 * 0.88, w0), d = clamp(it.d, d0 * 0.88, d0);
  const [x, z] = behind(R.r, it) < 0.4 ? beside(it, 0, (d - it.d) / 2) : [it.x, it.z];
  if (!roomFor(R, it, { ...it, x, z, w, h, d })) return false;
  const load = onTop(R, it);
  if (h > it.h + 0.1 && R.items.some((o) => o !== it && !load.includes(o) && o.y > 0.5 && o.y < it.y + h && clash({ ...it, x, z, w, d: d + 0.3 }, o, 0))) return false;
  for (const o of load) R.gone.add(o);
  return become(R, it, m, [w, h, d], { x, z, kind, src: `furn_${id}` });
}

function wallFree(R: Room, it: Item, w: number, h: number, y: number) {
  if (y + h > R.r.h - 0.08 || y < 0.2) return false;
  for (const s of [-1, 1]) { const [x, z] = beside(it, (s * w) / 2, 0.1); if (!inPoly(R.r.poly, x, z)) return false; }
  for (const o of [...R.r.doors, ...R.r.windows]) {
    const [u, v] = within(it, o.at[0], o.at[1]);
    if (Math.abs(v) < 0.6 && Math.abs(u) < (w + o.w) / 2 + 0.05) return false;
  }
  return !R.items.some((o) => {
    if (o === it || R.gone.has(o) || o.y > y + h || o.y + o.h < y || o.h < 0.1) return false;
    const [u, v] = within(it, o.x, o.z), side = Math.abs(Math.sin(o.yaw - it.yaw)) > 0.7;
    return Math.abs(v) - (side ? o.w : o.d) / 2 < 0.15 && Math.abs(u) < (w + (side ? o.d : o.w)) / 2;
  });
}

function hang(R: Room, it: Item, m: Model, kind: string, grow = 1.1, most = 1.5, least = 0.5) {
  const [w, h, d] = m.def.size;
  let k = Math.min(most, Math.sqrt((it.w * it.h) / (w * h)), (it.w * grow) / w, (it.h * grow) / h);
  if (k < least) {
    k = least;
    if (!wallFree(R, it, w * k, h * k, it.y + (it.h - h * k) / 2)) return false;
  }
  const y = clamp(it.y + (it.h - h * k) / 2, 0.3, Math.max(0.3, R.r.h - h * k - 0.1));
  const [x, z] = beside(it, 0, (d - it.d) / 2);
  return become(R, it, m, [w * k, h * k, d], { x, z, y, kind, src: kind === 'art' ? 'art' : m.key.split('|')[0] });
}

function picture(R: Room, it: Item, grow = 1.1) {
  const list = ART[R.mood], start = R.turn + R.seen.size;
  const order = list.map((_, i) => `hd_art_${list[(start + i) % list.length]}`).filter((id) => !R.seen.has(id));
  if (order.filter((id) => R.S.has(id)).length >= 4) order.sort((a, b) => +R.S.has(b) - +R.S.has(a));
  for (const id of order) {
    const m = R.S.buy(id, 'art');
    if (m && hang(R, it, m, 'art', grow)) { R.seen.add(id); return true; }
  }
  return false;
}

const isArt = (id: string) => id.startsWith('hd_art_') || id === 'home_wall_art' || id === 'hd_hall_framed_print' || id === 'home_portrait' || id.startsWith('home_poster_');

function unfitArt(R: Room, id: string) {
  const k = R.r.kind, a = id.slice(7);
  if (k === 'gallery') return false;
  if (R.mood === 'worship' && /^(bar_(?!farm|tall)|cafe_(latte|caffe|berries|citrus)|academic_(lecture|nebula|ember)|home_good)/.test(a)) return true;
  if (k === 'clinic' && /^(academic_(ember|nebula|star)|bar_|cafe_(latte|caffe|berries)|home_(canyon|good))/.test(a)) return true;
  if (k === 'bathroom' && /^(home_canyon|academic_(nebula|star|ember)|bar_)/.test(a)) return true;
  const t = THEMED.find(([re]) => re.test(a));
  if (!t) return false;
  if (a.startsWith('academic_') && !/^(academic|research|library|union|dorm)$/.test(R.f.use)) return true;
  return !t[1].test(k);
}

function art(R: Room, it: Item, id: string) {
  if (id === 'home_wall_art' || id === 'hd_hall_framed_print') return picture(R, it);
  if (R.seen.has(id)) return picture(R, it, 1.15) || drop(R, it);
  if (id.startsWith('hd_art_') && unfitArt(R, id) && picture(R, it)) return true;
  R.seen.add(id);
  return false;
}

function board(R: Room, it: Item, id: string) {
  let did = id === 'hd_var_acad_whiteboard_a' && !SCIENCE.has(R.r.kind) && !showsOn(R.f, R.r, it, true) && alike(R, it, 'hd_var_acad_whiteboard_b');
  const m = R.S.get(id, it.kind);
  if (!m) return did;
  const [w, h] = m.def.size, sx = it.w / w, sy = it.h / h;
  if (sx / sy < 0.8) {
    const wide = Math.min(w * sy * 0.85, it.w * 1.2);
    if (wide > it.w && wallFree(R, it, wide, it.h, it.y)) it.w = wide;
    const tall = Math.max(0.95, Math.min(it.h, (it.w / w / 0.8) * h));
    if (tall < it.h - 0.02) { it.y += (it.h - tall) / 2; it.h = tall; }
    did = true;
  }
  return did;
}

function cork(R: Room, it: Item) {
  const k = R.r.kind, n = tally(R, 'cork');
  if (k === 'dorm' || (k === 'bedroom' && R.f.use !== 'house' && R.f.use !== 'hotel')) return n > 0 && (picture(R, it) || drop(R, it));
  if (LIVING.has(k)) return picture(R, it, 1.15);
  const quiet = BACK.has(k) || k === 'laundry' || k === 'kitchen';
  if (n > 0 && (n > 1 || k !== 'corridor' || R.r.area < 80)) return (!quiet && picture(R, it, 1.15)) || drop(R, it);
  const m = R.S.get('acad_bulletin_board', 'board');
  return !!m && (hang(R, it, m, 'board', 1.25, 0.9, 0.62) || hang(R, it, m, 'board', 1.1, 0.9, 0.5));
}

function rug(R: Room, it: Item) {
  if (it.w <= 0.3 || it.d <= 0.3) return drop(R, it);
  const ratio = 2.3 / 1.57;
  let { w, d, yaw } = it;
  if (d > w * 1.1) { [w, d] = [d, w]; yaw += Math.PI / 2; }
  const skew = w / d / ratio;
  if (skew > 0.85 && skew < 1.18) { Object.assign(it, { w, d, yaw }); return false; }
  if (skew > 1) w = Math.max(d * ratio * 1.15, w * 0.75); else d = Math.max((w / ratio) * 1.15, d * 0.75);
  Object.assign(it, { w, d, yaw });
  return true;
}

function richer(R: Room, it: Item, id: string) {
  const pair = RICHER[id], k = R.r.kind;
  if (!pair || BACK.has(k) || (R.r.src.space && !R.r.src.space.derived)) return false;
  if (id === 'home_rug' && (k === 'clinic' || R.f.use === 'medical')) return false;
  if (!R.again) return false;
  const pick = R.classic ? 0 : R.f.use === 'apartments' || R.f.use === 'dorm' ? R.turn % 2 : 1;
  const to = !R.S.has(pair[pick]) && R.S.has(pair[1 - pick]) ? pair[1 - pick] : pair[pick];
  return alike(R, it, to);
}

function modelled(R: Room, it: Item, id: string): boolean {
  const k = R.r.kind, use = R.f.use;
  if (isArt(id)) return it.y > 0.2 && art(R, it, id);
  const shows = it.y > 0.3 && /board|display|tv_wall|screen/.test(id) ? showsOn(R.f, R.r, it, true) : undefined;
  if (shows?.show === 'bare') {
    if (k === 'worship' || /columbari|chapel|funeral/i.test(`${R.about} ${R.f.b.name ?? ''}`)) R.mood = 'worship';
    return (!BACK.has(k) && k !== 'kitchen_pro' && !/interview|interrogat|vacant|tenant|conversion|unknown/.test(R.about.toLowerCase()) && picture(R, it, 1)) || drop(R, it);
  }
  if (shows && it.kind !== 'whiteboard' && it.kind !== 'chalkboard') return false;
  switch (id) {
    case 'home_end_table_glass': return stand(R, it, 'home_nightstand', 'custom', false);
    case 'util_music_stand': return alike(R, it, 'acad_music_stand');
    case 'home_laptop': return it.y < 1 && atop(R, it, R.turn % 2 ? 'hd_clutter_study_laptop' : 'hd_clutter_dorm_headphones');
    case 'home_dorm_board': return cork(R, it);
    case 'util_coat_rack': return (k === 'storage' || k === 'shop') && stand(R, it, 'com_clothing_rack');
    case 'com_shopping_cart': {
      if (k !== 'storage' || /grocer|market|mart|food/i.test(R.about)) return false;
      const m = R.S.get('hd_clutter_shop_stock_boxes');
      return m ? become(R, it, m, m.def.size, { yaw: it.yaw + Math.PI / 2, kind: 'custom', src: 'furn_hd_clutter_shop_stock_boxes' }) : drop(R, it);
    }
    case 'acad_wall_display': case 'hd_var_acad_wall_display_a': case 'hd_var_acad_wall_display_b': {
      if (MEETING.has(k)) return id === 'acad_wall_display' && alike(R, it, 'hd_var_acad_wall_display_b');
      const m = R.S.get('home_tv_wall', 'wall_tv');
      return !!m && hang(R, it, m, 'wall_tv', 1.05, 1.8);
    }
    case 'home_tv_wall': {
      const m = MEETING.has(k) && R.S.get('hd_var_acad_wall_display_b', 'wall_tv');
      return !!m && hang(R, it, m, 'wall_tv', 1.05);
    }
    case 'acad_whiteboard': case 'hd_var_acad_whiteboard_a': case 'hd_var_acad_whiteboard_b': return board(R, it, id);
    case 'home_fireplace':
      if (use !== 'apartments' || (k !== 'apartment' && k !== 'living') || /fire/i.test(R.about) || R.turn % 4 === 0 || onTop(R, it).length) return false;
      if (!stand(R, it, 'home_tv_stand', 'custom', true)) return false;
      lay(R, it, 'hd_clutter_office_plant', -0.35);
      lay(R, it, 'hd_clutter_living_board_games', 0.35);
      return true;
    case 'com_vending_machine': case 'acad_vending_machine_snacks': case 'acad_vending_machine_drinks':
      if ((LIVING.has(k) || (k === 'lounge' && (use === 'house' || use === 'worship'))) && !R.again && !onTop(R, it).length) return stand(R, it, 'home_bookshelf', 'bookshelf', true) || drop(R, it);
      return id === 'com_vending_machine' && alike(R, it, 'acad_vending_machine_snacks', 'vending');
    case 'util_wall_shelf': {
      if (k !== 'lab' && !BACK.has(k)) return false;
      const m = R.S.get('acad_bulletin_board', 'board');
      return (tally(R, 'shelf') === 0 && !!m && hang(R, it, m, 'board', 1.2, 0.7, 0.55)) || drop(R, it);
    }
    case 'acad_lab_glassware': {
      if (k !== 'lab') return drop(R, it);
      const n = tally(R, 'glass');
      if (n === 0) return false;
      return n % 3 === 1 ? atop(R, it, 'acad_lab_microscope') || drop(R, it) : n % 3 === 2 && drop(R, it);
    }
    case 'acad_lab_centrifuge': {
      const n = tally(R, 'spin');
      return n > 0 && ((n % 2 === 1 && atop(R, it, 'acad_lab_microscope')) || drop(R, it));
    }
    case 'acad_lab_oscilloscope': {
      const n = tally(R, 'scope');
      if (n < 2 || n % 3 === 0) return false;
      return (n % 3 === 1 && atop(R, it, 'hd_clutter_study_textbook')) || drop(R, it);
    }
    case 'hd_clutter_office_meeting':
      return k === 'lab' && atop(R, it, tally(R, 'meet') % 2 ? 'hd_clutter_study_textbook' : 'hd_clutter_office_binders');
    case 'acad_mirror_restroom': {
      const m = k === 'bathroom' && R.S.get('home_wall_mirror', 'mirror');
      return !!m && hang(R, it, m, 'mirror');
    }
    case 'acad_trash_bin': return LIVING.has(k) && stand(R, it, 'home_wastebasket', 'trash');
    case 'util_folding_table':
      if (BACK.has(k) || k === 'ballroom' || k === 'hall' || onTop(R, it).length) return false;
      return stand(R, it, 'acad_table_group_study', 'table', false);
    case 'acad_monitor_keyboard': case 'hd_var_acad_monitor_keyboard_a': case 'hd_var_acad_monitor_keyboard_b': {
      if (!R.again || tally(R, 'screen') % 2 === 0) return false;
      const other = SCREENS.find((o) => o !== id && R.S.has(o)) ?? SCREENS[(SCREENS.indexOf(id) + 1) % SCREENS.length];
      return alike(R, it, other);
    }
    case 'home_rug': case 'hd_var_home_rug_a': case 'hd_var_home_rug_b': {
      if (k === 'bathroom') return false;
      const did = rug(R, it);
      return (!R.gone.has(it) && richer(R, it, id)) || did;
    }
  }
  return richer(R, it, id);
}

function rebuild(R: Room, it: Fixture, b: Built) {
  const m = R.S.get(b.to, b.kind);
  if (!m || onTop(R, it).length) return false;
  const [w0, h, d0] = m.def.size;
  const n = b.row ? Math.max(1, Math.round(it.w / w0 + 0.1)) : 1, across = it.w / (n * w0);
  if (across < (n > 1 ? 0.72 : 0.75) || across > (b.row ? 1.3 : 1.4)) return false;
  const w = w0 * clamp(across, n > 1 ? 0.8 : 0.85, b.row ? 1.15 : 1.05), d = clamp(it.d, d0 * 0.85, d0 * 1.05);
  const out = Array.from({ length: n }, (_, i): Fixture => {
    const [x, z] = beside(it, (i - (n - 1) / 2) * w, b.back ? (d - it.d) / 2 : 0);
    return { ...it, x, z, w, h, d, kind: b.kind, src: `furn_${b.to}`, model: m.key, parts: undefined, seat: it.seat || m.def.seat || undefined };
  });
  if (!out.every((o) => roomFor(R, it, o))) return false;
  if (h > it.h + 0.15 && R.items.some((o) => o !== it && o.y > it.h && o.y < h && clash(it, o, 0))) return false;
  for (const o of out) delete o.fix;
  delete it.fix;
  Object.assign(it, out[0]);
  R.more.push(...out.slice(1));
  hold(R.f.plan, R.r.i, m.key);
  return true;
}

function branded(R: Room, it: Fixture, what: string, b: Brand) {
  if (b.p === 'hotpot' || b.p === 'keep' || b.p === 'post') return false;
  const eats = (familyOf(b) !== 'shop' && EATING.has(R.r.kind)) || (R.r.kind === 'counter' && !!b.menu);
  const cafe = b.p === 'coffee' || b.p === 'tea' || b.p === 'scoop', pub = b.p === 'pub' || b.p === 'island' || b.p === 'club';
  switch (what) {
    case 'chair': {
      return rebuild(R, it, { to: chairFor(b.seat?.[2] ?? 'wood', b.chair, cafe), kind: 'chair' });
    }
    case 'stool': return Math.abs(it.h - 0.76) < 0.08 && rebuild(R, it, { to: pub ? 'hd_var_com_stool_bar_a' : 'com_stool_bar', kind: 'stool' });
    case 'table': {
      if (Math.abs(it.h - 0.75) > 0.06) return false;
      const square = Math.abs(it.w - it.d) < 0.1;
      const to = cafe && square ? 'com_table_bistro_round' : square ? (it.w < 0.84 ? 'uiuc_intermezzo_table' : 'com_table_four_top') : 'hd_var_com_table_two_top_b';
      if (!rebuild(R, it, { to, kind: 'cafe_table' })) return false;
      if (tally(R, 'laid') % 2 === 0) lay(R, it, cafe ? 'hd_clutter_cafe_latte' : pub ? 'hd_clutter_bar_pints' : b.p === 'sit' ? 'hd_clutter_bar_wine' : 'hd_clutter_cafe_condiments');
      return true;
    }
    case 'booth':
      if (b.has.has('canopy')) return rebuild(R, it, { to: 'hd_var_com_booth_double_a', kind: 'booth' });
      return !vivid(b.seat?.[0] ?? 0) && rebuild(R, it, { to: 'com_booth_double', kind: 'booth' });
    case 'soda': case 'kiosk': case 'dj': case 'pool': return eats && rebuild(R, it, BUILT[what]);
    default: return Object.hasOwn(BUILT, what) && rebuild(R, it, BUILT[what]);
  }
}

function built(R: Room, it: Fixture) {
  if (it.fix) {
    if (it.fix.startsWith('work:')) { const b = WORKS[it.fix.slice(5)]; return !!b && rebuild(R, it, b); }
    const [what, name] = it.fix.split('@'), b = name ? brandById(name) : undefined;
    return !!b && branded(R, it, what, b);
  }
  if (it.kind !== 'rug') return false;
  if (it.w < 0.6 || it.d < 0.6) return drop(R, it);
  const m = R.S.get('hd_var_home_rug_a', 'rug');
  if (!m) return false;
  become(R, it, m, [it.w, m.def.size[1], it.d]);
  rug(R, it);
  return true;
}

function moodOf(f: Floor, r: PRoom, classic: boolean): Mood {
  const k = r.kind;
  if (k === 'clinic' || k === 'bathroom' || (f.use === 'medical' && !LIVING.has(k))) return 'calm';
  if (EATING.has(k) || k === 'kitchen') return 'food';
  if (k === 'dorm') return 'study';
  if (LIVING.has(k)) return classic ? 'classic' : 'home';
  if (f.use === 'worship' || k === 'worship') return 'worship';
  if (f.use === 'house' || f.use === 'apartments') return classic ? 'classic' : 'home';
  return classic ? 'classic' : 'work';
}

const authored = (r: PRoom) => !!r.src.home || r.kind === 'reserved' || Array.isArray(r.src.furniture) || !!r.look?.set
  || !!r.src.space?.furniture?.some((p) => p.asset || p.color !== undefined);

function carry(R: Room, it: Item, id: string, kind: string, top: number) {
  const m = R.S.get(id, kind);
  if (!m) return false;
  const [w0, h, d0] = m.def.size, w = clamp(it.w, w0 * 0.9, w0 * 1.08), d = clamp(it.d, d0 * 0.9, d0 * 1.05);
  const [x, z] = behind(R.r, it) < 0.4 ? beside(it, 0, (d - it.d) / 2) : [it.x, it.z];
  if (!roomFor(R, it, { ...it, x, z, w, h, d })) return false;
  for (const o of onTop(R, it)) o.y = it.y + top;
  return become(R, it, m, [w, h, d], { x, z, kind, src: `furn_${id}` });
}

function put(R: Room, id: string, kind: string, at: Pick<Item, 'x' | 'y' | 'z' | 'yaw'>) {
  const m = R.S.get(id, kind);
  if (!m) return undefined;
  const [w, h, d] = m.def.size;
  const it: Item = { kind, src: `furn_${id}`, ...at, w, h, d, solid: false, tint: 0, room: R.r.i, model: m.key };
  R.more.push(it); R.items.push(it);
  return it;
}

const tools = (R: Room): Hands => ({
  size: (id, kind) => R.S.get(id, kind)?.def.size, put: (id, kind, at) => put(R, id, kind, at), carry: (it, id, kind, top) => carry(R, it, id, kind, top),
  f: R.f, r: R.r, items: R.items, turn: R.turn, about: R.about, young: forChildren(R.f, R.r),
  id: idOf, atop: (it, id) => atop(R, it, id), stand: (it, id, kind, back) => stand(R, it, id, kind, back), replace: (it, id, kind) => replace(R, it, id, kind),
  lay: (it, id, side, turn) => lay(R, it, id, side, turn), onTop: (it) => onTop(R, it).filter((o) => !R.gone.has(o)), picture: (it) => picture(R, it),
  tally: (k) => tally(R, k), drop: (it) => drop(R, it), gone: (it) => R.gone.has(it),
});

function swapIn(R: Room, it: Item, id: string, kind: string, o: { back?: boolean; keep?: number; wide?: number } = {}) {
  const m = R.S.get(id, kind);
  if (!m) return false;
  const [w0, h, d0] = m.def.size, w = clamp(it.w, w0 * 0.9, w0 * (o.wide ?? 1.05)), d = clamp(it.d, d0 * 0.92, d0);
  const [x, z] = (o.back ?? behind(R.r, it) < 0.4) ? beside(it, 0, (d - it.d) / 2) : [it.x, it.z];
  if (!roomFor(R, it, { ...it, x, z, w, h, d })) return false;
  const load = onTop(R, it).filter((q) => q.y < it.y + it.h + 0.1 && !isArt(idOf(q)) && !/towel|light/.test(idOf(q)));
  if (load.length && o.keep === undefined) return false;
  if (h > it.h + 0.1 && R.items.some((q) => q !== it && !load.includes(q) && q.y > 0.5 && q.y < it.y + h && clash({ ...it, x, z, w, d: d + 0.1 }, q, 0))) return false;
  for (const q of load) q.y = it.y + o.keep!;
  return become(R, it, m, [w, h, d], { x, z, kind, src: `furn_${id}` });
}

function reseat(R: Room, it: Item, id: string) {
  const m = R.S.get(id, 'chair');
  if (!m) return false;
  const [w, h, d] = m.def.size, [x, z] = beside(it, 0, Math.max(0, (it.d - d) / 2));
  return become(R, it, m, [w, h, d], { x, z, kind: 'chair', src: 'chair', seat: true });
}

function aside(R: Room, it: Item, host: Item) {
  if (Math.abs(Math.sin(it.yaw - host.yaw)) > 0.3) return false;
  const [u] = within(it, host.x, host.z), reach = (host.w + it.w) / 2 + 0.15;
  for (const s of u > 0 ? [-1, 1] : [1, -1]) for (const more of [0, 0.4, 0.8]) {
    const [x, z] = beside(it, u + s * (reach + more), 0), now = { ...it, x, z };
    if (Math.abs(behind(R.r, now) - behind(R.r, it)) < 0.08 && wallFree(R, now, it.w, it.h, it.y)) {
      it.x = x; it.z = z;
      return true;
    }
  }
  return false;
}

const namedIn = (r: PRoom) => new Set((r.src.space?.furniture ?? []).map((p) => String(p.asset ?? '').replace(/^furn_/, '')).filter(Boolean));

function bench(R: Room): Bench {
  const named = namedIn(R.r), plain = (it: Item) => simple(it) && !it.ownLamp && !it.parts;
  return {
    f: R.f, r: R.r, items: R.items, npcs: R.npcs, turn: R.turn + R.r.i, classic: R.classic,
    id: idOf, plain, free: (it) => plain(it) && !named.has(idOf(it)),
    size: (id, kind) => R.S.get(id, kind)?.def.size,
    swap: (it, id, kind, o) => swapIn(R, it, id, kind, o), seat: (it, id) => reseat(R, it, id), aside: (it, host) => aside(R, it, host),
    put: (id, at) => put(R, id, 'custom', at),
    draw: (it, src, [w, h, d], tint) => { Object.assign(it, { kind: 'custom', src, w, h, d, tint, model: undefined, parts: undefined }); },
  };
}

export function swapProps(f: Floor, laid: Laid): Laid {
  if (!laid.items.some((it) => it.model)) { afterMixing(f.plan, () => restock(f, f.plan.items)); return laid; }
  const S = new Stock(f, laid.items), classic = eraOf(f) === 'classic', seed = hash(f.b.id);
  const left = new Map<Item, string | undefined>();

  const sweep = (all: Item[], npcs: Npc[], again: boolean) => {
    const by = f.plan.rooms.map((): Item[] => []), who = f.plan.rooms.map((): Npc[] => []);
    for (const it of all) by[it.room]?.push(it);
    for (const n of npcs) who[n.room]?.push(n);
    const gone = new Set<Item>(), cleared = new Set<Item>(), more: Item[] = [];
    if (again) S.learn(all);
    const fresh = (it: Item) => !again || !left.has(it) || left.get(it) !== it.model || Object.hasOwn(RICHER, idOf(it)) || SCREENS.includes(idOf(it));
    for (const r of f.plan.rooms) {
      const items = by[r.i];
      if (!items.length || authored(r) || (again && !items.some(fresh))) continue;
      const t = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
      const about = `${r.src.name ?? ''} ${r.src.use ?? ''} ${t?.name ?? ''} ${t?.category ?? ''} ${t?.subcategory ?? ''} ${(r.src.furnishings ?? []).map((q) => q?.item).join(' ')}`;
      const unit = r.src.unit || (LIVING.has(r.kind) ? r.src.id : '');
      const R: Room = { r, items, npcs: who[r.i], keep: f.keep, S, f, classic, mood: moodOf(f, r, classic), about, seen: new Set(), count: new Map(), gone, more, again,
        turn: unit ? hash(`${f.b.id}|${unit}`) : seed };
      if (again) for (const it of items) if (!fresh(it) && isArt(idOf(it))) R.seen.add(idOf(it));
      const T = again ? undefined : tools(R);
      if (T) wholeRoom(T);
      for (const it of items.slice()) {
        if (gone.has(it) || it.ownLamp || it.parts || !fresh(it)) continue;
        if (!it.model) { if (!again) built(R, it); }
        else if (simple(it) && !modelled(R, it, idOf(it)) && T && !misfit(T, it, idOf(it))) further(T, it, idOf(it));
      }
      if (T && !reseated(f.plan)?.has(r.i)) { furnishBare(T); enliven(T); }
      if (!again) serveLater(f, r, items.filter((o) => !gone.has(o)));
      for (const [o, to] of clearTables(f, r, items.filter((o) => !gone.has(o))) ?? []) if (!to || !atop(R, o, to)) { drop(R, o); cleared.add(o); }
    }
    const out = gone.size || more.length ? [...all.filter((it) => !gone.has(it)), ...more.filter((it) => !cleared.has(it))] : all;
    if (!again) for (const it of out) left.set(it, it.model);
    return out;
  };
  const items = sweep(laid.items, laid.npcs, false);
  afterMixing(f.plan, (npcs, lend: Lend) => {
    f.plan.items = sweep(f.plan.items, npcs, true);
    const by = f.plan.rooms.map((): Item[] => []), who = f.plan.rooms.map((): Npc[] => []);
    for (const it of f.plan.items) by[it.room]?.push(it);
    for (const n of npcs) who[n.room]?.push(n);
    const more: Item[] = [];
    for (const r of f.plan.rooms) {
      if (!by[r.i].length || !refits(r.kind) || r.src.home || Array.isArray(r.src.furniture) || r.look?.set) continue;
      const R: Room = { r, items: by[r.i], npcs: who[r.i], keep: f.keep, S, f, classic, mood: 'work', about: '', seen: new Set(), count: new Map(), gone: new Set(), more, again: true, turn: seed };
      refit(bench(R));
    }
    if (more.length) f.plan.items = [...f.plan.items, ...more];
    restock(f, f.plan.items);
    let stool: ReturnType<Lend> | undefined;
    for (const it of f.plan.items) {
      const r = f.plan.rooms[it.room];
      if (it.model || it.kind !== 'stool' || (it as Fixture).fix || r?.kind !== 'clinic' || authored(r)) continue;
      if (stool === undefined) stool = lend('stool');
      if (stool) { const [w, h, d] = stool.def.size; Object.assign(it, { w: w * 0.92, h: h * 0.92, d: d * 0.92, model: stool.key, parts: undefined }); }
    }
  });
  return items === laid.items ? laid : { ...laid, items };
}

export const pass: Pass = { everywhere: true, furnish: swapProps, draw: (f, stage) => { drawBoards(f, stage); drawFittings(stage); } };

import { yawForward } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG } from '../catalog.ts';
import { anchors, CUSTOM, inward, itemRect, stamp, type Item, type Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import * as K from '../gen/apartments-furnish.ts';
import { curated } from '../gen/dining.ts';
import { approach } from '../gen/ease-clear.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
import { beside } from '../variety/floor.ts';
import { claimedBy } from './claimed.ts';
import { filler, housing, odd } from './homes-furnish.ts';
import { hold } from './kits-held.ts';
import type { Floor, Pass } from './pass.ts';
import { ahead, isCook, isIsland, kitchenFloor, layKitchenFloor } from './rule-living-floor.ts';

type At = K.At;
type Piece = K.Piece;
type Edge = K.Edge;

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const atOf = (i: Item): At => { const [x, z] = yawForward(i.yaw); return { x: i.x, z: i.z, f: K.dirOf(x, z) }; };
const square = (i: Item) => { const [x, z] = yawForward(i.yaw); return Math.max(Math.abs(x), Math.abs(z)) > 0.99; };
const onFloor = (i: Item) => i.y < 0.3 && i.h > 0.1;
const box = (x: number, z: number, r: number): Rect => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
const shuffle = <T>(l: T[], R: () => number) => l.map((v) => [R(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

const BITS: Record<string, string> = {
  tray: 'hd_clutter_living_coffee_table', games: 'hd_clutter_living_board_games', books: 'hd_clutter_study_book_stack', reading: 'hd_clutter_study_textbook',
  laptop: 'hd_clutter_study_laptop', phones: 'hd_clutter_dorm_headphones', snacks: 'hd_clutter_dorm_snacks', coffee: 'hd_clutter_cafe_latte',
  pastry: 'hd_clutter_cafe_pastry_board', wine: 'hd_clutter_bar_wine', fruit: 'hd_clutter_kitchen_fruit', prep: 'hd_clutter_kitchen_prep',
  dishes: 'hd_clutter_kitchen_dishes', pantry: 'hd_clutter_kitchen_pantry', pot: 'hd_clutter_office_plant', shoes: 'hd_clutter_dorm_shoes',
  microwave: 'home_microwave', brewer: 'home_coffee_maker', tlamp: 'home_table_lamp',
  pack: 'home_backpack', basket: 'home_laundry_basket', side: 'home_nightstand', board: 'home_tv_stand', cupboards: 'home_cabinet_wall',
};
const ART = ['home_cove', 'home_blush_abstract', 'home_monstera', 'home_cranes', 'home_lake_dusk', 'home_bouquet', 'home_canyon', 
  'cafe_tulips', 'cafe_still_life', 'academic_coneflowers', 'academic_river_valley', 'bar_farm_sunset', 'academic_ink_mountains'];
const RUGS = ['home_rug', 'hd_var_home_rug_a', 'hd_var_home_rug_b'];

const HOMES = [
  { coffee: ['tray', 'books', 'coffee'], table: ['fruit', 'wine', 'pot'], side: ['books', 'pot'], floor: [] as string[] },
  { coffee: ['laptop', 'coffee', 'reading'], table: ['reading', 'coffee', 'fruit'], side: ['books', 'phones'], floor: ['pack'] },
  { coffee: ['games', 'snacks', 'tray'], table: ['games', 'snacks', 'pastry'], side: ['games', 'pot'], floor: ['pack'] },
  { coffee: ['wine', 'tray', 'pot'], table: ['wine', 'pastry', 'fruit'], side: ['pot', 'books'], floor: [] },
  { coffee: ['reading', 'tray', 'pastry'], table: ['pastry', 'coffee', 'pot'], side: ['coffee', 'books'], floor: [] as string[] },
];

const kitchens = new WeakMap<Plan, Map<number, Rect>>();
export const kitchenOf = (plan: Plan, room: number) => kitchens.get(plan)?.get(room);

export function livable(f: Floor, r: PRoom) {
  const s = r.src;
  if (!r.reached || !(r.kind === 'living' || (r.kind === 'apartment' && partOf(r)?.use === 'shared'))) return false;
  if (Array.isArray(s.furniture) || r.faces || r.look?.set || s.home || curated(f.plan, r) || odd(r) || r.area > 320) return false;
  if (s.space && !s.space.shared && !s.space.derived && (!partOf(r) || s.space.features?.length)) return false;
  const by = claimedBy(f.plan, r.i);
  if (by && by !== 'homes') return false;
  if (s.tenant && /restaurant|cafe|food|bar|store|shop|salon|bank/.test(f.tenant(s.tenant)?.category ?? '')) return false;
  return housing(f) || !!s.unit;
}

export function emptiness(r: PRoom, items: Item[]) {
  const solid = items.filter((i) => onFloor(i) && i.w * i.d > 0.3).map(itemRect);
  let most = 0;
  const b = r.inner, step = Math.max(0.5, Math.sqrt(rArea(b) / 150));
  for (let x = b.x0 + step / 2; x < b.x1; x += step) for (let z = b.z0 + step / 2; z < b.z1; z += step) {
    let d = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
    for (const q of solid) { if (d <= most) break; d = Math.min(d, Math.hypot(Math.max(0, q.x0 - x, x - q.x1), Math.max(0, q.z0 - z, z - q.z1))); }
    if (d > most) most = d;
  }
  return most;
}

class Room {
  f: Floor; r: PRoom; F: K.Filler; had: Item[]; R: () => number; home: (typeof HOMES)[number]; kitchen: Rect | null; used = new Set<string>();
  constructor(f: Floor, r: PRoom, had: Item[], folk: Npc[], kitchen: Rect | null) {
    this.f = f; this.r = r; this.had = had; this.kitchen = kitchen;
    this.R = makeRng(29, `living:${f.b.id}:${f.plan.floor.level}:${r.src.id}`);
    this.home = HOMES[Math.floor(this.R() * HOMES.length)];
    const part = partOf(r), F = (this.F = part ? new K.Filler(f.plan, r, part, f.opts) : filler(f, r, 'shared'));
    for (const d of r.doors) F.keep.push(approach(d, r.i, d.gap + 1.3, 0, 2.4));
    for (const p of anchors(f.plan, r, f.keep)) {
      F.keep.push(box(p[0], p[1], 0.4));
      const c = F.cell(p[0], p[1]);
      if (c >= 0 && F.free[c] && !F.goal.includes(c)) F.goal.push(c);
    }
    const g = f.plan.grid;
    g.forRect(r.box, (k) => {
      if (f.plan.cellRoom[k] !== r.i || !f.plan.reach[k]) return;
      for (const m of [k + 1, k - 1, k + g.w, k - g.w]) if (f.plan.reach[m] && f.plan.cellRoom[m] !== r.i) {
        const c = F.cell(g.cx(k), g.cz(k));
        if (c >= 0 && F.free[c] && !F.goal.some((q) => Math.abs((q % F.W) - (c % F.W)) + Math.abs(Math.floor(q / F.W) - Math.floor(c / F.W)) < 5)) F.goal.push(c);
        break;
      }
    });
    if (F.goal.length) { F.base = F.walk(); F.goal = F.goal.filter((m) => F.seen[m] === F.stampN); }
    for (const i of had) for (const [role, id] of Object.entries(BITS)) if (i.y > 0.3 && i.model?.startsWith(`furn_${id}|`)) this.used.add(role);
    for (const n of folk) if (n.role !== 'sit') F.keep.push(box(n.x, n.z, 0.5));
    for (const i of had) {
      const q = itemRect(i);
      if (i.solid) { F.claimed.push(q); F.taken.push(q); }
      else if (onFloor(i)) F.chairs.push(q);
      else if (i.y > 0.6 && i.d < 0.3) F.hung.push(inset(q, -0.2));
      if (i.solid && /^(sofa|armchair|tv|fridge|stove|kitchen_counter|bookshelf|washer|cabinet|dresser|fireplace|bed)$/.test(i.kind)) F.soft.push(ahead(i, i.kind === 'tv' ? 2.4 : 0.7));
      if (i.kind === 'wall_tv') F.soft.push(ahead(i, 2.6));
      if (i.kind === 'rug') F.soft.push(inset(q, 0.1));
      if (/^(table|cafe_table|round_table)$/.test(i.kind)) F.soft.push(inset(q, -0.9));
    }
    if (kitchen) F.soft.push(kitchen);
    for (const [role, kind] of [['armchair', 'armchair'], ['coffee', 'coffee_table'], ['chair', 'chair'], ['lamp', 'lamp'], ['plant', 'plant'], ['shelf', 'bookshelf']]) {
      const i = had.find((q) => q.kind === kind && q.model && onFloor(q) && square(q));
      if (i) F.specs.set(role, { kind, model: i.model, src: i.src ?? kind, def: { ...CATALOG[kind], size: [i.w, i.h, i.d], seat: i.seat, ghost: !i.solid } });
    }
    const rug = had.find((i) => i.kind === 'rug')?.model ?? '';
    this.model('rug2', shuffle(RUGS.filter((m) => !rug.startsWith(`furn_${m}|`)), this.R)[0], 'rug');
    this.model('side', BITS.side, 'nightstand');
    this.model('board', BITS.board, 'cabinet');
  }
  model(role: string, id: string, kind: string = CUSTOM) {
    const m = this.f.exact(`furn_${id}`, kind);
    this.F.specs.set(role, m ? { kind, model: m.key, def: m.def, src: kind === CUSTOM ? id.replace(/^hd_clutter_/, '') : kind } : null);
    return !!m;
  }
  bit(role: string) { if (!this.F.specs.has(`_${role}`)) this.model(`_${role}`, BITS[role]); return `_${role}`; }
  get all() { return [...this.had, ...this.F.items]; }
  of(...k: string[]) { return this.all.filter((i) => k.includes(i.kind) && i.y < 0.3); }

  top(host: Item, role: string, side = 0, fwd = 0, y = host.h, twist = 0.25) {
    const s = this.F.spec(this.bit(role));
    if (!s) return false;
    const [w, h, d] = s.def.size;
    if (w > host.w + 0.02 || d > host.d + 0.02) return false;
    const [x, z] = beside(host, clamp(side, -(host.w - w) / 2, (host.w - w) / 2), clamp(fwd, -(host.d - d) / 2, (host.d - d) / 2));
    const it: Item = { kind: CUSTOM, src: s.src, x, z, y, yaw: host.yaw + (this.R() - 0.5) * twist, w, h, d, solid: false, tint: this.F.tint, room: this.r.i, model: s.model };
    const q = inset(itemRect(it), 0.03);
    if (this.all.some((o) => o !== host && o.y > 0.3 && o.y < y + h && o.y + o.h > y && overlaps(itemRect(o), q))) return false;
    this.F.items.push(it);
    return true;
  }
  dressed(host: Item) { const q = itemRect(host); return this.had.some((o) => o !== host && o.y > 0.3 && Math.abs(o.y - host.h) < 0.25 && inRect(q, o.x, o.z)); }
  pick(host: Item, roles: string[], side = 0, fwd = 0, y = host.h, twist = 0.25) {
    for (const k of [...roles.filter((k) => !this.used.has(k)), ...roles.filter((k) => this.used.has(k))]) if (this.top(host, k, side, fwd, y, twist)) { this.used.add(k); return true; }
    return false;
  }
  lampOn(host: Item, side = 0) {
    if (!this.used.has('tlamp') && !this.of('lamp').some((l) => dist(l, host) < 1.3) && this.top(host, 'tlamp', side, 0, host.h, 0)) { this.used.add('tlamp'); return; }
    this.pick(host, [...this.home.side, 'pot', 'books'], side);
  }
  drop(role: string, p: At, twist = 0.8) {
    const it = this.F.make([this.bit(role), p, { soft: true }]);
    if (!it) return false;
    const q = itemRect(it);
    if (!this.F.inside(q) || this.F.taken.some((t) => overlaps(t, q)) || this.F.chairs.some((t) => overlaps(t, q)) || this.F.keep.some((t) => overlaps(t, inset(q, 0.1)))) return false;
    it.yaw += (this.R() - 0.5) * twist;
    this.F.items.push(it); this.F.chairs.push(q);
    return true;
  }
  rug(p: At, w: number, d: number) {
    const it = this.F.make(['rug2', p, { y: 0.003, w, d, soft: true }]);
    if (!it) return;
    const q = itemRect(it);
    if (!this.F.inside(q) || (this.kitchen && overlaps(this.kitchen, q)) || this.all.some((i) => i.kind === 'rug' && overlaps(itemRect(i), inset(q, -0.4)))) return;
    this.F.items.push(it);
  }
  room(x: number, z: number) {
    let d = 9;
    for (const q of this.F.taken) d = Math.min(d, Math.hypot(Math.max(0, q.x0 - x, x - q.x1), Math.max(0, q.z0 - z, z - q.z1)));
    for (const q of this.F.chairs) d = Math.min(d, Math.hypot(Math.max(0, q.x0 - x, x - q.x1), Math.max(0, q.z0 - z, z - q.z1)));
    return d;
  }
  open(margin: number): At[] {
    const l: [number, At][] = [];
    for (const b of this.F.part.rects) {
      const step = Math.max(0.45, Math.sqrt(rArea(b) / 160));
      for (let x = b.x0 + margin; x <= b.x1 - margin; x += step) for (let z = b.z0 + margin; z <= b.z1 - margin; z += step) {
        if (this.kitchen && inRect(this.kitchen, x, z, 0.8)) continue;
        const d = this.room(x, z);
        if (d > 1.5) l.push([Math.min(d, 3.5) + this.R() * 0.4, { x, z, f: rw(b) >= rd(b) ? 1 : 0 }]);
      }
    }
    return l.sort((a, b) => b[0] - a[0]).map(([, p]) => p);
  }
  stand(margin: number, lay: (p: At) => boolean) {
    let tries = 14;
    for (const p of this.open(margin)) {
      if (tries-- <= 0) break;
      if (lay(p) || lay(K.move(p, 0, 0, 1))) return true;
    }
    return false;
  }
  apart(p: At) {
    if (this.kitchen && inRect(this.kitchen, p.x, p.z, 0.6)) return -Infinity;
    const q = K.move(p, 0.8);
    return Math.min(this.room(q.x, q.z), 3) + this.R() * 0.5;
  }
  light(p: At) { return this.r.windows.length ? Math.min(...this.r.windows.map((w) => Math.hypot(w.at[0] - p.x, w.at[1] - p.z))) : 5; }
}


function reading(Z: Room) {
  const F = Z.F, [cw, , cd] = F.sz('armchair'), o = cw / 2 + 0.08 + F.sz('side')[0] / 2;
  const n = F.items.length;
  const got = F.along('armchair', F.edges, (_e, _t, p) => Z.apart(p) - Z.light(p) * 0.4, {
    w: cw + 1.3, top: 0.8, need: 2, use: 0.6, tries: 14, step: 0.4,
    more: (p) => [['side', K.move(p, -cd / 2 + 0.3, o)]],
  });
  if (!got) return false;
  const side = F.items[n + 1];
  Z.lampOn(side);
  Z.rug(K.move(got.p, 0.5), 2, 1.4);
  return true;
}

function pair(Z: Room) {
  const F = Z.F, o = F.sz('side')[0] / 2 + 0.35 + F.sz('armchair')[2] / 2;
  return Z.stand(1.4, (p) => {
    const n = F.items.length;
    if (F.taken.some((t) => overlaps(t, box(p.x, p.z, 1.6)))) return false;
    if (!F.put([['side', p], ['armchair', K.move(p, o, 0, 2)], ['armchair', K.move(p, -o)]], 3)) return false;
    Z.top(F.items[n], Z.used.has('coffee') ? 'pot' : 'coffee');
    Z.rug(K.move(p, 0, 0, 1), 2.8, 1.7);
    return true;
  });
}

function work(Z: Room) {
  const F = Z.F, [w, h, d] = F.sz('desk'), [sw, , sd] = F.sz('shelf');
  return Z.stand(1.8, (p) => {
    if (F.taken.some((t) => overlaps(t, box(p.x, p.z, 1.9)))) return false;
    const n = F.items.length, back = -d / 2 - sd / 2 - 0.05;
    if (!F.put([['desk', p], ['seat', K.move(p, d / 2 + 0.25, 0, 2)], ['shelf', K.move(p, back, -sw / 2, 2)], ['shelf', K.move(p, back, sw / 2, 2)], ['plant', K.move(p, back, sw + 0.4)]], 4)) return false;
    Z.top(F.items[n], 'laptop', -0.15, 0, h, 0.1);
    Z.top(F.items[n], 'pot', w / 2 - 0.2, -0.1, h);
    Z.rug(K.move(p, 0.5), 2.4, 1.8);
    return true;
  });
}

function long(Z: Room) {
  const F = Z.F, [w, h, d] = F.sz('table'), o = d / 2 + 0.18;
  if (h > 0.9) return false;
  return Z.stand(1.7, (p) => {
    if (F.taken.some((t) => overlaps(t, box(p.x, p.z, 1.8)))) return false;
    const n = F.items.length, seats: Piece[] = [-w / 4, w / 4].flatMap((q): Piece[] => [['chair', K.move(p, o, q, 2)], ['chair', K.move(p, -o, q)]]);
    if (!F.put([['table', p], ...seats, ['chair', K.move(p, 0, w / 2 + 0.18, 3)]], 5)) return false;
    if (Z.of('table', 'cafe_table', 'round_table').length > 1) Z.pick(F.items[n], ['games', 'reading', 'laptop']);
    Z.rug(p, 2.8, 2.3);
    return true;
  });
}

function cards(Z: Room) {
  const F = Z.F, k = 'round', [w, h, d] = F.sz(k);
  if (h > 0.9) return false;
  return Z.stand(1.4, (p) => {
    if (F.taken.some((t) => overlaps(t, box(p.x, p.z, 1.5)))) return false;
    const n = F.items.length, seats: Piece[] = [['chair', K.move(p, d / 2 + 0.18, 0, 2)], ['chair', K.move(p, -d / 2 - 0.18)], ['chair', K.move(p, 0, w / 2 + 0.18, 3)], ['chair', K.move(p, 0, -w / 2 - 0.18, 1)]];
    if (!F.put([[k, p], ...seats], 4)) return false;
    Z.pick(F.items[n], ['games', 'laptop', 'reading']);
    Z.rug(p, 2.6, 2.6);
    return true;
  });
}

function study(Z: Room) {
  const F = Z.F, [w, h, d] = F.sz('desk'), n = F.items.length;
  const got = F.along('desk', F.edges, (_e, _t, p) => Z.apart(p) - Z.light(p) * 0.3, { top: 0.8, need: 2, tries: 14, step: 0.4, w: w + 0.2, more: (p) => [['seat', K.move(p, d / 2 + 0.25, 0, 2)]] });
  if (!got) return false;
  Z.top(F.items[n], 'laptop', -0.15, 0, h, 0.1);
  Z.top(F.items[n], 'books', 0.4, -0.1, h) || Z.top(F.items[n], 'coffee', 0.4, 0, h);
  return true;
}
const studyIfBare = (Z: Room) => !Z.of('desk').length && study(Z);

function sideboard(Z: Room) {
  const F = Z.F, n = F.items.length;
  const got = F.along('board', F.edges, (e, t, p) => Z.apart(p) - Math.abs(t - e.len / 2) * 0.15 - (K.isDoor(F, e) ? 1 : 0), { top: 1.9, use: 0.6, tries: 12, step: 0.4 });
  if (!got) return false;
  const b = F.items[n];
  Z.lampOn(b, -0.45);
  Z.pick(b, [...Z.home.side, 'pot', 'books'], 0.3);
  picture(Z, got.e, got.t, 1.25);
  return true;
}

function music(Z: Room) {
  const F = Z.F;
  if (!Z.model('piano', 'acad_piano_upright', 'piano')) return false;
  const got = F.along('piano', F.edges, (_e, _t, p) => Z.apart(p), { top: 1.6, use: 0.5, tries: 10, step: 0.4 });
  return !!got;
}

function shelves(Z: Room) {
  const F = Z.F, w = F.sz('shelf')[0];
  return !!F.along('shelf', F.edges, (e, t, p) => Z.apart(p) - Math.abs(K.edgeCost(e, t, w * 2) - w / 2) * 0.2, { w: w * 2, top: 2, need: 2, use: 0.6, tries: 10, more: (p) => [['shelf', K.move(p, 0, w + 0.01)]] });
}

function zones(Z: Room) {
  const { r, F } = Z, a = r.area;
  const cover = Z.had.filter((i) => i.solid).reduce((s, i) => s + i.w * i.d, 0) / a;
  if (a < 40 || (cover > 0.2 && a < 60)) { if (a >= 28 && cover < 0.2) sideboard(Z); return; }
  let left = clamp(Math.round((a - 30) / 15), 1, 5);
  const eats = r.kind === 'living' || Z.of('table', 'cafe_table', 'round_table').length > 0;
  const desk = Z.of('desk').length > 0;
  const order = [...(eats ? [] : [a > 55 ? long : cards]), ...(a > 65 && !desk ? [work] : []), pair, ...shuffle([reading, sideboard, ...(desk ? [] : [studyIfBare]), ...(a > 60 ? [music] : [])], Z.R),
    shelves, ...(a > 80 && r.kind !== 'living' ? [cards] : []), ...(a > 90 ? [sideboard, reading] : [])];
  for (const z of order) {
    if (left <= 0) break;
    if (z(Z)) left--;
  }
  if (a > 60) { F.corner('plant'); if (a > 90) F.corner('plant'); }
}


function picture(Z: Room, e: Edge, t: number, y = 1.2) {
  const have = Z.all.filter((i) => i.kind === 'art').map((i) => i.model?.split('|')[0]);
  const id = shuffle(ART, Z.R).map((m) => `hd_art_${m}`).find((m) => !have.includes(`furn_${m}`));
  if (!id || !Z.model('pic', id, 'art')) return false;
  const s = Z.F.spec('pic')!;
  if (!clearWall(Z, e, t, s.def.size[0], y)) return false;
  if (!Z.F.hang('pic', e, t, y)) return false;
  hold(Z.f.plan, Z.r.i, s.model!);
  return true;
}
function clearWall(Z: Room, e: Edge, t: number, w: number, y: number) {
  const c = Z.F.on(e, t, 0.3), q = itemRect({ x: c.x, z: c.z, w: w + 0.3, d: 0.7, yaw: e.f & 1 ? 0 : Math.PI / 2 });
  return !Z.all.some((i) => i.y + i.h > y - 0.05 && i.y < y + 0.9 && overlaps(itemRect(i), q));
}
function behind(Z: Room, i: Item): [Edge, number] | null {
  if (!square(i)) return null;
  const p = atOf(i);
  for (const e of Z.F.edges) {
    if (e.f !== p.f) continue;
    const o = Z.F.on(e, 0, 0), a = Z.F.on(e, 0, 1), s = Z.F.on(e, 1, 0);
    const back = (p.x - o.x) * (a.x - o.x) + (p.z - o.z) * (a.z - o.z), t = (p.x - o.x) * (s.x - o.x) + (p.z - o.z) * (s.z - o.z);
    if (back > 0 && back < i.d / 2 + 0.35 && t > 0 && t < e.len) return [e, t];
  }
  return null;
}

function touches(Z: Room) {
  const { F, r, R, home } = Z;
  const j = (m: number) => (R() - 0.5) * m;
  for (const t of Z.of('coffee_table')) {
    if (Z.dressed(t)) continue;
    const s = R() < 0.5 ? 1 : -1;
    Z.pick(t, home.coffee, s * 0.15, j(0.08));
    if (t.w > 1 && R() < 0.7) Z.pick(t, ['coffee', 'games', 'pot'], -s * 0.4, j(0.1));
  }
  for (const t of Z.of('table', 'cafe_table', 'round_table')) {
    if (t.h > 0.9 || Z.dressed(t)) continue;
    Z.pick(t, home.table, j(0.15), j(0.1), t.h, 0.8);
    if (t.w >= 1.15 && R() < 0.5) Z.pick(t, ['coffee', 'wine', 'pastry'], 0.38, 0.2);
  }
  for (const t of Z.of('desk')) Z.pick(t, ['books', 'reading', 'coffee'], 0.35, 0.05);
  for (const t of Z.of('cabinet', 'dresser', 'nightstand')) if (t.h < 1.3 && !Z.dressed(t)) Z.pick(t, [...home.side, 'pot'], t.w * 0.25);
  for (const t of Z.of('fireplace')) if (!Z.dressed(t)) Z.pick(t, ['pot', 'books'], (R() < 0.5 ? 1 : -1) * 0.5);

  const counter = shuffle(['microwave', 'prep', 'dishes', 'pantry', 'brewer', 'fruit'], R);
  for (const k of Z.of('kitchen_counter', CUSTOM)) {
    const id = k.model ?? '';
    if (/kitchen_run/.test(id) && k.w > 2) Z.pick(k, counter, -0.68, 0, 0.914, 0.06);
    else if (isIsland(k) && /peninsula/.test(id)) { Z.pick(k, ['fruit', 'prep', 'pastry', 'pot'], -0.55, -0.25, 0.914); Z.pick(k, ['dishes', 'coffee', 'wine'], 0.75, -0.25, 0.914); }
    else if (/counter_run|cabinet_base/.test(id)) Z.pick(k, counter, 0, 0, 0.914, 0.06);
    const at = /kitchen_run/.test(id) && r.h > 2.35 && Z.model('cup', BITS.cupboards) ? behind(Z, k) : null;
    if (at) {
      const w = F.sz('cup')[0], n = Math.min(3, Math.floor(k.w / w));
      for (let i = 0; i < n; i++) {
        const t = at[1] + (i - (n - 1) / 2) * (w + 0.005);
        if (clearWall(Z, at[0], t, w - 0.35, 1.45)) F.hang('cup', at[0], t, 1.45);
      }
    }
  }

  for (const s of Z.of('sofa').filter(square)) {
    const p = atOf(s), o = s.w / 2 + 0.06 + F.sz('side')[0] / 2, first = R() < 0.5 ? 1 : -1;
    for (const g of [first, -first]) {
      const n = F.items.length, q = K.move(p, -s.d / 2 + 0.3, g * o);
      if (Z.of('lamp').some((l) => dist(l, q) < 1)) continue;
      if (F.put([['side', q]])) { Z.lampOn(F.items[n]); break; }
    }
    const at = behind(Z, s);
    if (at) picture(Z, at[0], at[1], 1.2);
    const loose = home.floor[Math.floor(R() * home.floor.length)];
    if (loose) Z.drop(loose, K.move(p, 0.1, -first * (s.w / 2 + 0.4))) || Z.drop(loose, K.move(p, 0.1, first * (s.w / 2 + 0.4)));
  }
  for (const w of Z.of('washer').filter(square)) if (R() < 0.6) Z.drop('basket', K.move(atOf(w), 0, (w.w / 2 + 0.4) * (R() < 0.5 ? 1 : -1)), 0.4);

  const door = F.part.entry ?? r.doors.find((d) => { const o = Z.f.plan.rooms[d.a === r.i ? d.b : d.a]; return d.kind === 'exit' || (o && isCirculation(o.kind)); });
  if (door && R() < 0.75) {
    const n = inward(door, r.i);
    if (Math.max(Math.abs(n[0]), Math.abs(n[1])) > 0.99) for (const g of [1, -1]) {
      const wall = K.move({ x: door.at[0], z: door.at[1], f: K.dirOf(n[0], n[1]) }, 0, g * (door.w / 2 + 0.5)), p = K.move(wall, door.gap + 0.32);
      const keep = F.keep; F.keep = [];
      const ok = inPoly(r.poly, p.x, p.z) && !!F.wallAt(wall.x, wall.z) && Z.drop('shoes', p, 0.3);
      F.keep = keep;
      if (ok) break;
    }
  }

  let more = clamp(Math.round(r.area / 18) - Z.all.filter((i) => i.kind === 'art').length + 1, 1, 4);
  for (const e of shuffle(F.edges.filter((e) => e.len > 2.2), R)) {
    if (more <= 0) break;
    for (const u of shuffle([0.5, 0.3, 0.7], R)) {
      const c = F.on(e, e.len * u, 0.3);
      if (Z.kitchen && inRect(Z.kitchen, c.x, c.z)) continue;
      if (Z.all.some((i) => (i.kind === 'art' || i.kind === 'wall_tv' || i.kind === 'tv') && dist(i, c) < 2.6)) continue;
      if (picture(Z, e, e.len * u)) { more--; break; }
    }
  }
}


function fillOut(f: Floor, npcs: Npc[]) {
  const { plan } = f, rooms = plan.rooms.filter((r) => livable(f, r));
  if (!rooms.length || !f.opts.modelOf) return;
  const by = new Map<number, Item[]>(rooms.map((r) => [r.i, []]));
  for (const i of plan.items) by.get(i.room)?.push(i);
  const floors = new Map<number, Rect>(), added = new Map<number, Item[]>();
  kitchens.set(plan, floors);
  for (const r of rooms) {
    const had = by.get(r.i)!;
    if (!had.some((i) => i.kind === 'sofa' || i.kind === 'armchair' || isCook(i))) continue;
    const k = kitchenFloor(r, had);
    if (k) floors.set(r.i, k);
    if ((f.opts.density ?? 1) < 0.8) continue;
    const Z = new Room(f, r, had, npcs.filter((n) => n.room === r.i), k);
    zones(Z);
    touches(Z);
    if (Z.F.items.length) added.set(r.i, Z.F.items);
  }
  if (!added.size) return;
  const before = plan.items, was = plan.reach;
  const relay = () => {
    plan.items = [...before, ...[...added.values()].flat()];
    for (let k = 0; k < plan.block.length; k++) if (plan.block[k] === 2) plan.block[k] = 0;
    stamp(plan);
    return plan.flood(plan.starts());
  };
  if (![...added.values()].some((l) => l.some((i) => i.solid))) { plan.items = [...before, ...[...added.values()].flat()]; return; }
  let got = relay();
  const cut = () => { for (let k = 0; k < got.length; k++) if (was[k] && !got[k] && !added.has(plan.cellRoom[k])) return true; return false; };
  if (cut()) {
    const soften = (l: Item[]) => l.filter((i) => !i.solid && !(i.y > 0.3 && i.y < 1.4 && l.some((h) => h.solid && inRect(itemRect(h), i.x, i.z))) && i.kind !== 'rug' && !i.seat);
    const all = [...added].filter(([, l]) => l.some((i) => i.solid));
    for (const [i, l] of all) added.set(i, soften(l));
    for (const [i, l] of all.slice(0, 8)) { added.set(i, l); got = relay(); if (cut()) added.set(i, soften(l)); }
    got = relay();
  }
  plan.reach = got;
  for (const i of added.keys()) {
    const r = plan.rooms[i], k = plan.grid.idx(r.spot[0], r.spot[1]);
    if (k >= 0 && got[k]) continue;
    const c = rCenter(r.inner);
    r.spot = plan.spotNear(c[0], c[1], r.i, Math.max(rw(r.box), rd(r.box))) ?? r.spot;
  }
}

export const pass: Pass = {
  everywhere: true,
  people(f, npcs) { fillOut(f, npcs); },
  draw(f, st) {
    const seed = hash(f.b.id);
    for (const [i, q] of kitchens.get(f.plan) ?? []) layKitchenFloor(st, f.plan.rooms[i], q, seed);
  },
};

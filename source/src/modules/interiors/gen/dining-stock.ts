import { makeRng } from '../../../core/load.ts';
import { CATALOG, itemKind, knownKind, vocab, type ItemDef } from '../catalog.ts';
import type { FurnishOpts, Item } from '../furnish.ts';
import { isSelfServe, type Choice } from '../match.ts';
import type { Plan, PRoom } from '../plan.ts';
import { stockEatery } from '../fix/eateries-stock.ts';
import { eateryOf, isService, type Eatery, type Service } from './dining.ts';

type Got = NonNullable<ReturnType<NonNullable<FurnishOpts['modelOf']>>>;

export interface Ware { kind: string; src: string; def: ItemDef; w: number; h: number; d: number; top: number; model?: string; local: boolean;   till: number }

const SELF = /^(self_(serve|checkout|pour)\w*|condiment_station)$/;
const com = (id: string) => `furn_com_${id}`;
const kin = (id: string) => [com(id), `furn_hd_var_com_${id}_a`, `furn_hd_var_com_${id}_b`];

const SETS: Record<Service, { chairs: string[]; two: string[]; booths: string[]; art: string[]; on: string[] }> = {
  sit: { chairs: ['furn_com_chair_wood_slat', 'furn_com_chair_bistro', 'furn_hd_var_com_chair_bistro_a', 'furn_hd_var_com_chair_bistro_b', 'furn_hd_var_com_chair_metal_cafe_b'], two: [...kin('table_two_top'), ...kin('table_bistro_round')], booths: [com('booth_restaurant'), 'furn_hd_var_com_booth_double_a'], art: ['cafe_still_life', 'cafe_tulips', 'cafe_citrus', 'bar_farm_sunset', 'home_cranes', 'home_good_company'], on: ['cafe_condiments'] },
  quick: { chairs: [...kin('chair_metal_cafe'), com('chair_wood_slat')], two: kin('table_two_top'), booths: kin('booth_double'), art: ['cafe_citrus', 'cafe_sidewalk', 'bar_night_street', 'cafe_tulips'], on: ['cafe_condiments', 'cafe_condiments', 'cafe_takeaway'] },
  cafe: { chairs: [...kin('chair_bistro'), com('chair_wood_slat')], two: [...kin('table_bistro_round'), ...kin('table_two_top')], booths: ['furn_hd_var_com_booth_double_b', com('booth_restaurant')], art: ['cafe_latte', 'cafe_coffee_hills', 'cafe_caffe', 'cafe_sidewalk', 'cafe_tulips'], on: ['cafe_latte', 'cafe_takeaway', 'cafe_latte'] },
  sweets: { chairs: [...kin('chair_shell').slice(1), ...kin('chair_bistro')], two: kin('table_bistro_round'), booths: ['furn_hd_var_com_booth_double_b', com('booth_double')], art: ['cafe_berries', 'cafe_tulips', 'cafe_citrus', 'home_bouquet'], on: ['cafe_takeaway', 'cafe_latte'] },
};

function ware(kind: string, src: string, m: Got | null | undefined): Ware {
  const def = m?.def ?? CATALOG[kind], [w, h, d] = def.size, x = ((m as Partial<Choice> | null | undefined)?.e?.extra ?? {}) as Record<string, unknown>;
  const said = Number(x.surface_height_m), staff = (x.anchors as Record<string, { position?: number[] }> | undefined)?.anchor_staff?.position?.[0] ?? 0;
  const flat = (/^(cafe_table|table|high_table|round_table)$/.test(kind) && h < 1.25) || (kind === 'prep_table' && !m);
  return { kind, src, def, w, h, d, top: said > 0.4 && said < 1.3 ? said : flat ? h : 0, model: m?.key, local: !!m?.local, till: Math.abs(staff) < w / 2 ? staff : 0 };
}
const sized = (w: Ware, width: number, depth = w.d): Ware => ({ ...w, w: width, d: depth, def: w.model ? w.def : { ...w.def, size: [width, w.h, depth] } });

export class Pantry {
  o: FurnishOpts; r: PRoom; e: Eatery; R: () => number;
  wants: string[];
  counted = new Map<string, { src: string; n: number }>();
  low: boolean;

  constructor(o: FurnishOpts, r: PRoom, e: Eatery, wants: string[]) {
    this.o = o; this.r = r; this.e = e; this.low = (o.density ?? 1) < 0.8;
    this.R = makeRng(29, `pantry:${o.building ?? ''}:${e.owner}`);
    const space = r.src.space;
    for (const p of space?.furniture ?? []) {
      const src = vocab(p.kind), k = knownKind(src) ?? (o.knows?.(src, r) ? null : itemKind(src));
      if (!k || (p.asset && space?.derived)) continue;
      const c = this.counted.get(k);
      this.counted.set(k, { src: c?.src ?? src, n: (c?.n ?? 0) + (p.count ?? 1) });
    }
    this.wants = [...new Set([...wants.map(vocab), ...[...this.counted.values()].map((c) => c.src)])];
    stockEatery(this);
  }

  has(re: RegExp) { return this.wants.some((w) => re.test(w)); }
  asks(kind: string) { return this.wants.find((w) => knownKind(w) === kind); }
  count(kind: string) { return this.counted.get(kind)?.n; }
  pick<T>(l: T[]): T { return l[Math.floor(this.R() * l.length)]; }

  private choose(kind: string, src: string) { return this.o.modelOf?.(kind, src, this.r, 0) ?? null; }
  usual(kind: string, src = this.counted.get(kind)?.src ?? this.asks(kind) ?? kind): Ware {
    const m = this.choose(kind, src);
    return isSelfServe(src) && !m?.local ? ware(kind, src, this.choose('counter', 'service_counter')) : ware(kind, src, m);
  }
  exact(kind: string, id: string, src = kind): Ware | null {
    const m = this.choose(kind, id);
    return m && m.key.split('|')[0] === id ? ware(kind, src, m) : null;
  }
  named(src: string, kind = knownKind(src) ?? itemKind(src) ?? 'custom'): Ware | null {
    const m = this.o.knows?.(src, this.r) ? this.choose('custom', src) : null;
    return m ? ware(kind, src, m) : null;
  }
  own(test: (w: string, k: string | null) => boolean, kind?: string): Ware | null {
    for (const w of this.wants) {
      const k = knownKind(w);
      if (!test(w, k)) continue;
      const m = this.choose(kind ?? k ?? 'custom', w) ?? this.choose('custom', w);
      if (m?.local) return ware(kind ?? k ?? itemKind(w) ?? 'custom', w, m);
    }
    for (const k of kind ? [kind] : []) { const m = this.choose(k, k); if (m?.local) return ware(k, k, m); }
    return null;
  }
  best(kind: string, ids: string[], src = kind): Ware {
    const mine = this.own((_, k) => k === kind, kind);
    if (mine) return mine;
    const sp = this.r.src.space;
    if (sp && !sp.derived && sp.furniture?.some((q) => q.asset && (knownKind(q.kind) ?? itemKind(q.kind)) === kind)) return this.usual(kind);
    const start = Math.floor(this.R() * ids.length);
    for (let i = 0; i < ids.length; i++) { const w = this.exact(kind, ids[(start + i) % ids.length], src); if (w) return w; }
    return this.usual(kind);
  }


  trade(): Ware | null {
    const t = this.e.text;
    if (/boba|bubble.?tea|milk.?tea/.test(t)) return this.named('boba_counter');
    if (/\bpok[eé]/.test(t)) return this.named('poke_counter');
    return /sushi/.test(t) && !this.asks('bar_counter') ? this.named('sushi_counter') : null;
  }
  counters(): Ware[] {
    const own = this.own((w) => isService(w) && w !== 'host_stand' && knownKind(w) !== 'reception', 'counter') ?? this.trade();
    const till = this.best('counter', [com('counter_service')]);
    const line = this.e.service === 'quick' && (this.has(/serving_counter|food_stall/) || /fast_casual/.test(this.e.text) && /bowl|wrap|deli|sandwich|burrito|taco|mexican|mediterranean|salad/.test(this.e.text));
    const list: Ware[] = [];
    if (own && own.def.y === undefined) list.push({ ...own, kind: own.kind === 'custom' ? 'counter' : own.kind });
    if (line) list.push({ ...this.best('serving_counter', kin('serving_line'), 'serving_counter'), kind: 'counter' });
    const plain = till.def.y === undefined ? till : this.usual('counter', 'counter');
    if (plain.model && !own && !line && this.r.area > 60 && plain.w < 2.4) { const g = this.r.area > 120 ? 1.45 : 1.3; list.push({ ...sized(plain, plain.w * g), till: plain.till * g }); }
    else if (!plain.model && !own && this.r.area > 100) list.push(sized(plain, 3.6));
    list.push(plain);
    return this.shorter(list);
  }
  shorter(list: Ware[]): Ware[] {
    const out = [...new Map(list.map((w) => [`${w.kind}${w.model}${w.w}`, w])).values()];
    for (const w of out.slice()) if (w.model && w.def.size[0] > 2.6 && (w.kind === 'counter' || w.kind === 'bar_counter')) {
      const small = this.exact(w.kind, com(w.kind === 'bar_counter' ? 'bar_counter' : 'counter_service'), w.src);
      if (small && !out.some((q) => q.model === small.model)) out.push(small);
    }
    const last = out[out.length - 1];
    if (!last.model && last.w > 1.8) out.push(sized(last, 1.7, Math.min(last.d, 0.75)));
    else if (last.model) out.push(sized(last, last.w * 0.7, last.d * 0.9));
    if (last.model) out.push(sized(ware(last.kind === 'bar_counter' ? 'bar_counter' : 'counter', last.src, null), 1.3, 0.65));
    else out.push(sized(last, 1.2, 0.6));
    return out;
  }
  bar(): Ware[] { return this.shorter([this.own((_, k) => k === 'bar_counter', 'bar_counter') ?? this.exact('bar_counter', com(this.r.area > 90 ? 'bar_counter_long' : 'bar_counter')) ?? this.usual('bar_counter')]).slice(0, -1); }
  host(): Ware { return this.named('host_stand', 'custom') ?? sized(ware('counter', 'host_stand', null), 0.9, 0.55); }
  screen(): Ware | null { const p = this.usual('wall_tv'); return p.def.y !== undefined ? p : null; }

  drinks(): Ware {
    const own = this.own((w, k) => !isService(w) && k !== 'back_bar' && /beverage|drink|soda/.test(w));
    if (own) return own;
    const w = this.exact('cooler', this.pick(kin('drink_dispenser')), 'beverage_station') ?? this.exact('cooler', com('drink_dispenser'), 'beverage_station');
    return w ?? ware('serve_station', 'beverage_station', null);
  }
  helpsSelf(p: Ware) {
    const e = p.local ? (this.choose('custom', p.src) as Partial<Choice> | null)?.e : undefined, said = `${p.src} ${e?.name ?? ''} ${(e?.tags ?? []).join(' ')}`.toLowerCase();
    if (/self.?serve|self.?pour/.test(said)) return true;
    if (/tap_wall|equipment|kitchen_counter|staff/.test(said)) return false;
    return this.e.service === 'quick' && this.e.part !== 'serve';
  }
  selfServe(): Ware[] {
    const out: Ware[] = [];
    for (const w of this.wants) if (SELF.test(w)) { const p = this.named(w, 'custom'); if (p && p.def.y === undefined && !out.some((q) => q.model === p.model)) out.push(p); }
    const coffee = this.e.service === 'cafe' && this.e.part === 'whole' && this.has(/coffee_bar/) && this.r.area > 70 ? this.exact('kitchen_counter', com('coffee_bar'), 'coffee_station') : null;
    return coffee ? [...out, coffee] : out;
  }
  galley(bar: boolean): Ware[] {
    const out: Ware[] = [];
    const own = this.own((w, k) => k === 'kitchen_counter' || k === 'back_bar' || w === 'tap_wall');
    if (own) out.push(own);
    else if (bar || this.asks('back_bar')) out.push(this.usual('back_bar'));
    for (const w of this.wants) {
      const k = knownKind(w);
      if (k === 'stove' || k === 'prep_table' || k === 'fridge') out.push(this.best(k, k === 'stove' ? [com('range_commercial')] : k === 'prep_table' ? [com('prep_table')] : [], w));
    }
    if (!own && !bar && !out.some((w) => w.kind === 'prep_table')) out.push(this.r.area < 100 ? this.best('prep_table', [com('prep_table')]) : this.best('kitchen_counter', ['furn_hd_dining_back_counter']));
    return out.filter((w) => w.h < this.r.h - 0.05 && w.def.y === undefined && w.d < 1.3);
  }
  pastry(): Ware | null {
    const own = this.own((w, k) => k === 'display_case' || /dessert_case|pastry/.test(w), 'display_case');
    return own ?? this.exact('display_case', com('pastry_case'), 'pastry_case') ?? (this.asks('display_case') ? this.usual('display_case') : null);
  }
  machine(): Ware | null { return this.named('espresso_machine', 'custom'); }


  chair(): Ware { return this.best('chair', SETS[this.e.service].chairs); }
  stool(): Ware { return this.best('stool', kin('stool_bar')); }
  two(): Ware { return this.best('cafe_table', SETS[this.e.service].two); }
  pot(): Ware | null { return /hot.?pot|shabu/.test(this.e.text) ? this.named('hotpot_table', 'table') : null; }
  four(): Ware {
    const w = this.pot() ?? this.best('table', [com('table_four_top')]);
    return w.model || w.w < 1.2 ? w : sized(w, 0.95, 0.9);
  }
  long(): Ware {
    return this.best('table', [com('table_communal')]);
  }
  high(): Ware { return this.best('high_table', kin('table_high')); }
  round(): Ware { return this.usual('round_table'); }
  booth(): Ware { return this.best('booth', SETS[this.e.service].booths); }
  bin(): Ware { return this.best('trash', ['furn_acad_trash_bin']); }
  art(): Ware[] { return this.low ? [] : SETS[this.e.service].art.map((a) => this.exact('art', `furn_hd_art_${a}`)).filter((w): w is Ware => !!w); }
  settings(wine: boolean): Ware[] {
    if (this.low) return [];
    return (wine ? ['bar_wine', 'bar_pints'] : SETS[this.e.service].on).map((c) => this.exact('custom', `furn_hd_clutter_${c}`, 'table_setting')).filter((w): w is Ware => !!w);
  }
  topping(): Ware | null {
    return this.low ? null : this.exact('custom', `furn_hd_clutter_cafe_${this.e.service === 'cafe' ? 'counter_cups' : this.e.service === 'sweets' ? 'pastry_board' : 'condiments'}`, 'counter_top');
  }

  item(p: Ware, x: number, z: number, yaw: number, tint: number, y = 0): Item {
    const h = Math.min(p.h, this.r.h - 0.02 - (y > 1.3 ? y : 0));
    return { kind: p.kind, src: p.src, x, z, y, yaw, w: p.w, h, d: p.d, solid: !p.def.ghost && h > 0.3 && y < 1 && !p.def.hang, tint, room: this.r.i, seat: p.def.seat, model: p.model, parts: p.w === p.def.size[0] ? p.def.parts : undefined };
  }

  handles(w: string) { return arranged(w); }
}

const HANDLED = new Set(['counter', 'serving_counter', 'reception', 'bar_counter', 'back_bar', 'kitchen_counter', 'stove', 'prep_table', 'fridge', 'cooler', 'display_case', 'table', 'cafe_table', 'high_table', 'round_table', 'chair', 'stool', 'booth', 'sofa', 'armchair', 'coffee_table', 'bench', 'vending', 'menu', 'atm', 'trash', 'tv']);

function arranged(w: string) {
  const v = vocab(w), k = knownKind(v);
  return isService(v) || /^(espresso_machine|beverage_station|soft_serve|pizza_oven|salad_bar|tap_wall|trash_bin)$/.test(v) || SELF.test(v) || (!!k && HANDLED.has(k));
}

export const provided = (plan: Plan, r: PRoom, o: FurnishOpts, src: string) => !!r.src.space?.derived && arranged(src) && !!eateryOf(plan, r, o);

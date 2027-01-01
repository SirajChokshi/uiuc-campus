import { variantAllowed } from '../peaceful-friendly/variants.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { CATALOGS, ITEMS, type Buff, type Item, type Perk, type ShopKind, type ShopSource } from '../goods.ts';
import { underLock } from '../../../core/seamless/lock.ts';
import { dist } from '../graph.ts';
import { giveBack } from '../play-world/gigs/rental.ts';
import { shopMenu, text, type ShopMenu } from '../menu.ts';
import type { Shop, Sites } from '../sites.ts';

const FUN: Buff = { name: 'In good spirits', seconds: 150, stamina: 3 };
const CALM: Buff = { name: 'Unwound', seconds: 180, health: 0.4, stamina: 2.5 };
const FED: Buff = { name: 'Well fed', seconds: 150, health: 0.6, stamina: 1.5 };
const PUMPED: Buff = { name: 'Pumped', seconds: 240, stamina: 5 };
const pastime = (id: string, name: string, price: number, buff = FUN): Item => ({ id: `care_${id}`, name, price, health: 5, stamina: 40, buff });
const perk = (p: Perk, name: string, price = ITEMS.get(`perk_${p}`)!.price): Item => ({ id: `perk_${p}`, name, price, perk: p });
const eat = (id: string, name: string, price: number, health: number, stamina: number, buff?: Buff): Item => ({ id, name, price, health, stamina, buff });
const std = (id: string) => ITEMS.get(id)!;

export interface Trade { label: string; items: Item[];   rentals?: boolean }

const about = (b: ShopSource) => `${text(b.subcategory)} ${b.brand ?? ''} ${b.name}`.toLowerCase().replace(/[_-]+/g, ' ');
const RETAIL = new Set<ShopKind>(['books', 'apparel', 'sports', 'electronics', 'general']);
const BIKE = /bicycle|\bbike|bike ?shop|cycl(e|ing)/;

export function tradeOf(kind: ShopKind, b: ShopSource): Trade | undefined {
  const t = about(b), sub = text(b.subcategory).toLowerCase();
  if (kind === 'grocery') {
    if (/butcher|meat/.test(sub)) return /deli/.test(t)
      ? { label: 'Butcher & deli', items: [eat('delisub', 'Deli sandwich', 11, 50, 30, FED), std('sandwich')] }
      : { label: 'Butcher shop', items: [eat('sausage', 'Grilled sausage', 7, 35, 20, FED), eat('eggs', 'Hard-boiled eggs', 4, 20, 20)] };
    return undefined;
  }
  if (kind === 'gym') {
    if (/yoga/.test(t)) return { label: 'Yoga studio', items: [pastime('yoga', 'Yoga class', 10, CALM)] };
    if (/boxing/.test(t) && variantAllowed('indoors', 'boxing')) return { label: 'Boxing gym', items: [pastime('boxing', 'Boxing class', 10, PUMPED), std('shake')] };
    if (/boulder|climb/.test(t)) return { label: 'Climbing gym', items: [pastime('climb', 'Climbing session', 10, PUMPED)] };
    if (/jiu|martial|karate|judo|taekwondo/.test(t) && variantAllowed('indoors', 'spar')) return { label: 'Martial arts school', items: [pastime('spar', 'Sparring class', 10, PUMPED)] };
    return undefined;
  }
  if (!RETAIL.has(kind)) return undefined;
  if (/comic/.test(t)) return { label: 'Comic shop', items: [pastime('comic', 'Read a new comic', 5), pastime('graphic', 'Browse a graphic novel', 12, CALM)] };
  if (/video game|retro.*game|arcade/.test(t)) return { label: 'Video game store', items: [pastime('arcade', 'Play a round of arcade games', 5), pastime('retro', 'Retro console session', 10, PUMPED)] };
  if (/\bgames?\b|hobby|tabletop/.test(t)) return { label: 'Game store', items: [pastime('board', 'Join a board game', 6), pastime('cards', 'Open a booster pack', 8, CALM)] };
  if (BIKE.test(t)) return { label: 'Bike shop', rentals: true, items: [perk('fitness', 'Cycling shoes'), perk('tips', 'Courier panniers')] };
  if (/gift|souvenir|craft/.test(sub) && !/apparel|cloth/.test(sub)) return { label: 'Gift shop', items: [perk('guide', 'Local guidebook')] };
  if (/computer|\bpc\b|phone/.test(sub) || (kind === 'electronics' && /computer|phone/.test(t))) return { label: 'Computer store', items: [perk('camera', 'Digital camera')] };
  if (kind === 'books') {
    if (/used|second ?hand|antiquarian/.test(t)) return { label: 'Used bookstore', items: [pastime('read', 'Settle in with a paperback', 5, CALM), perk('guide', 'Secondhand guidebook', 50)] };
    return undefined;
  }
  if ((kind === 'apparel' || kind === 'sports') && sub && !/shoe|sneaker|running|athletic|sporting|outdoor|department/.test(sub)) {
    if (/fan|spirit|gameday|college|nil\b/.test(t)) return { label: 'Fan store', items: [perk('tips', 'Team backpack')] };
    if (/thrift|vintage|second ?hand/.test(t)) return { label: 'Thrift shop', items: [perk('fitness', 'Pre-loved sneakers', 90), perk('tips', 'Vintage backpack', 80)] };
    if (/\bhats?\b/.test(sub)) return { label: 'Hat shop', items: [pastime('hat', 'Hat fitting', 8)] };
    return { label: 'Clothing store', items: [pastime('fit', 'Try on a new outfit', 10), perk('tips', 'Messenger bag')] };
  }
  return undefined;
}

export const tradeName = (s: Shop) => tradeOf(s.kind, s.business)?.label ?? CATALOGS[s.kind].label;

export function stockUp(shops: readonly Shop[]) {
  for (const s of shops) {
    const t = tradeOf(s.kind, s.business);
    if (!t) continue;
    const m: ShopMenu = shopMenu(s.kind, s.business);
    const own = s.kind === 'gym' ? m.entries.filter((e) => e.local) : [];
    const rest = own.length ? t.items.filter((i) => i.id === 'shake') : t.items;
    const notes = s.kind === 'gym' ? m.notes : (Array.isArray(s.business.offerings) ? s.business.offerings : []).map(text).filter(Boolean).map((n) => n[0].toUpperCase() + n.slice(1));
    s.menu = { entries: [...own, ...rest.map((item) => ({ item, local: false }))], notes, about: m.about };
  }
}

const RENTALS = [{ kind: 'bike', name: 'Rent a bike', price: 15 }, { kind: 'scooter', name: 'Rent a scooter', price: 10 }] as const;
let rented: Vehicle | null = null;
const FIRST = new WeakSet<MenuItem>();
export const rentalsFirst = (items: MenuItem[]) => [...items.filter((i) => FIRST.has(i)), ...items.filter((i) => !FIRST.has(i))];

export function rentals(ctx: Ctx, sites: Sites, eco: { pay(a: number, why: string): boolean; hud: { toast(t: string, s?: number): void } }, list: readonly Shop[]): MenuItem[] {
  const s = list.find((q) => tradeOf(q.kind, q.business)?.rentals), { vehicles: V, player: P, interiors: I } = ctx.services;
  if (!s || !V) return [];
  const inside = () => !!I?.inside;
  const hand = (kind: 'bike' | 'scooter', price: number) => {
    const here: XZ = [P.position.x, P.position.z], from = dist(here, s.at) < 40 ? here : s.at;
    let at: XZ | undefined;
    for (let k = 0; k < 8 && !at; k++) { const q = sites.nearby(from, 2.5, 6, P.yaw + k * 0.8); if (!sites.blocked(q, 1) && !V.near(q[0], q[1], 2).length) at = q; }
    at ??= sites.open(from, 20, 1);
    if (ctx.state.money < price) { eco.hud.toast('Not enough money', 2); return; }
    let v: Vehicle | null = null;
    try { v = V.spawn(kind, at[0], at[1], P.yaw + Math.PI / 2, { owner: 'rental', driver: 'none' }) ?? null; } catch (e) { console.warn('[activities] rental', e); }
    if (!v) { eco.hud.toast('No rides free right now', 2); return; }
    eco.pay(price, kind === 'bike' ? 'Bike rental' : 'Scooter rental');
    if (rented && V.all.includes(rented) && rented !== P.vehicle && !giveBack(ctx, rented)) V.remove(rented);
    rented = v;
    eco.hud.toast(`Your ${kind} is waiting outside ${s.business.name}`, 3);
  };
  const rows: MenuItem[] = RENTALS.map((r) => ({ label: `${r.name} — $${r.price}`, detail: inside() ? 'Waiting for you outside' : 'Waiting right beside you', disabled: ctx.state.money < r.price,
    run: () => { if (inside()) void underLock(ctx, 'interior', () => I.exit()).then(() => hand(r.kind, r.price), (e) => console.warn('[activities] exit', e)); else hand(r.kind, r.price); } }));
  for (const r of rows) FIRST.add(r);
  return rows;
}

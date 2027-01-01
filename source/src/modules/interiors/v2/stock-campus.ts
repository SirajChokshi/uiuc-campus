
import type { XZ } from '../../../core/data.ts';
import type { Dressed } from '../gen/brands-layout.ts';
import type { Wared } from '../gen/wares.ts';
import { clamp, edgeDist, inPoly, rCenter } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { covered, dist, square, type Group } from './fill-floor.ts';
import type { Floor } from './pass.ts';
import { inwardOf } from '../gen/spacing.ts';
import { heldFor } from './tpl-shops-held.ts';
import { built, fillable, kept } from './stock-fill.ts';
import type { Line } from './stock-goods.ts';
import { Site, add, dot, faceOf, open, pos, r2, slab, turn, what } from './stock-layout.ts';

type Size = [number, number, number];
const NAVY = 0x1c2f58;

export const isSpirit = (text: string) => /gameday|game day|fan ?(store|shop|apparel|gear)|\bnil\b|colleg(e|iate)|campus (apparel|wear|gear|merch|ink)|illini (gear|apparel)|team (apparel|store|wear)|spirit wear|sportsworld|custom apparel|apparel printing|screen ?print|t-shirt/.test(text);
export const isPantry = (text: string) => /convenience|food|grocer|pantry|deli|market/.test(text);

const swapIn = (it: Wared, w: string, l: Line, c: number, kind: string, s: Size, text = '', t = 0): Wared => ({ ...built(w, l, c, kind, s, `:${text}`), x: it.x, z: it.z, yaw: it.yaw, room: it.room, tint: t % 12 });
const isCounter = (i: Wared) => i.kind === 'counter' && i.y < 0.3;
const under = (r: PRoom, most: number) => r2(Math.min(most, r.h - Math.max(0.8, clamp(r.h * 0.14, 0.4, 0.8) + 0.35)));

function clearCounter(L: Site, c: Wared | undefined, ahead = 1.4) {
  if (!c) return;
  const F = faceOf(c);
  L.holds.push(slab(pos(c), F, c.d / 2 + ahead / 2, c.w + 0.6, ahead), slab(pos(c), F, -(c.d / 2 + 0.6), c.w + 0.4, 1.2));
}
function clearWays(L: Site, mid = 0.9) {
  L.holds.push(slab(L.entry, L.into, 1.2, 2.2, 2.4));
  const [x, z] = rCenter(L.r.inner);
  L.holds.push({ x0: x - mid, x1: x + mid, z0: z - mid, z1: z + mid });
}
const across = (r: PRoom): XZ => (r.inner.x1 - r.inner.x0 > r.inner.z1 - r.inner.z0 ? [0, 1] : [1, 0]);

function spread(L: Site, make: (k: number) => Group | null, most: number, gap: number, wall: number, face: XZ = across(L.r)) {
  let n = 0;
  const pitch = 2.6;
  for (let miss = 0; n < most && miss < 2;) {
    const g = make(n);
    const put = L.seek(g, [face], (p) => {
      const o = (v: number) => { const m = (((v % pitch) + pitch) % pitch); return Math.min(m, pitch - m); };
      const room = Math.min(4, ...L.G.sp.groups.map((q) => Math.hypot(Math.max(q.box.x0 - p[0], p[0] - q.box.x1, 0), Math.max(q.box.z0 - p[1], p[1] - q.box.z1, 0))));
      return (o(p[0]) + o(p[1])) * 1.5 - room;
    }, gap, wall, 0.4);
    if (put) n++; else miss++;
  }
  return n;
}

export const isMannequin = (i: Wared) => /com_mannequin|^shop:form:/.test(what(i));

function forms(L: Site, most: number, look = '') {
  const r = L.r, put: XZ[] = [];
  const aside = (p: XZ) => dist(p, rCenter(r.inner)) > 2.5 && r.doors.every((d) => dist(p, d.at) > d.w / 2 + 1.0)
    && !(Math.abs(dot(p, turn(L.into)) - dot(L.entry, turn(L.into))) < 1.6 && dot(p, L.into) - dot(L.entry, L.into) < 8) && put.every((o) => dist(o, p) > 1.5);
  const make = () => L.fx('form', 'display_table', [0.6, 1.7, 0.5], look, (r.i + put.length) % 12);
  for (const w of r.windows.slice().sort((m, n) => dist(m.at, L.entry) - dist(n.at, L.entry))) {
    if (put.length >= most) break;
    const f = square(inwardOf(w, r.i));
    for (const o of [0, 0.8, -0.8]) {
      const p = add(w.at, f, 0.6, o);
      if (inPoly(r.poly, p[0], p[1]) && aside(p) && L.at(L.g(make()), p, f, 0.4)) { put.push(p); break; }
    }
  }
  while (put.length < most) {
    const got = L.wall(make(), { near: add(L.entry, L.into, 3), front: 0.8, gap: 0.3 }, aside);
    if (!got) break;
    put.push(got.p);
  }
}

export function redress(f: Floor, r: PRoom, items: Wared[], q?: Dressed): Wared[] | undefined {
  const old = items.filter(isMannequin);
  if (!old.length || r.kind !== 'shop' || kept(f) || Array.isArray(r.src.furniture)) return undefined;
  const look = isSpirit(`${r.src.name ?? ''} ${r.src.use ?? ''} ${q?.brand.id ?? ''}`.toLowerCase()) || r.look?.set === 'merch' ? 'spirit' : '';
  if (!q && heldFor(f.plan, r) === 'beauty supply') return items.filter((i) => !isMannequin(i));
  if (q || !fillable(f, r, items)) {
    let k = 0;
    return items.flatMap((i) => (!isMannequin(i) ? [i] : edgeDist(r.poly, i.x, i.z) > 3 && dist(pos(i), rCenter(r.inner)) < 3 ? [] : k++ % 2 ? [] : [swapIn(i, 'form', 'cloth', NAVY, 'display_table', [0.6, 1.7, 0.5], look, k)]));
  }
  const L = new Site(f, r, items.filter((i) => !isMannequin(i)), NAVY, 'cloth', undefined, 1.0);
  clearCounter(L, items.find(isCounter), 1.2);
  forms(L, r.area > 200 ? 3 : 2, look);
  return L.items;
}

const SECTIONS = ['T-Shirts', 'Hoodies', 'Jerseys', 'Game Day', 'Sweatshirts', 'New Arrivals'];

export function spirit(f: Floor, r: PRoom, items: Wared[], text: string, q?: Dressed): Wared[] | undefined {
  if (r.area < 30 || r.area > 400 || !fillable(f, r, items)) return undefined;
  const c = q && q.brand.id !== 'gameday-spirit' ? q.brand.c[0] : NAVY;
  const rack = (i: Wared) => i.kind === 'clothes_rack' || /^(rack@|garments~)/.test(what(i));
  const table = (i: Wared) => /com_display_table|^pile@|^island~cloth|^stock:(aisle|table):cloth/.test(what(i));
  const shelf = (i: Wared) => /^shelving~cloth|^stock:shelf:cloth/.test(what(i));
  if (items.filter(rack).length < 2) return undefined;
  const custom = /custom|print|promotional|\bnil\b/.test(text);
  const counter = items.find(isCounter);
  const desk = (i: Wared) => (i === counter && /com_counter_retail/.test(what(i)) ? swapIn(i, 'spiritdesk', 'cloth', c, 'counter', [i.w, 1, Math.max(i.d, 0.65)], custom ? 'Order Here' : 'Checkout') : i);
  const H = under(r, 2.3);

  const keep = items.filter((i) => !rack(i) && !table(i) && !shelf(i) && !isMannequin(i) && !/^(art|mirror|plant)$/.test(i.kind)).map(desk);
  const L = new Site(f, r, keep, c, 'cloth', q?.door, 1.0);
  clearCounter(L, counter);
  const home = counter ? pos(counter) : add(L.entry, L.into, 20);
  if (custom) {
    const press = L.fx('press', 'display_table', [2.0, 0.9, 0.8]);
    L.wall(press, { near: add(L.entry, L.into, 9), front: 1.1, score: (_, F) => dot(F, L.into) * 3 }) ?? L.wall(press, { near: home, front: 1.0 });
  }
  L.wall(L.fx('capwall', 'wall_shelf', [1.8, H, 0.45]), { near: add(L.entry, L.into, 6) });
  forms(L, 2, 'spirit');
  if (r.area > 140) L.wall(L.fx('capwall', 'wall_shelf', [1.8, H, 0.45], 'Souvenirs', 3), { near: home });
  const names = custom ? ['Custom Tees', 'Team Orders', 'Your Name & Number', ...SECTIONS.slice(3)] : SECTIONS;
  let walls = L.line((k) => L.fx('spiritwall', 'wall_shelf', [2.2, H, 0.5], k % 2 ? '-' : names[(k >> 1) % 6], (k >> 1) % 6 + (k % 2) * 6), 2.2, 0.5, 12, 1.0);
  walls += L.line((k) => L.fx('spiritwall', 'wall_shelf', [1.4, H, 0.5], '-', (k + 3) % 6), 1.4, 0.5, 4, 1.0);
  clearWays(L, 0.6);
  const mix = [(k: number) => L.fx('spirittable', 'display_table', [1.6, 0.9, 1.0], '', k % 4), (k: number) => L.fx('fourway', 'clothes_rack', [1.1, 1.5, 1.1], '', k % 4),
    (k: number) => L.fx('spirittable', 'display_table', [1.6, 0.9, 1.0], '', (k + 1) % 4), (k: number) => L.fx('spiritrail', 'clothes_rack', [1.5, 1.5, 0.6], '', k % 4)];
  const n = spread(L, (k) => L.g(mix[k % 4](k)), clamp(Math.round(r.area / 11), 2, 18), 1.1, 1.1);
  if (walls + n < 4) return undefined;
  return L.items;
}

const FOOD: [string, string, Line][] = [['snacks', 'Snacks', 'snacks'], ['pantry', 'Grocery', 'snacks'], ['candy', 'Candy', 'snacks'], ['snacks', 'Chips', 'snacks'], ['clean', 'Household', 'household'], ['cold', 'Health', 'remedies']];

export function pantry(f: Floor, r: PRoom, items: Wared[]): Wared[] | undefined {
  if (!fillable(f, r, items)) return undefined;
  const aisles = items.filter((i) => i.fix?.startsWith('aisle~')), walls = items.filter((i) => i.fix?.startsWith('shelving~'));
  if (aisles.length + walls.length < 4) return undefined;
  const c = 0x9a2e28, counter = items.find(isCounter), probe = new Site(f, r, [], c, 'snacks');
  const near = (l: Wared[], share: number) => l.slice().sort((m, n) => dist(pos(m), probe.entry) - dist(pos(n), probe.entry)).slice(0, Math.round(l.length * share));
  const to = new Map<Wared, Wared>();
  const food = near(aisles, 0.6);
  food.forEach((i, k) => { const [rg, say, l] = FOOD[k % 6]; to.set(i, swapIn(i, 'gondola', l, c, 'gondola', [i.w, i.h, i.d], `${rg}|${say}`, k)); });
  near(walls, 0.4).forEach((i, k) => { const [rg, say, l] = FOOD[(k + 3) % 6]; to.set(i, swapIn(i, 'wall', l, c, 'wall_shelf', [i.w, i.h, i.d], `${rg}|${say}`, k)); });
  if (counter && /com_counter_retail/.test(what(counter))) to.set(counter, swapIn(counter, 'cornerdesk', 'snacks', c, 'counter', [counter.w, 1, Math.max(counter.d, 0.65)]));
  const L = new Site(f, r, items.map((i) => to.get(i) ?? i), c, 'snacks', undefined, 1.0);
  backWall(L, counter);
  clearCounter(L, counter);
  L.wall(L.lib('atm', 'furn_com_atm'), { near: L.entry, front: 0.8 });
  const drink = aisles.filter((i) => !to.has(i)), y = Math.min(2.3, r.h - 0.6);
  const hang = (i: Wared | undefined, s: string) => { if (i && r.h >= 2.8) L.out.push({ ...built('banner', 'snacks', c, 'board', [1.7, r2(Math.min(r.h, 6) - y - 0.02), 0.05], `:${s}`), x: i.x, z: i.z, y, yaw: i.yaw, solid: false, room: r.i }); };
  const first = food[1] ?? food[0];
  hang(first, 'Snacks & Grocery');
  hang(drink.find((i) => !first || dist(pos(i), pos(first)) > 4), 'Beer & Wine');
  return L.items;
}

function backWall(L: Site, counter: Wared | undefined) {
  if (!counter) return;
  const F = faceOf(counter), P = pos(counter);
  let back = counter.d / 2;
  while (back < 2.2 && L.G.inside(slab(P, F, -back, 0.4, 0.2))) back += 0.05;
  if (back >= 2.2 || back - counter.d / 2 < 1.0) return;
  const it = L.fx('smokewall', 'wall_shelf', [Math.max(counter.w, 2.4), Math.min(2.15, L.r.h - 0.85), 0.3]);
  L.at(L.g(it), add(P, F, -(back - 0.2)), F, 0);
}

export function boutique(f: Floor, r: PRoom, q: Dressed, items: Wared[], text: string): Wared[] | undefined {
  const b = q.brand;
  if (r.kind !== 'shop' || !open(f, r) || r.area < 30 || r.area > 400) return undefined;
  if (b.p === 'apparel') return isSpirit(`${text} ${b.id}`) ? spirit(f, r, items, `${text} ${b.id}`, q) : undefined;
  const kind = b.id === 'ebisu' ? 'japan' : b.id === 'digiso' ? 'cute' : undefined;
  if (!kind || covered(items) > r.area * 0.16) return undefined;
  const counter = items.find((i) => i.fix?.startsWith('counter@'));
  const small = r.area < 120;
  const keep = items.filter((i) => !/^(gondola|wallshelf|cap|plinth)@/.test(what(i)));
  const c = b.c[0], l: Line = kind === 'japan' ? 'bites' : 'beauty';
  const L = new Site(f, r, keep, c, l, q.door, 1.0);
  clearCounter(L, counter, 1.3);
  if (counter) L.holds.push(slab(pos(counter), faceOf(counter), -1.2, counter.w + 1.5, 2.4));
  const H = under(r, 2.0), far = add(L.entry, L.into, 20);
  const own = (w: string, k: string, s: Size, line: string, t: number): Wared => ({ ...L.brand(w, b, k, s, t), fix: `${w}@${b.id}@${line}` });
  let wall: (k: number) => Wared, floor: (k: number) => Wared;
  if (kind === 'japan') {
    L.wall(L.fx('capsules', 'wall_shelf', [1.7, 1.8, 0.5]), { near: add(L.entry, L.into, 3) });
    L.wall(L.fx('claw', 'wall_shelf', [1.0, 2.0, 0.9]), { near: add(L.entry, L.into, 4) });
    L.wall(own('cold', 'cooler', [1.8, 2.1, 0.8], 'drinks', 0), { near: far });
    const lines = ['bites', 'toys', 'noodles', 'figures', 'beauty', 'comics'];
    wall = (k) => { const s = lines[k % 6]; return s === 'toys' || s === 'figures' ? L.fx('toywall', 'wall_shelf', [1.8, H, 0.5], s, k) : own('wallshelf', 'wall_shelf', [1.8, H, 0.5], s, k); };
    floor = (k) => (k % 3 === 1 ? L.fx('toyisle', 'gondola', [1.8, 1.3, 0.9], 'figures', k) : k % 3 === 2 ? own('gondola', 'gondola', [1.8, 1.3, 0.9], 'bites', k) : L.fx('snackisle', 'display_table', [1.6, 0.9, 1.0], '', k));
  } else {
    L.wall(own('cold', 'cooler', [1.8, 2.1, 0.8], 'drinks', 0), { near: far });
    L.wall(L.fx('claw', 'wall_shelf', [1.0, 2.0, 0.9], '', 1), { near: add(L.entry, L.into, 4) });
    const lines = ['beauty', 'toys', 'beauty', 'care', 'bites'];
    wall = (k) => (lines[k % 5] === 'toys' ? L.fx('toywall', 'wall_shelf', [1.8, H, 0.5], 'toys', k) : own('wallshelf', 'wall_shelf', [1.8, H, 0.5], lines[k % 5], k));
    floor = (k) => (k % 4 === 2 ? L.fx('toyisle', 'gondola', [1.8, 1.25, 0.9], 'toys', k) : own('gondola', 'gondola', [1.8, 1.3, 0.9], ['beauty', 'care', 'beauty', 'bites'][k % 4], k));
  }
  const walls = L.line(wall, 1.8, 0.5, 14, 1.0);
  if (!small) clearWays(L, 0.8);
  let n = spread(L, (k) => L.g(floor(k)), clamp(Math.round(r.area / 16), 2, 12), small ? 1.05 : 1.2, small ? 1.0 : 1.1);
  if (!n && small) n = spread(L, (k) => L.g(floor(k)), 2, 0.95, 0.9, turn(across(r)));
  if (!n || walls + n < 3) return undefined;
  return L.items;
}

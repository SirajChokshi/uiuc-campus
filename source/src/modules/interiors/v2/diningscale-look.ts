import type { Brand } from '../gen/brands.ts';
import { luma } from '../gen/brands-art.ts';
import { matOf } from '../gen/brands-fixtures.ts';
import { shade, type Mat } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import type { Division, Infill, Joinery } from './diningscale-divide.ts';
import { cookOf, COOKS, type Cook } from './tpl-fixtures-cuisine.ts';
import type { Style } from './tpl-fixtures-styles.ts';

const laid = new WeakMap<Plan, Set<number>>();
export const reseated = (plan: Plan) => laid.get(plan);
export function startReseating(plan: Plan) { const s = new Set<number>(); laid.set(plan, s); return s; }

const chosen = new WeakMap<Plan, Map<number, Division[]>>();
export const divisionsOf = (plan: Plan, room: number) => chosen.get(plan)?.get(room);
export const allDivisions = (plan: Plan) => [...(chosen.get(plan)?.values() ?? [])].flat();
export function keepDivisions(plan: Plan, room: number, list: Division[]) {
  let m = chosen.get(plan);
  if (!m) chosen.set(plan, (m = new Map()));
  if (list.length) m.set(room, list); else m.delete(room);
}

const woody = (c: number | undefined): c is number => c !== undefined && (c >> 16) - (c & 255) > 30 && ((c >> 8) & 255) > (c & 255) && luma(c) > 0.12 && luma(c) < 0.68 && ((c >> 8) & 255) > (c >> 16) * 0.6;

const DECOR: Record<string, [Infill, number, number]> = {
  japanese: ['lattice', 0x6a4a30, 0x4a3426], korean: ['lattice', 0x6a4a30, 0x4a3426], chinese: ['lattice', 0x5a2a1c, 0x4a241a], sichuan: ['lattice', 0x4a2a1c, 0x3a2218],
  thai: ['lattice', 0x6a4428, 0x5a3a24], viet: ['slats', 0x7a5a3a, 0x4a5a44], indian: ['lattice', 0x6a4024, 0x6a2a20], mezze: ['lattice', 0x6a4a30, 0x2e4a6a],
  african: ['slats', 0x6a4428, 0x8a5a30], mexican: ['iron', 0x7a4a2c, 0xa86a48], italian: ['glazed', 0x5a3a24, 0x4a3a2a], bbq: ['iron', 0x6a4a30, 0x7a4a38],
  poke: ['slats', 0xb08a5c, 0x6a8a84], boba: ['slats', 0xb08a5c, 0xc8b098],
};
const STYLE: Record<string, [Infill, number, number]> = {
  china: ['lattice', 0x5a2a1c, 0x4a241a], noodle: ['lattice', 0x6a4a30, 0x4a3426], spice: ['lattice', 0x6a4024, 0x6a2a20], cantina: ['iron', 0x7a4a2c, 0xa86a48],
  trattoria: ['glazed', 0x5a3a24, 0x4a3a2a], grill: ['iron', 0x6a4a30, 0x5a4030], smokehouse: ['iron', 0x6a4a30, 0x7a4a38], bistro: ['glazed', 0x5a3a24, 0x3e4a40],
  steakhouse: ['glazed', 0x4a2e1e, 0x3e281c], fine: ['glazed', 0x5a4030, 0x6a5a4a], residents: ['glazed', 0x6a4a30, 0x5a4030], chapter: ['glazed', 0x6a4a30, 0x5a4030],
  coffee: ['slats', 0x9a7048, 0x6a4a30], bakery: ['slats', 0xa88058, 0x8a9a88], tea: ['slats', 0xb08a5c, 0xa89880], diner: ['glazed', 0x6a4a30, 0x7a2a24],
};

function scheme(d: string | undefined, id: string, trim = 0xd8d0c0): Joinery {
  const [infill, wood, base] = (d && DECOR[d]) || STYLE[id] || ['slats', 0x8a6440, 0x6a5038];
  const baseMat: Mat = d === 'bbq' || id === 'smokehouse' ? 'brick' : d === 'mexican' || id === 'cantina' || id === 'bakery' || id === 'bistro' ? 'paint' : 'wood';
  return { infill, wood, base, baseMat, trim };
}
export const joineryOf = (S: Style): Joinery => scheme(S.cook?.decor, S.id, S.look.wc);

export function brandCook(b: Brand, trade = '', name = ''): Cook | undefined {
  const food = b.menu?.[1] ?? '';
  if (food === 'boba') return COOKS.boba;
  if (food === 'pizza') return COOKS.pizza;
  if (/^(coffee|tea|scoop)$/.test(b.p) || /^(burger|sub|donut|cookie|cone|cup|egg)$/.test(food)) return undefined;
  const k = cookOf(trade.toLowerCase(), (name || b.id.replace(/-/g, ' ')).toLowerCase(), '', '');
  if (!k || k.id === 'hotpot' || b.p === 'hotpot') return undefined;
  if (k.id === 'kbbq') return COOKS.korean;
  if (k.id === 'korean' && food === 'chicken') return { ...k, each: ['kchicken'], shared: [], sauce: undefined };
  return k;
}

export function brandJoinery(b: Brand, cook?: Cook): Joinery {
  if (cook && b.p === 'sit') return scheme(cook.decor, cook.base, b.look.wc);
  const K = b.counter, food = b.menu?.[1] ?? '';
  const wood = [K.c, b.dado?.[0], b.tabletop, b.frame].find(woody) ?? (b.p === 'sit' ? 0x5a3a26 : 0x8a6440);
  const m = matOf(K.clad), baseMat: Mat = m === 'brick' || m === 'stone' || m === 'wood' ? m : 'paint';
  const ch = [(K.c >> 16) & 255, (K.c >> 8) & 255, K.c & 255], loud = Math.max(...ch) - Math.min(...ch) > 80;
  const base = (baseMat === 'brick' || baseMat === 'stone') || woody(K.c) ? K.c : loud || luma(K.c) > 0.8 ? shade(wood, 0.75) : K.c;
  const infill: Infill = food === 'noodle' || (cook && DECOR[cook.decor]?.[0] === 'lattice') || b.p === 'hotpot' || b.has.has('noren') || b.has.has('wok') ? 'lattice' : b.p === 'sit' ? 'glazed' : baseMat === 'brick' || K.clad === 'steel' || K.clad === 'ripple' ? 'iron' : 'slats';
  return { infill, wood, base, baseMat: base === K.c ? baseMat : 'wood', trim: b.look.wc ?? 0xd8d0c0 };
}

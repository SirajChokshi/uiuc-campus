import type { XZ } from '../../../../core/data.ts';
import type { ActiveEffect, InventoryItem, ShopInfo } from '../../../activities/api.ts';
import { quickPick } from '../../ninput/quickpick.ts';

export interface Boost { name: string; what: 'health' | 'stamina' | 'both' | ''; time: string }
export interface Gain { health: number; stamina: number; boost?: Boost;   rest: string }

const whatOf = (s: string): Boost['what'] => (/health/.test(s) && /stamina/.test(s) ? 'both' : /health/.test(s) ? 'health' : /stamina/.test(s) ? 'stamina' : '');

export function parse(effect: string | undefined): Gain {
  const out: Gain = { health: 0, stamina: 0, rest: '' }, rest: string[] = [];
  for (const part of (effect ?? '').split(/,\s*(?![^(]*\))/).map((s) => s.trim()).filter(Boolean)) {
    const n = /^\+(\d+) (health|stamina)$/.exec(part), b = /^(.+?) \(([^,)]*?) ?regen, ([^)]+)\)$/.exec(part);
    if (n) out[n[2] as 'health' | 'stamina'] += Number(n[1]);
    else if (b && !out.boost) out.boost = { name: b[1], what: whatOf(b[2]), time: b[3].replace(/^(\d+)s$/, '$1 s') };
    else rest.push(part);
  }
  out.rest = rest.join(', ');
  return out;
}

export const regenText = (w: Boost['what']) => (w === 'both' ? 'Health & stamina regen' : w === 'health' ? 'Health regen' : w === 'stamina' ? 'Stamina regen' : 'Regen');

export const usable = (i: InventoryItem) => i.usable && i.count > 0 && !i.idle;

export function sort(items: readonly InventoryItem[]) {
  const held = items.filter((i) => i && i.count > 0);
  return { items: held.filter((i) => i.usable), gear: held.filter((i) => !i.usable) };
}

export const total = (items: readonly InventoryItem[]) => items.reduce((n, i) => n + (i.usable ? Math.max(0, i.count) : 0), 0);

export function best(items: readonly InventoryItem[], health: number, stamina: number): string | undefined {
  return quickPick(items.filter(usable), health, stamina)?.id;
}

export function arrange(items: readonly InventoryItem[], health: number, stamina: number): string[] {
  const list = sort(items).items, pick = best(list, health, stamina);
  const rank = (i: InventoryItem) => (i.id === pick ? 0 : usable(i) ? 1 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b)).map((i) => i.id);
}

export function inOrder(items: readonly InventoryItem[], order: readonly string[]): InventoryItem[] {
  const at = (i: InventoryItem) => { const k = order.indexOf(i.id); return k < 0 ? order.length : k; };
  return [...items].sort((a, b) => at(a) - at(b));
}

export function firstFocus(items: readonly InventoryItem[], health: number, stamina: number): string | undefined {
  const list = sort(items).items;
  return best(list, health, stamina) ?? (list.find(usable) ?? list[0])?.id;
}

export function nextFocus(before: readonly InventoryItem[], after: readonly InventoryItem[], id: string, health: number, stamina: number): string | undefined {
  const list = sort(after).items, pick = best(list, health, stamina);
  if (pick) return pick;
  if (list.some((i) => i.id === id && usable(i))) return id;
  const old = sort(before).items, at = Math.max(0, old.findIndex((i) => i.id === id));
  const near = [...old.slice(at + 1), ...old.slice(0, at).reverse()];
  const next = near.find((o) => list.some((i) => i.id === o.id && usable(i)));
  return next?.id ?? (list.some((i) => i.id === id) ? id : list.find((i) => near.some((o) => o.id === i.id))?.id ?? list[0]?.id);
}

export const signature = (items: readonly InventoryItem[], effects: readonly ActiveEffect[]) =>
  `${items.map((i) => `${i.id}:${i.count}:${i.idle ?? ''}:${i.effect}`).join('|')}#${effects.map((e) => e.name).join('|')}`;

export function shown(v: number) {
  const n = Math.min(100, Math.max(0, Number(v) || 0));
  return n >= 99.5 ? 100 : n <= 0 ? 0 : Math.min(99, Math.max(1, Math.round(n)));
}

export function preview(g: Gain, health: number, stamina: number) {
  return { health: Math.max(0, Math.min(g.health, 100 - health)), stamina: Math.max(0, Math.min(g.stamina, 100 - stamina)) };
}


export type Art = 'bar' | 'can' | 'bottle' | 'kit' | 'bandage' | 'sandwich' | 'pizza' | 'wrap' | 'cookie' | 'cup' | 'shoe' | 'pack' | 'camera' | 'book' | 'bag' | 'star';

const ART: Record<string, Art> = {
  granola: 'bar', energy: 'can', water: 'bottle', firstaid: 'kit', bandage: 'bandage', sandwich: 'sandwich', leftovers: 'pizza', snackwrap: 'wrap', cookie: 'cookie',
  perk_fitness: 'shoe', perk_tips: 'pack', perk_camera: 'camera', perk_guide: 'book',
};
const GUESS: [RegExp, Art][] = [
  [/bandage|plaster/, 'bandage'], [/aid|medic|kit\b/, 'kit'], [/water|bottle/, 'bottle'], [/energy|soda|\bcan\b|drink/, 'can'], [/coffee|latte|tea\b/, 'cup'],
  [/pizza|slice/, 'pizza'], [/sandwich|sub\b/, 'sandwich'], [/wrap|burrito/, 'wrap'], [/cookie|donut|muffin/, 'cookie'], [/\bbar\b|granola/, 'bar'],
];
export function artOf(i: Pick<InventoryItem, 'id' | 'name' | 'usable'>): Art {
  if (Object.hasOwn(ART, i.id)) return ART[i.id];
  if (!i.usable) return 'star';
  const s = `${i.id} ${i.name}`.toLowerCase();
  return GUESS.find(([re]) => re.test(s))?.[1] ?? 'bag';
}

export function verb(a: Art) {
  return a === 'can' || a === 'bottle' || a === 'cup' ? 'Drink' : a === 'kit' || a === 'bandage' || a === 'bag' ? 'Use' : 'Eat';
}

const EFFECTS: Record<string, [Boost['what'], string, string]> = {
  Caffeinated: ['stamina', 'cup', 'brown'], Supercharged: ['stamina', 'bolt-fill', 'green'], 'Sugar rush': ['stamina', 'sparkle', 'pink'],
  'Well fed': ['both', 'food', 'orange'], 'Local favorite': ['both', 'food', 'orange'], Hydrated: ['stamina', 'drop', 'cyan'],
  Recharged: ['both', 'sparkle', 'purple'], Recovering: ['health', 'cross', 'red'], Pumped: ['stamina', 'flame', 'orange'],
  Refreshed: ['stamina', 'drop', 'teal'], 'Tuned up': ['stamina', 'music', 'indigo'], Unwound: ['both', 'moon-fill', 'indigo'],
  'In good spirits': ['stamina', 'sparkle', 'pink'], 'Good luck': ['stamina', 'star-fill', 'green'], 'School spirit': ['stamina', 'flag', 'orange'],
  'Seasoned pro': ['both', 'trophy', 'yellow'],
};

export function effectLook(name: string, items: readonly InventoryItem[] = []) {
  const k = Object.hasOwn(EFFECTS, name) ? EFFECTS[name] : undefined;
  const what = k?.[0] ?? items.map((i) => parse(i.effect).boost).find((b) => b?.name === name)?.what ?? '';
  return { what, glyph: k?.[1] ?? (what === 'health' ? 'heart-fill' : what === 'stamina' ? 'bolt-fill' : 'sparkle'), color: k?.[2] ?? (what === 'health' ? 'red' : 'teal'), text: what ? regenText(what) : 'Active' };
}

const STOCKED = new Set(['convenience', 'grocery', 'pharmacy', 'general']);

export function nearestShop(shops: readonly ShopInfo[], me: XZ, status?: (id: string) => string | undefined) {
  let pick: { shop: ShopInfo; far: number } | undefined;
  for (const shop of shops) {
    if (!shop || !STOCKED.has(shop.kind) || !Array.isArray(shop.at)) continue;
    const far = Math.hypot(shop.at[0] - me[0], shop.at[1] - me[1]);
    if (!Number.isFinite(far) || (pick && far >= pick.far)) continue;
    if (/^closed/i.test(status?.(shop.id) ?? '')) continue;
    pick = { shop, far };
  }
  return pick;
}

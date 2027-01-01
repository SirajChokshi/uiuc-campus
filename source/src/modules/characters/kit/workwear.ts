import { makeRng } from '../../../core/load.ts';
import type { Appearance } from '../api.ts';
import { castKit, faults, hexOf, kitOf, uniformFor, uniformOf, type Kit } from './cast.ts';
import { SLOTS, wornParts, type CrowdKit, type KitLook, type Slot } from './format.ts';
import { garmentColour, mismatch } from './taste.ts';

type Part = Kit['slots'][Slot][number];
type Slots = Partial<Record<Slot, RegExp>>;
interface Trade {
  jobs: RegExp;
  likes: Slots; shuns?: Slots;
  tops: string[]; bottoms: string[]; outers: string[];
  outer: number;
  trousers?: boolean;
  matched?: boolean;
}

const CASUAL = /hood|sweat|print|stripe|illini|varsity|jersey|sport|tank|bomber|graphic|gingham|floral/;
const SUITED = /suit|blazer|dress|blouse|formal/;
const WORK_TOP = /plaid|flannel|work|polo|long_?sleeve|henley|chambray|^tee$|^sweater$/;
const WORK_BOTTOM = /jean|denim|chino|cargo|work|trouser/;
const WORK_SHOE = /boot|sneaker/;

const TRADES: Trade[] = [
  { jobs: /bus|transit|chauffeur|shuttle/, likes: { top: /polo|shirt|long_?sleeve|oxford/, bottom: /trouser|chino/, shoes: /boot|oxford|loafer|flat/, outer: /vest|cardigan|jacket/ },
    shuns: { top: /plaid|flannel|tee/, bottom: /jean|denim|suit/, outer: /blazer|suit/ }, trousers: true, outer: 0.45,
    tops: ['#a9bdd2', '#d6dde3', '#8fa6bf', '#b8c7c4', '#c3cfe0', '#9fb4c9'], bottoms: ['#26324a', '#2f3848', '#33363d'], outers: ['#26324a', '#34405a', '#3d4656', '#4a5a4e'] },
  { jobs: /driver|courier|deliver|mover|truck|van|pilot/, likes: { top: WORK_TOP, bottom: WORK_BOTTOM, shoes: WORK_SHOE, outer: /vest|jacket|work/ },
    shuns: { top: SUITED, bottom: /suit/, shoes: /oxford|heel|flat/, outer: /blazer|suit|cardigan/ }, trousers: true, outer: 0.45,
    tops: ['#5a4636', '#3f5d7a', '#7a3b36', '#4d6148', '#c08a3e', '#5f6670', '#8a6f52', '#2f4a6d'], bottoms: ['#3a3f4a', '#6b5f4c', '#2f3848', '#8a7a5c', '#4b4f55'], outers: ['#4a4f3f', '#7b6345', '#3b4556', '#5c4a3a', '#8c8a80'] },
  { jobs: /work|ground|maint|mechan|custod|janitor|facilit|construct|repair|landscap|garden|tech|fire/, likes: { top: WORK_TOP, bottom: WORK_BOTTOM, shoes: WORK_SHOE, outer: /vest|jacket|work/ },
    shuns: { top: SUITED, bottom: /suit/, shoes: /oxford|heel|flat/, outer: /blazer|suit|cardigan/ }, trousers: true, outer: 0.5,
    tops: ['#c9772f', '#5d6b45', '#3c4d63', '#8a4a44', '#6f7378', '#a8926a', '#3e4045', '#4f7a72'], bottoms: ['#8a7a5c', '#4b4f55', '#3b4252', '#6b5d4e', '#55584a'], outers: ['#b98a3e', '#56604c', '#7a5c3e', '#3f4d61', '#5a5d63'] },
  { jobs: /food|cook|chef|barista|server|bartender|baker|cafe/, likes: { top: /tee|polo|long_?sleeve|shirt|henley|sweater/, bottom: /jean|trouser|chino/, shoes: /sneaker|boot|flat/, outer: /apron/ },
    shuns: { top: SUITED, bottom: /suit/, shoes: /oxford|heel/, outer: /blazer|suit|jacket|vest|cardigan/ }, trousers: true, outer: 0,
    tops: ['#2f3237', '#e6e6e3', '#7a3b32', '#3d5a4c', '#4a5a78', '#a86a3c'], bottoms: ['#262a33', '#2f2f33', '#3b3f48'], outers: ['#2f3237'] },
  { jobs: /nurse|doctor|medic|clinician|physician|surgeon|dent|pharm/, likes: { top: /tee|long_?sleeve|polo/, bottom: /trouser|chino|cargo/, shoes: /sneaker|flat/, outer: /lab|cardigan/ },
    shuns: { top: /plaid|flannel|suit|dress/, bottom: /jean|suit/, outer: /blazer|suit|vest|jacket/ }, trousers: true, matched: true, outer: 0.1,
    tops: ['#4f86a8', '#3f8f8a', '#6c7fb0', '#7a5c8a', '#3d5a80', '#5f8f6f'], bottoms: ['#4f86a8', '#3f8f8a', '#6c7fb0'], outers: ['#d6d8da', '#8a97a6'] },
  { jobs: /research|scientist|lab|chemist/, likes: { top: /shirt|polo|long_?sleeve|sweater|blouse/, bottom: /trouser|chino/, shoes: /flat|loafer|sneaker|boot/, outer: /lab|cardigan/ },
    shuns: { top: /plaid|flannel/, outer: /vest|jacket/ }, trousers: true, outer: 0.6,
    tops: ['#e8eaec', '#dfe3e6', '#c9d3de', '#b7c9c4', '#8fa0b5'], bottoms: ['#3a3f4a', '#5f6164', '#8a7c6c'], outers: ['#e4e6e6', '#cfd5da', '#8a97a6'] },
  { jobs: /professor|teacher|lecturer|instructor|faculty|librar|tutor/, likes: { top: /sweater|shirt|blouse|polo|long_?sleeve|dress/, bottom: /trouser|chino|skirt/, shoes: /boot|oxford|loafer|flat/, outer: /cardigan|blazer|jacket/ },
    shuns: { top: /tee/, outer: /vest/ }, outer: 0.7,
    tops: ['#c8bea9', '#6b4545', '#4a574a', '#8f6550', '#5d6975', '#7a7084', '#b89a5e'], bottoms: ['#a3947a', '#52514a', '#383c46', '#756a5e'], outers: ['#6e6274', '#7d6e5e', '#4f5a52', '#5a6270', '#8c6a4a', '#6a4a48'] },
  { jobs: /clerk|cashier|shop|retail|sales/, likes: { top: /polo|shirt|tee|long_?sleeve|sweater|blouse/, bottom: /jean|chino|trouser/, shoes: /sneaker|flat|boot/, outer: /cardigan|vest/ },
    shuns: { top: /plaid|flannel|suit/, bottom: /suit/, outer: /blazer|suit/ }, outer: 0.3,
    tops: ['#3f5f8a', '#8a3f3a', '#4d6b52', '#5d6d7e', '#a8743a', '#6a5a80'], bottoms: ['#3a3f4a', '#a3947a', '#4b4f55'], outers: ['#5a6270', '#7d6e5e', '#4f5a52'] },
];
const OFFICE: Trade = { jobs: /office|recept|teller|admin|business|manager|banker|lawyer|staff|security|guard/, likes: { top: /shirt|blouse|polo|sweater|long_?sleeve|dress/, bottom: /trouser|chino|skirt/, shoes: /oxford|loafer|flat|boot/, outer: /blazer|cardigan/ },
  shuns: { top: /plaid|flannel|tee/, outer: /vest/ }, outer: 0.5,
  tops: ['#e2e7ec', '#b9cde3', '#d9d2e6', '#9fb0c4', '#8a97a6', '#c9b8a8'], bottoms: ['#383c46', '#2f3848', '#5f6164', '#756a5e'], outers: ['#46564c', '#3d4656', '#5a6270', '#7d7466'] };

const norm = (s: string | undefined) => (s ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
const known = (job: string) => TRADES.find((t) => t.jobs.test(job)) ?? (OFFICE.jobs.test(job) ? OFFICE : undefined);
export const isTrade = (job: string | undefined) => !!known(norm(job));

const DRIVING = ['truck_driver', 'delivery_driver', 'van_driver', 'delivery', 'courier', 'driver'];
export function workUniform(k: CrowdKit, job: string | undefined) {
  const j = norm(job);
  if (!j) return undefined;
  const own = uniformFor(k, j);
  if (own) return own;
  if (j === 'truck_driver' || j === 'driver') for (const o of DRIVING) { const u = uniformFor(k, o); if (u) return u; }
  return undefined;
}

export const hasUniform = (k: CrowdKit, a: Appearance) => !!uniformOf(k, a, 'staff', 0);

const words = (p: Part) => `${p.name.toLowerCase()} ${p.tags.join(' ')}`;
const isSuit = (p: Part | undefined) => !!p && /(^|_)suit(_|$)/.test(p.name.toLowerCase());

function weight(p: Part, t: Trade, job: string) {
  const name = p.name.toLowerCase();
  if (/shorts|legging|jogg|sweatpant/.test(name) || (t.trousers && (/skirt|dress/.test(name) || p.covers.includes('bottom')))) return 0;
  let w = p.weight;
  if (/boot/.test(name) && t.likes.top === WORK_TOP) w *= 2;
  if (/plaid|flannel/.test(name) && t.likes.top === WORK_TOP) w *= 1.5;
  if (p.tags.includes(job)) w *= 4;
  if (t.likes[p.slot]?.test(name)) w *= 3;
  if (t.shuns?.[p.slot]?.test(name)) w *= 0.03;
  if (CASUAL.test(name) || (!p.colour && p.tags.includes('illini'))) w *= 0.03;
  if (t.trousers && p.tags.includes('work')) w *= 1.5;
  if (/skirt|dress/.test(name)) w *= t.likes[p.slot]?.test(name) ? 0.5 : 0.1;
  return w;
}

function order(list: [Part, number][], r: () => number) {
  return list.filter(([, w]) => w > 0).map(([p, w]): [Part, number] => [p, -Math.log(Math.max(1e-9, r())) / w]).sort((a, b) => a[1] - b[1]).map(([p]) => p);
}

const at = <T>(l: readonly T[], r: number) => l[Math.floor(r * l.length) % l.length];
function nearest(pal: readonly string[], want: string) {
  const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), w = rgb(want);
  const gap = (c: string) => { const v = rgb(c); return Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2]); };
  return pal.reduce((a, b) => (gap(b) < gap(a) ? b : a), pal[0] ?? want);
}

const CLOTHES: Slot[] = ['top', 'bottom', 'shoes', 'outer'];

function dress(k: Kit, l: KitLook, a: Appearance, t: Trade, job: string, r: () => number) {
  const head = k.byName.get(`head/${l.parts.head}`), ages = head?.age ?? [];
  const able = (p: Part) => p.weight > 0 && !k.duty.has(p) && (!ages.length || !p.age.length || p.age.some((x) => ages.includes(x)));
  const lists = CLOTHES.map((s) => order(k.slots[s].filter((p) => able(p) && !(s === 'top' && a.shirt && p.colour !== 'top') && !(s === 'bottom' && a.pants && p.colour !== 'bottom')
    && !(s === 'top' && a.pants && p.covers.includes('bottom'))).map((p): [Part, number] => [p, weight(p, t, job)]), r));
  const coat = r() < t.outer && !a.shirt;
  const outers: (Part | undefined)[] = lists[3].filter((p) => !t.shuns?.outer?.test(p.name.toLowerCase()) && !CASUAL.test(p.name.toLowerCase()));
  if (!coat || !outers.some(isSuit)) lists[1] = [...lists[1].filter((p) => !isSuit(p)), ...lists[1].filter(isSuit)];
  const worn: KitLook['parts'] = { body: l.parts.body, head: l.parts.head, hair: l.parts.hair };
  const acc = l.parts.acc && k.byName.get(`acc/${l.parts.acc}`);
  if (acc && !/backpack|rucksack/.test(words(acc))) worn.acc = acc.name;
  if (!worn.acc) delete worn.acc;
  const put: (Part | undefined)[] = [];
  const odd = (p: Part, s: Slot) => put.some((q) => q && (mismatch(p, q) || (s === 'outer' && isSuit(p) !== isSuit(q) && q.slot === 'bottom')));
  let tries = 60;
  const step = (i: number): boolean => {
    if (i === CLOTHES.length) return !faults(k, worn);
    if (--tries < 0) return false;
    const s = CLOTHES[i];
    if (put.some((q) => q?.covers.includes(s))) return step(i + 1);
    const list = s === 'outer' ? (coat ? [...outers, undefined] : [undefined]) : lists[i];
    for (const p of list) {
      if (p && odd(p, s)) continue;
      if (p) worn[s] = p.name;
      put[i] = p;
      if (step(i + 1)) return true;
      delete worn[s]; put[i] = undefined;
    }
    return false;
  };
  return step(0) ? wornParts(k.of, worn) : null;
}

export function castWork(f: CrowdKit, a: Appearance, seed: number, job: string, variant = 0): KitLook {
  const u = workUniform(f, job);
  if (u) return castKit(f, a, 'staff', seed, 'staff', { job: u.name, variant });
  const j = norm(job) || 'staff', t = known(j) ?? OFFICE, k = kitOf(f);
  const l = castKit(f, { ...a, outfit: 'staff', occupation: undefined, backpack: false }, 'staff', seed, 'staff', { job: j, variant });
  const r = makeRng(seed, `kit:work:${j}:${variant}`), parts = dress(k, l, a, t, j, r) ?? l.parts, colours = { ...l.colours };
  const part = (c: string) => SLOTS.map((s) => (parts[s] ? k.byName.get(`${s}/${parts[s]}`) : undefined)).find((p) => p?.colour === c);
  const dye = (c: 'top' | 'bottom' | 'outer', want: string) => {
    const p = part(c);
    if (!p) return;
    const own = p.palette.length && /plaid|flannel|print|stripe|graphic|gingham/.test(p.name) ? nearest(p.palette, want) : want;
    colours[c] = garmentColour(own, p, c);
  };
  const shirt = at(t.tops, r()), pants = at(t.bottoms, r()), coat = at(t.outers, r()), suit = isSuit(part('outer'));
  dye('top', hexOf(a.shirt) ?? shirt);
  dye('bottom', hexOf(a.pants) ?? (t.matched ? shirt : suit ? coat : pants));
  dye('outer', coat);
  return Object.freeze({ parts: Object.freeze({ ...parts }), colours: Object.freeze(colours), shape: l.shape });
}

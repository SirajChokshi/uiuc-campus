import type { XZ } from '../../../core/data.ts';
import { itemRect } from '../furnish.ts';
import { inset, type Rect } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import type { Floor, Laid } from './pass.ts';
import { layWorkshop } from './rule-workshop-layout.ts';
import { callingOf, type Calling } from './rule-workshop-trades.ts';
import { workshopIn } from './rule-workshop.ts';
import { ahead, pos, side } from './shops-floor.ts';
import { tradeOf } from './swap-goods.ts';
import { BENCH, cover, idOf, LOAD, Mend, SHELF, type What } from './wide-trade-floor.ts';
import { jobOf, type Job } from './work-kinds.ts';
import { layWork } from './work.ts';

export type Sort = 'barn' | 'loft' | 'shed' | 'warehouse' | 'bay' | 'shop' | 'maker' | 'fitted';
export interface About { sort: Sort; said: string; text: string; job?: Job; call?: Calling; by?: string; listed: string }

const IDLE = /\b(vacant|vacated|disused|abandoned|unfurnished|unfinished|empty|decommissioned|for lease|leasable|unconfirmed)\b|self.?storage|kennel|prisoner|sally ?port|showroom|dealership|car wash|wash (tunnel|bay)|steril|soiled|morgue|autopsy|clean ?room|vivarium|cold storage|walk-in|common area|evidence|zamboni|milking parl/;
const IDLE_HOST = /substation|electric(al)? distribution|burn building|rescue prop|waste|landfill|recycl|police|sheriff|isolation unit|self.?storage|chiller|power plant/;
const FARM = /\bfarms?\b|\bbarns?\b|dairy|ranch|implement|machine(ry)? (shed|storage|hall)|agricultur|agronom|crop|livestock|tractor|orchard|usda|horticult|fruit/;
const GROUNDS = /\bturf\b|grounds|landscap|mower|lawn/;

export function about(f: Floor, r: PRoom, laid: Laid): About | undefined {
  const s = r.src, raw = String(s.kind ?? '').toLowerCase();
  if ((r.kind !== 'workshop' && !/^(barn_floor|service_bay|makerspace|loading_dock)$/.test(raw)) || !f.opts.modelOf) return undefined;
  if (r.area < 12 || r.area > 2500 || r.h < 2.4 || Array.isArray(s.furniture) || s.unit || s.home || r.look?.set || r.faces || (s.furnishingSet && s.furnishingSet !== s.kind)) return undefined;
  if (s.space && (!s.space.derived || s.space.features?.length || s.space.furniture?.length || s.space.layout)) return undefined;
  if (f.opts.local?.(r).length) return undefined;
  const by = claimedBy(f.plan, r.i);
  if (by === 'ruleworkshop') return workshopIn(f.plan, r.i) ? { sort: 'fitted', said: '', text: '', by, listed: '' } : undefined;
  if (by && by !== 'work' && by !== 'academic') return undefined;
  const t = s.tenant ? f.tenant(s.tenant) : f.tenants.length === 1 && f.tenants[0].category !== 'apartments' ? f.tenants[0] : undefined;
  const said = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase().trim(), host = (f.b.name || f.L.name || '').toLowerCase();
  const text = `${said} | ${t ? `${t.subcategory ?? ''} ${t.name ?? ''}`.toLowerCase() : ''} | ${host}`;
  if (IDLE.test(said) || IDLE_HOST.test(host)) return undefined;
  const listed = (Array.isArray(s.furnishings) ? s.furnishings : []).map((q) => String(q?.item ?? '').toLowerCase()).join(' ');
  const job = jobOf(f, r), call = callingOf(f, f.plan, r), is = (sort: Sort): About => ({ sort, said, text, job, call, by, listed });
  const cars = laid.items.some((i) => i.kind === 'parked_car');
  if (raw === 'apparatus_bay') return undefined;
  if (raw === 'makerspace') return call && !cars ? is('maker') : undefined;
  if (job?.trade === 'shed') return cars ? undefined : is('shed');
  if (job?.trade === 'garage') return is('bay');
  if (job?.trade === 'hay' || (raw === 'barn_floor' && /\bhay\b|loft|\bmow\b/.test(said))) return is('loft');
  if (job?.trade === 'stalls' || job?.trade === 'pens') return is('barn');
  if (raw === 'barn_floor') return job ? is('warehouse') : is('barn');
  if (/warehouse/.test(raw)) return cars || job?.trade === 'mail' ? undefined : is('warehouse');
  if (job?.trade === 'warehouse' || job?.trade === 'store' || job?.trade === 'bulk') return is('warehouse');
  if (raw === 'workshop' && call && !cars) return is('shop');
  return undefined;
}

const PEN = /animal_pen|work:(pen|stall)/, HAY = /^(work:hay|util_hay_bale)$/;
const MAT = (i: { kind: string }) => i.kind === 'mat';

function barn(M: Mend, a: About): boolean {
  const { r } = M, A = r.area, t = /horse|equine|swine|hog|pig|poultry|chicken|sheep|goat|cow|dairy|calf|heifer|cattle|beef/.test(a.said) ? a.said : a.text;
  const horse = /horse|equine|stable/.test(t) && !/cow/.test(t), hog = /swine|\bhogs?\b|\bpigs?\b|farrow|gestation/.test(t), fowl = /poultry|chicken/.test(t);
  M.drop(MAT);
  M.swapSome(/^work:stall$/, ['!stall'], 200);
  M.swapSome(/^work:hay$/, ['!bales'], 10);
  if (hog) M.swapSome(/animal_pen/, ['!hogpen'], 60);
  if (A < 60) {
    M.drop((i) => PEN.test(idOf(i)));
    const b = inset(r.inner, 0.5);
    M.lay('bedding', b);
    M.line(['!bunk', '!trough', '!bales', '!pails', '!grainbin'], 4, { front: 0.8, cap: 1 });
    if (M.find(/bunk|trough/).length === 0) M.wall('!feeder');
    M.hangAll([['!hayrack', 1.0], [horse ? '!tack' : '!herd', 1.0], [horse ? '!blankets' : '!hose', 1.0]], 3);
    return M.find(/^wt:(bunk|trough|feeder|bales)/).length >= 2;
  }
  const pens = M.find(new RegExp(`${PEN.source}|wt:(stall|hogpen)`));
  if (hog || fowl) {
    M.drop((i) => HAY.test(idOf(i)) || idOf(i) === 'wt:bales');
    M.line(['!feedstack', '!feeder', '!barnshelf', '!feedcart', '!pails', '!grainbin'], M.n(30, 3, 8), { cap: 2 });
    M.hangAll([['!herd', 1.3], ['!fan', 1.9], ['!hose', 1.0]], M.n(40, 2, 6));
    M.sign(hog ? 'SWINE UNIT' : 'POULTRY HOUSE', 0x2e5a34, 0xf4ecd8, true);
    return pens.length >= 2 && M.find(/^wt:(feed|grain|barnshelf)/).length >= 2;
  }
  const pen = pens.find((i) => /animal_pen/.test(idOf(i)));
  if (pen && cover(pens) < A * 0.2) for (let i = 0; i < 6 && cover(M.find(PEN)) < A * 0.25; i++) {
    if (!M.S.near([{ it: pen, x: 0, z: 0, a: 0 }], M.spread(), { front: 1.6, gap: 0.05, glass: true })) break;
    M.changed++;
  }
  const dairy = /dairy|cow|calf|heifer|cattle/.test(t);
  const wall: What[] = horse ? ['!bales', '!saddles', 'longtools', '!grainbin', '!trough', '!pails', 'barrow', '!barnshelf', '!feedstack']
    : ['!bales', '!feedstack', 'longtools', '!trough', '!barnshelf', dairy ? '!cans' : '!grainbin', '!pails', 'barrow', '!bunk'];
  M.line(wall, M.n(22, 4, 14), { cap: A > 250 ? 3 : 2 });
  M.wall('!feedcart', undefined, { front: 1.2 });
  if (A > 150) M.fill([['!bales', '!feedstack'], '!roundbale'], M.n(150, 1, 3), { per: 50, gap: 2.2, edge: 2.2, upTo: 0.4 });
  M.hangAll(horse ? [['!tack', 1.0], ['!blankets', 1.0], ['!herd', 1.3], ['!hose', 1.0]] : [['!herd', 1.3], ['!tack', 1.0], ['!hose', 1.0], ['!hayrack', 1.1]], M.n(45, 2, 8));
  M.sign(horse ? 'STABLE' : /calf/.test(t) ? 'CALF BARN' : dairy ? 'DAIRY BARN' : 'LIVESTOCK BARN', 0x7a2e24, 0xf0e4c8, true);
  return M.find(new RegExp(`${PEN.source}|wt:stall`)).length >= 2 && M.find(/^(wt:(feed|grain|barnshelf|trough|bunk|saddles|bales|pails|cans)|rw:)/).length >= 2;
}

function loft(M: Mend): boolean {
  M.drop(MAT);
  M.swapSome(PEN, ['!bales'], 40);
  M.drop((i) => PEN.test(idOf(i)));
  M.swapSome(/^work:hay$/, ['!bales'], 60);
  M.line(['!bales', '!bales', '!roundbale', 'longtools', '!feedstack'], M.n(15, 4, 16), { cap: 10 });
  M.fill([['!bales', '!bales'], '!roundbale', '!bales'], M.n(25, 2, 12), { per: 20, gap: 1.3, edge: 1.2, upTo: 0.28 });
  M.sign('HAY LOFT', 0x7a2e24, 0xf0e4c8, true);
  return M.find(/bales|bale|hay/).length >= 4 && M.cover > 0.1;
}

function shed(M: Mend, a: About): boolean {
  const A = M.r.area, grounds = GROUNDS.test(a.text), farm = !grounds && (FARM.test(a.text) || /tractor/.test(a.listed));
  M.drop(MAT);
  let k = 0;
  M.drop((i) => /^(work:(load|sacks|drums)|util_pallet)$/.test(idOf(i)) && k++ % 3 !== 0);
  if (farm) { M.swapSome(LOAD, ['!feedstack', '!roundbale'], 20, 1, 0.5); M.swapSome(/^work:sacks$/, ['!feedstack'], 20); }
  M.swapSome(SHELF, farm ? ['farmrack', '!autorack'] : grounds ? ['gardenrack', '!autorack'] : ['partsrack', '!autorack'], 4, 2);
  const across = [side(M.long)];
  const big: (What | What[])[] = farm ? ['!wagon', '!gravity', 'plough', '!sprayer', '!trailer'] : grounds ? ['!trailer', ['pushmower', 'pushmower'], '!sprayer', ['pushmower', 'pushmower']] : ['!trailer', ['tyres', 'tyres'], '!trailer', 'farmtable'];
  const n = M.fill(big, M.n(70, 2, 8), { per: 45, gap: 1.8, edge: 2.0, fs: [...across, M.long] });
  M.fill(farm ? ['engine', ['tyres', 'tyres'], '!bales'] : grounds ? ['engine', 'farmtable', '!feedstack'] : ['farmtable', 'welder', 'engine'], M.n(150, 1, 3), { per: 40, gap: 1.5, edge: 1.8 });
  M.line(farm ? ['farmbench', 'farmrack', 'longtools', 'compressor', '!lube', 'welder'] : grounds ? ['farmbench', 'longtools', 'gardenrack', 'compressor', '!lube'] : ['farmbench', '!chest', 'partsrack', 'compressor', '!lube'], M.n(60, 3, 8), { cap: 2 });
  M.hangAll([['pegboard', 1.3], ['!jobboard', 1.3], ['safety', 1.4], ['!hose', 1.0]], M.n(90, 2, 6));
  M.sign(farm ? 'EQUIPMENT SHED' : grounds ? 'GROUNDS EQUIPMENT' : 'EQUIPMENT BAY', farm ? 0x7a2e24 : grounds ? 0x2e5a34 : 0x2c4460, 0xf0e4c8, farm);
  return n >= 1 && (A < 150 || n >= 2);
}

function warehouse(M: Mend, a: About): boolean {
  const A = M.r.area, t = a.text;
  M.goods = tradeOf(M.f, M.r, false);
  const hvac = /hvac|heating|furnace|air condition|comfort/.test(t), core = M.goods === 'cores', farm = M.goods === 'farm' || a.job?.trade === 'feed';
  if (farm) M.goods = 'farm';
  if (!a.by && M.cover < 0.16 && a.job?.trade === 'warehouse') {
    const got = layWork(M.f, M.r);
    if (got && cover(got.items) > cover(M.had) * 1.3) { M.had = got.items.slice(); M.npcs = got.npcs.slice(); M.reopen(); M.changed += 3; }
  }
  const n = M.restock();
  if (n < 4) return false;
  M.drop(MAT);
  M.swapSome(/^work:hay$/, ['!bales'], 30);
  if (core) M.swapSome(SHELF, ['cores'], 6, 2);
  else if (hvac) M.swapSome(SHELF, ['traderack'], 4, 2);
  const near: XZ = ahead(M.S.entry, M.S.inward, 5);
  M.wall(core ? 'rocksaw' : farm ? 'farmbench' : '!shipdesk', near);
  if (hvac) M.line(['furnace', 'heater', 'pipes'], 4);
  if (core) M.line(['cores', 'prepbench'], 4);
  M.line(farm ? ['!bales', '!feedstack', 'longtools', '!empties'] : ['!empties', '!cage', '!flatcart'], M.n(300, 2, 4), { cap: 2 });
  if (A > 300) M.stand(['!jack', '#load'], near, { gap: 2.2, edge: 2.4, reach: 8 });
  M.hangAll([['!dockboard', 1.3], ['!caution', 1.5]], M.n(400, 2, 4));
  M.sign(core ? 'CORE STORAGE' : hvac ? 'HVAC SUPPLY' : a.job?.trade === 'feed' ? 'FEED STORAGE' : farm ? 'FARM SUPPLY' : M.goods === 'food' ? 'DRY GOODS' : M.goods === 'archive' ? 'ARCHIVE STORAGE' : M.goods === 'museum' ? 'COLLECTIONS STORAGE' : /receiv|shipping/.test(t) ? 'SHIPPING & RECEIVING' : 'WAREHOUSE', farm ? 0x7a2e24 : 0x2c4460, 0xffffff, farm);
  return M.find(/rack|shel|load|pallet|sacks|cores|bales|feedstack/).length >= 4 && M.cover >= 0.1;
}

function bay(M: Mend, a: About): boolean {
  const A = M.r.area, t = a.text;
  M.drop(MAT);
  if (/ambulance|\bems\b|paramedic/.test(t)) {
    M.swapSome(SHELF, ['!medrack', 'toterack'], 6);
    M.swapSome(/^work:(drums|tires)$/, ['!medrack'], 4);
    M.line(['!medrack', '!gurney', 'toterack', '!medrack'], M.n(60, 3, 7), { cap: 3 });
    M.hangAll([['!jobboard', 1.3], ['!hose', 1.0], ['orders', 1.3]], M.n(120, 2, 4));
    M.sign('AMBULANCE BAY', 0xa82a24, 0xffffff);
    return M.find(/medrack|gurney/).length >= 2;
  }
  const home = M.f.use === 'house' && !/auto|lube|tire/.test(t), glass = /glass/.test(t), wash = /detail/.test(t), grounds = GROUNDS.test(t);
  if (home) {
    M.line(['gardenrack', 'longtools', 'pushmower'], 3, { cap: 1 });
    M.hangAll([['pegboard', 1.3], ['!hose', 1.0]], 2);
    return M.changed >= 2;
  }
  M.swapSome(SHELF, grounds ? ['gardenrack', '!autorack'] : wash ? ['!autorack', 'toterack'] : ['!autorack', 'partsrack'], 5);
  M.swapSome(/^work:tires$/, [glass ? '!glassrack' : '!tyrerack'], 4, 1, 0.35);
  M.swapSome(/^work:drums$/, ['!lube'], 1, 1, 0.6);
  M.swapSome(/^work:(chest|drums)$/, ['!chest'], 3, 1, 0.6);
  const list: What[] = glass ? ['!glassrack', '!chest', 'techbench', '!autorack'] : wash ? ['toterack', '!autorack', '!toolcart'] : grounds ? ['farmbench', 'longtools', '!lube', 'compressor', 'welder']
    : ['!chest', '!changer', '!autorack', 'compressor', '!lube', 'techbench', '!tyrerack', 'engine'];
  M.line(list, M.n(45, 3, 10), { cap: A > 400 ? 2 : 1 });
  const spots = M.find(/parked_car|lift/).slice(0, 4);
  spots.forEach((c, i) => M.stand(i % 2 && !glass && !wash ? '!oildrain' : '!toolcart', ahead(pos(c), M.long, 0, 3), { gap: 0.9, edge: 1.0, reach: 5 }));
  M.hangAll([['!jobboard', 1.3], ['pegboard', 1.3], ['!hose', 1.0], ['safety', 1.4]], M.n(70, 2, 7));
  M.sign(glass ? 'AUTO GLASS' : wash ? 'DETAIL BAY' : /lube|oil change/.test(t) ? 'LUBE BAY' : /tire/.test(t) ? 'TIRE & SERVICE' : /fleet|car pool/.test(t) ? 'FLEET SERVICE' : 'SERVICE BAYS', 0xa82a24, 0xffffff);
  return M.find(/^wt:(chest|autorack|changer|lube|tyrerack|glassrack|toolcart)/).length >= 2;
}

function refit(M: Mend, c: Calling, least: number): boolean {
  const got = layWorkshop(M.f, M.r, c);
  if (!got || cover(got.items) < least) return false;
  const keep = M.had.filter((i) => /test_rig|column|pillar/.test(idOf(i)));
  const clash = (q: Rect) => keep.some((k) => { const o = inset(itemRect(k), -0.3); return q.x0 < o.x1 && q.x1 > o.x0 && q.z0 < o.z1 && q.z1 > o.z0; });
  M.had = [...keep, ...got.items.filter((i) => !clash(itemRect(i)))];
  M.npcs = got.npcs.slice();
  M.reopen(); M.changed += 5;
  return true;
}

function shop(M: Mend, a: About): boolean {
  const c = a.call!;
  if (/ambulance/.test(a.text)) {
    M.swapSome(SHELF, ['!medrack', 'toterack'], 6);
    M.swapSome(/^work:(lathe|drill|stock)$/, ['!gurney', 'toterack'], 4);
    M.line(['!gurney', '!medrack'], 3);
    M.sign('EMS SUPPLY', 0xa82a24, 0xffffff);
    return M.changed >= 4;
  }
  if (!a.by) return refit(M, c, Math.min(M.r.area, 300) * 0.08);
  M.drop(MAT);
  const metal = c.trade === 'machine';
  M.swapSome(/^work:lathe$/, ['lathe'], 6, 1, 0.3);
  M.swapSome(/^work:drill$/, ['drill'], 6);
  M.swapSome(/^work:stock$/, [metal ? 'bars' : 'lumber', 'bars'], 4);
  M.swapSome(/^work:table$/, metal ? ['makertable', 'farmtable', 'lathe', 'mill'] : ['farmtable', 'woodtable', 'makertable', 'saw'], 12, 1, 0.3);
  M.swapSome(SHELF, ['partsrack', 'traderack'], 4, 2);
  M.swapSome(BENCH, [metal ? 'techbench' : 'farmbench'], 3, 2);
  M.line(metal ? ['mill', 'welder', 'compressor'] : ['welder', 'compressor', 'drill'], 3, { cap: 1 });
  M.fill(metal ? ['lathe', 'bandsaw', 'engine'] : ['engine', 'saw', 'farmtable'], M.n(120, 1, 3), { per: 30, gap: 1.4, edge: 2, upTo: 0.2 });
  M.hangAll([['pegboard', 1.3], [metal ? 'blueprint' : 'orders', 1.3], ['safety', 1.4]], M.n(70, 2, 5));
  M.sign(metal ? 'MACHINE SHOP' : /maint/.test(a.text) ? 'MAINTENANCE SHOP' : 'WORKSHOP', 0x2c4460, 0xffffff);
  return M.find(/^rw:/).length >= 5 && M.cover >= 0.1;
}

function maker(M: Mend, a: About): boolean {
  const A = M.r.area, project = a.call!.trade === 'project' || /student project|project lab/.test(a.said);
  if (!a.by || A > 200) return refit(M, project ? { ...a.call!, trade: 'project' } : a.call!, Math.min(A, 300) * 0.08);
  M.drop(MAT);
  M.swapSome(SHELF, ['partsrack', 'printers'], 2, 1, 0.7);
  M.line(/textile|sew/.test(a.said) ? ['craftrack', 'printers', 'laser'] : ['printers', 'techbench', 'laser', 'partsrack'], M.n(25, 2, 5), { cap: 1 });
  M.fill(['makertable', 'router'], M.n(60, 0, 2), { per: 25, gap: 1.1, edge: 1.6, upTo: 0.2 });
  M.hangAll([['blueprint', 1.3], ['pegboard', 1.3]], 2);
  M.sign(/fab/.test(a.said) ? 'FAB LAB' : 'MAKERSPACE', 0x2a2c30, 0xf0a040);
  return M.find(/^rw:(printers|techbench|laser|makertable|router)/).length >= 1 && M.cover >= 0.12;
}

export function mendRoom(f: Floor, r: PRoom, laid: Laid): { laid: Laid; a: About } | undefined {
  const a = about(f, r, laid);
  if (!a) return undefined;
  if (a.sort === 'fitted') {
    const solid = laid.items.filter((i) => i.solid).length;
    return solid >= 3 && cover(laid.items) >= Math.min(r.area, 300) * 0.07 ? { laid, a } : undefined;
  }
  const M = new Mend(f, r, laid);
  let ok: boolean;
  switch (a.sort) {
    case 'barn': ok = barn(M, a); break;
    case 'loft': ok = loft(M); break;
    case 'shed': ok = shed(M, a); break;
    case 'warehouse': ok = warehouse(M, a); break;
    case 'bay': ok = bay(M, a); break;
    case 'shop': ok = shop(M, a); break;
    case 'maker': ok = maker(M, a); break;
    default: { const never: never = a.sort; return never; }
  }
  return ok && M.changed >= 2 ? { laid: M.done(), a } : undefined;
}

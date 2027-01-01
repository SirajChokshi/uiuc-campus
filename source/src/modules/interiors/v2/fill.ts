
import { yawForward } from '../../../core/geo.ts';
import { itemKind, vocab } from '../catalog.ts';
import type { Item, Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded, familyOf } from '../gen/brands.ts';
import { curated, eateryOf } from '../gen/dining.ts';
import { cluster, zoneOf } from '../gen/spacing.ts';
import { edgeDist, inRect, inset, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { claimedBy, ownerOf } from './claimed.ts';
import { Ground, Stock, counts, covered, doomed, foot, plain, stands } from './fill-floor.ts';
import { furnishRoom, type Recipe } from './fill-rooms.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { notOnlyChildren } from './sense-rooms.ts';

const RECIPES: Record<string, Recipe> = {
  lobby: 'lobby', reception: 'lobby', foyer: 'lobby', waiting_room: 'wait',
  lounge: 'lounge', study_lounge: 'study', living: 'living', living_room: 'living',
  office: 'office', leasing_office: 'office', open_office: 'desks', admin_suite: 'desks', computer_lab: 'computers',
  meeting: 'meet', conference_room: 'meet', seminar_room: 'meet', study_room: 'study',
  classroom: 'teach', library: 'read', reading_room: 'read', stacks: 'shelves',
  dining: 'eat', dining_room: 'eat', dining_hall: 'eat', food_court: 'eat', cafe: 'eat', restaurant: 'eat',
  salon: 'style', salon_floor: 'style', clinic: 'care', exam_room: 'care', treatment_room: 'care', patient_room: 'care',
  lab: 'lab', research_lab: 'lab', teaching_lab: 'lab', workshop: 'shopwork', makerspace: 'shopwork',
  dorm: 'sleep', dorm_room: 'sleep', bedroom: 'sleep', hotel_room: 'sleep',
  kitchen: 'cook', home_kitchen: 'cook', break_room: 'cook', kitchen_pro: 'galley', restroom: 'wash', bathroom: 'wash',
  storage: 'store', stockroom: 'store', locker: 'store', locker_room: 'store', laundry: 'store', server_room: 'racks',
  shop: 'repeat', sales_floor: 'repeat', grocery_floor: 'repeat',
  game_room: 'play', bank: 'bank', bank_hall: 'bank',
};
const CORE: Record<Recipe, RegExp> = {
  lobby: /^(sofa|armchair|bench|chair)$/, wait: /^(sofa|armchair|bench|chair)$/, lounge: /^(sofa|armchair|bench|chair)$/, living: /^(sofa|armchair)$/,
  office: /^(desk|cubicle)$/, desks: /^(desk|cubicle)$/, computers: /^(desk|cubicle|table)$/,
  meet: /table$/, study: /table$|desk$/, teach: /^(chair|seat_row|student_desk)$/, read: /table$|armchair|sofa/, shelves: /^(stacks|bookshelf)$/,
  eat: /^(chair|stool|booth|bench)$/, style: /^(salon_chair|exam_table|chair)$/, care: /^(exam_table|hospital_bed)$/, lab: /bench$|machine|table|desk/, shopwork: /bench$|machine|table$/,
  sleep: /^(bed|twin_bed)$/, cook: /^(kitchen_counter|stove)$/, galley: /^(kitchen_counter|stove|fridge|prep_table)$/, wash: /^(toilet|stall)$/,
  store: /^(shelf|lockers|washer|rack|crates)$/, racks: /^server_rack$/, play: /^(pool_table|ping_pong|arcade|sofa)$/, bank: /^(desk|armchair|reception)$/, kids: /table$/, repeat: /./,
};
const THIN: Record<Recipe, number> = {
  lobby: 0.065, wait: 0.06, lounge: 0.08, living: 0.105, office: 0.055, desks: 0.065, computers: 0.085, meet: 0.075, study: 0.075, teach: 0.12, read: 0.065, shelves: 0.065, eat: 0.1, style: 0.055,
  care: 0.08, lab: 0.13, shopwork: 0.035, sleep: 0.17, cook: 0.085, galley: 0.065, wash: 0, store: 0.035, racks: 0.035, play: 0.065, bank: 0.08, kids: 0.085, repeat: 0.12,
};
const OPEN = /danc(e|ing) (floor|studio|hall|rehearsal|practice)|dance floor|\bbay\b|bowling|swimming|\bpool\b|arena|\bfield\b(?! day)|\bcourt(room)?\b|void|\bstage\b|patio|terrace|rooftop|outdoor|open.air|porch|courtyard|vacant|for lease|sublease|unoccupied|no confirmed tenant|unknown occupant|commercial (tenant|space)|passage|vestibule|corridor|hallway|stair|elevator|aisle|queue|observatory|drive.?thr(u|ough) (lane|only)|projection|prayer|meditation|yoga|rehearsal|white.?box|black.?box|\bmri\b|operating|surgery|surgical|x-ray|radiolog|clean ?room|wind tunnel|kennel|vivarium|kiln|foundry|smokehouse|dark ?room|burn room|drill|holding|jail|\bcell\b|interrogat|interview room|control room|recording|broadcast|exhibit|gallery|museum|fitness|exercise|performance|concert|play ?room|playground|escape room|unfurnished|kept clear|empty|cold (room|storage)|freezer|walk-in cooler/i;
const LITTLE = /\b(infants?|toddlers?|nursery|pre-?school|pre-?k|pre-?kindergarten|kindergarten|early (childhood|learning)|day ?care|child ?care|montessori|head start)\b/i;
const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const FLOOR_BUDGET = 700000, ROOM_BUDGET = 150000;
const MOST_ROOMS = 60;

const FIELDS = /^(court|pool_basin|ice_surface|track_surface|net_court|wall_court|pitch|ring_floor|bowling_pair|engine_truck|range_bay|wrestling_mat|prayer_rows|bay|backdrop|stage|parked_car)$/;
const seats = (l: Item[]) => l.reduce((n, i) => n + (i.kind === 'sofa' || i.kind === 'bench' ? Math.max(1, Math.round(i.w / 0.7)) : i.seat ? 1 : 0), 0);
const holds = (what: Recipe, l: Item[]) => l.some((i) => CORE[what].test(i.kind) || (i.kind === 'custom' && (what === 'sleep' ? /bed|bunk/.test(i.src ?? '') : what === 'care' ? /chair|table|bed/.test(i.src ?? '') : what === 'wash' && /toilet/.test(i.src ?? ''))));

const HOMES = /^(house|apartments|dorm)$/;
const TRADE = /catering|prep|commercial|restaurant|cafe|café|bistro|grill|tavern|\bbar\b|\bpub\b|pizz|bakery|eatery|cafeteria|dining (hall|services)|food service|main kitchen|serving|hotel|school/i;

const BREAKS = /break.?(room|area|space)|kitchenette|\blounge\b|lunch ?room/i;

function tradeKitchen(f: Floor, r: PRoom, raw: string, text: string): boolean {
  const s = r.src;
  if (r.kind === 'kitchen_pro') return true;
  if (raw === 'break_room' || s.kind === 'break_room' || BREAKS.test(text)) return false;
  const t = s.tenant ? f.tenant(s.tenant) : undefined;
  if (s.tenant && !/apart|housing|resid|dorm|fratern|soror/i.test(t?.category ?? '')) return true;
  if (!HOMES.test(f.use)) return true;
  if (s.unit) return false;
  if (TRADE.test(text)) return true;
  if (raw === 'home_kitchen') return false;
  return r.area > 60 || (f.tenants ?? []).some((q) => /restaurant|fast_food|\bbar\b|cafe|coffee|bakery|food|dining|hotel/i.test(q.category ?? ''));
}

function hallway(r: PRoom): boolean {
  const wide = Math.min(rw(r.inner), rd(r.inner)), long = Math.max(rw(r.inner), rd(r.inner), r.area / Math.max(wide, 0.1));
  return wide < 3.2 && long > Math.max(7, wide * 2.5);
}

function kindOf(f: Floor, r: PRoom): Recipe | undefined {
  const s = r.src, set = String(s.furnishingSet || s.kind || '').toLowerCase();
  const text = `${s.name ?? ''} ${s.use ?? ''}`;
  const raw = set === 'sense_tables' && /dining/.test(r.kind) ? 'dining_room' : set;
  if (raw === 'office' && /copy and mail room/i.test(text)) return undefined;
  if (raw === 'other' && r.kind === 'lounge' && !text.trim()) return 'lounge';
  if (!Object.hasOwn(RECIPES, raw)) return undefined;
  let what = RECIPES[raw];
  if (branded(r)) return /^(lobby|wait|eat|bank|repeat)$/.test(what) ? 'repeat' : undefined;
  if (what === 'lobby' && (f.use === 'medical' || /waiting/i.test(text))) what = 'wait';
  if (what === 'cook' && tradeKitchen(f, r, raw, text)) what = 'galley';
  if (LITTLE.test(text) && !(what === 'teach' && notOnlyChildren(text))) return what === 'teach' ? 'kids' : undefined;
  return what;
}

export function recipeFor(f: Floor, r: PRoom, items: Item[]): Recipe | null {
  const s = r.src;
  if (!r.reached || r.area < 5.5 || r.area > 600) return null;
  const what = kindOf(f, r);
  if (!what) return null;
  const had = covered(items), core = holds(what, items), share = had / r.area;
  const text = `${s.name ?? ''} ${s.use ?? ''}`;
  if (what === 'lobby') {
    if (r.area < 30 || share > (r.area > 80 ? THIN.lobby : 0.035) || seats(items) >= Math.max(3, r.area / 25) || /entry|entrance hall|front hall|host|ticket|post office/i.test(text)) return null;
  } else if (core && (share >= THIN[what] || r.area < 8)) return null;
  if (core && r.area < 30 && /^(care|lab|sleep|teach|eat|lounge)$/.test(what) && share > THIN[what] * 0.8) return null;
  const q = branded(r);
  if (what === 'repeat') {
    if (r.area < 50 || s.space) return null;
    if (!q && !s.tenant && /unknown|unconfirmed|leasable|or (restaurant|office) space|^(retail|ground.floor|commercial) (space|bays)|storefront/i.test(text.trim())) return null;
    if (q) {
      const fam = familyOf(q.brand);
      if ((q.role !== 'whole' && q.role !== 'dine') || !/^(food|shop|bank|post)$/.test(fam) || /^(carry|scoop|show)$/.test(q.brand.p) || q.brand.has.has('few')) return null;
      if (fam === 'food' && !items.some((i) => i.seat)) return null;
    }
  }
  if (Math.min(rw(r.inner), rd(r.inner)) < (core ? 1.8 : 1.2) || hallway(r)) return null;
  if (s.home || Array.isArray(s.furniture) || r.look?.set || r.faces || zoneOf(r) || partOf(r) || curated(f.plan, r)) return null;
  const sp = s.space;
  if (sp && (core || sp.layout === 'open' || sp.density === 'sparse' || sp.seats === 0 || sp.ceilingShape === 'open_air' || sp.look?.set)) return null;
  if (sp?.features?.length && !sp.furniture?.some((q) => CORE[what].test(itemKind(q.kind) ?? ''))) return null;
  if (OPEN.test(text) || sportOf(s, r.kind)) return null;
  if (!s.tenant && f.use === 'house' && /^(teach|shelves|desks|kids)$/.test(what)) return null;
  if (what === 'eat') {
    const e = eateryOf(f.plan, r, f.opts);
    if (e && (e.part === 'serve' || e.service === 'sweets' || /take.?out|carry.?out/i.test(text))) return null;
  }
  if (what === 'shopwork' && /storage|warehouse|equipment|vehicle|garage|print/i.test(text)) return null;
  if (what === 'care' && /counsel|coaching|psychotherap|imaging|anesthes|endoscop|echocardio|nuclear/i.test(text) && core) return null;
  const listed = Array.isArray(s.furnishings) ? s.furnishings.map((q) => vocab(String(q?.item ?? ''))) : [];
  if (listed.some((w) => /^(play_structure|fire_engine|parking_stall|prayer_rug|mixing_console|lighting_truss)$/.test(w))) return null;
  if (what !== 'lounge' && what !== 'sleep' && listed.includes('crib')) return null;
  if (what === 'play' && listed.some((w) => /toy_shelf|folding_table/.test(w))) return null;
  if (items.some((i) => FIELDS.test(i.kind) || (what !== 'repeat' && (i as { fix?: unknown }).fix) || (i.kind === 'custom' && !i.model && i.solid) || (i.y < 0.3 && i.w * i.d > 8 && i.kind !== 'rug'))) return null;
  if (core && what !== 'care' && what !== 'repeat' && f.opts.local?.(r).length) return null;
  return what;
}

const CHAIRS = /^(chair|office_chair|stool)$/;
const onTop = (i: Item) => i.y > 0.3 && i.y < 1.3 && !i.solid && i.d > 0.12 && plain(i);

function strays(r: PRoom, items: Item[], what: Recipe, home: boolean, relay: boolean): Set<Item> {
  const out = new Set<Item>(), hosts = items.filter((i) => stands(i) && !CHAIRS.test(i.kind) && counts(i)).map((i) => ({ i, q: foot(i) }));
  if (what === 'galley') {
    for (const i of items) if (plain(i) && stands(i) && /^(chair|office_chair|stool|table|cafe_table|round_table)$/.test(i.kind)) out.add(i);
    for (const i of items) if (plain(i) && onTop(i) && hosts.some((h) => out.has(h.i) && inRect(h.q, i.x, i.z))) out.add(i);
    return out;
  }
  if (!/^(lobby|wait|lounge|living|meet|study|read|eat|office|desks|computers|teach)$/.test(what)) return out;
  for (const c of items) {
    if (!CHAIRS.test(c.kind) || !stands(c) || !plain(c) || what === 'teach' || what === 'wait') continue;
    const [fx, fz] = yawForward(c.yaw), k = c.d / 2 + 0.3;
    if (edgeDist(r.poly, c.x, c.z) > 0.8 && !hosts.some(({ q }) => inRect(q, c.x + fx * k, c.z + fz * k, 0.3) || inRect(q, c.x, c.z, 0.45))) out.add(c);
  }
  for (const { i, q } of hosts) {
    if (!plain(i)) continue;
    const by = items.filter((c) => c.seat && !out.has(c) && inRect(q, c.x, c.z, 0.9));
    if (i.kind === 'coffee_table' && !by.length) out.add(i);
    if (relay && /table$|^(desk|student_desk)$/.test(i.kind) && i.w * i.d < 5 && by.every((c) => CHAIRS.test(c.kind) && plain(c))) { out.add(i); for (const c of by) out.add(c); }
    if (home && i.kind === 'vending' && /^(lounge|living|eat)$/.test(what)) out.add(i);
  }
  const kept = hosts.filter(({ i }) => !out.has(i));
  for (const i of items) {
    if (!plain(i) || out.has(i)) continue;
    if (i.kind === 'rug' && !kept.some(({ q }) => inRect(q, i.x, i.z, 1.0))) out.add(i);
    else if (i.kind === 'lamp' && i.y < 0.1 && edgeDist(r.poly, i.x, i.z) > 0.8 && !kept.some(({ q }) => inRect(q, i.x, i.z, 0.8))) out.add(i);
    else if (onTop(i) && hosts.some((h) => out.has(h.i) && inRect(h.q, i.x, i.z))) out.add(i);
  }
  return out;
}

function lesser(items: Item[]): Item[][] {
  return cluster(items).filter((g) => plain(g[0]) && /^(plant|cabinet|bookshelf|wardrobe|dresser|fridge|desk|printer|vending|crates|table|cafe_table|coffee_table|chair|tv)$/.test(g[0].kind))
    .sort((a, b) => b[0].w * b[0].d - a[0].w * a[0].d).slice(0, 4);
}

export function fillFloor(f: Floor, laid: Laid): Laid {
  const plan = f.plan;
  if (SKIP.has(f.b.id)) return laid;
  const by: Item[][] = plan.rooms.map(() => []);
  for (const i of laid.items) by[i.room]?.push(i);
  const entry = new Set(plan.exits.map((e) => e.door.a));
  const jobs: { r: PRoom; what: Recipe; rank: number; lost?: Set<Item> }[] = [];
  for (const r of plan.rooms) {
    if (ownerOf(plan, r.i)) continue;
    let items = by[r.i], lost: Set<Item> | undefined;
    const k = r.reached && r.area >= 5.5 && r.area < 80 ? kindOf(f, r) : undefined;
    if (k && /^(office|desks|sleep|meet|study|care)$/.test(k) && !r.src.unit && claimedBy(plan, r.i) !== 'homes') {
      const core = items.filter((i) => CORE[k].test(i.kind));
      if (core.length && core.length <= 2 && core.every(plain) && doomed(f, r, items)) {
        lost = new Set();
        for (const c of core) { const q = foot(c); lost.add(c); for (const i of items) if ((CHAIRS.test(i.kind) && inRect(q, i.x, i.z, 0.7)) || (onTop(i) && inRect(q, i.x, i.z))) lost.add(i); }
        items = items.filter((i) => !lost!.has(i));
      }
    }
    const what = recipeFor(f, r, items);
    if (what) jobs.push({ r, what, lost, rank: (entry.has(r.i) ? 60 : 0) + (holds(what, items) ? 0 : 50) + Math.min(r.doors.length, 5) * 8 + Math.min(r.area, 200) / 10 });
  }
  if (!jobs.length) return laid;
  jobs.sort((a, b) => b.rank - a.rank || a.r.i - b.r.i);
  const low = (f.opts.density ?? 1) < 0.8 ? 0.6 : 1, budget = Math.min(FLOOR_BUDGET * 1.5, FLOOR_BUDGET + jobs.length * 8000) * low, S = new Stock(f, laid.items, budget);
  const gone = new Set<Item>(), added: Item[] = [], people = new Map<number, Npc[]>();
  for (const { r, what, lost } of jobs.slice(0, MOST_ROOMS)) {
    const home = f.use === 'house' && !r.src.tenant, was = by[r.i].filter((i) => !lost?.has(i)), npcs = laid.npcs.filter((n) => n.room === r.i);
    const lacks = !holds(what, was), only = (!!r.src.space && !/^(lounge|living|dorm)$/.test(r.kind)) || r.src.kind === 'other' || S.left < 0;
    if (!lacks && S.left < 0) continue;
    if (lacks && S.left < -150000 * low) break;
    const relay = !only && !/^(office|wait|lobby)$/.test(what) && covered(was) < r.area * 0.04;
    const attempt = (drop: Set<Item>, tight: number) => {
      const kept = drop.size ? was.filter((i) => !drop.has(i)) : was, G = new Ground(f, r, S, kept, npcs, tight);
      G.cap = Math.min(ROOM_BUDGET * low, Math.max(40000, budget / Math.max(4, jobs.length / 2)));
      furnishRoom(G, what, covered(kept), home, only || (tight > 1 && what !== 'sleep'));
      return { G, drop };
    };
    const undo = (G: Ground) => { S.left += G.spent; };
    const ok = (G: Ground) => G.got > 0 && (!lacks || holds(what, G.added));
    const drop = only || claimedBy(plan, r.i) ? new Set<Item>() : strays(r, was, what, home, relay);
    let t = attempt(drop, 0);
    if (lacks && !ok(t.G)) {
      undo(t.G); t = attempt(drop, 1);
      if (!ok(t.G)) { undo(t.G); t = attempt(drop, 2); }
      if (!ok(t.G)) {
        const give = r.area < 60 ? lesser(was) : [];
        for (const g of give.length > 1 && what === 'sleep' ? [...give, give.flat()] : give) {
          undo(t.G); t = attempt(new Set([...drop, ...g]), 2);
          if (ok(t.G)) break;
        }
      }
    }
    const { G } = t;
    if (!ok(G) || (!lacks && what !== 'galley' && seats(G.added) < seats([...t.drop]))) { undo(G); continue; }
    const out = new Set([...t.drop, ...(lost ?? [])]);
    for (const i of out) gone.add(i);
    added.push(...G.added);
    const taken = G.puts.map((p) => inset(p.box, -0.2)), free = G.added.filter((i, n) => i.seat && i.kind !== 'bench' && n % 2 === 1);
    const left = new Set([...out].filter((i) => i.seat).map((i) => `${i.x},${i.z}`));
    people.set(r.i, npcs.flatMap((n): Npc[] => {
      if (n.role === 'sit' && left.has(`${n.x},${n.z}`)) { const s = free.shift(); return s ? [{ ...n, x: s.x, z: s.z, yaw: s.yaw }] : []; }
      return n.role === 'guest' && taken.some((q) => inRect(q, n.x, n.z)) ? [] : [n];
    }));
  }
  if (!added.length) return laid;
  return { items: [...laid.items.filter((i) => !gone.has(i)), ...added], npcs: [...laid.npcs.filter((n) => !people.has(n.room)), ...[...people.values()].flat()] };
}

export const pass: Pass = { furnish: fillFloor };

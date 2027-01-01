import type { PropMaterial, PropProfile, PropQuery, PropTendency } from './api.ts';
import { streetLamp } from './nport1/streetlamp.ts';

type More = Partial<PropProfile>;
const loose = (family: string, mass: number, material: PropMaterial, outcome: PropTendency = 'auto', more?: More): PropProfile =>
  Object.freeze({ family, fixing: 'loose' as const, mass, material, outcome, threshold: 0, ...more });
const fixed = (family: string, mass: number, material: PropMaterial, threshold: number, outcome: PropTendency = 'bend', more?: More): PropProfile =>
  Object.freeze({ family, fixing: 'fixed' as const, mass, material, outcome, threshold, snapAt: threshold * 15, ...more });
const solid = (family: string, material: PropMaterial = 'metal'): PropProfile =>
  Object.freeze({ family, fixing: 'solid' as const, mass: 1000, material, outcome: 'auto' as const, threshold: Infinity });

const SIGN = fixed('sign', 14, 'metal', 4500);

const TABLE: Record<string, PropProfile> = {
  cone: loose('cone', 3.5, 'rubber', 'tip', { restitution: 0.35 }),
  bin: loose('bin', 16, 'plastic', 'tip'),
  drum: loose('cone', 12, 'plastic', 'tip'),
  trashbags: loose('bags', 10, 'plastic', 'shove', { restitution: 0.05, friction: 1 }),
  boxes: loose('box', 6, 'wood', 'auto', { fractureAt: 500, restitution: 0.1 }),
  crates: loose('crate', 10, 'wood', 'auto', { fractureAt: 900 }),
  pallets: loose('crate', 45, 'wood', 'shove'),
  kegs: loose('crate', 40, 'metal', 'shove'),
  chair: loose('chair', 7, 'wood', 'auto'),
  table: loose('table', 18, 'metal', 'auto'),
  picnic: loose('table', 70, 'wood', 'shove', { fractureAt: 9000 }),
  newsbox: loose('newsbox', 28, 'metal', 'auto'),
  board: loose('board', 6, 'wood', 'tip'),
  grill: loose('grill', 15, 'metal', 'auto'),
  give_box: fixed('box', 20, 'wood', 3500, 'snap', { fractureAt: 1500 }),
  book_drop: loose('mailbox', 80, 'metal', 'shove'),

  sign: SIGN,
  board_sign: fixed('sign', 35, 'metal', 9000, 'bend', { snapAt: 40000 }),
  notice: fixed('board', 40, 'wood', 9000, 'snap', { fractureAt: 3500 }),
  library: fixed('box', 20, 'wood', 3500, 'snap', { fractureAt: 1500 }),
  meter: fixed('meter', 18, 'metal', 6000),
  pay_station: fixed('meter', 60, 'metal', 14000, 'bend', { snapAt: 70000 }),
  pedestal: fixed('post', 6, 'plastic', 4500),
  mailbox: fixed('mailbox', 60, 'metal', 10000, 'snap'),
  bench: fixed('bench', 55, 'metal', 9000, 'snap'),
  hydrant: fixed('hydrant', 100, 'metal', 22000, 'snap', { gush: true }),
  fountain: fixed('fountain', 50, 'metal', 12000, 'snap', { gush: true }),
  repair: fixed('post', 40, 'metal', 10000, 'snap'),
  lamp: fixed('lamp', 60, 'metal', 16000, 'bend', { snapAt: 90000 }),
  wood_fence: fixed('fence', 30, 'wood', 5000, 'snap', { fractureAt: 1200 }),
  chain_fence: fixed('fence', 25, 'metal', 8000, 'bend', { snapAt: Infinity }),
  light_fence: fixed('fence', 15, 'metal', 4000, 'snap'),

  tree: solid('tree', 'wood'), stone: solid('stone', 'stone'), pole: solid('pole'), heavy: solid('heavy'),
};

const KIND: Record<string, string> = {
  cone: 'cone', traffic_cone: 'cone', bin: 'bin', litter_bin: 'bin', cart: 'bin', trash: 'bin', waste_basket: 'bin', trashbags: 'trashbags',
  boxes: 'boxes', crates: 'crates', pallets: 'pallets', kegs: 'kegs', lawn_chair: 'chair', chair: 'chair', cafe_table: 'table', table: 'table',
  picnic: 'picnic', newsbox: 'newsbox', news_rack: 'newsbox', sign: 'sign', bus_stop_sign: 'sign', bus_bench: 'bench', seat: 'bench', patio_set: 'table', picnic_table: 'picnic', sandwich_board: 'board', trash_can: 'bin', post_lamp: 'lamp',
  guide_sign: 'board_sign', building_sign: 'board_sign', notice_board: 'notice', meter: 'meter', pedestal: 'pedestal', mailbox: 'mailbox',
  bench: 'bench', hydrant: 'hydrant', drinking: 'fountain', bike_repair: 'repair',
  utility_pole: 'pole', lamp: 'pole', lot_lamp: 'pole', signal: 'pole', floodlight: 'pole', tree: 'tree', statue: 'stone', sculpture: 'stone',
  wall: 'stone', curbwall: 'stone', bollard: 'heavy', dumpster: 'heavy', grease: 'heavy', cabinet: 'heavy', transformer: 'heavy', guard: 'heavy',
  condenser: 'heavy', bike_rack: 'heavy', planter: 'stone',
};
const MODEL: [RegExp, string][] = [
  [/little_free_library/, 'library'], [/give_box/, 'give_box'], [/pay_station/, 'pay_station'], [/book_drop/, 'book_drop'], [/(^|_)grill/, 'grill'],
  [/(^|_)cones?(_|$)/, 'cone'], [/construction_barrel|traffic_drum/, 'drum'], [/news_?(box|rack|stand)|newspaper/, 'newsbox'], [/sandwich|a_frame|sidewalk_sign|chalkboard/, 'board'],
  [/trash|litter|waste|recycl|garbage|(^|_)bin(_|$)/, 'bin'], [/chair|stool/, 'chair'], [/(bistro|cafe|patio).*table|table/, 'table'],
];
const MATERIALS = new Set<string>(['metal', 'wood', 'plastic', 'rubber', 'stone', 'glass']);
const MASONRY = /concrete|cement|stone|granite|marble|precast|masonry/;

const cache = new Map<string, PropProfile>();
function made(key: string, material: PropMaterial): PropProfile {
  const base = TABLE[key];
  if (base.material === material || base.fixing === 'solid') return base;
  const id = `${key}/${material}`;
  let p = cache.get(id);
  if (!p) {
    const heavier = material === 'metal' && base.material === 'plastic' ? 1.6 : material === 'plastic' && base.material === 'metal' ? 0.6 : 1;
    p = Object.freeze({ ...base, material, mass: base.mass * heavier, ...(material === 'wood' && base.fixing === 'fixed' ? { outcome: 'snap' as const, fractureAt: Math.max(800, base.mass * 60) } : {}) });
    cache.set(id, p);
  }
  return p;
}

export function fallbackProfile(q: PropQuery): PropProfile {
  if (q.source.startsWith('activit') || q.fixed || q.beacon) return TABLE.heavy;
  const model = (q.model ?? '').toLowerCase();
  if (q.panel || (q.source === 'world' && (q.kind === 'wood' || q.kind === 'chain' || q.kind === 'fence'))) {
    if (q.kind === 'wood' || q.material === 'wood') return TABLE.wood_fence;
    return q.kind === 'chain' ? TABLE.chain_fence : TABLE.light_fence;
  }
  const key = KIND[q.kind] ?? (q.kind.endsWith('_sign') && q.source === 'world' ? 'sign' : MODEL.find(([re]) => re.test(model || q.kind))?.[1]);
  const told = q.material && MATERIALS.has(q.material) ? (q.material as PropMaterial) : undefined;
  if (!key) {
    if (q.mass === undefined || q.source !== 'world') return TABLE.heavy;
    const m = Math.max(5, q.mass * 0.5), id = `other/${m}/${told}/${q.post}`;
    let p = cache.get(id);
    if (!p) cache.set(id, (p = q.post ? fixed('post', m, told ?? 'metal', 300 * m) : loose('other', m, told ?? 'metal')));
    return p;
  }
  const base = TABLE[key];
  if (base.fixing === 'solid') return base;
  if (told === 'stone' || MASONRY.test(model)) {
    return TABLE.stone;
  }
  return told ? made(key, told) : base;
}

const FIXING = new Set(['loose', 'fixed', 'solid']), TEND = new Set(['auto', 'shove', 'tip', 'bend', 'snap']);
export function sound(p: Partial<PropProfile> | null | undefined, q: PropQuery): PropProfile {
  if (!p) return fallbackProfile(q);
  if (p.fixing === 'solid') return p.material && p.family ? (p as PropProfile) : { ...TABLE.heavy, ...p } as PropProfile;
  let out = p as PropProfile;
  const ok = FIXING.has(out.fixing) && MATERIALS.has(out.material) && TEND.has(out.outcome) && out.mass > 0 && Number.isFinite(out.mass) && !!out.family
    && (out.fixing === 'loose' || (out.threshold >= 0 && Number.isFinite(out.threshold)));
  if (!ok) {
    const base = fallbackProfile(q), given = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
    out = { ...base, ...given };
    if (!MATERIALS.has(out.material)) out.material = base.material;
    if (!TEND.has(out.outcome)) out.outcome = 'auto';
    if (!(out.mass > 0 && Number.isFinite(out.mass))) out.mass = base.mass;
    if (!FIXING.has(out.fixing)) out.fixing = base.fixing;
    if (out.fixing !== 'solid' && !(out.threshold >= 0 && Number.isFinite(out.threshold))) out.threshold = out.fixing === 'loose' ? 0 : Math.max(3000, out.mass * 250);
  }
  return out.fixing === 'loose' && out.mass > 400 ? { ...out, fixing: 'solid' } : out;
}

const eased = new WeakMap<PropProfile, Map<number, PropProfile>>();

export function yielding(p: PropProfile, q: PropQuery, weight: number): PropProfile {
  const lamp = streetLamp(q, weight);
  if (lamp) return lamp;
  if (p.fixing === 'solid') {
    p = fallbackProfile(q);
    if (p.fixing === 'solid') p = fallbackProfile({ source: 'world', id: q.id, kind: 'other', mass: weight, material: q.material, post: q.post });
  }
  const most = 2 + weight / 80;
  if (p.fixing === 'loose') {
    const first = p.bands?.[0];
    if (!first) return (p.minSpeed ?? 0) > most ? { ...p, minSpeed: most } : p;
    return first.speed > most ? remember(p, most, () => ({ ...p, bands: [{ ...first, speed: most }, ...p.bands!.slice(1)] })) : p;
  }
  const cap = 0.5 * 800 * most * most, first = p.bands?.[0]?.energy ?? p.threshold;
  if (first <= cap && p.threshold <= cap) return p;
  return remember(p, most, () => {
    const energy = Math.min(first, cap);
    return { ...p, threshold: Math.min(p.threshold, energy), snapAt: p.bands?.length ? p.snapAt : p.snapAt ?? p.threshold * 6, bands: p.bands?.length ? [{ ...p.bands[0], speed: Math.min(p.bands[0].speed, most), energy }, ...p.bands.slice(1)] : p.bands };
  });
}
function remember(p: PropProfile, k: number, make: () => PropProfile) {
  let m = eased.get(p);
  if (!m) eased.set(p, (m = new Map()));
  let o = m.get(k);
  if (!o) m.set(k, (o = make()));
  return o;
}

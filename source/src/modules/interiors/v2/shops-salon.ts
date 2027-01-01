import type { XZ } from '../../../core/data.ts';
import { clamp, rCenter } from '../geom.ts';
import type { Side } from '../looks/site.ts';
import type { Fitted } from './shops-draw.ts';
import { ahead, bit, dist, facing, HALF_TURN, neg, pos, QUARTER, side, type Bit, type Shop } from './shops-floor.ts';

export type Care = 'hair' | 'barber' | 'nails' | 'tattoo' | 'spa' | 'tan';
export type Part = 'whole' | 'front' | 'back' | 'cell';

export function careOf(text: string): Care {
  const t = text.toLowerCase();
  if (/tanning|\btan\b|sunbed/.test(t)) return 'tan';
  if (/tattoo|piercing/.test(t)) return 'tattoo';
  if (/\bnails?\b|manicure|pedicure/.test(t)) return 'nails';
  if (/massage|\bspa\b|aesthetic|esthetic|skin ?care|facial|waxing|lash|brow|wellness/.test(t) && !/hair|salon|barber/.test(t)) return 'spa';
  if (/barber/.test(t) && !/salon|hair/.test(t.replace(/barber ?shop/g, ''))) return 'barber';
  return 'hair';
}

const LOOKS: Record<Care, [number, number][]> = {
  hair: [[0xe8e2d8, 0x6a4a44], [0xc8a880, 0x4a5a58], [0xd8ccc0, 0x8a5a62], [0x5a4a40, 0xb08a6a]],
  barber: [[0x6a4630, 0x7a2a24], [0x4a3a30, 0x2e4a44], [0x7a5a40, 0x2a2c34]],
  nails: [[0xf0e6e4, 0xc88a98], [0xe8e0ec, 0x8a6a9a], [0xe6dccf, 0xa86a5a]],
  tattoo: [[0x3a3436, 0x7a2a2a], [0x4a4038, 0x2a4a4a], [0x34383e, 0x8a5a2a]],
  spa: [[0xb89878, 0x8a9a80], [0xc8b098, 0x7a8a94], [0xa88a70, 0xa89080]],
  tan: [[0xe8d8c0, 0xd87a3a], [0xd8c0a0, 0x3a8a9a]],
};
const ART = ['furn_hd_art_cafe_tulips', 'furn_hd_art_cafe_still_life', 'furn_hd_art_cafe_coffee_hills'];

export function furnishCare(S: Shop, care: Care, part: Part, text: string): number {
  [S.c, S.c2] = LOOKS[care][Math.floor(S.R() * LOOKS[care].length)];
  const A = S.r.area, serves = part === 'whole' || part === 'front';
  S.limit(200);
  const wait = serves ? greet(S, care) : undefined;
  let n = 0;
  switch (care) {
    case 'hair': case 'barber': n = hair(S, care, /spa/.test(text) && part === 'whole'); break;
    case 'nails': n = nails(S); break;
    case 'tattoo': n = tattoo(S); break;
    case 'spa': n = part === 'cell' ? cell(S, massage(S)) : part === 'front' ? lounge(S) : bays(S, massage(S), S.count(A / 16, 1, 8)); break;
    case 'tan': n = part === 'cell' ? cell(S, [bit(S.kit(S.R() < 0.3 ? 'tanbooth' : 'tanbed'))]) : part === 'front' ? lounge(S) : bays(S, [bit(S.kit('tanbed'))], S.count(A / 14, 1, 8)); break;
    default: { const never: never = care; return never; }
  }
  wait?.();
  if (part !== 'cell') {
    const plant = S.model('plant', 'furn_home_plant');
    S.near([bit(plant)], ahead(S.entry, side(S.inward), 2.5), { glass: true, reach: 6 });
    if (A > 70) S.near([bit(plant)], S.rear, { glass: true, reach: 6 });
    if (care !== 'tattoo') for (let i = 0; i < (A > 60 ? 2 : 1); i++) S.hang(S.model('art', ART[(i + Math.floor(S.R() * 3)) % 3]), S.at(i ? S.W / 2 : -S.W / 2, S.D * (0.3 + i * 0.4)));
  }
  return n;
}

function greet(S: Shop, care: Care): () => void {
  const small = S.r.area < 40, w = small ? 1.3 : 1.8;
  const lean = (S.entry[0] - S.o[0]) * S.inward[1] - (S.entry[1] - S.o[1]) * S.inward[0];
  const toward = lean > 0 ? -1 : 1, goal = ahead(ahead(S.entry, S.inward, clamp(S.D * 0.25, 2.4, 4)), side(S.inward), toward * Math.min(2.5, S.W * 0.3));
  const desk = care === 'tattoo' ? S.counter(S.ware('casetill', 'jewelry', [w, 1.0, 0.6]), goal) : S.counter(S.kit('desk', [w, 1.05, 0.7]), goal);
  const wait = () => {
    const seatAt = care === 'barber' || care === 'tattoo' ? S.model('bench', 'furn_com_waiting_chairs') : small ? S.model('armchair', 'furn_home_armchair') : S.model('sofa', 'furn_home_loveseat');
    const seat = S.near([bit(seatAt)], ahead(S.entry, side(S.inward), -toward * 3), { glass: true, front: 0.8, reach: 8 });
    if (seat && S.R() < 0.6) S.sit(seat[0]);
    if (care !== 'tattoo' && !small) S.near([bit(S.ware('shelving', 'beauty', [1.4, 1.9, 0.4], S.c))], desk ? pos(desk) : S.entry, { front: 0.8, reach: 7 });
  };
  if (S.r.area >= 60) { wait(); return () => {}; }
  return wait;
}

function rows(S: Shop, make: (i: number) => Bit[], pitch: number, most: number, walls: Side[], each?: (g: Fitted[], s: Side) => void, front = 0.6) {
  const ok = (p: XZ) => S.works(p);
  const n = S.along(make, pitch, most, walls, { ok, each, front });
  return n >= Math.ceil(most * 0.6) ? n : n + S.along((i) => make(n + i), pitch, most - n, walls, { ok, each, front, glass: true });
}

function hair(S: Shop, care: Care, spa: boolean): number {
  const A = S.r.area, chair = S.model('salon_chair', 'furn_com_salon_chair'), st = S.kit('station'), tr = S.kit('trolley');
  const most = S.count(A / 14, 2, care === 'barber' ? 8 : 12);
  const one = (i: number) => [bit(st), bit(chair, 0, st.d / 2 + chair.d / 2 + 0.3, HALF_TURN), ...(care === 'hair' && i % 2 ? [bit(tr, 0.85, 0.05, 0, true)] : [])];
  let k = 0;
  const serve = (g: Fitted[]) => {
    const c = g[1];
    if (k++ % 4 === 1 && k < 8) { S.sit(c); if (k < 4) S.person(ahead(pos(c), facing(c), -0.2, 0.85), neg(side(facing(c)))); }
  };
  if (care === 'hair' && A > 30) {
    const wash = S.kit('wash');
    S.along(() => [bit(wash)], 1.3, S.count(A / 40, 1, 4), S.rears(), { front: 0.7, ok: (p) => S.works(p) && dist(p, S.entry) > Math.min(S.D, S.W) * 0.6 }) || S.near([bit(wash)], S.rear, { glass: true, front: 0.6 });
  }
  if (spa && A > 120) bays(S, massage(S), 3, Math.min(12, Math.max(S.W, S.D) * 0.4));
  const wide = Math.min(S.W, S.D) > 9;
  let n = rows(S, one, 1.9, wide ? Math.ceil(most * 0.65) : most, S.flanks(), serve);
  if (n < most && Math.min(S.W, S.D) > 6.5) {
    const tw = S.kit('twin'), off = tw.d / 2 + chair.d / 2 + 0.3;
    const pair = () => [bit(tw), bit(chair, 0, off, HALF_TURN), bit(chair, 0, -off, 0)];
    const f = S.D > S.W ? side(S.inward) : S.inward;
    n += 2 * S.grid(pair, f === S.inward ? 2.2 : 5.2, f === S.inward ? 5.2 : 2.2, Math.ceil((most - n) / 2), { f, gap: 0.9, work: true, each: serve });
    if (!n) n += 2 * +(!!S.open(pair(), S.at(0, S.D * 0.6), [f, side(f)], 0.6));
  }
  if (n < 2) n += S.along(one, 1.6, 2 - n, S.flanks(), { glass: true, front: 0.2, each: serve });
  S.near([bit(S.kit('towels'))], S.rear, { front: 0.6 });
  if (care === 'hair' && A > 80) S.along(() => [bit(S.kit('dryer'))], 1.2, 2, S.rears(), { front: 0.6, glass: true, ok: (p) => dist(p, S.entry) <= S.reach });
  if (care === 'barber') S.hang({ ...S.model('wall_tv', 'furn_home_tv_wall'), y: 2.15 }, S.at(S.W / 2, S.D * 0.5));
  return n;
}

function nails(S: Shop): number {
  const A = S.r.area, pedi = S.kit('pedicure'), man = S.kit('manicure'), stool = S.kit('stool'), chair = S.model('chair', 'furn_com_chair_shell');
  S.along(() => [bit(S.kit('polish'))], 1.5, S.count(A / 60, 1, 2), S.flanks(), { front: 0.8 });
  const walls = S.flanks();
  let n = rows(S, () => [bit(pedi), bit(stool, 0, pedi.d / 2 + 0.3, HALF_TURN)], 1.35, S.count(A / 22, 2, 7), walls, undefined, 0.7);
  const set = () => [bit(man), bit(chair, -0.1, man.d / 2 + 0.35, HALF_TURN), bit(stool, -0.1, -(man.d / 2 + 0.3))];
  const want = S.count(A / 20, 2, 6), f = S.D > S.W ? side(S.inward) : S.inward;
  const each = (g: Fitted[]) => { if (n++ % 4 === 1) S.sit(g[1]); };
  let m = S.grid(set, f === S.inward ? 2.0 : 3.0, f === S.inward ? 3.0 : 2.0, want, { f, gap: 0.6, work: true, each });
  if (m < Math.min(want, 3)) m += S.along(set, 1.8, want - m, S.flanks(), { off: 0.35, glass: true, front: 0.5, each });
  if (!m && S.open(set(), rCenter(S.r.inner), [f, side(f)], 0.3)) m++;
  S.near([bit(S.kit('towels'))], S.rear, { front: 0.6 });
  return n + m;
}

function tattoo(S: Shop): number {
  const A = S.r.area, ink = S.kit('ink'), tray = S.kit('tray'), stool = S.kit('stool'), scr = S.kit('screen', [1.8, 1.5, 0.08], 0x4a4446, 0x2a2a2e);
  const set = () => [bit(ink, -0.2, 0.3), bit(tray, 0.6, 0.1), bit(stool, 0.55, 0.8, -QUARTER), bit(scr, 1.1, 0.3, QUARTER, true)];
  const most = S.count(A / 18, 1, 6);
  const each = (g: Fitted[]) => { S.hang(S.kit('flash', [1.1, 1.1, 0.04]), pos(g[0])); };
  let n = rows(S, set, 2.8, most, S.flanks(), each, 0.7);
  if (n < most && Math.min(S.W, S.D) > 8) n += S.grid(set, 3.6, 4.2, most - n, { gap: 1, work: true });
  if (!n && S.open(set(), rCenter(S.r.inner), [S.inward, side(S.inward)], 0.4)) n++;
  for (let i = 0; i < 2; i++) S.hang({ ...S.kit('flash'), tint: i + 1 }, S.at(i % 2 ? S.W / 2 : -S.W / 2, S.D * (0.25 + i * 0.4)));
  S.near([bit(S.model('sink', 'furn_acad_sink_cabinet'))], S.rear, { front: 0.6, glass: true });
  return n;
}

const massage = (S: Shop): Bit[] => [bit(S.modelOr('exam_table', 'furn_com_massage_table', 'couch'))];

function bays(S: Shop, core: Bit[], most: number, least = 0): number {
  const it = core[0].it, bw = Math.max(2.4, it.w + 1.4), bd = Math.max(2.7, it.d + 0.6);
  const wall = 0xd8ccb8, scr = S.kit('screen', [bd, 2.1, 0.08], wall, S.c), cur = S.kit('curtain', [bw - 1.5, 2.1, 0.08], S.c2, S.c);
  const set = () => [bit(it, -0.25, 0.2), bit(scr, -bw / 2, 0, QUARTER), bit(scr, bw / 2, 0, QUARTER), bit({ ...cur, solid: false }, -0.75, bd / 2, 0, true),
    ...(it.w < 1 ? [bit(S.kit('sideboard', [0.9, 0.85, 0.4]), bw / 2 - 0.28, -0.5, -QUARTER, true)] : [])];
  const walls = S.rears().sort((a, b) => +(b.len > 6) - +(a.len > 6));
  let n = S.along(set, bw + 0.15, most, walls, { glass: true, front: 1.0, ok: (p) => S.works(p) && dist(p, S.entry) > least });
  if (n < Math.min(most, 3)) {
    const low = S.kit('screen', [2.2, 1.5, 0.08], S.c2, S.c), f = S.D > S.W ? S.inward : side(S.inward);
    const pair = () => [bit(low, 0, 0, QUARTER), bit(it, -1.1), bit(it, 1.1)];
    for (let i = 0; i < (S.r.area > 200 ? 2 : 1) && n < most - 1; i++) if (S.open(pair(), S.at(0, S.D * 0.65), [f, side(f)], 1.1, 8)) n += 2;
    if (S.r.area > 80) rest(S);
    S.near([bit(S.kit('towels'))], S.rear, { front: 0.6, glass: true });
  }
  if (n) return n;
  return S.near([bit(it)], S.rear, { off: 0.4, glass: true }) || S.open([bit(it)], rCenter(S.r.inner), [S.inward, side(S.inward)], 0.3) ? 1 : 0;
}

function cell(S: Shop, core: Bit[]): number {
  const it = core[0].it, c = rCenter(S.r.inner), long: XZ = S.D >= S.W ? S.inward : side(S.inward);
  const g = (it.w > 1 ? S.near([bit(it, 0, 0, it.d > 1.5 ? QUARTER : 0)], S.rear, { off: 0.25, glass: true, front: 0.8 }) : null) ?? S.open([bit(it)], c, [long, side(long)], 0.5) ?? S.near([bit(it)], S.rear, { off: 0.3, glass: true }) ?? S.open([bit(it)], c, [long, side(long)], 0);
  if (!g) return 0;
  const at = pos(g[0]);
  if (S.r.area > 50) {
    let n = 1;
    for (let i = 0; i < S.count(S.r.area / 30, 1, 3); i++) if (S.open([bit(it), bit(S.kit('screen', [2.4, 1.8, 0.08], 0xe4dccf, S.c), 1.2, 0, QUARTER, true)], c, [long, side(long)], 1.2)) n++;
    S.near([bit(S.kit('towels'))], at, { front: 0.6 });
    return n;
  }
  S.near([bit(S.kit('sideboard'))], at, { front: 0.5, glass: true });
  S.near([bit(S.model('chair', 'furn_home_dining_chair'))], ahead(at, S.inward, 2), { glass: true, front: 0.4 });
  S.near([bit(S.model('lamp', 'furn_home_floor_lamp'))], S.rear, { glass: true });
  S.hang(S.model('art', ART[0]), at);
  return 1;
}

function rest(S: Shop): Fitted[] | null {
  const c = rCenter(S.r.inner), sofa = S.model('sofa', 'furn_home_loveseat'), arm = S.model('armchair', 'furn_home_armchair'), low = S.model('coffee_table', 'furn_home_coffee_table');
  const set = [bit({ ...S.model('rug', 'furn_home_rug') }), bit(low), bit(sofa, 0, -1.1), bit(arm, -0.55, 1.15, HALF_TURN, true), bit(arm, 0.55, 1.15, HALF_TURN, true)];
  const g = S.open(set, c, [S.inward, side(S.inward), neg(S.inward)], 0.7);
  if (g) S.sit(g.find((i) => i.seat) ?? g[0]);
  return g;
}
function lounge(S: Shop): number {
  const c = rCenter(S.r.inner), g = rest(S);
  let n = g ? 1 : 0;
  for (let i = 0; i < 2; i++) if (S.near([bit(S.ware('shelving', 'beauty', [1.4, 1.9, 0.4]))], S.at(i ? S.W / 2 : -S.W / 2, S.D * 0.7), { front: 0.8 })) n++;
  S.near([bit(S.kit('towels'))], S.rear, { front: 0.6 });
  S.near([bit(S.model('lamp', 'furn_home_floor_lamp'))], c, { glass: true });
  return n;
}

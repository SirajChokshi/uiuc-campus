import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { itemRect } from '../furnish.ts';
import { clamp, inPoly, inset, overlaps, rCenter, rd, rw } from '../geom.ts';
import { clearAt } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { gear, type Fitted, type Piece } from './rule-workshop-gear.ts';
import type { Calling, Trade } from './rule-workshop-trades.ts';
import { ahead, bit, dist, HALF_TURN, neg, pos, Shop, side, type Bit } from './shops-floor.ts';
import { GEAR as GALLEY, type Gear as Galley } from './tpl-e-gear.ts';

const LIB = {
  bench: ['util_workbench', 'workbench'], tools: ['util_tool_cabinet', 'cabinet'], shelf: ['util_storage_shelf', 'shelf'], stool: ['acad_stool_lab', 'stool'],
  seat: ['home_bar_stool', 'stool'], grow: ['util_grow_bench', 'table'], hay: ['util_hay_bale', 'crates'], pallet: ['util_pallet', 'crates'],
  sink: ['com_kitchen_sink', 'sink'], basin: ['acad_sink_cabinet', 'sink'], files: ['util_flat_file', 'cabinet'], 
  statue: ['util_statue', 'statue'], piano: ['acad_piano_upright', 'piano'], produce: ['com_produce_stand', 'display_table'],
  desk: ['acad_computer_workstation', 'desk'], clock: ['acad_wall_clock', 'clock'], fire: ['acad_fire_extinguisher_cabinet', 'board'],
} as const;
type Lib = keyof typeof LIB;
type What = Piece | `@${Lib}` | `~${Galley}`;

interface Recipe {
  wall: What[];
  once?: What[];
  floor: What[];
  hang: What[];
  seat?: Lib;
  per?: number; each?: number;
  sign?: [string, number, number];
  lamps?: boolean;
  extra?: string;
}

const SEATED = /^(goldsmith|techbench|luthier|prepbench)$/;
const GATHER = /^(guitartable|gemtable|makertable|claytable|crafttable|lighttable|preptable)$/;

function planFor(c: Calling, r: PRoom): Recipe {
  const { trade, said, text } = c, big = r.area > 110;
  switch (trade) {
    case 'jewel': return { wall: ['goldsmith', 'jewelcase', 'goldsmith', 'polisher', 'goldsmith'], once: ['safe'], floor: ['gemtable'], hang: ['sketch', '@clock', 'sketch'], seat: 'seat', each: 6, per: 24, sign: ['JEWELRY WORKSHOP', 0x2e3e38, 0xd8b870] };
    case 'farm': return {
      wall: ['farmbench', 'farmrack', 'longtools', '@tools', '@bench', 'farmrack', 'compressor'], once: ['welder', 'drums'],
      floor: ['farmtable', 'feed', '@hay', 'engine', 'crates', 'plough', 'farmtable', 'tyres', 'feed'], hang: ['pegboard', 'orders', 'safety'], per: 16, each: 11,
      sign: [/dairy/.test(text) ? 'DAIRY FARM SHOP' : 'FARM SHOP', 0x7a2e24, 0xf0e4c8],
    };
    case 'grounds': return { wall: ['farmbench', 'farmrack', 'longtools', '@tools', 'gardenrack'], once: ['compressor'], floor: ['farmtable', 'pushmower', 'engine', 'feed', 'pushmower', 'tyres'], hang: ['pegboard', 'orders', 'safety'], per: 12, each: 12, sign: [/turf/.test(text) ? 'TURF EQUIPMENT' : 'SMALL ENGINE SHOP', 0x2e5a34, 0xf0e4c8] };
    case 'potting': return { wall: ['potting', 'growrack', 'gardenrack', 'potting', 'growrack'], once: ['@sink', 'longtools'], floor: ['@grow', 'seedlings', 'soilbin', '@grow', 'seedlings', 'barrow'], hang: ['botany', 'orders'], per: 14, each: 11, sign: ['POTTING ROOM', 0x3a5a3a, 0xf0e8d0] };
    case 'prep': return { wall: ['prepbench', 'samplerack', 'prepbench', 'dryer', 'samplerack'], once: ['@sink'], floor: /fruit|orchard/.test(text) ? ['preptable', '@produce', 'preptable', 'feed'] : ['preptable', 'preptable', 'feed', 'seedlings'], hang: ['botany', 'orders', '@clock'], per: 14, each: 10, extra: /fruit|orchard/.test(text) ? 'fruit' : '', sign: ['SAMPLE PREPARATION', 0x5a4a30, 0xf0e8d0] };
    case 'cores': return { wall: ['cores', 'prepbench', 'cores', 'rocksaw'], once: ['@sink'], floor: ['rocksaw', 'preptable', 'preptable'], hang: ['blueprint', 'safety'], per: 16, each: 10, extra: 'rock', sign: ['CORE PREPARATION', 0x4a4a48, 0xf0e8d0] };
    case 'machine': return { wall: ['@bench', 'mill', '@tools', 'bars', 'drill', 'partsrack', '@bench', 'mill'], once: big ? ['mill', 'welder'] : ['mill', 'compressor'], floor: ['lathe', 'makertable', '@bench', 'bandsaw', 'lathe', 'farmtable'], hang: ['blueprint', 'safety', 'pegboard'], per: 16, each: 12, sign: [/weld/.test(text) ? 'WELDING SHOP' : 'MACHINE SHOP', 0x2c4460, 0xf0f0e8] };
    case 'project': return { wall: ['@bench', 'printers', '@tools', 'techbench', 'partsrack'], once: ['laser'], floor: ['chassis', 'makertable', 'lathe', 'makertable', 'engine'], hang: ['blueprint', 'pegboard', 'safety'], per: 15, each: 12, sign: ['PROJECT SHOP', 0x1f3a6a, 0xf0a040] };
    case 'maker': return /plastic|acrylic/.test(text)
      ? { wall: ['@bench', 'sheets', 'partsrack', '@tools', 'bandsaw'], once: ['laser'], floor: ['router', 'makertable', 'saw', 'sheets', 'makertable'], hang: ['blueprint', 'safety'], per: 18, each: 13, extra: 'clear', sign: ['FABRICATION SHOP', 0x2c4460, 0xf0f0e8] }
      : { wall: ['printers', 'techbench', '@bench', 'partsrack', 'laser'], once: ['@tools'], floor: big ? ['makertable', 'router', 'makertable', 'saw', 'makertable', 'lathe'] : ['makertable', 'makertable', 'saw'], hang: ['blueprint', 'pegboard', 'orders'], per: 14, each: 9, sign: ['MAKERSHOP', 0x2a2c30, 0xf0a040] };
    case 'wood': return /sculpt/.test(text)
      ? { wall: ['@bench', 'lumber', 'warerack', '@tools', 'welder'], once: ['@sink'], floor: ['woodtable', '@statue', 'saw', 'claytable', 'bandsaw', 'welder'], hang: ['pegboard', 'glazechart'], per: 16, each: 13, sign: ['SCULPTURE SHOP', 0x4a3a30, 0xf0e4c8] }
      : { wall: ['@bench', 'lumber', 'farmbench', 'dust', 'sheets', '@tools'], once: ['drill'], floor: ['saw', 'woodtable', 'bandsaw', 'woodtable', 'sheets'], hang: ['pegboard', 'blueprint', 'safety'], per: 14, each: 12, sign: ['WOODSHOP', 0x5a3a24, 0xf0e0c0] };
    case 'general': return { wall: ['@bench', '@tools', 'partsrack', 'farmbench', '@shelf', 'drill'], once: ['compressor'], floor: ['@bench', 'farmtable', 'engine', '@bench', 'welder', 'tyres'], hang: ['pegboard', 'orders', 'safety'], per: 16, each: 10, sign: [/maint/.test(text) ? 'MAINTENANCE SHOP' : 'WORKSHOP', 0x3a4a5a, 0xf0f0e8] };
    case 'contractor': return { wall: ['@bench', 'traderack', 'heater', 'pipes', 'furnace', 'traderack', '@tools'], once: ['heater'], floor: ['condenser', 'ducts', 'farmtable', 'spools', 'condenser'], hang: ['blueprint', 'orders', 'safety'], per: 14, each: 9, sign: [/plumb/.test(text) ? 'PLUMBING & HEATING' : 'SERVICE SHOP', 0x8a2e24, 0xffffff] };
    case 'ceramics': return /kiln|firing/.test(said)
      ? { wall: ['kiln', 'warerack', 'kiln', 'glazerack'], floor: ['claytable', 'kiln'], hang: ['glazechart', 'safety'], per: 12, each: 7, sign: ['KILN ROOM', 0x7a3e2a, 0xf4e8d4] }
      : { wall: ['warerack', 'glazerack', 'warerack', 'kiln'], once: ['@sink'], floor: /glaz/.test(said) ? ['claytable', 'claytable', 'potterswheel'] : ['claytable', 'potterswheel', 'potterswheel', 'claytable'], hang: ['glazechart', 'orders'], per: 11, each: 10, sign: ['CERAMICS STUDIO', 0x7a3e2a, 0xf4e8d4], lamps: true };
    case 'roast': return { wall: ['coffeerack', 'beansacks', 'coffeerack'], once: ['@basin'], floor: ['roaster', 'bagging', 'beansacks', 'roaster'], hang: ['orders', '@clock'], per: 14, each: 12, sign: ['COFFEE ROASTERY', 0x3a261a, 0xe8c890], lamps: true };
    case 'meat': return { wall: ['toterack', '~reachin', 'smokerack', 'toterack'], once: /smoke/.test(said) ? ['~smoker', '~smoker', '@sink'] : ['@sink'], floor: ['butcher', 'meatsaw', 'butcher'], hang: ['@clock', 'orders'], per: 14, each: 11, sign: [/smoke/.test(said) ? 'SMOKEHOUSE' : 'MEAT PROCESSING', 0x7a2a24, 0xffffff] };
    case 'darkroom': return { wall: ['enlarger', 'wetsink', 'enlarger', 'chemrack'], once: ['@files'], floor: ['lighttable'], hang: ['photos', 'photos'], per: 18, each: 9, sign: ['DARKROOM', 0x2a2a2a, 0xe8e0d0] };
    case 'signs': return { wall: ['printrack', 'signrack', 'sheets', '@bench', 'laser'], once: ['@desk'], floor: ['printtable', 'signrack', 'router', 'printtable', '@pallet', 'sheets'], hang: ['orders', 'blueprint'], per: 18, each: 14, sign: ['SIGN SHOP', 0xb82a24, 0xffffff] };
    case 'music': return { wall: ['luthier', 'craftrack', 'luthier', '@piano'], floor: ['guitartable'], hang: ['guitarwall', 'score', 'guitarwall'], seat: 'seat', per: 24, each: 10, extra: 'music', sign: ['INSTRUMENT REPAIR', 0x4a2a20, 0xe8c890] };
    case 'packing': return { wall: ['packbench', 'cartonrack', 'cartonrack', 'packbench'], once: ['@desk'], floor: ['conveyor', '@pallet', '@pallet'], hang: ['orders', 'safety'], per: 16, each: 10, sign: ['PACKING & SHIPPING', 0x2c4460, 0xffffff] };
    case 'craft': return { wall: ['craftrack', 'craftrack'], once: ['@basin'], floor: ['crafttable'], hang: ['orders'], seat: 'seat', per: 16, each: 14, extra: /fram/.test(text) ? 'gifts' : 'candles', sign: [/candle/.test(text) ? 'CANDLE STUDIO' : 'CRAFT STUDIO', 0x5a4a5a, 0xf4e8d8] };
    default: { const never: never = trade; return never; }
  }
}

const SNUG = new Set<Trade>(['jewel', 'music', 'darkroom']);
const PAIRED = /^(feed|@hay|@pallet|tyres|condenser|beansacks|spools|@produce|pushmower)$/;
const cover = (l: Fitted[]) => l.reduce((s, i) => s + (i.y < 0.3 && i.h > 0.3 ? i.w * i.d : 0), 0);

export function layWorkshop(f: Floor, r: PRoom, c: Calling): Laid | undefined {
  const P = planFor(c, r), S = new Shop(f, r), A = r.area, seed = Math.floor(S.R() * 12);
  let k = seed;
  const make = (what: What): Fitted | null => {
    const t = k++;
    if (what[0] === '@') { const [id, kind] = LIB[what.slice(1) as Lib]; return f.exact(`furn_${id}`, kind) ? { ...S.model(kind, `furn_${id}`), src: id } : null; }
    if (what[0] === '~') { const g = what.slice(1) as Galley, [kind, [w, h, d]] = GALLEY[g]; return h > r.h - 0.1 ? null : { kind, src: g, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: true, tint: t % 12, room: r.i, fix: `tple:${g}` }; }
    const extra = what === 'sheets' ? (c.trade === 'signs' ? 'clear' : P.extra ?? '') : /^(craft|preptable)/.test(what) ? P.extra ?? '' : '';
    const it = gear(what as Piece, r.i, t, extra);
    return it.h > r.h - 0.1 ? null : it;
  };
  const seat = make(`@${P.seat ?? 'stool'}`);
  const group = (what: What, free: boolean): Bit[] | null => {
    const it = make(what);
    if (!it) return null;
    const g = [bit(it)];
    if (seat && SEATED.test(what)) g.push(bit(seat, 0, it.d / 2 + seat.d / 2 + 0.05, HALF_TURN, true));
    if (seat && free && GATHER.test(what)) { g.push(bit(seat, -0.45, it.d / 2 + 0.3, HALF_TURN, true)); if (what !== 'preptable') g.push(bit(seat, 0.45, -it.d / 2 - 0.3, 0, true)); if (what === 'claytable') g.push(bit(seat, 0.45, it.d / 2 + 0.3, HALF_TURN, true)); }
    if (free && what === '@bench') { g[0] = bit(it, 0, it.d / 2); g.push(bit(it, 0, -it.d / 2, HALF_TURN)); }
    if (free && A > 90 && PAIRED.test(what)) { const o = what === 'pushmower' ? it.d / 2 + 0.15 : it.w / 2 + 0.08, twin = make(what) ?? it; if (what === 'pushmower') { g[0] = bit(it, 0, o); g.push(bit(twin, 0, -o)); } else { g[0] = bit(it, -o, 0); g.push(bit(twin, o, 0)); } }
    return g;
  };
  S.limit(420);
  const mid = dist(rCenter(r.inner), S.entry) < S.reach ? rCenter(r.inner) : S.rear;
  const long: XZ = S.D > S.W ? side(S.inward) : S.inward, narrow = Math.min(S.W, S.D);

  const walls = S.walls.filter((s) => !s.w.gap).sort((a, b) => dist(b.at(b.len / 2), S.entry) - dist(a.at(a.len / 2), S.entry));
  let turn = 0;
  const used = new Map<What, number>(), most = (what: What) => (/^(dryer|dust|welder|compressor|@piano|@statue|laser|router|roaster|meatsaw|plough|chassis|rocksaw|mill)$/.test(what) ? (A > 200 ? 2 : 1) : Math.max(new Set(P.floor).size < 3 ? 4 : 2, Math.ceil(A / 45)));
  const spent = (what: What) => (used.get(what) ?? 0) >= most(what), note = (what: What) => used.set(what, (used.get(what) ?? 0) + 1);
  const onWall = (what: What): boolean => {
    if (spent(what)) return false;
    const g = group(what, false);
    if (!g) return false;
    const order = walls.map((_, i) => walls[(i + turn) % walls.length]);
    for (const glass of [false, true]) {
      if (glass && g[0].it.h > 2.3) break;
      if (S.along(() => g, 1, 1, order, { front: narrow < 3.5 ? 0.5 : 0.8, gap: 0.12, glass, ok: (p) => S.works(p) })) { turn += walls.length > 2 ? 1 : 0; note(what); return true; }
    }
    return false;
  };

  const per = (P.per ?? 16) * (A > 100 ? 1.1 : 1.25), floorMost = narrow < (SNUG.has(c.trade) ? 3.6 : 4.2) ? 0 : S.count(Math.min(A, 420) / per, 1, 16);
  const placed: XZ[] = [];
  const gap = A > 150 ? 1.3 : A > 60 ? 1.15 : SNUG.has(c.trade) ? 0.8 : 0.9;
  const cells: XZ[] = [];
  if (floorMost) {
    const b = r.box, step = clamp(Math.sqrt(per) * 0.95, 3.2, 5.5), nx = Math.max(1, Math.round(rw(b) / step)), nz = Math.max(1, Math.round(rd(b) / step));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const p: XZ = [b.x0 + ((i + 0.5) / nx) * rw(b), b.z0 + ((j + 0.5) / nz) * rd(b)]; if (inPoly(r.poly, p[0], p[1]) && S.works(p) && dist(p, S.entry) > 2.5) cells.push(p); }
    cells.sort((p, q) => dist(p, mid) - dist(q, mid));
  }
  const stand = (g: Bit[], at: XZ, fs: XZ[], space: number, reach: number, edge: number) => {
    const q = S.span(g), w = rw(q), d = rd(q), cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
    let tries = 0;
    for (const p of S.spots(at, 0.5, reach)) {
      for (const f of fs) {
        const [x, z] = ahead(p, f, cz, cx);
        if (!S.inside(inset(itemRect({ x, z, w, d, yaw: yawFromDir(f[0], f[1]) }), -edge))) continue;
        const got = S.put(g, p, f, space);
        if (got) return got;
      }
      if (++tries > 150) break;
    }
    return null;
  };
  let fi = 0;
  const onFloor = (at: XZ, reach: number) => {
    for (let e = 0; e < Math.min(4, P.floor.length); e++) {
      const what = P.floor[(fi + e) % P.floor.length], g = spent(what) ? null : group(what, true);
      if (!g) continue;
      const to = (q: XZ): XZ => ((S.entry[0] - at[0]) * q[0] + (S.entry[1] - at[1]) * q[1] < 0 ? neg(q) : q);
      const fs = [to(long), to(side(long))];
      const got = stand(g, at, fs, gap, reach, A > 60 ? 1.6 : 0.9) ?? (placed.length ? null : stand(g, at, fs, gap, reach, 0.5));
      if (got) { placed.push(pos(got[0])); fi += e + 1; note(what); return true; }
    }
    return false;
  };
  if (c.trade === 'roast' && !floorMost) onWall('roaster');
  const first = SNUG.has(c.trade) ? 2 : 1;
  for (const w of P.wall.slice(0, first)) onWall(w);
  for (const p of cells) { if (placed.length >= floorMost) break; onFloor(p, 1.8); }
  if (floorMost && !placed.length) onFloor(mid, 5);
  if (c.trade === 'roast' && !used.has('roaster')) onWall('roaster');

  for (const w of P.once ?? []) onWall(w);
  const wallMost = S.count(Math.min(A, 420) / ((P.each ?? 11) * 1.2), 3, 24);
  for (let i = first, n = i, miss = 0; n < wallMost && miss < P.wall.length && cover(S.items) < A * 0.22; i++) { if (onWall(P.wall[i % P.wall.length])) { n++; miss = 0; } else miss++; }
  if (A > 25) for (let i = 0; i < 6 && cover(S.items) < Math.min(A, 300) * 0.11; i++) {
    const what = P.floor[i % P.floor.length], g = spent(what) ? null : group(what, true), got = g && stand(g, mid, [neg(S.inward), side(S.inward)], 0.8, 8, 0.6);
    if (got) { placed.push(pos(got[0])); note(what); }
  }
  if (S.items.filter((i) => i.solid).length < 2) return undefined;

  const hung: Fitted[] = [], solid = S.items.filter((i) => i.h > 0.3);
  const hang = (it: Fitted | null, y: number) => {
    if (!it) return;
    y = Math.min(y, r.h - it.h - 0.15);
    const half = it.w / 2;
    let best: Fitted | null = null, top = -Infinity;
    for (const s of walls) for (let t = half + 0.3; t <= s.len - half - 0.3; t += 0.4) {
      if (!clearAt(s.w, t, half + 0.25, y - 0.1, y + it.h + 0.1) || s.w.cuts.some((q) => q.kind !== 'window' && q.t0 < t + half + 0.9 && q.t1 > t - half - 0.9)) continue;
      const [x, z] = s.at(t, it.d / 2 + 0.03), yaw = yawFromDir(s.n[0], s.n[1]);
      if (!S.works([x, z])) continue;
      const q = inset(itemRect({ x, z, w: it.w + 0.3, d: 1.2, yaw }), 0);
      if (solid.some((o) => o.y + o.h > y - 0.1 && overlaps(itemRect(o), q)) || hung.some((o) => dist(pos(o), [x, z]) < (o.w + it.w) / 2 + 0.8)) continue;
      const score = -(s.n[0] * S.inward[0] + s.n[1] * S.inward[1]) * 2 - Math.abs(t - s.len / 2) * 0.3 + Math.min(dist([x, z], S.entry), 8) * 0.2;
      if (score > top) { top = score; best = { ...it, x, z, y, yaw }; }
    }
    if (best) { hung.push(best); S.items.push(best); }
  };
  if (P.sign && A >= 14) { const [t, bg, fg] = P.sign, w = A < 60 ? 1.5 : 2.0; hang(gear('nameboard', r.i, 0, `${bg.toString(16)},${fg.toString(16)},${t}`, [w, w / 5, 0.04]), r.h > 3.2 ? 2.25 : 1.95); }
  const many = clamp(Math.round(A / 30), 1, 5);
  for (let i = 0; i < many; i++) { const w = P.hang[i % P.hang.length], it = i >= P.hang.length && (w === '@clock' || w === 'safety' || w === 'orders') ? null : make(w); if (it) hang(it, w === '@clock' ? 2.1 : 1.25); }
  if (A > 60 && !P.lamps) hang(make('@fire'), 0.9);

  if (P.lamps && r.h >= 2.8) {
    const drop = Math.round(clamp(r.h - 2.3, 0.4, 3) * 10) / 10, over = placed.length ? S.items.filter((i) => i.kind === 'workbench' && placed.some((q) => q[0] === i.x && q[1] === i.z)).slice(0, 8).map(pos) : [rCenter(r.inner)];
    for (const [x, z] of over) S.items.push({ ...gear('pendant', r.i, seed, '', [0.45, drop, 0.45]), x, z, y: r.h - drop - 0.01 });
  }

  const seats = S.items.filter((i) => i.seat && dist(pos(i), S.entry) > 3.5).sort((a, b) => dist(pos(b), S.entry) - dist(pos(a), S.entry));
  for (let i = 0; i < (A > 120 ? 2 : 1) && seats[i * 3]; i++) S.sit(seats[i * 3]);
  return S.laid();
}

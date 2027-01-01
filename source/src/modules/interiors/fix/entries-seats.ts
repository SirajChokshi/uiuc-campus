
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG, knownKind, vocab } from '../catalog.ts';
import type { FurnishOpts, Item, Npc } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { curated, eateryOf, serviceOf, type Eatery } from '../gen/dining.ts';
import { approach } from '../gen/ease-clear.ts';
import { Space, cluster, foot, union, zoneOf } from '../gen/spacing.ts';
import { clamp, inRect, inset, rd, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Choice } from '../match.ts';
import type { Door, Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';

type Got = NonNullable<ReturnType<NonNullable<FurnishOpts['modelOf']>>>;
type Company = 'home' | 'hall' | 'canteen';

const EATING = new Set(['dining', 'dining_room', 'restaurant', 'cafe']);
const TABLES = /^(table|cafe_table|round_table)$/;
const CHAIRS = /^(chair|stool)$/;
const LINE = /^(serving_counter|kitchen_counter|menu|cooler|vending|trash)$/;
const SERVICE = /^(serving_counter|counter|bar_counter|kitchen_counter|vending|cooler|serve_station|reception)$/;
const CANTEEN = /food.?court|cafeteria|canteen|lunch ?room|food.?hall|all.you.care|soup kitchen|servery/;
const TRADE = /restaurant|bistro|trattoria|tavern|grill|brasserie|eatery|steakhouse|pizzeria|cuisine|hot pot/;
const HOUSE = /greek|fraternity|sorority|^house|residential|apartment/;
const PRIVATE = /private|party room|executive/;
const OUTDOORS = /outdoor|open.air|rooftop|terrace/;

const textOf = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''} ${r.src.space?.name ?? ''}`.toLowerCase();
const rawOf = (r: PRoom) => vocab(r.src.furnishingSet || r.src.kind || '');
const around = ([x, z]: XZ, k: number): Rect => ({ x0: x - k, x1: x + k, z0: z - k, z1: z + k });
const stands = (i: Item) => (i.solid || !!i.seat) && i.y < 0.5;
const holder = (r: PRoom, o: FurnishOpts) => { const t = r.src.tenant ?? r.src.space?.tenant; return t ? o.tenant?.(t) : undefined; };

function seatsOf(i: Item) {
  if (i.kind === 'booth') return 4;
  if (i.kind === 'bench' || i.kind === 'sofa') return Math.max(1, Math.round(i.w / 0.7));
  return i.seat ? 1 : 0;
}
const total = (l: Item[]) => l.reduce((n, i) => n + seatsOf(i), 0);

function mendable(plan: Plan, r: PRoom) {
  const s = r.src, sp = s.space;
  if (!EATING.has(r.kind) || r.area < 10 || r.area > 900 || branded(r) || r.look?.set || s.unit || s.home || Array.isArray(s.furniture) || zoneOf(r) || curated(plan, r)) return false;
  if (sp && (sp.layout === 'open' || sp.density === 'sparse' || sp.seats === 0 || sp.ceilingShape === 'open_air')) return false;
  return !/take.?out|carry.?out/.test(textOf(r)) && !sportOf(s, r.kind);
}

function entryOf(plan: Plan, r: PRoom): Door | undefined {
  const doors = r.doors.filter((d) => d.kind !== 'window'), beside = (d: Door) => plan.rooms[d.a === r.i ? d.b : d.a];
  const widest = (l: Door[]) => l.slice().sort((p, q) => q.w - p.w)[0];
  return doors.find((d) => d.kind === 'exit') ?? widest(doors.filter((d) => { const q = beside(d); return !!q && isCirculation(q.kind); })) ?? widest(doors);
}

export function missedEatery(plan: Plan, r: PRoom, o: FurnishOpts): Eatery | undefined {
  if (r.kind !== 'dining' || r.faces || r.area > 700 || Math.min(rw(r.inner), rd(r.inner)) < 2.4 || !mendable(plan, r)) return undefined;
  const s = r.src, text = textOf(r), t = holder(r, o), host = plan.host ?? '';
  if (/dining_hall|food_court|cafeteria|canteen/.test(rawOf(r)) || CANTEEN.test(text) || HOUSE.test(host)) return undefined;
  let service = t ? serviceOf(t, r.kind) : null;
  if (!t && (TRADE.test(`${text} ${s.tenant ?? ''}`.toLowerCase()) || /mixed|commercial|retail|restaurant/.test(host))) service = 'sit';
  if (!service) return undefined;
  const key = t?.id ?? s.tenant ?? 'house';
  const chief = !plan.rooms.some((q) => q !== r && EATING.has(q.kind) && q.area > r.area && (t ? holder(q, o)?.id === t.id : !q.src.tenant && !s.tenant));
  const part = PRIVATE.test(text) || OUTDOORS.test(text) || !chief || r.area < 30 || (!t && !s.tenant) ? 'dine' : 'whole';
  return { service, part, text: `${t?.name ?? s.tenant ?? ''} ${t?.subcategory ?? ''} ${t?.layout ?? ''} ${t?.category ?? ''} ${text}`.toLowerCase(), owner: key, door: entryOf(plan, r) };
}

function companyOf(plan: Plan, r: PRoom, o: FurnishOpts): Company {
  const host = plan.host ?? '', raw = rawOf(r), text = `${textOf(r)} ${r.src.tenant ?? ''}`.toLowerCase(), t = holder(r, o);
  if (/greek|fraternity|sorority|^house/.test(host) || /home.simulation|research home/.test(text)) return 'home';
  if (CANTEEN.test(`${raw} ${text}`) || /dining_hall|food_hall/.test(t?.layout ?? '') || t?.category === 'campus_dining') return 'canteen';
  if (raw === 'dining_hall' || /dining_hall|school|hospital|student_center/.test(host)) return 'canteen';
  if (PRIVATE.test(text) || HOUSE.test(host) || (host === 'dorm' && r.area < 160) || (host === 'community' && r.area < 60)) return 'home';
  return 'hall';
}

function piece(r: PRoom, kind: string, m: Got | null | undefined, tint: number, src = kind): Item {
  const def = m?.def ?? CATALOG[kind], [w, h, d] = def.size;
  return { kind, src, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: !def.ghost && h > 0.3 && !def.hang, tint, room: r.i, seat: def.seat, model: m?.key };
}
const cost = (m: Got) => { const c = m as Partial<Choice>; return (c.e?.lods?.[0]?.triangles ?? 6000) * (c.repeat || 1); };

function make(r: PRoom, o: FurnishOpts, kind: string, ids: string[], tint: number, ok: (m: Got) => boolean = () => true, heavy = Infinity): Item {
  const usual = o.modelOf?.(kind, kind, r, 0);
  if (!o.modelOf) return piece(r, kind, null, tint);
  const named = r.src.space?.furniture?.some((q) => q.asset && knownKind(q.kind) === kind);
  if (usual && (usual.local || named || (ok(usual) && cost(usual) <= heavy))) return piece(r, kind, usual, tint);
  for (const id of ids) {
    const m = o.modelOf(kind, id, r, 0);
    if (m && m.key.split('|')[0] === id && ok(m)) return piece(r, kind, m, tint);
  }
  return piece(r, kind, usual, tint);
}

interface Setting { parts: Item[]; hx: number; hz: number; n: number }
const put = (p: Item, x: number, z: number, fx: number, fz: number): Item => ({ ...p, x, z, yaw: yawFromDir(fx, fz) });

function tableSet(t: Item, c: Item, ends: boolean): Setting {
  const turned = t.d > t.w + 0.05, w = turned ? t.d : t.w, d = turned ? t.w : t.d, k = clamp(c.d / 2 - 0.06, 0.17, 0.28);
  const parts = [turned ? put(t, 0, 0, 1, 0) : put(t, 0, 0, 0, 1)];
  if (t.kind === 'round_table' && w > 1.3) {
    const n = clamp(Math.floor((Math.PI * w) / 0.75), 4, 8);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); parts.push(put(c, x * (w / 2 + k), z * (w / 2 + k), -x, -z)); }
  } else {
    const n = Math.max(1, Math.round(w / 0.78));
    for (let i = 0; i < n; i++) for (const s of [1, -1]) parts.push(put(c, ((i + 0.5) / n - 0.5) * w, s * (d / 2 + k), 0, -s));
    if (ends) for (const s of [1, -1]) parts.push(put(c, s * (w / 2 + k), 0, -s, 0));
  }
  const b = parts.map(foot).reduce(union);
  return { parts, hx: b.x1, hz: b.z1, n: parts.length - 1 };
}

class Floor {
  sp: Space; added: Item[] = []; groups: Item[][] = []; seats: number;
  constructor(plan: Plan, r: PRoom, ways: XZ[], avoid: Rect[], kept: Item[], walk: number, snug: boolean) {
    const sp = (this.sp = new Space(plan, r, ways));
    this.seats = total(kept);
    sp.widen(Math.min(sp.width, walk));
    sp.keep.fill(0);
    for (const q of avoid) sp.reserve(q);
    for (const w of ways) sp.reserve(around(w, 0.5));
    for (const d of r.doors) if (d.kind !== 'window') sp.reserve(approach(d, r.i, d.gap + (d === r.faces?.door ? 2.5 : snug ? 1.1 : 1.5), snug ? 0.1 : 0, d === r.faces?.door ? 20 : 2.6));
    for (const e of plan.exits) {
      if (e.door.a === r.i) sp.reserve(around(e.spot, 0.9));
      if (e.land && plan.roomAt(...e.land) === r.i) sp.reserve(around(e.land, 1.4));
    }
    for (const l of plan.links) if (l.room === r.i) sp.reserve(around(l.at, 2));
    for (const i of kept) {
      if (!stands(i)) continue;
      sp.add([i], true);
      if (SERVICE.test(i.kind)) { const f: XZ = [-Math.sin(i.yaw), -Math.cos(i.yaw)]; sp.reserve(foot({ ...i, x: i.x + f[0] * (i.d / 2 + 0.6), z: i.z + f[1] * (i.d / 2 + 0.6), d: 1.2 })); }
    }
  }
  fits(s: Setting, x: number, z: number, turn: boolean, gap: number, wall: number) {
    const hx = turn ? s.hz : s.hx, hz = turn ? s.hx : s.hz;
    return this.sp.room({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz }, gap, wall);
  }
  place(s: Setting, x: number, z: number, turn: boolean, gap: number, wall: number) {
    if (!this.fits(s, x, z, turn, gap, wall)) return false;
    const g = s.parts.map((p) => (turn ? { ...p, x: x - p.z, z: z + p.x, yaw: p.yaw - Math.PI / 2 } : { ...p, x: x + p.x, z: z + p.z }));
    if (!this.sp.add(g)) return false;
    this.groups.push(g); this.added.push(...g); this.seats += s.n;
    return true;
  }
}

const spread = (len: number, n: number, size: number, edge: number) => Array.from({ length: n }, (_, i) => (n === 1 ? len / 2 : edge + size / 2 + (i * (len - 2 * edge - size)) / (n - 1)));

function lay(F: Floor, r: PRoom, main: Setting, small: Setting, goal: number, aisle: number) {
  const b = r.inner, W = rw(b), D = rd(b), edge = 0.3;
  let best: { at: XZ[]; turn: boolean; score: number } = { at: [], turn: false, score: -1 };
  for (const turn of [false, true]) {
    const sx = 2 * (turn ? main.hz : main.hx), sz = 2 * (turn ? main.hx : main.hz);
    const gx = turn ? aisle : aisle * 0.8, gz = turn ? aisle * 0.8 : aisle;
    const mx = Math.floor((W - 2 * edge + gx) / (sx + gx)), mz = Math.floor((D - 2 * edge + gz) / (sz + gz));
    for (let nx = mx; nx >= Math.max(1, mx - 2); nx--) for (let nz = mz; nz >= Math.max(1, mz - 2); nz--) {
      for (const e of [edge, 0.9]) {
        if ((nx > 1 && (W - 2 * e - nx * sx) / (nx - 1) < gx) || (nz > 1 && (D - 2 * e - nz * sz) / (nz - 1) < gz)) continue;
        const at: XZ[] = [];
        for (const x of spread(W, nx, sx, e)) for (const z of spread(D, nz, sz, e)) if (F.fits(main, b.x0 + x, b.z0 + z, turn, 0.6, 0.15)) at.push([b.x0 + x, b.z0 + z]);
        const score = Math.min(at.length * main.n, goal) * 10 - Math.max(0, at.length * main.n - goal) + (turn === D > W ? 3 : 0) + e;
        if (score > best.score) best = { at, turn, score };
      }
    }
  }
  const need = Math.ceil((goal - F.seats) / main.n);
  const order = need < best.at.length ? best.at.map((p, i) => ({ p, i })).sort((m, n) => ((m.i * 0.618) % 1) - ((n.i * 0.618) % 1)).map((q) => q.p) : best.at;
  for (const [x, z] of order) if (F.seats < goal) F.place(main, x, z, best.turn, 0.6, 0.15);
  const step = clamp(Math.sqrt(r.area / 900), 0.3, 0.8);
  for (const s of small === main ? [main] : [main, small]) {
    if (s === small && F.seats >= goal * 0.75) break;
    for (const turn of [best.turn, !best.turn]) for (let z = r.box.z0 + 0.8; z < r.box.z1 - 0.8 && F.seats < goal; z += step) for (let x = r.box.x0 + 0.8; x < r.box.x1 - 0.8 && F.seats < goal; x += step) {
      if (F.place(s, x, z, turn, aisle, 0.15)) x += 1;
    }
  }
}

export function seatDiners(plan: Plan, r: PRoom, o: FurnishOpts, items: Item[], npcs: Npc[], i0: number, n0: number, ways: () => XZ[], avoid: Rect[], laidAs?: Eatery) {
  if (!EATING.has(r.kind) || !mendable(plan, r)) return;
  const usual = eateryOf(plan, r, o), e = usual ?? laidAs;
  if (e && (e.part === 'serve' || e.service === 'sweets' || usual)) return;
  const mine = items.slice(i0), people = npcs.slice(n0), had = total(mine), sp = r.src.space;
  if (r.kind === 'dining_room' && (r.area < 36 || plan.host === 'house')) return;
  const company = e ? 'hall' : companyOf(plan, r, o);
  const low = (o.density ?? 1) < 0.8 ? 0.7 : 1, cap = sp?.seats ?? r.src.capacity;
  const goal = Math.round(Math.min(140, (r.area / 3.4) * low, cap && cap >= 4 ? Math.max(cap, Math.min(r.area / 6, 12)) : Infinity));
  const asked = new Set([...(Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => f?.item) : []), ...(sp?.furniture ?? []).map((f) => f.kind)].map((w) => knownKind(String(w ?? ''))));
  const unfit = (i: Item) => !e && r.kind === 'dining' && LINE.test(i.kind) && (company === 'home' || (company === 'hall' && /^(vending|cooler|menu)$/.test(i.kind)))
    && !(sp && !sp.derived && asked.has(i.kind)) && !o.modelOf?.(i.kind, i.src ?? i.kind, r, 0)?.local;
  const thin = had < (e || r.kind === 'restaurant' || r.kind === 'cafe' ? Math.min(r.area / 8, goal) : goal * 0.8);
  if (!thin && !mine.some(unfit)) return;

  const gone = new Set(mine.filter(unfit));
  const lines = mine.filter((i) => i.kind === 'serving_counter' && !gone.has(i));
  if (thin && !e) {
    const most = company === 'canteen' ? Math.max(2, Math.ceil(r.area / 150)) : 1;
    for (const l of lines.slice(most)) for (const i of mine) if (i === l || (/^(kitchen_counter|menu)$/.test(i.kind) && Math.hypot(i.x - l.x, i.z - l.z) < 3.2 && !lines.slice(0, most).some((q) => Math.hypot(i.x - q.x, i.z - q.z) < Math.hypot(i.x - l.x, i.z - l.z)))) gone.add(i);
  }
  const groups = cluster(mine);
  const loose = (g: Item[]) => (TABLES.test(g[0].kind) || CHAIRS.test(g[0].kind)) && g.every((i) => TABLES.test(i.kind) || CHAIRS.test(i.kind) || !stands(i));
  const shop = !!e || r.kind === 'restaurant' || r.kind === 'cafe', relay = thin && !shop;
  for (const g of groups) if (gone.has(g[0]) || (relay && loose(g))) for (const i of g) gone.add(i);
  let kept = mine.filter((i) => !gone.has(i));
  let left = people.filter((n) => (n.role === 'staff' ? kept.some((i) => SERVICE.test(i.kind) && Math.hypot(i.x - n.x, i.z - n.z) < 3) : n.role !== 'sit' || kept.some((i) => i.seat && i.x === n.x && i.z === n.z)));

  if (thin) {
    const tint = mine[0]?.tint ?? 0, R = makeRng(41, `seats:${o.building ?? ''}:${r.src.id}`);
    const home = company === 'home', many = goal > 40;
    const old = mine.find((i) => i.kind === 'chair');
    const chair = shop && old ? { ...old } : make(r, o, 'chair', home ? ['furn_home_dining_chair'] : ['furn_hd_var_com_chair_metal_cafe_b', 'furn_hd_var_acad_chair_student_a'], tint, (m) => m.def.size[0] < 0.6, many ? 5200 : Infinity);
    const round = (asked.has('round_table') && !asked.has('table')) || sp?.layout === 'banquet';
    const long = !shop && r.area >= 45;
    const table = round ? make(r, o, 'round_table', [], tint)
      : long ? make(r, o, 'table', ['furn_com_table_communal'], tint, (m) => Math.max(m.def.size[0], m.def.size[2]) >= 1.7 && m.def.size[1] < 0.9)
      : make(r, o, 'table', [home ? 'furn_home_dining_table' : 'furn_com_table_four_top'], tint, (m) => m.def.size[0] <= 1.9 && m.def.size[1] < 0.9);
    const little = make(r, o, 'cafe_table', [home ? 'furn_home_dining_table_round' : 'furn_hd_var_com_table_two_top_b'], tint);
    const len = Math.max(table.w, table.d);
    const main = tableSet(table, chair, len < 1.15), small = tableSet(little, chair, false);
    const stops = ways();
    const attempt = (walk: number, aisle: number, snug: boolean, base: Item[]) => { const F = new Floor(plan, r, stops, avoid, base, walk, snug); lay(F, r, main, small, goal, aisle); return F; };
    let F = attempt(r.area > 200 ? 1.4 : 1.2, r.area > 200 ? 1.1 : 0.95, false, kept);
    if (F.seats < goal * 0.6) {
      const bare = kept.filter((i) => !/^(plant|trash)$/.test(i.kind));
      const G = attempt(1, 0.8, true, bare);
      if (G.seats > F.seats) { F = G; kept = bare; }
    }
    if (F.seats < Math.min(goal, r.area / 6)) {
      const bare = kept.filter((i) => !/^(plant|trash)$/.test(i.kind));
      if (bare.length < kept.length) {
        const G = attempt(r.area > 200 ? 1.4 : 1.2, r.area > 200 ? 1.1 : 0.95, false, bare);
        if (G.seats > F.seats) { F = G; kept = bare; }
      }
    }
    if (F.seats <= had && relay) return;
    const boxes = F.groups.map((g) => inset(g.map(foot).reduce(union), -0.3));
    left = left.filter((n) => n.role !== 'guest' || !boxes.some((q) => inRect(q, n.x, n.z)));
    const fresh = F.added.filter((i) => i.seat);
    for (let i = 0; i < clamp(Math.floor(fresh.length / 10), 0, r.look ? 6 : 3); i++) { const s = fresh[Math.floor(R() * fresh.length)]; if (!left.some((n) => n.x === s.x && n.z === s.z)) left.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: r.i }); }
    kept = [...kept, ...F.added];
    if (home && r.h >= 2.8 && !r.look?.lamp && !kept.some((i) => i.kind === 'chandelier')) {
      const lamp = make(r, o, 'chandelier', [], tint), h = Math.min(lamp.h, r.h - 2.1), k = h / lamp.h;
      for (const g of F.groups.filter((_, i) => i % Math.max(1, Math.ceil(F.groups.length / 3)) === 0)) kept.push({ ...lamp, x: g[0].x, z: g[0].z, y: r.h - h, w: lamp.w * k, h, d: lamp.d * k, solid: false });
    }
  }
  items.length = i0; npcs.length = n0;
  for (const i of kept) items.push(i);
  for (const n of left) npcs.push(n);
}

export const askedFor = (r: PRoom, wants: string[]) => {
  const sp = r.src.space;
  if (!sp || sp.derived) return wants;
  return [...new Set([...wants, ...(sp.furniture ?? []).map((q) => vocab(q.kind)), ...(sp.features?.some((q) => q.feature === 'bar') ? ['bar_counter'] : [])])];
};

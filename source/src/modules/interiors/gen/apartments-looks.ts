import type { XZ } from '../../../core/data.ts';
import type { InteriorRoom } from '../api.ts';
import { throughFeature } from '../fix/flats-rescue.ts';
import { itemKind, vocab } from '../catalog.ts';
import type { Lamp, Look } from '../character.ts';
import { rCenter } from '../geom.ts';
import { normKind } from '../kinds.ts';
import { dress } from '../looks/bind.ts';
import { SHELL_FEATURES } from '../looks/features.ts';
import { toward } from '../looks/site.ts';
import type { Accent, BuildingLooks, Piece, Roof, Skin, Space } from '../looks/spec.ts';
import type { Plan, PRoom, Wall } from '../plan.ts';
import { ONE_BED, told } from './apartments-program.ts';

export type PartUse = 'shared' | 'bedroom' | 'bathroom';

const WHOLE = new Set(['stair', 'escalator', 'mezzanine', 'balcony', 'rotunda', 'stage', 'pool', 'tiered_seating', 'seating_steps', 'columns', 'column_rows', ...SHELL_FEATURES]);
const kindIn = (s: Space) => (s.kinds?.length ? s.kinds : (s.rooms ?? []).map((w) => w.kind));

export function divisible(r: PRoom): boolean {
  const s = r.src.space;
  if (!s) return !r.look;
  if (s.tenant || s.layout || s.look?.set || s.stair || (s.spanLevels ?? 1) > 1 || s.ceilingShape === 'open_air') return false;
  if (s.features?.some((g) => WHOLE.has(g.feature) && !throughFeature(g.feature))) return false;
  const kinds = kindIn(s);
  return !kinds.length || kinds.some((k) => ['apartment', 'living', 'bedroom'].includes(normKind(k, '')));
}

const ownLook = (s: Space | undefined) => (s && !s.shared && (s.rooms?.length ?? 1) <= 2 ? s : undefined);
const kindOf = (p: Piece) => itemKind(vocab(p.kind)) ?? vocab(p.kind);
const named = (p: Piece) => `${p.kind} ${p.asset ?? ''}`.toLowerCase();

export function described(r: InteriorRoom): { about: Pick<InteriorRoom, 'name' | 'use' | 'capacity' | 'furnishings'>; least: number } {
  const s = ownLook(r.space);
  if (!s) return { about: r, least: ONE_BED };
  const said = told(s.name);
  const beds = (s.furniture ?? []).filter((p) => kindOf(p) === 'bed' || kindOf(p) === 'twin_bed');
  const count = beds.length && beds.every((p) => p.count) ? beds.reduce((n, p) => n + p.count!, 0) : 0;
  if (said.beds !== undefined) return { about: { ...r, name: s.name }, least: said.beds ? 44 : 80 };
  const heard = told(r.name).beds ?? told(r.use).beds ?? r.capacity;
  return heard === undefined && count > 1 ? { about: { ...r, capacity: count }, least: ONE_BED } : { about: r, least: ONE_BED };
}


const SLEEP = new Set(['bed', 'twin_bed', 'nightstand', 'dresser', 'wardrobe', 'desk', 'student_desk', 'office_chair', 'computer']);
const WASH = new Set(['toilet', 'sink', 'vanity', 'shower', 'bathtub', 'stall', 'mirror']);
const EITHER = new Set(['rug', 'lamp', 'plant', 'art', 'poster']);

export function homeOf(p: Piece): PartUse {
  const k = kindOf(p);
  if (k === 'sink' && /kitchen/.test(named(p))) return 'shared';
  return SLEEP.has(k) ? 'bedroom' : WASH.has(k) ? 'bathroom' : 'shared';
}

const listed = (s: Space | undefined): Piece[] => [...(s?.furniture ?? []), ...(s?.look?.items ?? []).filter((k) => !s?.furniture?.some((p) => p.kind === k)).map((kind) => ({ kind }))];

function drop<T extends object, K extends keyof T>(o: T, k: K): T { const c = { ...o }; delete c[k]; return c; }

export function share(list: Piece[], use: PartUse, n: number, beds: number): Piece[] {
  const out: Piece[] = [], seatless = !list.some((p) => kindOf(p) === 'office_chair') && list.some((p) => kindOf(p) === 'desk');
  const seen = new Map<string, number>();
  for (const p of list) {
    const k = kindOf(p);
    const at = k === 'mirror' && !list.some((q) => kindOf(q) !== 'mirror' && homeOf(q) === 'bathroom') ? 'shared' : homeOf(p);
    const here = at === 'bedroom' && !beds ? 'shared' : at;
    if (use !== 'bedroom') { if (here === use) out.push(p); continue; }
    if (EITHER.has(k) || (k === 'chair' && seatless)) { out.push(drop(p, 'count')); continue; }
    if (here !== 'bedroom') continue;
    const alike = list.filter((q) => kindOf(q) === k).length;
    if (alike > 1) {
      const i = seen.get(k) ?? 0; seen.set(k, i + 1);
      if (i === n % alike) out.push(p.count === undefined ? p : { ...p, count: 1 });
      continue;
    }
    out.push(p.count === undefined ? p : { ...p, count: Math.max(1, Math.ceil(p.count / beds)) });
  }
  return out;
}


const stuff = (finish?: string, asset?: string) => `${finish ?? ''} ${asset ?? ''}`.toLowerCase();
const soft = (m: string) => /carpet|rug|tatami/.test(m);
const wet = (m: string) => /ceramic|porcelain|stone|marble|slate|terrazzo|mosaic|floor_tile|linoleum/.test(m) && !/vinyl/.test(m);
const built = (m: string) => /brick|block|stone|concrete/.test(m) && !/plaster/.test(m);
const smooth = (m: string) => /paint|drywall|plaster/.test(m) && !/brick|concrete/.test(m);

const mix = (a: number, b: number, t: number) => [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);

function fitting(l: Lamp | undefined, use: PartUse): Lamp | undefined {
  switch (l) {
    case undefined: return undefined;
    case 'drum': case 'recessed': return l;
    case 'chandelier': case 'ring': case 'pendant': return use === 'bathroom' ? 'recessed' : 'drum';
    case 'track': case 'can': case 'linear': case 'strip': case 'troffer': return use === 'bathroom' || l !== 'troffer' ? 'recessed' : 'drum';
    default: { const never: never = l; return never; }
  }
}

function compact(s: Space): Space {
  for (const k of Object.keys(s) as (keyof Space)[]) { const v = s[k]; if (v === undefined || (Array.isArray(v) && !v.length)) delete s[k]; }
  return s;
}

function relay(s: Space, a: Accent) {
  const look: Look = { ...s.look }, skin: Skin = {};
  delete look.fc; delete look.fc2; delete look.weave;
  if (a.finish) look.floor = a.finish;
  if (a.color !== undefined) { look.fc = a.color; skin.color = a.color; }
  if (a.asset) skin.asset = a.asset;
  const surfaces = { ...s.surfaces };
  if (a.asset || !a.finish) surfaces.floor = a.finish ? skin : { ...surfaces.floor, ...skin }; else delete surfaces.floor;
  s.look = look; s.surfaces = surfaces;
}

function usualFor(looks: BuildingLooks | undefined, use: 'bedroom' | 'bathroom'): Space | undefined {
  return looks?.spaces.find((s) => s.shared && !s.tenant && s.kinds?.some((k) => normKind(k, '') === use) && !s.kinds.some((k) => normKind(k, '') === 'restroom') && !s.furniture?.some((p) => kindOf(p) === 'stall'));
}


const RELATIVE = ['opposite_entrance', 'entrance', 'left', 'right'] as const;
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];

export interface Survey { side: Map<string, XZ>; rims: { a: XZ; b: XZ; d: XZ }[]; }

export function survey(plan: Plan, r: PRoom): Survey | null {
  const s = r.src.space;
  if (!s) return null;
  const side = new Map<string, XZ>();
  for (const on of [...RELATIVE, 'N', 'E', 'S', 'W']) side.set(on, toward(plan, r, on)!);
  const rims = r.walls.map((w) => { const k = w.left === r.i ? -1 : 1; return { a: w.a, b: w.b, d: [-w.dz * k, w.dx * k] as XZ }; });
  return { side, rims };
}

function rimOf(seen: Survey, rooms: PRoom[], d: XZ): Wall[][] {
  return rooms.map((r) => r.walls.filter((w) => {
    const k = w.left === r.i ? -1 : 1, o: XZ = [-w.dz * k, w.dx * k], m: XZ = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
    if (dot(o, d) < 0.7) return false;
    const on = seen.rims.some((q) => dot(o, q.d) > 0.95 && Math.abs(dot([m[0] - q.a[0], m[1] - q.a[1]], q.d)) < 0.05 && dot([m[0] - q.a[0], m[1] - q.a[1]], [m[0] - q.b[0], m[1] - q.b[1]]) <= 0);
    return on;
  }));
}

const longest = (l: Wall[]) => l.reduce((m, w) => Math.max(m, w.len), 0);
const CARRIED: Roof[] = ['flat', 'beams', 'joists', 'exposed', 'sloped'];
const far = (r: PRoom, w: Wall, d: XZ) => { const c = rCenter(r.box); return dot([(w.a[0] + w.b[0]) / 2 - c[0], (w.a[1] + w.b[1]) / 2 - c[1]], d); };
function keepsSide(r: PRoom, rim: Wall[], d: XZ) {
  if (!rim.length) return false;
  const outer = Math.max(...rim.map((w) => far(r, w, d)));
  return r.walls.every((w) => w.len <= 0.8 || dot(outward(r, w), d) < 0.7 || far(r, w, d) < outer + 1.2);
}
const outward = (r: PRoom, w: Wall): XZ => { const k = w.left === r.i ? -1 : 1; return [-w.dz * k, w.dx * k]; };
const tidy = (l: Look) => { for (const k of Object.keys(l) as (keyof Look)[]) if (l[k] === undefined) delete l[k]; return l; };
function lesser(s: Space): Space {
  const c: Space = { ...s, accents: (s.accents ?? []).slice(), features: (s.features ?? []).filter((g) => !WHOLE.has(g.feature)).slice() };
  for (const k of ['signs', 'stair', 'spanLevels', 'seats', 'layout'] as const) delete c[k];
  return c;
}

export function carryLooks(plan: Plan, seen: Survey | null, unit: InteriorRoom, main: PRoom, beds: PRoom[], baths: PRoom[], looks?: BuildingLooks) {
  const s = unit.space, ownBeds = usualFor(looks, 'bedroom'), ownBaths = usualFor(looks, 'bathroom');
  const wear = (r: PRoom, sp: Space, base?: Look) => { r.src.space = compact(sp); r.look = dress(sp, base, r.kind, plan.height); };
  if (!s || !seen) {
    for (const [list, own] of [[beds, ownBeds], [baths, ownBaths]] as const) if (own) for (const r of list) wear(r, lesser(own));
    return;
  }
  const list = listed(s), L: Look = s.look ?? {};
  const was: Look = { ...main.look };
  if (s.surfaces?.floor || L.floor || s.accents?.some((a) => a.on === 'floor')) { delete was.fc; delete was.fc2; delete was.weave; delete was.floor; }
  for (const k of [...Object.keys(L), 'items']) delete was[k as keyof Look];
  const home: Space = { ...drop(s, 'seats'), look: drop(L, 'items'), furniture: share(list, 'shared', 0, beds.length), accents: [], features: [] };

  const bed = beds.map((_, n): Space => {
    if (ownBeds) { const o = lesser(ownBeds); return { ...o, furniture: [...listed(ownBeds), ...share(list, 'bedroom', n, beds.length)] }; }
    const look: Look = { ...L, lamp: fitting(L.lamp, 'bedroom') };
    for (const k of ['items', 'set', 'banner', 'columns', 'signage', 'accent', 'bays'] as const) delete look[k];
    tidy(look);
    const roof = s.ceilingShape && (CARRIED.includes(s.ceilingShape) ? s.ceilingShape : 'flat');
    return { name: s.name, kinds: ['bedroom'], look, surfaces: s.surfaces && { ...s.surfaces }, ceilingShape: roof, light: s.light, density: s.density, furniture: share(list, 'bedroom', n, beds.length), accents: [], features: [], shared: true };
  });
  const bath = baths.map((_, n): Space => {
    if (ownBaths) { const o = lesser(ownBaths); return { ...o, furniture: [...listed(ownBaths), ...share(list, 'bathroom', n, beds.length)] }; }
    const look: Look = { floor: 'ceramic_tile', ceiling: 'painted_drywall', lamp: fitting(L.lamp, 'bathroom') }, surfaces: NonNullable<Space['surfaces']> = {};
    const wall = stuff(L.wall, s.surfaces?.wall?.asset), wc = s.surfaces?.wall?.color ?? L.wc, cc = s.surfaces?.ceiling?.color ?? L.cc;
    if (wc !== undefined) { look.wall = 'painted_drywall'; look.wc = mix(wc, 0xf4f3ef, 0.45); if (smooth(wall) && s.surfaces?.wall?.asset && !/block/.test(wall)) surfaces.wall = { asset: s.surfaces.wall.asset, color: look.wc }; }
    if (cc !== undefined && smooth(stuff(L.ceiling, s.surfaces?.ceiling?.asset))) { look.cc = cc; if (s.surfaces?.ceiling) surfaces.ceiling = s.surfaces.ceiling; }
    for (const k of ['trim', 'frame', 'wainscot'] as const) if (L[k] !== undefined && (k !== 'wainscot' || L[k] === 0)) look[k] = L[k];
    tidy(look);
    const out: Space = { name: s.name, kinds: ['bathroom'], look, surfaces, ceilingShape: s.ceilingShape && 'flat', light: s.light === 'dim' ? 'neutral' : s.light, density: s.density, furniture: share(list, 'bathroom', n, beds.length), shared: true };
    if (wet(stuff(L.floor, s.surfaces?.floor?.asset))) relay(out, { on: 'floor', finish: L.floor, color: s.surfaces?.floor?.color ?? L.fc, asset: s.surfaces?.floor?.asset });
    return out;
  });

  const parts = [main, ...beds], spaces = [home, ...bed], ground = stuff(L.floor, s.surfaces?.floor?.asset);
  let floored = false;
  for (const a of s.accents ?? []) {
    const m = stuff(a.finish, a.asset);
    if (a.on === 'ceiling') { home.accents!.push(a); continue; }
    if (a.on === 'floor') {
      if (wet(m) || (/vinyl_tile|tile_vinyl/.test(m) && !soft(ground))) { if (!ownBaths) for (const b of bath) relay(b, a); continue; }
      if (a.finish && beds.length && !floored && !ownBeds) {
        floored = true;
        if (soft(ground) && !soft(m)) relay(home, a); else for (const b of bed) relay(b, a);
        continue;
      }
      home.accents!.push(a);
      continue;
    }
    const d = seen.side.get(a.on);
    if (!d) { home.accents!.push(a); continue; }
    const rims = rimOf(seen, parts, d), holds = parts.map((r, i) => keepsSide(r, rims[i], d) && longest(rims[i]) > 1.5);
    if (/^[NESW]$/.test(a.on) && built(m)) {
      holds.forEach((h, i) => { if (h && (!i || !ownBeds)) spaces[i].accents!.push(a); });
      if (!holds.some(Boolean)) home.accents!.push(a);
    } else home.accents!.push(a);
  }

  for (const g of s.features ?? []) {
    if (g.feature === 'curtains' && !g.size && !g.on) {
      for (const [i, sp] of spaces.entries()) if (!i || !ownBeds) sp.look = { ...sp.look, drape: sp.look?.drape || g.color || 0xd8d0c0 };
      continue;
    }
    home.features!.push(g);
  }
  wear(main, home, was);
  beds.forEach((r, i) => wear(r, bed[i]));
  baths.forEach((r, i) => wear(r, bath[i]));
}

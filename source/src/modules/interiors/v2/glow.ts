import type { XZ } from '../../../core/data.ts';
import { CUSTOM, stairRect, type Item } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/wares.ts';
import { clamp, inPoly, inRect, rCenter, rd, rw } from '../geom.ts';
import { KINDS, type Kind, type Use } from '../kinds.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Plan, PRoom } from '../plan.ts';
import { familyOf } from '../arch.ts';
import { schemeFor as drawnFor } from './fixtures-lights.ts';
import { authorship } from './fixtures-place.ts';
import { shared } from './adopt-on.ts';
import { ownerOf } from './claimed.ts';
import { lightWith, type Lit, type Source } from './glow-field.ts';
import { presetFor, type GlowPreset } from './glow-presets.ts';
import type { Floor, Pass } from './pass.ts';

export type Fitting = 'panel' | 'batten' | 'dome' | 'pendant' | 'chandelier' | 'track';
export const FITTINGS: Record<Fitting, { id: string; src: string; tris: number; hangs: boolean;   spread: number }> = {
  panel: { id: 'furn_acad_ceiling_light_panel', src: 'ceiling_light', tris: 52, hangs: false, spread: 0.5 },
  batten: { id: 'furn_home_dorm_ceiling_light', src: 'ceiling_light', tris: 120, hangs: false, spread: 0.48 },
  dome: { id: 'furn_home_ceiling_light', src: 'ceiling_light', tris: 3384, hangs: false, spread: 0.45 },
  pendant: { id: 'furn_acad_pendant_light', src: 'pendant_light', tris: 3486, hangs: true, spread: 0.36 },
  chandelier: { id: 'furn_home_chandelier', src: 'chandelier', tris: 11736, hangs: true, spread: 0.4 },
  track: { id: 'furn_home_track_light', src: 'track_light', tris: 4198, hangs: false, spread: 0.4 },
};

const SKIP = new Set<Kind>(['reserved', 'stairs', 'elevator', 'stands']);
const HOME = new Set<Kind>(['living', 'bedroom', 'kitchen', 'hall', 'apartment', 'dining_room', 'bathroom', 'dorm']);
const HOMELY = new Set<Use>(['house', 'apartments', 'dorm', 'hotel']);
const WORK = new Set<Kind>(['lab', 'clinic', 'kitchen_pro', 'workshop', 'garage', 'mechanical', 'storage', 'gym', 'fitness', 'locker', 'laundry', 'computer_lab', 'restroom']);

const TABLES = /table|booth|two_top|four_top|banquette/, DESKS = /desk|table|workbench/, COUNTERS = /counter|reception|checkout|salad_bar|display_(table|case)|island|peninsula/;
const NOT_HOST = /chair|stool|lamp|clutter|setting|cloth|stool|tablet|back_bar|backbar|monitor|computer|wall|sign|menu|side_table|end_table|bedside|nightstand|changing|exam|operating/;
const hosts = (re: RegExp, it: Item) => {
  const name = `${it.kind} ${it.src ?? ''} ${it.model ?? ''}`;
  return it.y < 0.3 && !it.seat && it.h > 0.35 && it.h < 1.6 && it.w * it.d > 0.3 && re.test(name) && !NOT_HOST.test(name);
};
const LAMP = /(^|[_ -]|desk|table|floor|bedside|reading|wall)(lamp|sconce)s?($|[_ -])/i;
const LIT_FURNITURE = /reading_table|grainger_table|fireplace|study_carrel/;

export interface Scheme { fitting: Fitting; spacing: number;   clear: number; over?: RegExp; most: number; depth: number }

const kindOf = (r: PRoom): Kind => { const u = partOf(r)?.use; return u === 'bedroom' ? 'bedroom' : u === 'bathroom' ? 'bathroom' : r.kind; };
const presetOf = (r: PRoom): GlowPreset => presetFor(kindOf(r));
const text = (r: PRoom) => `${r.src.kind ?? ''} ${r.src.name ?? ''} ${r.src.use ?? ''} ${r.src.furnishingSet ?? ''}`.toLowerCase();

export function spared(r: PRoom) {
  return SKIP.has(r.kind) || !!r.src.home || !!branded(r) || !!r.look?.classic || r.area < 2.5 || r.h < 2.2;
}

function carryable(r: PRoom) {
  const sp = r.src.space;
  if (r.src.kind === 'stage' || r.h > 9 || r.area > 1500) return false;
  if (sp?.stair || (sp?.spanLevels ?? 1) > 1 || /vault|dome|sloped|open_air|skylight|truss/.test(sp?.ceilingShape ?? '')) return false;
  return r.look?.lamp !== 'ring';
}

const classicIn = (f: Pick<Floor, 'use' | 'b' | 'L'>) => familyOf(f.b) === 'historic' || f.use === 'worship' || f.use === 'museum' || f.L?.kind === 'greek_house';

export function schemeFor(f: Pick<Floor, 'use' | 'b' | 'L'>, r: PRoom, ceil: string, said?: string): Scheme {
  const k = kindOf(r), p = presetOf(r), H = r.h, A = r.area, t = text(r);
  const narrow = Math.min(rw(r.inner), rd(r.inner)), classic = classicIn(f), home = HOME.has(k) || (HOMELY.has(f.use) && (k === 'corridor' || k === 'lobby'));
  const roomy = H >= 2.75, grand = H >= 3.3 && A >= 30 && narrow >= 4;
  const over = p.accent === 'seating' ? TABLES : p.accent === 'counter' ? COUNTERS : p.accent === 'desk' ? DESKS : undefined;
  let fitting: Fitting, spacing = p.spacing, clear = 2.2, most = 16, at = over;
  const grow = clamp(H / 4, 1, 1.6);
  switch (k) {
    case 'office': case 'open_office': case 'mailroom': case 'classroom': case 'lecture': case 'computer_lab': case 'lab': case 'clinic': case 'kitchen_pro':
      fitting = ceil === 'open' || (ceil !== 'tile' && k === 'office' && A < 14 && f.use !== 'office') ? 'batten' : 'panel'; spacing = A < 40 ? 3.8 : 3.4; most = 40; at = undefined; break;
    case 'bank': fitting = classic && grand ? 'chandelier' : ceil === 'tile' ? 'panel' : roomy ? 'pendant' : 'dome'; at = fitting === 'pendant' ? COUNTERS : undefined; spacing = fitting === 'chandelier' ? 6 : 3.6; break;
    case 'studio': fitting = roomy && ceil !== 'tile' ? 'track' : 'panel'; spacing = 3.6; at = undefined; break;
    case 'storage': case 'workshop': case 'garage': case 'mechanical': case 'laundry': case 'locker':
      fitting = ceil === 'tile' ? 'panel' : 'batten'; spacing = 4; most = 30; at = undefined; break;
    case 'gym': case 'fitness': fitting = ceil === 'tile' ? 'panel' : 'batten'; spacing = 4.5; most = 30; break;
    case 'restroom': fitting = ceil === 'tile' ? 'panel' : A > 12 ? 'batten' : 'dome'; spacing = 3; most = 8; break;
    case 'bathroom': fitting = 'dome'; spacing = 4; most = 2; break;
    case 'dorm': fitting = 'batten'; spacing = 4.5; most = 2; at = undefined; break;
    case 'bedroom': fitting = 'dome'; spacing = 5; most = 2; at = undefined; break;
    case 'hall': fitting = 'dome'; spacing = 3.6; most = 4; at = undefined; break;
    case 'living': case 'apartment': fitting = H >= 3.1 && A > 30 ? 'pendant' : 'dome'; spacing = 4.5; most = 4; break;
    case 'dining_room': fitting = grand && classic ? 'chandelier' : roomy ? 'pendant' : 'dome'; spacing = 4; most = 3; clear = 1.9; break;
    case 'kitchen': fitting = /break/.test(t) && ceil === 'tile' ? 'panel' : 'dome'; spacing = 3.4; most = 4; at = undefined; break;
    case 'corridor': case 'concourse':
      if (home) { fitting = f.use === 'dorm' ? 'batten' : 'dome'; spacing = 4; }
      else if (ceil === 'tile') { fitting = 'panel'; spacing = 4; }
      else if (H >= 3.4 && narrow >= 2.4 && (classic || k === 'concourse')) { fitting = 'pendant'; spacing = 5; clear = 2.5; }
      else { fitting = 'dome'; spacing = 4.2; }
      most = fitting === 'panel' || fitting === 'batten' ? 40 : 14; at = undefined; break;
    case 'lobby':
      if (classic && grand) { fitting = 'chandelier'; spacing = 6.5; most = 4; clear = 2.4; }
      else if (ceil === 'tile' && (f.use === 'medical' || /waiting/.test(t))) { fitting = 'panel'; spacing = 3.4; at = undefined; }
      else if (H >= 3 && A >= 14) { fitting = 'pendant'; spacing = 4; most = 12; clear = 2.35; }
      else { fitting = 'dome'; spacing = 3.6; most = 6; at = undefined; }
      break;
    case 'meeting':
      if (classic && grand) { fitting = 'chandelier'; spacing = 6; most = 3; clear = 2.1; }
      else if (H >= 2.9 && ceil !== 'tile') { fitting = 'pendant'; spacing = 3.6; most = 8; clear = 2.05; }
      else { fitting = ceil === 'tile' ? 'panel' : 'batten'; spacing = 3.2; at = undefined; }
      break;
    case 'lounge': case 'game_room': case 'music':
      if (classic && grand && k === 'lounge' && A >= 45) { fitting = 'chandelier'; spacing = 6.5; most = 4; clear = 2.3; }
      else if (roomy) { fitting = 'pendant'; spacing = 4; most = 12; }
      else { fitting = 'dome'; spacing = 3.8; most = 6; }
      break;
    case 'ballroom': case 'worship': fitting = H >= 3.2 ? 'chandelier' : 'dome'; spacing = 6.5; most = 8; clear = 2.5; at = undefined; break;
    case 'cafe': case 'restaurant': case 'dining': case 'bar':
      if (classic && grand && k !== 'cafe' && k !== 'bar') { fitting = 'chandelier'; spacing = 6; most = 6; clear = 2.3; }
      else if (k === 'dining' && ceil === 'tile' && (f.use === 'academic' || f.use === 'medical' || f.use === 'dorm')) { fitting = 'panel'; spacing = 3.4; most = 40; at = undefined; }
      else if (roomy) { fitting = 'pendant'; spacing = 3.4; most = 20; clear = 2.0; at = TABLES; }
      else { fitting = 'dome'; spacing = 3.6; most = 8; }
      break;
    case 'library': fitting = H >= 3 ? 'pendant' : ceil === 'tile' ? 'panel' : 'batten'; spacing = 4.2; most = fitting === 'pendant' ? 16 : 36; clear = 2.4; break;
    case 'shop': case 'salon': case 'counter': case 'gallery':
      if (ceil === 'tile' && k !== 'gallery' && k !== 'salon') { fitting = 'panel'; spacing = 3.2; most = 40; at = undefined; }
      else if (H >= 2.6 && narrow >= 2.5) { fitting = 'track'; spacing = 3.8; most = 12; at = k === 'counter' ? COUNTERS : undefined; }
      else { fitting = 'dome'; spacing = 3.4; most = 6; }
      break;
    case 'theater': fitting = H >= 3.4 ? 'pendant' : 'dome'; spacing = 5; most = 10; clear = 2.6; at = undefined; break;
    default: fitting = ceil === 'tile' ? 'panel' : 'dome';
  }
  const was = fitting;
  if (said === 'chandelier' && H >= 3.1 && A >= 12) { fitting = 'chandelier'; spacing = Math.max(spacing, 5.5); most = Math.min(most, 8); clear = Math.min(clear, 2.3); }
  else if ((said === 'pendant' || said === 'drum') && H >= 2.9 && !WORK.has(k) && was !== 'pendant') { fitting = 'pendant'; spacing = 3.8; most = 16; at = over; clear = over === TABLES ? 2.05 : 2.3; }
  else if (said === 'track' && H >= 2.6 && narrow >= 2.5 && was !== 'track') { fitting = 'track'; spacing = 3.8; most = 12; }
  else if (said === 'troffer' && ceil === 'tile' && was !== 'panel') { fitting = 'panel'; spacing = 3.4; at = undefined; most = 40; }
  if (fitting === 'chandelier') most = Math.min(most, 8);
  if (!FITTINGS[fitting].hangs && fitting !== 'track') at = fitting === 'dome' ? at : undefined;
  const depth = clamp(0.5 + p.pool * 0.6 + (FITTINGS[fitting].hangs ? 0.1 : 0), 0.75, 1);
  return { fitting, spacing: spacing * grow, clear, over: at, most, depth };
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function placesFor(plan: Plan, r: PRoom, s: Scheme, items: Item[], margin: number, free: (p: XZ) => boolean = () => true): XZ[] {
  const G = plan.grid, out: XZ[] = [];
  const ok = ([x, z]: XZ, m = margin) => inPoly(r.poly, x, z) && [[m, 0], [-m, 0], [0, m], [0, -m]].every(([a, b]) => inPoly(r.poly, x + a, z + b)) && free([x, z]);
  const apart = (p: XZ, d: number) => out.every((q) => gap(p, q) >= d);
  const b = r.box, spots: XZ[] = [];
  if (s.over && s.fitting !== 'chandelier') for (const it of items) {
    if (!hosts(s.over, it)) continue;
    const long = Math.max(it.w, it.d), n = clamp(Math.round(long / 2.4), 1, 4), c = Math.cos(it.yaw), sn = Math.sin(it.yaw);
    for (let i = 0; i < n; i++) {
      const o = ((i + 0.5) / n - 0.5) * long, lx = it.w >= it.d ? o : 0, lz = it.w >= it.d ? 0 : o;
      const p: XZ = [it.x + lx * c + lz * sn, it.z - lx * sn + lz * c];
      if (ok(p)) spots.push(p);
    }
  }
  let step = s.spacing;
  while ((r.area / (step * step)) > s.most * 1.3) step *= 1.15;
  const nx = Math.max(1, Math.round(rw(b) / step)), nz = Math.max(1, Math.round(rd(b) / step));
  const fill: XZ[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const p: XZ = [b.x0 + ((i + 0.5) * rw(b)) / nx, b.z0 + ((j + 0.5) * rd(b)) / nz];
    let best: XZ | undefined, bd = Math.max(step * 0.55, nx * nz === 1 ? 3 : 0);
    for (const q of spots) { const d = gap(p, q); if (d < bd && apart(q, step * 0.7)) { bd = d; best = q; } }
    if (best && out.length < s.most) out.push(best);
    else if (ok(p)) fill.push(p);
  }
  if (out.length) for (let i = fill.length - 1; i >= 0; i--) if (!apart(fill[i], step * 0.8)) fill.splice(i, 1);
  const room = s.most - out.length;
  for (let i = 0; i < Math.min(room, fill.length); i++) out.push(fill[Math.floor((i * fill.length) / Math.min(room, fill.length))]);
  if (r.area < rw(b) * rd(b) * 0.8 || !out.length) {
    const every = Math.max(1, Math.round(0.4 / G.cell));
    G.forRect(b, (k, i, j) => {
      if (out.length >= s.most || plan.cellRoom[k] !== r.i || i % every || j % every) return;
      const p: XZ = [G.cx(k), G.cz(k)];
      if (apart(p, step) && ok(p, Math.max(0.7, margin * 0.8))) out.push(p);
    });
  }
  if (!out.length) for (const p of [rCenter(r.inner), r.spot]) if (ok(p, 0.3)) { out.push(p); break; }
  return out;
}

interface Hung { scheme: Scheme; items: Item[] }
const hung = new WeakMap<PRoom, Hung>();
export const hungIn = (r: PRoom) => hung.get(r);

export function underside(s: Scheme, h: number, top: number, overHost: boolean) {
  if (!FITTINGS[s.fitting].hangs) return top - h;
  const clear = overHost ? s.clear : Math.max(s.clear, 2.2);
  const want = Math.max(clear, Math.min(top - h, clear + Math.max(0, top - 3.6) * 0.4));
  return Math.min(top - h, want);
}

const BUDGET = 420000;

const fitted = new WeakMap<Plan, { f: Floor; items: Item[] }>();
export const glowItems = (plan: Plan): Item[] => fitted.get(plan)?.items ?? [];

const LAMPS = ['furn_home_desk_lamp', 'furn_home_table_lamp'];
export function glowModels(plan: Plan): string[] {
  const f = fitted.get(plan)?.f;
  if (!f) return [];
  return [...Object.values(FITTINGS).filter((q) => q !== FITTINGS.panel).map((q) => q.id), ...LAMPS].flatMap((id) => f.exact(id, CUSTOM)?.key ?? []);
}

const byRoom = (plan: Plan, items: Item[]) => { const out = plan.rooms.map((): Item[] => []); for (const it of items) out[it.room]?.push(it); return out; };

function tableLamp(f: Floor, r: PRoom, items: Item[]): Item[] {
  const k = kindOf(r);
  if (!['living', 'apartment', 'lounge', 'bedroom', 'lobby', 'office', 'dorm'].includes(k)) return [];
  if (items.some((it) => it.kind === 'lamp' || LAMP.test(`${it.src ?? ''} ${it.model ?? ''}`))) return [];
  const desk = k === 'office' || k === 'dorm';
  if (desk && (r.area > 30 || f.use === 'medical')) return [];
  const c = f.exact(desk ? 'furn_home_desk_lamp' : 'furn_home_table_lamp', CUSTOM);
  if (!c) return [];
  const [w, h, d] = c.def.size, out: Item[] = [];
  for (const it of items) {
    if (out.length >= (k === 'lounge' || k === 'lobby' ? 2 : 1)) break;
    const name = `${it.kind} ${it.src ?? ''} ${it.model ?? ''}`, side = /side_table|end_table|nightstand|bedside/.test(name);
    if (desk ? !/desk/.test(name) || it.seat : !side) continue;
    if (it.y > 0.1 || it.h < 0.45 || it.h > 0.85 || it.w < 0.4 || it.d < 0.35 || it.parts) continue;
    if (/bunk|loft|hutch|reception|cubicle/.test(`${it.src ?? ''} ${it.model ?? ''}`)) continue;
    const lx = desk ? it.w / 2 - 0.2 : 0, lz = desk ? it.d / 2 - 0.22 : 0, cs = Math.cos(it.yaw), sn = Math.sin(it.yaw);
    const x = it.x + lx * cs + lz * sn, z = it.z - lx * sn + lz * cs;
    const taken = items.some((o) => o !== it && o.y > 0.3 && o.y < it.h + h && Math.hypot(o.x - x, o.z - z) < Math.max(o.w, o.d) / 2 + 0.2);
    if (taken) continue;
    out.push({ kind: CUSTOM, src: desk ? 'desk_lamp' : 'table_lamp', x, z, y: it.h, yaw: it.yaw, w, h, d, solid: false, tint: 0, room: r.i, model: c.key });
  }
  return out;
}

export function fitGlow(plan: Plan, fin: Finish[]) {
  const st = fitted.get(plan);
  if (!st) return;
  try { st.items = place(st.f, fin); } catch (err) { st.items = []; console.warn('[interiors] v2 glow.fit', err); }
}

function place(f: Floor, fin: Finish[]): Item[] {
  const { plan } = f, rooms = byRoom(plan, plan.items), add: Item[] = [];
  const flights = (f.stairs ?? []).map((s) => stairRect(s, 0.4));
  let spent = 0;
  const order = plan.rooms.filter((r) => !spared(r) && !ownerOf(plan, r.i)).sort((a, b) => +WORK.has(a.kind) - +WORK.has(b.kind) || b.area - a.area);
  for (const r of order) {
    hung.delete(r);
    const here = rooms[r.i];
    if (!curated(plan, r)) add.push(...tableLamp(f, r, here));
    if (!carryable(r) || authorship(f, r) === 'kept' || here.some((it) => it.ownLamp || it.kind === 'chandelier')) continue;
    let s = schemeFor(f, r, fin[r.i].ceil, fin[r.i].lamp);
    if (keepsDrawn(f, r, fin[r.i], s)) continue;
    if (spent > BUDGET && FITTINGS[s.fitting].tris > 500) continue;
    const F = FITTINGS[s.fitting], c = f.exact(F.id, CUSTOM);
    if (!c) continue;
    const [w0, h0, d0] = c.def.size;
    const scale = F.hangs ? clamp(Math.min(r.h / (s.fitting === 'pendant' ? 3.1 : 3.6), (r.h - Math.min(s.clear, 2.2)) / h0 + 0.2), 0.8, s.fitting === 'chandelier' ? 1.6 : 1.4) : 1;
    const w = w0 * scale, h = h0 * scale, d = d0 * scale, reach = Math.max(w, d) / 2;
    const tall = here.filter((it) => it.y + it.h > Math.min(r.h - h, F.hangs ? s.clear : r.h) - 0.1 && it.kind !== 'rug');
    const free = ([x, z]: XZ) => !flights.some((q) => inRect(q, x, z, reach)) && !tall.some((it) => Math.hypot(it.x - x, it.z - z) < Math.max(it.w, it.d) / 2 + reach);
    const at = placesFor(plan, r, s, here, reach + 0.3, free);
    if (!at.length) continue;
    const alongX = rw(r.inner) >= rd(r.inner);
    const yaw = (w > d) === alongX ? 0 : Math.PI / 2;
    const under = s.over ? here.filter((it) => hosts(s.over!, it)) : [];
    const low = at.every(([x, z]) => under.some((it) => Math.hypot(it.x - x, it.z - z) < Math.max(it.w, it.d) / 2 + 0.1 && !/booth|banquette/.test(`${it.kind} ${it.src ?? ''}`)));
    const y = underside(s, h, r.h, low);
    const items = at.map(([x, z]): Item => ({ kind: CUSTOM, src: F.src, x, z, y, yaw, w, h, d, solid: false, tint: 0, room: r.i, model: c.key, ownLamp: true }));
    spent += F.tris * items.length;
    hung.set(r, { scheme: s, items });
    add.push(...items);
  }
  return add;
}

const DRAWN = new Set(['lantern', 'highbay', 'linear', 'globe']);

export function keepsDrawn(f: Floor, r: PRoom, fin: Finish, s: Scheme) {
  const { ceil, lamp } = fin;
  if (ceil === 'sky' || ceil === 'dome' || ceil === 'coffer' || fin.deep || fin.look?.classic || lamp === 'ring') return true;
  const who = authorship(f, r);
  if (who === 'kept') return true;
  const drawn = drawnFor(f, r, fin);

  if (s.fitting === 'panel') return true;
  if (s.fitting === 'pendant' && (classicIn(f) || drawn?.shape === 'shade' && r.look?.lamp === 'drum')) return true;
  if (drawn) return DRAWN.has(drawn.shape);
  return !!lamp && !['pendant', 'chandelier', 'troffer', 'track'].includes(lamp) && !(lamp === 'drum' && s.fitting === 'pendant');
}

function drop(plan: Plan, r: PRoom) {
  const H = hung.get(r);
  if (!H) return;
  const gone = new Set(H.items);
  const st = fitted.get(plan)!;
  st.items = st.items.filter((it) => !gone.has(it));
  hung.delete(r);
}

export function settleGlow(plan: Plan, r: PRoom, fin: Finish, pts: XZ[], lid: number, framed: boolean, roofed: boolean): boolean {
  const H = hung.get(r);
  if (!H) return false;
  if (roofed) { drop(plan, r); return false; }
  const own = H.items.slice();
  if (!own.length) { hung.delete(r); return false; }
  const hangs = FITTINGS[H.scheme.fitting].hangs;
  if (framed && pts.length) {
    const spots = pts.slice();
    for (const it of own) {
      if (!spots.length) break;
      let best = 0;
      spots.forEach((q, i) => { if (gap(q, [it.x, it.z]) < gap(spots[best], [it.x, it.z])) best = i; });
      [it.x, it.z] = spots.splice(best, 1)[0];
    }
    if (own.length > pts.length) { const extra = new Set(own.slice(pts.length)), st = fitted.get(plan)!; st.items = st.items.filter((it) => !extra.has(it)); own.length = pts.length; H.items = own; }
  }
  const trussed = fin.ceil === 'open' && r.h > 4.2 && (r.h > 5 || !!r.look) && Math.min(rw(r.inner), rd(r.inner)) >= 5;
  const under = trussed ? r.h - clamp(r.h * 0.1, 0.35, 1.4) - 0.1 : lid;
  for (const it of own) it.y = hangs ? Math.min(it.y, under - it.h) : under - it.h;
  return true;
}

const lin = (c: number) => ((c / 255) ** 2.2);
function paleness(st: Stage, fin: Finish) {
  const of = (m: string | undefined, c: number) => {
    if (m?.startsWith('lib:') && !m.endsWith(':tint')) { const k = (st.surf?.get(m as Finish['wall']) as { color?: { r: number; g: number; b: number } } | undefined)?.color; return k ? 0.21 * k.r + 0.72 * k.g + 0.07 * k.b : 0.4; }
    if (m?.startsWith('weave:')) c = parseInt(m.split(':')[2], 16) || 0x808080;
    return 0.21 * lin((c >> 16) & 255) + 0.72 * lin((c >> 8) & 255) + 0.07 * lin(c & 255);
  };
  return of(fin.wall, fin.wc ?? 0xc0c0c0) * 0.65 + of(fin.floor, fin.fc ?? 0x808080) * 0.35;
}

function draw(f: Floor, st: Stage) {
  const { plan } = f, rooms = byRoom(plan, [...plan.items, ...glowItems(plan)]), built = plan.rooms.map((): typeof st.fixtures => []);
  for (const q of st.fixtures ?? []) built[q.room]?.push(q);
  const out = new Map<number, Lit>(), moved = new Set<number>(), kept: typeof st.fixtures = [];

  for (const r of plan.rooms) {
    if (spared(r) || ownerOf(plan, r.i)) continue;
    const fin = st.fin[r.i], here = rooms[r.i], H = hung.get(r);
    if (!fin || fin.ceil === 'sky' || fin.look?.classic || curated(plan, r)) continue;
    const own = here.filter((it) => it.ownLamp || it.kind === 'chandelier');
    const s = H?.scheme ?? schemeFor(f, r, fin.ceil);
    if (H) for (const it of own) {
      const top = it.y + it.h;
      if (r.h - top < 0.08) continue;
      if (FITTINGS[H.scheme.fitting].hangs) st.M.box('metal', 0x2a2826, it.x, top - 0.03, it.z, 0.022, r.h - top + 0.03, 0.022, 'tb');
      else for (const e of [-0.3, 0.3]) {
        const o = Math.max(it.w, it.d) * e, alongX = (it.w > it.d) === (Math.abs(Math.cos(it.yaw)) > 0.5);
        st.M.box('metal', 0x2a2826, it.x + (alongX ? o : 0), top - 0.01, it.z + (alongX ? 0 : o), 0.015, r.h - top + 0.01, 0.015, 'tb');
      }
    }
    const step = own.length ? clamp(Math.sqrt(r.area / own.length), 2.5, 9) : 0;
    const spread = own.length ? FITTINGS[s.fitting].spread : 0.45;
    const sources: Source[] = own.length
      ? own.map((it) => ({ x: it.x, z: it.z, y: it.y, reach: clamp(Math.max(step * spread, (it.y - 0.8) * 0.45), 0.9, 4), k: 1 }))
      : built[r.i].map((q) => ({ x: q.x, z: q.z, y: Math.max(2.2, r.h - 0.5), reach: clamp(Math.max(q.step * spread, (r.h - 1.2) * 0.4), 0.9, 5), k: 1 }));
    if (own.length && st.fixtures) {
      moved.add(r.i);
      for (const it of own) kept.push({ x: it.x, z: it.z, room: r.i, step: Math.max(step, 3.2) });
    }
    if (shared('cut4-light')) continue;
    const main = here.filter((it) => hosts(s.over ?? DESKS, it) || hosts(TABLES, it) || hosts(COUNTERS, it)).sort((a, b) => b.w * b.d - a.w * a.d)[0];
    if (main && sources.length > 1 && r.area < 80) {
      const d = (q: Source) => Math.hypot(q.x - main.x, q.z - main.z), lead = sources.reduce((a, b) => (d(b) < d(a) ? b : a));
      lead.k = 1.7; lead.reach *= 1.25;
    }
    for (const it of here) {
      if (it.ownLamp || it.kind === 'chandelier' || it.y > 2.4) continue;
      const name = `${it.src ?? ''} ${it.model ?? ''}`;
      if (it.kind === 'lamp' || LAMP.test(it.src ?? '') || LAMP.test(it.model ?? '')) sources.push({ x: it.x, z: it.z, y: it.y + it.h * 0.85, reach: 1.1, k: 1.3 });
      else if (LIT_FURNITURE.test(name)) sources.push({ x: it.x, z: it.z, y: 1.2, reach: 1.3, k: 0.8 });
    }
    if (!sources.length) continue;
    const pale = r.kind === 'bar' || r.kind === 'theater' || r.src.space?.light === 'dim' ? 0 : clamp((paleness(st, fin) - 0.15) / 0.25, 0, 1);
    out.set(r.i, { sources, depth: s.depth * (0.75 + 0.25 * pale), mean: 0.97 - 0.15 * pale, h: r.h });
  }
  if (moved.size) {
    const rest = st.fixtures.filter((q) => !moved.has(q.room));
    st.fixtures.length = 0;
    for (const q of rest) st.fixtures.push(q);
    for (const q of kept) st.fixtures.push(q);
  }
  lightWith(plan, out);
}

export const pass: Pass = {
  everywhere: true,
  choose: (f) => { fitted.set(f.plan, { f, items: [] }); },
  draw,
};

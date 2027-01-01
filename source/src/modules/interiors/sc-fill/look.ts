import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { Look } from '../character.ts';
import { partOf } from '../gen/apartments.ts';
import { exactKind, normKind, type Kind } from '../kinds.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Mat } from '../mesher.ts';
import type { Plan, PRoom } from '../plan.ts';
import { chosenLight, presetFor, useLight, LIGHT_PRESETS } from '../v2/light-presets.ts';
import type { Floor } from '../v2/pass.ts';
import { applyFinishSet, finishSet, resolve, roomTypeOf, styleOf, wornFinishSet, type Ceiling, type FinishSet, type Skin as Worn, type Wainscot } from '../v2/surfaces-sets.ts';
import { drawFrieze, markMesh, stripCoats } from './coats.ts';
import { fillFrame, fillRoofed, fillWalled, roofed, settle, walled } from './held.ts';
import { joinRuns } from './joins.ts';
import type { Dress, Fill, Skin } from './spec.ts';

const floors = new WeakMap<InteriorFloor, Fill>();
export function markFloors(L: InteriorLayout, fill: Fill) { for (const f of L.floors) if (fill.floors.includes(f.level)) floors.set(f, fill); }
export const fillOn = (f: InteriorFloor | undefined) => (f ? floors.get(f) : undefined);
export function fillRuns(P: Plan, fin: Finish[]) {
  if (!floors.has(P.floor)) return;
  try { joinRuns(P, fin); } catch (err) { console.warn('[interiors] fill trim', err); }
}

const APART = new Set<Kind>(['restroom', 'bathroom', 'storage', 'mechanical', 'garage', 'kitchen_pro', 'elevator', 'stairs', 'locker', 'workshop', 'gym', 'lab', 'reserved']);
const HOMES = new Set<Kind>(['apartment', 'living', 'bedroom', 'dorm', 'dining_room']);
const GROUPS: Record<string, string[]> = {
  halls: ['corridor', 'hall', 'lobby', 'concourse'],
  living: ['living', 'apartment', 'lounge', 'dining_room', 'game_room'],
  sleeping: ['bedroom', 'dorm'],
  wet: ['restroom', 'bathroom'],
  work: ['office', 'open_office', 'meeting', 'classroom', 'computer_lab', 'library'],
};
const VARIANTS: Record<string, string> = { herringbone_parquet: 'wood_plank', vinyl_plank_walnut: 'wood_plank', carpet_diamond_checker: 'carpet', carpet_plank_striped: 'carpet', octagon_dot_mosaic: 'ceramic_tile', vct_soft_checker: 'vinyl_tile', terrazzo_grey_coarse: 'terrazzo', ribbed_block: 'painted_block', stacked_wall_tile: 'ceramic_tile', acoustic_tegular_panel: 'acoustic_tile', acoustic_charcoal_tile: 'acoustic_tile', exposed_dark_deck: 'exposed_structure' };
const ALIAS: Record<string, string> = { paint: 'painted_drywall', drywall: 'painted_drywall', plaster: 'painted_plaster', block: 'painted_block', cmu: 'painted_block', wood: 'wood_plank', hardwood: 'wood_plank', lvp: 'luxury_vinyl_plank', tile: 'ceramic_tile', concrete: 'sealed_concrete', rubber: 'rubber_floor' };

const kindOf = (r: PRoom): Kind => { const u = partOf(r)?.use; return u === 'bedroom' || u === 'bathroom' ? u : r.kind; };

export function dressFor(fill: Fill, level: number, r: { kind: Kind; raw: string; ids: string[]; tenant?: string }, host = ''): Dress | null {
  if (r.kind === 'reserved' || r.kind === 'elevator') return null;
  const theirs = !!r.tenant && !fill.tenants && !HOMES.has(r.kind);
  const out: Dress = theirs ? {} : APART.has(r.kind) ? (fill.base.light ? { light: fill.base.light } : {}) : { ...fill.base };
  let any = !theirs && (Object.keys(out).length > 0 || (!!fill.style && !APART.has(r.kind)));
  for (const q of fill.looks) {
    if (q.floors.length && !q.floors.includes(level)) continue;
    if (q.rooms.length ? !q.rooms.some((id) => r.ids.includes(id)) : theirs) continue;
    if (q.kinds.length && !q.kinds.some((k) => k === '*' ? !APART.has(r.kind) : k === r.raw || k === r.kind || (GROUPS[k] ? GROUPS[k].includes(r.kind) : (exactKind(k) ?? normKind(k, host)) === r.kind))) continue;
    if (!q.kinds.length && !q.rooms.length && APART.has(r.kind)) continue;
    const { kinds: _k, floors: _f, rooms: _r, ...d } = q;
    const light = d.light && out.light && !d.light.preset ? { ...out.light, ...Object.fromEntries(Object.entries(d.light).filter(([, v]) => v !== undefined)) } : d.light ?? out.light;
    Object.assign(out, d);
    if (light) out.light = light;
    any = true;
  }
  return any ? out : null;
}

const known = new WeakMap<PRoom, Dress | null>();
function dressOf(f: Floor, r: PRoom): Dress | null {
  const fill = floors.get(f.plan.floor);
  if (!fill) return null;
  let d = known.get(r);
  if (d === undefined) {
    const kind = kindOf(r), part = partOf(r);
    d = r.src.home ? null : dressFor(fill, f.plan.floor.level, { kind, raw: kind === r.kind ? String(r.src.kind ?? '').toLowerCase() : kind, ids: part ? [r.src.id, part.unit.id] : [r.src.id], tenant: part ? undefined : r.src.tenant }, f.L.kind);
    known.set(r, d);
  }
  return d;
}

const worn = (s: Skin, was: Worn): Worn => {
  if (!s.mat) return { ...was, colour: s.colour };
  const v = VARIANTS[s.mat];
  return v && s.colour === undefined ? { mat: v, variant: s.mat } : { mat: v ?? ALIAS[s.mat] ?? s.mat, ...(s.colour !== undefined && { colour: s.colour }) };
};
const SHAPE: Record<Finish['ceil'], Ceiling['shape']> = { tile: 'grid', plain: 'flat', open: 'open', beam: 'beams', coffer: 'coffers', sky: 'flat', dome: 'flat' };
const shapeOf = (mat: string | undefined): Ceiling['shape'] | undefined => (!mat ? undefined : /exposed/.test(mat) ? 'open' : /tile|acoustic/.test(mat) ? 'grid' : 'flat');
const overhead = (shape: Ceiling['shape']): Worn => (shape === 'grid' ? { mat: 'acoustic_tile', colour: 0xe2ded6 } : shape === 'open' ? { mat: 'exposed_structure' } : { mat: 'painted_plaster', colour: 0xe8e3d8 });

export function redress(set: FinishSet, d: Dress): FinishSet {
  const out: FinishSet = { ...set, id: `${set.id}+fill`, keeps: d.wall ? false : set.keeps, baseboard: { ...set.baseboard }, trim: { ...set.trim }, palette: { ...set.palette } };
  if (d.floor) { out.floor = worn(d.floor, set.floor); out.inlay = undefined; }
  if (d.wall) {
    out.walls = worn(d.wall, set.walls);
    if (d.wall.colour !== undefined) out.palette.wall = d.wall.colour;
    if (d.accent === undefined) out.accent = undefined;
    if (d.wainscot === undefined) out.wainscot = undefined;
  }
  if (d.ceiling) {
    const c = d.ceiling, shape = c.shape ?? shapeOf(c.mat) ?? set.ceiling.shape;
    const was = shape === set.ceiling.shape && shapeOf(set.ceiling.mat) === shapeOf(overhead(shape).mat) ? set.ceiling : overhead(shape);
    out.ceiling = { ...worn(c, was), shape, lamp: set.ceiling.lamp };
  }
  if (d.accent !== undefined) out.accent = d.accent ? worn(d.accent, { mat: 'painted_drywall' }) : undefined;
  if (d.wainscot !== undefined) {
    const w = d.wainscot;
    if (!w) out.wainscot = undefined;
    else if (w.mat === 'rail') out.wainscot = { kind: 'rail', mat: 'painted_drywall', colour: w.colour, height: w.height ?? 0.95, cap: w.cap ?? w.colour ?? set.trim.colour };
    else {
      const s = worn(w, { mat: 'wainscot' });
      out.wainscot = { ...s, kind: 'band', height: w.height ?? 1, cap: w.cap ?? w.colour ?? 0x6a4a32 } as Wainscot;
    }
  }
  if (d.trim !== undefined) out.baseboard.colour = d.trim;
  if (d.frame !== undefined) out.trim.colour = d.frame;
  if (d.frieze !== undefined) out.trim.frieze = d.frieze ?? undefined;
  return out;
}

export { fillFrame, fillRoofed, fillWalled };

function unrecorded(r: PRoom, finishFor: Stage['finishFor']): Stage['finishFor'] {
  const bare = { ...r, src: { ...r.src, floorMaterial: undefined, wallMaterial: undefined, wallColor: undefined, ceilingMaterial: undefined, finish: undefined } } as PRoom;
  return (_r, look) => finishFor(bare, look);
}

export function fillDrawing(f: Floor, st: Stage): (() => void) | undefined {
  if (!floors.has(f.plan.floor) || !st.M?.bufs) return undefined;
  const mark = markMesh(st.M);
  return () => {
    try {
      stripCoats(st.M, f.plan, mark, fillWalled, (r) => GROUPS.halls.includes(r.kind) && /carpet/.test(known.get(r)?.floor?.mat ?? ''));
      for (const r of f.plan.rooms) { const c = known.get(r)?.frieze; if (typeof c === 'number' && r.h <= 2.9 && r.h > 2) drawFrieze(st.M, r, c); }
    } catch (err) { console.warn('[interiors] fill walls', err); }
  };
}

const tinted = (m: Mat) => m.endsWith(':tint') || !(m.startsWith('lib:') || m.startsWith('weave:'));

export function fillFinish(f: Floor | undefined, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish {
  const d = f && dressOf(f, r);
  if (!f || !d || typeof fin?.floor !== 'string') return fin;
  const fill = floors.get(f.plan.floor)!;
  fillLight(f, r);
  if (!fill.style && !Object.keys(d).some((k) => k !== 'light')) return fin;
  try {
    const had = wornFinishSet(r), type = had?.type ?? roomTypeOf(kindOf(r));
    settle(r, d);
    if (d.wall || d.accent !== undefined || d.wainscot !== undefined) walled.add(r);
    finishFor = unrecorded(r, finishFor);
    if (!type) return plain(r, d, fin, finishFor);
    const fresh = !!fill.style && (!had || had.style !== fill.style || !!had.theme);
    let from = fresh || !had ? finishSet(type, fill.style ?? styleOf(f), f.b.id) : had;
    if (!fresh && !had) from = { ...from, accent: undefined, wainscot: undefined, inlay: undefined, ceiling: { ...overhead(SHAPE[fin.ceil]), shape: SHAPE[fin.ceil] }, trim: { ...from.trim, picture: undefined } };
    const set = redress(from, d);
    if (d.ceiling && (set.ceiling.shape === 'flat' || set.ceiling.shape === 'grid')) roofed.add(r);
    const out = applyFinishSet(r, set, fin, finishFor, { accent: set.accent ? undefined : null, lamp: fin.lamp });
    if (!fresh) {
      if (!d.floor) Object.assign(out, { floor: fin.floor, fc: fin.fc, turned: fin.turned });
      if (!d.wall) Object.assign(out, { wall: fin.wall, wc: fin.wc, wainscot: d.wainscot === undefined ? fin.wainscot : out.wainscot });
      if (!d.ceiling) Object.assign(out, { roof: fin.roof, rc: fin.rc, ceil: fin.ceil, deep: fin.deep });
      if (d.trim === undefined) out.trim = fin.trim;
      const look: Look = { ...fin.look };
      if (d.trim !== undefined) look.trim = d.trim;
      if (d.frame !== undefined) look.frame = d.frame;
      if (d.frieze !== undefined) { if (d.frieze === null) delete look.accent; else look.accent = d.frieze; }
      if (d.wainscot !== undefined || d.wall) { delete look.wainscot; delete look.rail; }
      if (d.wall && d.frieze === undefined) { delete look.accent; delete look.banner; }
      out.look = look;
    } else if (fin.look?.drape !== undefined) out.look.drape = fin.look.drape;
    return out;
  } catch (err) { console.warn('[interiors] fill look', err); return fin; }
}

function plain(r: PRoom, d: Dress, fin: Finish, finishFor: Stage['finishFor']): Finish {
  const out = { ...fin, look: { ...fin.look } };
  const get = (role: 'floor' | 'wall' | 'ceiling', s: Skin, m: Mat) => (!s.mat && tinted(m) ? { mat: m, c: s.colour! } : resolve(role, worn(s, { mat: role === 'floor' ? 'floor_carpet' : 'painted_drywall' }), r, finishFor));
  if (d.floor) { const g = get('floor', d.floor, fin.floor); out.floor = g.mat; out.fc = g.c; out.turned = false; }
  if (d.wall) { const g = get('wall', d.wall, fin.wall); out.wall = g.mat; out.wc = g.c; out.wainscot = undefined; delete out.look.wainscot; delete out.look.rail; delete out.look.accent; }
  if (typeof d.frieze === 'number') out.look.accent = d.frieze;
  if (d.ceiling && fin.ceil !== 'sky' && fin.ceil !== 'dome') {
    const c = d.ceiling, shape = c.shape ?? shapeOf(c.mat), grid = shape === 'grid';
    if (shape && (grid || shape === 'flat')) { out.ceil = grid ? 'tile' : 'plain'; out.deep = false; out.roof = grid ? 'ceiling_tile' : 'wall_paint'; out.rc = c.colour ?? 0xe8e3d8; }
    if (c.mat || (!shape && c.colour !== undefined)) { const g = get('ceiling', c, fin.roof ?? 'wall_paint'); out.roof = g.mat; out.rc = g.c; }
  }
  if (d.trim !== undefined) out.trim = out.look.trim = d.trim;
  if (d.frame !== undefined) out.look.frame = d.frame;
  return out;
}

export function fillLight(f: Floor | undefined, r: PRoom) {
  if (!f || !floors.has(f.plan.floor) || lit.has(r)) return;
  lit.add(r);
  const l = dressOf(f, r)?.light;
  if (!l) return;
  const had = chosenLight(r), p = l.preset ? LIGHT_PRESETS[l.preset] : had?.preset ?? presetFor(kindOf(r));
  useLight(r, p, { kelvin: l.kelvin ?? p.kelvin, level: p.level * (l.level ?? 1), daylight: p.daylight * (l.daylight ?? 1), accents: had?.accents ?? [] });
}
const lit = new WeakSet<PRoom>();

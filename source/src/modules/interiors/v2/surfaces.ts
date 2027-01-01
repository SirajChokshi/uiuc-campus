import type { Look } from '../character.ts';
import { seenIn } from '../gen/barkit-seen.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Mat } from '../mesher.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { accentWall } from '../trim-rules.ts';
import { ownerOf, styledBy } from './claimed.ts';
import { pass as lights } from './fixtures.ts';
import { authorship } from './fixtures-place.ts';
import type { Floor, Pass } from './pass.ts';
import { purposeOf, type RoomPurpose } from './sense-purpose.ts';
import { typeOf } from './sense-type.ts';
import { addByDefault, drawAdditions, drawFinishSets, finishSetFor, resolve, wearByDefault, wornFinishSet, type Ask, type FinishSet, type RoomType, type Skin, type Wainscot } from './surfaces-sets.ts';
import { blend, chroma, hash, luma, mute } from './surfaces-tone.ts';

const TONES: Record<string, number[]> = {
  classic: [0xcbb592, 0xc0ae92, 0xb8b09a, 0xc6ac94, 0xb4aa9a],
  warm: [0xccb69a, 0xbab29c, 0xc8ae9a, 0xb4b0a6, 0xc2b4a2],
  modern: [0xc2baae, 0xb2b2aa, 0xc4b6a2, 0xacb0b2, 0xbab4a6],
  institutional: [0xc6baa2, 0xb2b4a6, 0xc2b29c, 0xaab0b6, 0xbeb6a6],
};

const HOME = new Set<RoomType>(['living', 'bedroom', 'hotel_room', 'lounge']);
const SOFT = new Set<RoomType>([...HOME, 'office', 'meeting', 'waiting', 'library', 'event_hall', 'dining']);
const WORKS = new Set<RoomType>(['storage', 'workshop', 'commercial_kitchen', 'studio', 'fitness']);
const WET = new Set<RoomType>(['restroom', 'bathroom', 'kitchen', 'laundry', 'break_room']);
const LEAVE = new Set<RoomType>(['gallery', 'theater', 'worship', 'lecture']);

const painted = (m: Mat) => m === 'wall_paint' || /painted_block:tint$|ribbed_block:tint$/.test(m);
const pale = (c: number) => luma(c) > 0.8 && chroma(c) < 0.16;
export const harsh = (c: number) => chroma(c) > 0.36;
const tinted = (m: Mat) => painted(m) || /wallpaper:tint$|glazed_block:tint$/.test(m);
const plainFloor = (m: Mat, c: number) => /vinyl_tile|vct_soft/.test(m) || (m === 'floor_tile' && luma(c) > 0.72) || (/concrete/.test(m) && (c === 0xffffff || luma(c) > 0.6));
const rich = (m: Mat) => m === 'brick' || m === 'stone' || m === 'wood' || /^lib:(own:|.*(brick|stone|wood|plank|slat|wainscot|acoustic|padded|marble))/.test(m);

function tone(c: number, set: FinishSet, seed: number, k = 1) {
  const list = TONES[set.style], t = list[(seed >>> 3) % list.length];
  const base = chroma(c) > 0.05 ? blend(t, c, 0.2) : t;
  return blend(c, base, k);
}


const same = (a: Finish, b: Finish) => a.floor === b.floor && a.fc === b.fc && a.wall === b.wall && a.wc === b.wc && a.ceil === b.ceil && a.wainscot === b.wainscot && a.lamp === b.lamp;

function open(f: Floor, r: PRoom, fin: Finish) {
  const s = r.src, L = fin.look ?? {};
  if (!r.reached || s.home || r.faces || r.h < 2.2 || fin.ceil === 'sky' || fin.ceil === 'dome') return false;
  if (r.look && !s.space && !ownerOf(f.plan, r.i) && authorship(f, r) === 'kept') return false;
  if (branded(r) || curated(f.plan, r) || seenIn(f.plan, r) || L.set || r.look?.set || L.bays || L.stained || L.banner) return false;
  if (/^sense_(bare|cages|patio)$/.test(s.furnishingSet ?? '') || sportOf(s, r.kind)) return false;
  if (fin.floor.startsWith('lib:own:') || fin.wall.startsWith('lib:own:')) return false;
  return true;
}

function bandFor(set: FinishSet, wall: number, mat: string, trim: number): Wainscot | undefined {
  const t = set.type, { accent, wood } = set.palette;
  if (WET.has(t) || LEAVE.has(t) || t === 'studio' || t === 'fitness' || t === 'commercial_kitchen') return undefined;
  const cap = trim || wood;
  if (/block/.test(mat)) return { kind: 'band', mat: 'painted_block', colour: blend(wall, accent, 0.45), height: WORKS.has(t) ? 1.2 : 1.0, cap: blend(accent, 0x2a2420, 0.3) };
  if (WORKS.has(t)) return { kind: 'band', mat: 'painted_drywall', colour: blend(wall, 0x6a6e70, 0.5), height: 1.2, cap: 0x5a5a58 };
  if (set.style === 'classic' && t !== 'lab' && t !== 'clinic') return { kind: 'band', mat: 'wainscot', colour: wood, height: 1.05, cap: wood };
  if (HOME.has(t)) return set.style === 'modern' || set.style === 'institutional' ? undefined : { kind: 'band', mat: 'wainscot', colour: luma(cap) > 0.7 ? 0xe6e2d8 : blend(wall, accent, 0.5), height: 1.0, cap };
  if (t === 'lab' || t === 'clinic' || t === 'shop') return { kind: 'band', mat: 'painted_drywall', colour: blend(wall, accent, 0.35), height: 0.95, cap: luma(cap) > 0.7 ? cap : blend(accent, 0x2a2420, 0.25) };
  if (t === 'corridor' || t === 'classroom' || t === 'waiting') return { kind: 'band', mat: 'wainscot', colour: set.style === 'institutional' ? wood : blend(wall, accent, 0.4), height: 1.05, cap: set.style === 'institutional' ? wood : cap };
  return { kind: 'band', mat: 'wainscot', colour: blend(wall, accent, 0.4), height: 1.0, cap: luma(cap) > 0.7 ? cap : wood };
}

function railed(s: FinishSet, r: PRoom): FinishSet {
  if (r.h < 3 || r.h > 5 || (s.style !== 'classic' && s.style !== 'warm') || !(SOFT.has(s.type) || s.type === 'classroom' || s.type === 'corridor')) return s;
  return { ...s, trim: { ...s.trim, picture: Math.max(2.35, r.h - 0.55) } };
}

function tamed(s: FinishSet, c: number): FinishSet {
  const wall = blend(0xc8bcaa, mute(c, 0.12, 0.74), 0.4), accent = mute(c, 0.22, Math.min(0.46, Math.max(0.34, luma(c))));
  const ws = s.wainscot?.kind === 'band' && s.wainscot.colour !== undefined && /drywall|block/.test(s.wainscot.mat) ? { ...s.wainscot, colour: blend(wall, accent, 0.4) } : s.wainscot;
  return { ...s, walls: { mat: 'painted_drywall', colour: wall }, accent: { mat: 'painted_drywall', colour: accent }, wainscot: ws, palette: { ...s.palette, wall, accent } };
}

function dress(r: PRoom, set: FinishSet, fin: Finish, finishFor: Stage['finishFor'], seed: number): Finish {
  let keep = false;
  let s: FinishSet = { ...set, keeps: set.keeps ?? !WET.has(set.type) };
  if (!s.theme) {
    if (s.walls.colour !== undefined && pale(s.walls.colour) && !LEAVE.has(s.type)) {
      const c = tone(s.walls.colour, s, seed, WORKS.has(s.type) || WET.has(s.type) || s.type === 'lab' ? 0.65 : 0.9);
      s = { ...s, walls: { ...s.walls, colour: c }, palette: { ...s.palette, wall: c } };
      if (s.accent?.colour !== undefined && s.accent.mat === s.walls.mat) s.accent = { ...s.accent, colour: blend(s.palette.accent, c, 0.15) };
    }
    const flat = HOME.has(s.type) && s.type !== 'lounge' && (!!r.src.unit || r.kind === 'apartment');
    if (!s.wainscot || s.wainscot.kind === 'rail') s.wainscot = (flat ? undefined : bandFor(s, s.palette.wall, s.walls.mat, s.baseboard.colour)) ?? s.wainscot;
    else if (s.wainscot.kind === 'band' && s.wainscot.colour !== undefined && /drywall/.test(s.wainscot.mat) && !WET.has(s.type)) s.wainscot = bandFor(s, s.palette.wall, 'wall_paint', s.baseboard.colour) ?? s.wainscot;
    else if (s.wainscot.kind === 'band' && s.wainscot.colour !== undefined && /drywall|block/.test(s.wainscot.mat)) s.wainscot = { ...s.wainscot, colour: blend(s.palette.wall, s.palette.accent, 0.5) };
    s = railed(s, r);
    if (s.floor.mat === 'floor_carpet' && s.floor.colour !== undefined) s.floor = { mat: 'carpet', colour: s.floor.colour, variant: 'carpet_plank_striped' };
    if (HOME.has(s.type) && s.accent?.mat === 'painted_drywall' && s.style !== 'institutional' && (seed >>> 11) % 2) s.accent = { ...s.accent, mat: 'wallpaper' };
  }
  const loud = tinted(fin.wall) && harsh(fin.wc);
  if (loud) {
    s = tamed(s, fin.wc);
    if (fin.wainscot) s.wainscot = { kind: 'kit', mat: 'wainscot', colour: fin.wainscot, height: 1.05, cap: fin.wainscot };
    if (fin.ceil === 'plain' && s.ceiling.shape === 'open') s.ceiling = { shape: 'flat', mat: 'painted_plaster', colour: 0xe8e3d8 };
  }
  if (loud && /wood|plank|parquet|marble|terrazzo/.test(fin.floor)) keep = true;
  if (!s.theme && !plainFloor(fin.floor, fin.fc) && /var:(herringbone|vinyl_plank_walnut|terrazzo_grey|octagon)|lib:(wood_plank|marble|quarry)/.test(fin.floor) && !WORKS.has(s.type) && !WET.has(s.type)) keep = true;
  if (fin.ceil === 'open' && r.h > 4.5 && (WORKS.has(s.type) || s.type === 'shop') && !s.theme) s.ceiling = { shape: 'open', mat: 'exposed_structure', lamp: fin.lamp };
  const out = wearByDefault(r, s, fin, finishFor);
  if (keep) Object.assign(out, { floor: fin.floor, fc: fin.fc, turned: fin.turned });
  if (fin.ceil === 'coffer' || (fin.ceil === 'beam' && out.ceil !== 'beam')) Object.assign(out, { ceil: fin.ceil, roof: fin.roof, rc: fin.rc, deep: fin.deep, lamp: fin.lamp ?? out.lamp, look: { ...out.look, trim: fin.look?.trim ?? out.look.trim } });
  if (!s.theme && fin.wall === 'wall_paint' && !pale(fin.wc) && luma(fin.wc) > 0.45 && luma(fin.wc) < 0.78 && r.src.wallColor) out.wc = fin.wc;
  return out;
}

function enrich(r: PRoom, set: FinishSet, fin: Finish, finishFor: Stage['finishFor'], seed: number, walls = true, only = false): Finish | undefined {
  const t = set.type, L: Look = fin.look ?? {}, out: Finish = { ...fin };
  if (L.classic || (LEAVE.has(t) && !(tinted(fin.wall) && harsh(fin.wc)))) return undefined;
  let changed = false;
  const bare = painted(fin.wall);
  const loud = tinted(fin.wall) && harsh(fin.wc);
  if (loud) { set = tamed(set, fin.wc); out.wc = set.palette.wall; changed = true; }
  else if (bare && pale(fin.wc)) {
    out.wc = tone(fin.wc, set, seed, WORKS.has(t) || WET.has(t) || t === 'lab' ? 0.65 : 0.85);
    if (HOME.has(t) && fin.wall === 'wall_paint' && (seed >>> 13) % 3 === 0) {
      const g = resolve('wall', { mat: 'wallpaper', colour: out.wc }, r, finishFor);
      out.wall = g.mat; out.wc = g.c;
    }
    changed = true;
  }
  if (only) {   }
  else if (plainFloor(fin.floor, fin.fc) && !WORKS.has(t) && t !== 'lab' && !WET.has(t)) {
    const want: Skin = /vinyl|concrete/.test(set.floor.mat) ? { mat: 'luxury_vinyl_plank' } : set.floor.mat === 'floor_carpet' ? { mat: 'carpet', colour: set.floor.colour, variant: 'carpet_plank_striped' } : set.floor;
    const g = resolve('floor', want, r, finishFor);
    if (g.mat !== fin.floor || g.c !== fin.fc) { out.floor = g.mat; out.fc = g.c; out.turned = false; changed = true; }
  } else if ((fin.floor === 'floor_tile' || fin.floor === 'floor_terrazzo') && luma(fin.fc) > 0.76) { out.fc = blend(fin.fc, 0x8a8074, 0.35); changed = true; }
  if (!only && fin.ceil === 'plain' && (!fin.roof || fin.roof === 'wall_paint') && r.h >= 3.2 && r.area >= 30 && (t === 'lounge' || t === 'library' || t === 'dining') && set.style !== 'institutional' && set.style !== 'modern') {
    Object.assign(out, { ceil: 'beam', look: { ...L, trim: set.palette.wood } });
    changed = true;
  }
  if (loud && walls && (fin.wainscot || L.rail !== undefined || !bare)) addByDefault(r, { ...set, wainscot: undefined }, out, finishFor, accentWall(r)?.w ?? null);
  else if (walls && bare && !fin.wainscot && L.rail === undefined && r.h >= 2.4) {
    const band = bandFor(set, out.wc, fin.wall, fin.trim);
    const accent = SOFT.has(t) || t === 'open_office' || t === 'clinic' || t === 'dorm' || t === 'classroom' ? accentWall(r)?.w ?? null : null;
    if (band || accent || !only) {
      const skin: Skin = /block/.test(fin.wall) ? { mat: 'painted_block', colour: blend(out.wc, set.palette.accent, 0.7) } : { mat: HOME.has(t) ? 'wallpaper' : 'painted_drywall', colour: blend(set.palette.accent, out.wc, 0.2) };
      addByDefault(r, { ...railed(set, r), wainscot: band, accent: loud ? set.accent : skin, baseboard: { ...set.baseboard, height: 0.1 } }, out, finishFor, accent);
      if (band || accent) changed = true;
    }
  }
  return changed ? out : undefined;
}

function deepen(r: PRoom, set: FinishSet, fin: Finish, finishFor: Stage['finishFor'], seed: number): Finish | undefined {
  if (tinted(fin.wall) && harsh(fin.wc)) return { ...fin, wc: mute(fin.wc, 0.14, Math.max(0.6, luma(fin.wc))) };
  if (set.theme || LEAVE.has(set.type) || !painted(fin.wall) || !pale(fin.wc)) return undefined;
  const wc = tone(fin.wc, set, seed, WORKS.has(set.type) || WET.has(set.type) ? 0.6 : 0.85);
  if (HOME.has(set.type) && fin.wall === 'wall_paint' && (seed >>> 13) % 2 === 0) { const g = resolve('wall', { mat: 'wallpaper', colour: wc }, r, finishFor); return { ...fin, wall: g.mat, wc: g.c }; }
  return { ...fin, wc };
}

const laid = new WeakMap<Plan, Map<number, Finish>>();
const WAYS = /^(lobby|corridor|hall|lounge|dining|restaurant|cafe|shop|living|apartment|dining_room|open_office|library|meeting)$/;

function finish(f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  if (typeof fin?.floor !== 'string') return undefined;
  let done = laid.get(f.plan);
  if (!done || r.i === 0 || done.has(r.i)) laid.set(f.plan, (done = new Map()));
  const got = choose(f, r, fin, finishFor);
  if (got && WAYS.test(r.kind) && (got.floor !== fin.floor || got.fc !== fin.fc) && !got.floor.startsWith('weave')) {
    for (const d of r.doors) {
      if (d.kind !== 'open' || d.w < 1.8) continue;
      const o = f.plan.rooms[d.a === r.i ? d.b : d.a], was = o && done.get(o.i);
      if (!was || !WAYS.test(o.kind) || was.floor.startsWith('weave') || (o.src.tenant ?? '') !== (r.src.tenant ?? '')) continue;
      got.floor = was.floor; got.fc = was.fc; got.turned = was.turned;
      break;
    }
  }
  if (got && !styledBy(f.plan, r.i) && (got.ceil !== fin.ceil || got.lamp !== fin.lamp)) {
    got.lamp = got.ceil === fin.ceil || fin.lamp === r.look?.lamp ? fin.lamp : undefined;
    lights.finish?.(f, r, got, finishFor);
  }
  done.set(r.i, got ?? fin);
  return got;
}

const BY_LAYOUT: Record<string, Ask> = {
  sense_preschool: { theme: 'kids', type: 'classroom' }, sense_nursery: { theme: 'kids', type: 'lounge' }, sense_talk: { theme: 'therapy', type: 'lounge' },
  sense_imaging: { type: 'clinic' }, sense_donors: { type: 'clinic' }, sense_exams: { type: 'clinic' }, sense_sorting: { type: 'workshop' }, sense_production: { type: 'workshop' },
  sense_craft: { type: 'studio' }, sense_screening: { type: 'theater' }, sense_briefing: { type: 'meeting' },
};
const RAW = new Set(['drill', 'barn', 'greenhouse']);

function askFor(f: Floor, r: PRoom): Ask | null {
  let place = '';
  try { place = typeOf(f); } catch {   }
  if (RAW.has(place)) return null;
  const said = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
  if (/\bpool\b|natatorium|sauna|\bstage\b|observatory|holding cell|walk-in (cooler|freezer)|cold storage|\bstables?\b/.test(said)) return null;
  const known = BY_LAYOUT[r.src.furnishingSet ?? ''];
  if (known) return known;
  if ((place === 'dining_hall') && r.kind === 'dining') return { theme: 'canteen' };
  if ((place === 'clinic' || place === 'hospital' || place === 'veterinary') && r.kind === 'lobby' && r.area < 120) return { type: 'waiting' };
  return {};
}

function choose(f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  if (typeof fin?.floor !== 'string' || typeof fin.wall !== 'string' || typeof fin.wc !== 'number' || !open(f, r, fin)) return undefined;
  const asked = wornFinishSet(r);
  if (asked) return deepen(r, asked, fin, finishFor, hash(r.src.unit ?? r.src.tenant ?? f.b.id));
  const ask = askFor(f, r);
  let purpose: RoomPurpose | undefined;
  try { purpose = purposeOf(f, r); } catch { purpose = undefined; }
  let set = ask && finishSetFor(f, r, { purpose, ...ask });
  if (!set) return undefined;
  if (set.type === 'corridor' && (r.kind === 'hall' || r.src.unit || f.use === 'house' || /house|residential/.test(String(f.L?.kind ?? '')))) set = { ...set, floor: { mat: set.style === 'classic' ? 'wood_plank' : 'luxury_vinyl_plank' } };
  const seed = hash(r.src.unit ?? r.src.tenant ?? f.b.id), sp = r.src.space;
  const described = !!sp && !sp.derived && !r.src.spaceOf && !!(sp.surfaces || sp.accents || sp.ceilingShape || sp.look?.floor || sp.look?.wall || sp.look?.wc !== undefined);
  if (described) {
    if (sp!.accents || sp!.features?.length || !sp!.kinds?.length || !painted(fin.wall) || !(pale(fin.wc) || harsh(fin.wc))) return undefined;
    return enrich(r, set, fin, finishFor, seed, set.type === 'dorm' || HOME.has(set.type), true);
  }
  const owner = ownerOf(f.plan, r.i) as Pass | undefined;
  if (owner && ((owner.finish && !same(fin, finishFor(r, r.look ?? {}))) || (r.look && (r.look.floor || r.look.wc !== undefined)))) return enrich(r, set, fin, finishFor, seed);
  if (fin.look?.classic) return undefined;
  if (rich(fin.wall) && WET.has(set.type)) return undefined;
  const usual = r.src.space ? fin : finishFor(r, r.look ?? {});
  const out = dress(r, set, fin, finishFor, seed);
  if (fin.floor !== usual.floor || fin.fc !== usual.fc) Object.assign(out, { floor: fin.floor, fc: fin.fc, turned: fin.turned });
  return out;
}

export const pass: Pass = {
  everywhere: true,
  finish,
  draw: (_f, st) => { drawFinishSets(st); drawAdditions(st); },
};

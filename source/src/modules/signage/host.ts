import type { Building, Entrance, Facade, Polygon } from '../../core/data.ts';
import { boundsOf, inPolygon, ringArea, yawForward } from '../../core/geo.ts';
import { makeRng } from '../../core/load.ts';
import { clamp } from './util.ts';



type DoorKind = 'store' | 'flush' | 'canopy' | 'surround' | 'arch' | 'portico' | 'porch' | 'garage' | 'stoop' | 'awning' | 'vestibule' | 'recess';
const FLOOR = { georgian: 4.2, classical: 4.4, gothic: 4.3, modern: 4.3, midcentury: 3.9, brutalist: 4, dorm: 3.1, apartment: 3, tower: 3.2, storefront: 3.7, strip: 4.5, house: 3, parking: 3.2, utility: 4.5, shed: 3, arena: 6, greenhouse: 4, canopy: 4 };
type Arch = keyof typeof FLOOR;
const DOOR: Record<Arch, DoorKind> = { georgian: 'surround', classical: 'portico', gothic: 'arch', modern: 'canopy', midcentury: 'canopy', brutalist: 'canopy', dorm: 'canopy', apartment: 'canopy', tower: 'canopy', storefront: 'store', strip: 'store', house: 'stoop', parking: 'garage', utility: 'flush', shed: 'garage', arena: 'canopy', greenhouse: 'flush', canopy: 'flush' };
const GREEK = '(alpha|beta|gamma|delta|epsilon|zeta|theta|iota|kappa|lambda|sigma|phi|chi|psi|omega|tau|pi|xi|upsilon)';
const GREEK_RE = new RegExp(`fraternity|sorority|^${GREEK} ${GREEK}\\b`);

type Mass = { polygon: Polygon; top: number; ground?: number; facade?: Partial<Facade> };

export interface Host {
  arch: Arch;
  ground: number;
  shops: boolean;
  door: DoorKind;
  colonnade: boolean;
  signed: boolean;
  hosted: boolean;
  area: number;
  masses: Mass[];
  raised: { polygon: Polygon; from: number }[];
  sideGround: (m: Mass, nx: number, nz: number) => number;
  overhung: boolean;
}

export interface Gate { keep: number; kind: DoorKind; at: number }

const heightOf = (b: Building) => (b.height > 0.5 ? b.height : Math.max(1, b.levels || 1) * 3.5);
const isGeneric = (b: Building) => !b.facade?.windowStyle && !b.facade?.windowWidth && b.facade?.glazing === undefined;
const isTrad = (a: Arch) => a === 'georgian' || a === 'classical' || a === 'gothic';

function roofShape(s: string | undefined) {
  const k = (s ?? 'flat').toLowerCase();
  if (/^(flat|gabled|hipped|pyramidal|dome|mansard|skillion|round|other)$/.test(k)) return k;
  if (/mansard|gambrel/.test(k)) return 'mansard';
  return k === 'mixed' || /hip/.test(k) ? 'hipped' : /gabl|saltbox/.test(k) ? 'gabled' : /pyramid|cone|spire|dome|onion|shed|skill|lean|round|barrel|vault|arch/.test(k) ? 'other' : 'flat';
}

function onShell(b: Building, parts: NonNullable<Building['parts']>) {
  const bb = boundsOf(b.polygon[0]);
  let tot = 0, cov = 0;
  for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) {
    const x = bb.minX + ((i + 0.5) / 14) * (bb.maxX - bb.minX), z = bb.minZ + ((j + 0.5) / 14) * (bb.maxZ - bb.minZ);
    if (!inPolygon(b.polygon, x, z)) continue;
    tot++; if (parts.some((p) => inPolygon(p.polygon, x, z))) cov++;
  }
  return cov / (tot || 1) < 0.5;
}
const kindOf = (p: { kind?: string }) => (typeof p.kind === 'string' ? p.kind.toLowerCase() : '');

export function shellTop(b: Building, parts: NonNullable<Building['parts']>): number | undefined {
  if (!parts.every((p) => kindOf(p) === 'porch') && !onShell(b, parts)) return;
  return Math.min(heightOf(b), ...parts.filter((p) => (p.minHeight || 0) >= 0.5 && !/chimney|cupola|spire|steeple|turret|tower|penthouse/.test(kindOf(p))).map((p) => p.minHeight));
}

function masses(b: Building, H: number): Host['masses'] {
  const shell = { polygon: b.polygon, top: H };
  const parts = (b.parts ?? []).filter((p) => p?.polygon?.[0]?.length >= 3 && p.height > Math.max(0, p.minHeight || 0) + 0.3);
  if (!parts.length) return [shell];
  const out: Host['masses'] = parts.filter((p) => (p.minHeight || 0) < 0.5 && p.height > 2).map((p) => ({ polygon: p.polygon, top: p.height, facade: p.facade && typeof p.facade === 'object' ? p.facade : undefined }));
  if (onShell(b, parts)) out.unshift({ polygon: b.polygon, top: Math.min(H, ...parts.filter((p) => (p.minHeight || 0) >= 0.5).map((p) => p.minHeight)) });
  return out.length ? out : [shell];
}

function archetype(b: Building, f: Partial<Facade>, area: number, height: number): Arch {
  const k = (b.kind ?? '').toLowerCase(), st = (b.style ?? '').toLowerCase(), y = b.yearBuilt ?? 0;
  const mat = (f.material ?? '').toLowerCase(), ws = (f.windowStyle ?? '').toLowerCase(), name = (b.name ?? '').toLowerCase();
  const glassy = /glass|curtain/.test(mat) || /curtain/.test(ws);
  const roof = roofShape(b.roof?.shape), pitched = roof === 'hipped' || roof === 'gabled';
  if (/greenhouse/.test(k) || (/greenhouse/.test(name) && !/lab/.test(name) && height < 8 && (!mat || glassy)) || (/glass/.test(b.roof?.material ?? '') && glassy && height < 10)) return 'greenhouse';
  if (/canopy|^roof$|carport|shelter|gazebo/.test(k)) return 'canopy';
  if (/parking|car_?park/.test(k)) return 'parking';
  const trad = /georgian|colonial|federal|jeffersonian/.test(st), classic = /classic|beaux|renaissance|palladian|greek.?revival/.test(st), goth = /gothic|romanesque|tudor|richardsonian|jacob|english/.test(st);
  if (/shed|garage|barn|outbuilding/.test(k) && area < 600) return 'shed';
  if (/stadium|arena|athletic|sport|gym/.test(k) && !(y && y < 1946)) return area < 600 && height < 7 ? 'utility' : 'arena';
  const survey = !!ws && ws !== 'storefront';
  if (/utility|industrial|warehouse|agricultur|service|garage|barn/.test(k) || /utilitarian|industrial|agricultural/.test(st)) return area < 110 && !b.name ? 'shed' : 'utility';
  if (k === 'academic' && /\bbarn\b|waste|storage/.test(name)) return 'utility';
  if (k === 'academic' && !b.name && area < 500 && !pitched && height < 8) return area < 60 ? 'shed' : 'utility';
  const greek = /resid|house|dorm/.test(k) && GREEK_RE.test(name) && area > 250 && height > 6.5;
  if (greek && !st && !glassy && y < 1960) return 'georgian';
  if ((/house|detached|townhouse|bungalow/.test(k) && !/greek|frat/.test(k)) || /four.?square|bungalow|ranch|craftsman|arts.and.crafts|queen.?anne|cape.?cod|residential.?vernacular/.test(st)) return area > 700 ? (goth ? 'gothic' : trad ? 'georgian' : 'apartment') : 'house';
  const res = /resid|apart|condo/.test(k) && !/residence_hall/.test(k);
  if ((res || k === 'academic') && area < (res ? 280 : 450) && height <= 10 && (res ? roof !== 'flat' || /siding/.test(mat) : /siding/.test(mat))) return 'house';
  if (/relig|church|chapel/.test(k)) return goth ? 'gothic' : trad ? 'georgian' : classic ? 'classical' : /modern|contemp|brutal/.test(st) || y > 1950 ? 'midcentury' : 'gothic';
  if (goth) return 'gothic';
  if (trad) return 'georgian';
  if (classic) return 'classical';
  if (/brutal/.test(st)) return 'brutalist';
  if (k === 'academic' && area > 2000 && /recreation|indoor|tennis|basketball|fieldhouse|field house|natatorium/.test(name)) return 'arena';
  if (k === 'commercial' && /contemp/.test(st) && survey && height > 7 && !f.features?.includes('storefront')) return 'modern';
  if (/dorm|residence_hall|greek|frat|soror/.test(k)) {
    if (glassy || /contemp/.test(st) || y >= 1990) return 'tower';
    if (/modern|international/.test(st)) return 'dorm';
    if (pitched && /brick|^$/.test(mat)) return 'georgian';
    return y && y < 1946 ? 'georgian' : 'dorm';
  }
  if (res || /mixed/.test(k)) {
    if (height > 24 || /contemp|podium|postmodern/.test(st) || y >= 2000) return 'tower';
    return 'apartment';
  }
  if (/commerc|retail|shop|store|restaurant|^bar|hotel/.test(k) || /commercial|chain/.test(st)) {
    if (/strip|chain/.test(st) || (height < 7.5 && area > 1800 && !/vernacular/.test(st))) return 'strip';
    if (glassy) return 'modern';
    if (height > 17) return 'tower';
    return 'storefront';
  }
  if (glassy) return 'modern';
  if ((!st || st === 'other') && pitched && /brick|^$/.test(mat) && y >= 1905) return 'georgian';
  if (/contemp|international|postmodern/.test(st) || y >= 1990) return 'modern';
  if (/italianate|victorian|second.?empire/.test(st)) return 'georgian';
  if (/modern|deco/.test(st) || y >= 1946) return 'midcentury';
  if (y) return /limestone|stone/.test(mat) ? 'classical' : 'georgian';
  if ((k === 'other' || k === 'academic') && !b.name) return area < 60 ? 'shed' : area < 300 && roof !== 'flat' ? 'house' : 'midcentury';
  if (/concrete/.test(mat)) return 'brutalist';
  if (/metal|panel/.test(mat) || /ribbon/.test(ws)) return 'midcentury';
  if (/limestone/.test(mat)) return 'classical';
  if (/stucco/.test(mat)) return 'midcentury';
  if (isGeneric(b) || /other|dining/.test(k) || Array.isArray(b.provenance?.inferred)) return pitched ? 'georgian' : 'midcentury';
  if (/lab|research|science/.test(k + name) && roof === 'flat' && !/brick/.test(mat)) return 'modern';
  return 'georgian';
}

const floorCount = (f: Partial<Facade>, arch: Arch, H: number, levels: number) => {
  const floors = Math.round(levels) || 0, tall = (f.windowHeight ?? 0) + (f.sillHeight ?? 0.8) > 5;
  return !floors || H / floors < 2.5 || H / floors > (tall ? 14 : 7.5) || (!tall && H / floors > 6 && !/arena|utility|gothic/.test(arch)) ? Math.max(1, Math.round(H / FLOOR[arch])) : floors;
};

function storey(b: Building, arch: Arch, H: number, levels: number, f: Partial<Facade>, feats: string, shops: boolean): { h: number; shops: boolean } {
  const floors = floorCount(f, arch, H, levels), ws = (f.windowStyle ?? '').toLowerCase();
  const g = f.ground && typeof f.ground === 'object' ? f.ground : undefined;
  const retail = arch === 'storefront' || arch === 'strip';
  const store = (retail && (!ws || shops)) || /store|shop/.test(ws) || /store|shop/.test((g?.windowStyle ?? '').toLowerCase()) || /storefront|ground.?floor.?retail/.test(feats)
    || (shops && !g && (arch === 'tower' || arch === 'apartment')) || /mixed/.test(b.kind ?? '') || /podium/.test(b.style ?? '');
  if (store && H >= 2.8) { const h = H < 8 && (floors === 1 || H < 6.5) ? H : clamp((H / floors) * 1.2, 3.8, 5); return { h: H - h < 2.4 ? H : h, shops: true }; }
  if (g && floors >= 2) return { h: H / floors, shops: false };
  return { h: 0, shops: false };
}

const featsOf = (f: Partial<Facade>) => (Array.isArray(f.features) ? f.features.map((s) => String(s).toLowerCase().replace(/[\s-]+/g, '_')) : []).filter((s) => !/^no_/.test(s)).join(' ');
const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'], NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function overlay(base: Partial<Facade>, o: Partial<Facade>): Partial<Facade> {
  const f = { ...base };
  if (o.material && o.material !== base.material) delete f.ground;
  if (/glass/.test(o.material ?? '') && !o.windowStyle) delete f.windowStyle;
  return { ...f, ...o };
}
const docKey = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') : '');

export function straySigns(b: Building, h: Host, tenants: unknown[]): { yaw?: number; under: (ground: number, top: number) => number }[] {
  if (!Array.isArray(b.signs) || !h.hosted) return [];
  const keys = tenants.map(docKey).filter((k) => k.length >= 3);
  return b.signs.filter((g) => {
    const k = docKey(g?.text);
    if (g?.keep === true) return false;
    return k && !/mural|window|monument|campus_post|pole|roof|blade|banner/.test(g.style ?? '') && !/\blogo\b/i.test(g.text)
      && !keys.some((t) => k === t || (k.length > 3 && t.includes(k)) || (t.length > 3 && k.includes(t)))
      && !(/storefront|strip/.test(h.arch) && !/carv/.test(g.style ?? ''));
  }).map((g) => ({ yaw: Number.isFinite(g.yaw) ? g.yaw : undefined, under: (ground, top) => { const s = clamp(top / 14, 0.7, 1.6); return Math.min(top - s, Math.max(ground || 3.6, 3.4)) - s / 2; } }));
}

export function describeHost(b: Building, hosted = false): Host {
  const f: Partial<Facade> = b.facade ?? {};
  const list = Array.isArray(f.features) ? f.features.map((s) => String(s).toLowerCase().replace(/[\s-]+/g, '_')) : [];
  const feats = list.filter((s) => !/^no_/.test(s)).join(' ');
  const H = heightOf(b), area = Math.abs(ringArea(b.polygon[0])), arch = archetype(b, f, area, H);
  const ms = masses(b, H), per = H / Math.max(1, b.levels || Math.round(H / 3.6) || 1);
  let shops = false;
  const along = (m: Mass, o?: Partial<Facade>) => {
    const g = o ? overlay(f, o) : f, a = o && g.material !== f.material && /glass|curtain/.test(`${g.material} ${g.windowStyle}`) && !['greenhouse', 'tower', 'canopy', 'parking'].includes(arch) ? 'modern' : arch;
    return storey(b, a, m.top, ms.length === 1 || Math.abs(m.top - H) < 0.5 ? b.levels : Math.max(1, Math.round(m.top / per)), g, o ? featsOf(g) : feats, hosted);
  };
  ms.forEach((m, i) => { const s = along(m, m.facade); m.ground = s.h; if (!i) shops = s.shops; });
  const sides = f.sides && typeof f.sides === 'object' ? Object.entries(f.sides).flatMap(([k, s]) => {
    const c = k.trim().toLowerCase().replace(/[\s_-]/g, ''), i = Math.max(COMPASS.indexOf(c), NAMES.indexOf(c));
    return i < 0 || !s || typeof s !== 'object' ? [] : [{ d: yawForward((-i * Math.PI) / 4), s }];
  }) : [];
  const sideGround = (m: Mass, nx: number, nz: number) => {
    const own = m.facade?.material && m.facade.material !== f.material;
    const hit = own ? undefined : sides.map((q) => ({ q, k: q.d[0] * nx + q.d[1] * nz })).filter((q) => q.k > 0.85).sort((p, q) => q.k - p.k)[0];
    return hit ? along(m, { ...m.facade, ...hit.q.s }).h : m.ground ?? 0;
  };
  const raised = (b.parts ?? []).filter((p) => p?.polygon?.[0]?.length >= 3 && (p.minHeight || 0) >= 0.5 && p.minHeight < 8).map((p) => ({ polygon: p.polygon, from: p.minHeight }));
  const all = [feats, ...ms.map((m) => (m.facade ? featsOf(m.facade) : ''))].join(' ');
  const overhung = /balcon|fire.?escape/.test(all) || ((arch === 'tower' || arch === 'apartment') && isGeneric(b) && Math.floor(makeRng(7, b.id)() * 997) % 3 === 0);
  const colonnade = /columns|portico|temple.?front|colonnade/.test(feats), trad = isTrad(arch), homely = /house|apartment|shed/.test(arch), sty = (b.style ?? '').toLowerCase();
  const door: DoorKind = colonnade && !(trad || homely) ? 'canopy' : colonnade || /pediment/.test(feats) ? 'portico' : /porch/.test(feats) ? (trad ? 'portico' : 'porch')
    : /awning/.test(feats) && !shops ? 'awning' : list.some((s) => /^(entrance_)?canopy$/.test(s)) && arch !== 'storefront' ? 'canopy'
    : arch === 'georgian' && /greek|colonial/.test(sty + (b.kind ?? '')) ? 'portico'
    : arch === 'house' && /craft|bungalow|four.?square/.test(sty) && isGeneric(b) ? 'porch' : DOOR[arch];
  return { arch, ground: ms[0].ground ?? 0, shops, area, masses: ms, raised, sideGround, overhung, door, colonnade, hosted, signed: !!b.name && !list.some((s) => /no.?sign/.test(s)) };
}

export function describeGate(b: Building, h: Host, e: Entrance, main: boolean, len: number, at: number, clear: number, H: number): Gate {
  const tag = (e.kind ?? '').toLowerCase(), treat = (e.treatment ?? '').toLowerCase();
  const big = h.area > 1200, small = h.arch === 'house' || h.arch === 'shed' || h.arch === 'apartment', trad = isTrad(h.arch);
  let kind = h.door;
  if (!main && kind !== 'store') kind = h.arch === 'house' ? 'stoop' : 'flush';
  if (/garage|loading|vehicle|dock/.test(tag)) kind = 'garage';
  else if (/gate/.test(tag)) kind = h.arch === 'parking' || h.arch === 'arena' ? 'garage' : 'flush';
  else if (/portico/.test(tag)) kind = 'portico';
  else if (/service|emergency|exit/.test(tag)) kind = 'flush';
  else {
    if (kind === 'store' && !h.shops && !isGeneric(b)) kind = main ? 'canopy' : 'flush';
    if (/storefront/.test(tag) || (h.shops && (kind === 'canopy' || kind === 'awning') && h.arch !== 'tower')) kind = 'store';
    if (treat === 'portico' || treat === 'canopy' || treat === 'awning') kind = treat;
    else if (treat === 'porch') kind = trad ? 'portico' : 'porch';
    else if (/arch/.test(treat)) kind = 'arch';
    else if (/vestibule|revolving/.test(treat)) kind = clear < 3 ? 'recess' : 'vestibule';
    else if (treat === 'stoop') kind = small ? 'stoop' : trad ? 'surround' : 'flush';
    else if (treat === 'recessed' && kind !== 'store') kind = trad ? 'surround' : 'recess';
  }
  const given = Number(e.width) > 0.5;
  let w = given ? clamp(Number(e.width), 0.9, 12) : kind === 'garage' ? (h.arch === 'parking' ? 6.5 : 3.6) : small || !main ? (small || kind === 'flush' ? 1.1 : 1.9) : kind === 'store' ? 1.9 : big ? (kind === 'canopy' ? 3.8 : 2.6) : 2.1;
  if (kind === 'porch' || kind === 'portico' || kind === 'surround') w = Math.min(w, 4.4);
  w = Math.min(w, kind === 'vestibule' ? Math.min(len - 0.5, 6) : len - 0.5);
  const s = clamp(at, w / 2 + 0.25, len - w / 2 - 0.25);
  const head = H - (small ? 2.15 : 2.7);
  if ((kind === 'arch' && head < w / 2 + 0.6) || (kind === 'surround' && head < 1.6) || (kind === 'portico' && head < 1.5)) kind = head > 0.8 && kind === 'portico' ? 'canopy' : 'flush';
  let span = kind === 'porch' ? Math.min(len - 0.6, len < 14 && small ? len - 0.6 : Math.max(7, w + 3)) : kind === 'portico' ? Math.min(len - 1, Math.max(w + 4, Math.min(14, len * 0.3))) : w + 1.2;
  if ((kind === 'porch' || kind === 'portico') && (clear < 4 || span < w + 1)) kind = kind === 'porch' ? 'stoop' : trad ? 'surround' : 'canopy';
  span = Math.max(w, Math.min(span, 2 * Math.min(s, len - s) + (kind === 'porch' ? 20 : 0), len));
  const half = kind === 'canopy' ? w / 2 + (main && h.colonnade && !small ? 5 : w > 2.5 ? 1.5 : 0.6) : kind === 'porch' || kind === 'portico' ? span / 2
    : w / 2 + (kind === 'surround' || kind === 'arch' || kind === 'stoop' ? 0.8 : kind === 'vestibule' ? 0.6 : 0.4);
  const plaque = main && h.signed && !(h.hosted && /storefront|strip|tower/.test(h.arch));
  const keep = kind === 'store' ? 0 : /canopy|porch|portico|awning|vestibule/.test(kind) ? Math.max(half + 0.4, w / 2 + 0.7) : Math.max(half + 0.8, plaque ? w / 2 + (kind === 'arch' || kind === 'surround' ? 3.3 : 2.8) : 0);
  return { keep, kind, at: s };
}

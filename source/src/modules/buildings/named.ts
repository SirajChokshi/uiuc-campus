import type { XZ } from '../../core/data.ts';
import type { AssetEntry } from '../../core/assets.ts';
import { resolving, tenantKeys, type City } from './model.ts';
import { yieldShades } from './place.ts';
import type { Edge } from './poly.ts';

export interface Named { ground: boolean; wall: boolean }

const COMMON = new Set(['the', 'and', 'for', 'of', 'at', 'on', 'in', 'center', 'centre', 'building', 'hall', 'house', 'apartments', 'university', 'illinois', 'champaign', 'urbana', 'street', 'company', 'inc', 'north', 'south', 'east', 'west']);
const words = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().normalize('NFD').replace(/['\u2019\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 || /\d/.test(w)) : []);

export function echoes(a: unknown, b: unknown) {
  const A = words(a), B = new Set(words(b));
  const own = A.filter((w) => !COMMON.has(w));
  return (own.length ? own : A).some((w) => B.has(w));
}

const SIGN = /^(sign|signage|letters|lettering|wordmark|inscription|name_?wall|sign_?wall)$/;
const ART = /^(sculpture|statue|art|artwork|mural|fountain|grave|gravestone|relief)$/;

function lettering(e: AssetEntry, name: string | undefined): 'sign' | 'marker' | undefined {
  const x = e.extra!;
  if (x.replaces_sign === true) return 'sign';
  if (x.replaces_sign === false) return;
  const tags = (Array.isArray(e.tags) ? e.tags : []).map((t) => String(t).toLowerCase());
  const art = tags.some((t) => ART.test(t));
  if (!art && (e.subcategory === 'sign' || tags.some((t) => SIGN.test(t)))) return 'sign';
  const note = (e.license as { trademark_note?: unknown } | undefined)?.trademark_note;
  if (tags.includes('marker') && !tags.includes('grave') && typeof note === 'string' && /\bname\b/i.test(note) && echoes(name, `${note} ${e.name ?? ''}`)) return 'marker';
}

export interface Terrace { at: XZ; tx: number; tz: number; hw: number; hd: number; top?: number }

function terrace(e: AssetEntry): Omit<Terrace, 'at' | 'tx' | 'tz'> | undefined {
  const x = e.extra!, size = e.scale?.size_m;
  const raised = typeof x.deck_height_m === 'number' && Array.isArray(e.tags) && e.tags.some((t) => t === 'terrace' || t === 'stoop');
  if (x.replaces_steps === false || !(x.replaces_steps === true || raised) || !Array.isArray(size) || !(size[0] > 0) || !(size[2] > 0)) return undefined;
  return { hw: size[0] / 2, hd: size[2] / 2, top: typeof x.deck_world_y === 'number' ? x.deck_world_y : undefined };
}

export const onTerrace = (list: Terrace[] | undefined, p: XZ, y: number) => !!list?.some((t) => {
  const dx = p[0] - t.at[0], dz = p[1] - t.at[1];
  return Math.abs(dx * t.tx + dz * t.tz) < t.hw && Math.abs(-dx * t.tz + dz * t.tx) < t.hd + 0.5 && (t.top === undefined || Math.abs(t.top - y) < 0.6);
});

export function markNamed(city: City, entries: Iterable<AssetEntry>) {
  for (const e of entries) {
    const list = e?.extra?.placements;
    if (!Array.isArray(list) || e.category !== 'props' || e.extra!.storefront || !e.path) continue;
    const deck = terrace(e);
    for (const p of list as { building_id?: string; at?: XZ; yaw?: number }[]) {
      const m = typeof p?.building_id === 'string' ? city.models.get(p.building_id) : undefined, how = m && lettering(e, m.b.name);
      if (m && deck && Array.isArray(p.at) && Number.isFinite(p.at[0]) && Number.isFinite(p.at[1])) {
        const yaw = Number.isFinite(p.yaw) ? p.yaw! : 0;
        (m.terraces ??= []).push({ ...deck, at: [p.at[0], p.at[1]], tx: Math.cos(yaw), tz: -Math.sin(yaw) });
      }
      if (!m || !how) continue;
      const n = (m.named ??= { ground: false, wall: false });
      if (how === 'sign') n[/wall/.test(e.scale?.origin ?? '') ? 'wall' : 'ground'] = true;
    }
  }
}

const FILLER = new Set(['the', 'and', 'of', 'inc', 'llc', 'co', 'corp', 'company', 'incorporated', 'ltd', 'apartment', 'apartments', 'apts', 'building', 'bldg', 'main']);
const COMPASS = /^([nsew]|north|south|east|west)$/;
const nameWords = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().normalize('NFD').replace(/['\u2019\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.has(w) && !COMPASS.test(w)) : []);

export function repeats(name: unknown, text: unknown) {
  const A = nameWords(name), B = nameWords(text);
  if (!A.length || !B.length) return false;
  const a = A.join(''), b = B.join('');
  if (a === b) return true;
  const [S, L] = a.length < b.length ? [A, B] : [B, A];
  return S.length < L.length && S.join('').length >= 6 && (S.length > 1 || S[0].length >= 7) && S.every((w, i) => w === L[i]);
}

export interface TenantCover { text: string; center: XZ; yaw: number; width: number; bottom: number; top: number; own: string[];   also?: string;   beside?: string[];   modelled?: boolean;   shade?: { center: XZ; width: number; y: number } }

export function markTenants(city: City, fronts: readonly { buildingId?: string; business: { name: string; brand?: string; sign?: { text?: string } }; cover?: Omit<TenantCover, 'own'>[]; unseated?: () => Omit<TenantCover, 'own'>[]; listed?: boolean }[]) {
  const by = new Map<string, (typeof fronts)[number][]>();
  for (const f of fronts) if (f.buildingId && city.models.has(f.buildingId) && 'cover' in f) { const l = by.get(f.buildingId); if (l) l.push(f); else by.set(f.buildingId, [f]); }
  for (const [id, list] of by) if (list.some((f) => f.listed)) {
    const shown = new Set(list.filter((f) => !f.listed).flatMap((f) => tenantKeys(f.business)));
    city.models.get(id)!.listed = new Set(list.filter((f) => f.listed).flatMap((f) => tenantKeys(f.business)).filter((k) => !shown.has(k)));
  }
  for (const [id, list] of by) {
    const m = city.models.get(id)!, set = (value: TenantCover[] | undefined) => { Object.defineProperty(m, 'cover', { value, writable: true, enumerable: true, configurable: true }); return value; };
    const gather = (early: boolean) => {
      const out = list.flatMap((f) => ((early && f.unseated ? f.unseated() : f.cover) ?? []).map((c) => ({ ...c, own: [f.business.name, f.business.brand ?? ''] })));
      return out.length ? out : undefined;
    };
    const moves = list.some((f) => f.unseated);
    Object.defineProperty(m, 'cover', { enumerable: true, configurable: true, set, get: () => {
      if (moves) {
        if (resolving.has(m)) return gather(true);
        city.detail(m);
        const now = Object.getOwnPropertyDescriptor(m, 'cover')!;
        if (!now.get) return now.value;
      }
      set(undefined);
      return set(gather(false));
    } });
    if (m.detail && !m.finish && m.b.canopies?.length) yieldShades(m);
  }
}

const RANGE = /\s*\((\d{3,5}(?:\s*(?:,|&|and|-|–)\s*\d{3,5})*)\)$/;
const WORKYARD = /\b(storage|sheds?|tanks?|silos?|trailer|pole (?:barn|building|frame)|rearing|greenhouse #|(?<!round |research )barns?|grounds garage)\b/i;

export function guessLabel(name: string | undefined, kind = ''): string | undefined {
  if (!name) return;
  let t = name.trim();
  if (/utility|agricultur/i.test(kind) && WORKYARD.test(t)) return;
  const r = RANGE.exec(t);
  if (r) { const n = r[1].match(/\d+/g)!; return n.length > 1 ? `${n[0]}–${n[n.length - 1]}` : n[0]; }
  const lot = /^parking (?:structure|garage|deck),?\s+(lot \w+)$/i.exec(t);
  if (lot) return lot[1];
  t = t.replace(/\s*\((?:[A-Z0-9]{2,5}|.*\b[a-z]+)\)$/, '').replace(/,\s+[a-z][\w\s-]*$/, '');
  const parts = t.split(/\s+[-–—]\s+/);
  if (parts.length > 1 && /^\d+\s/.test(parts[parts.length - 1])) t = parts[parts.length - 1];
  else if (parts.length === 2 && /utility/i.test(kind) && /\b(farm|dairy|barns)$|^(north|south|northeast|northwest|southeast|southwest|east|west)$/i.test(parts[1])) t = parts[0];
  return t.length >= 3 ? t : name;
}

export const toldBy = (cover: TenantCover[] | undefined, name: string, x: number, z: number, nx: number, nz: number) => !!cover?.some((c) => {
  const turn = -Math.sin(c.yaw) * nx - Math.cos(c.yaw) * nz;
  if (!c.text || turn < -0.5 || Math.hypot(c.center[0] - x, c.center[1] - z) > (turn < 0.5 ? 40 : 60) + c.width / 2) return false;
  return repeats(name, c.text) || (c.own.some((n) => repeats(name, n)) && echoes(name, c.text));
});

export const crowds = (cover: TenantCover[] | undefined, e: Edge, s: number, hw: number, y: number) => !!cover?.some((c) => {
  if (c.top <= c.bottom || y - 0.25 > c.top || y + 1.1 < c.bottom || -Math.sin(c.yaw) * e.nx - Math.cos(c.yaw) * e.nz < 0.9) return false;
  const dx = c.center[0] - e.a[0], dz = c.center[1] - e.a[1];
  return Math.abs(dx * e.nx + dz * e.nz) < 1.5 && Math.abs(dx * e.tx + dz * e.tz - s) < hw + c.width / 2;
});

const squash = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '') : '');
const aliases = (c: TenantCover) => [c.text, c.also ?? '', ...(c.beside ?? []), ...c.own, ...c.own.map((n) => /\(([^)]+)\)/.exec(n)?.[1] ?? '')].filter(Boolean);
const turnless = (s: string) => nameWords(s).sort().join(' ');

export const shownBy = (cover: TenantCover[] | undefined, text: string) => {
  const k = squash(text), t = turnless(text);
  return k.length >= 2 && !!cover?.some((c) => aliases(c).some((n) => squash(n) === k || (t.includes(' ') && turnless(n) === t)));
};

export const abbreviates = (cover: TenantCover[] | undefined, text: string) => /^[A-Z]{2,3}$/.test(text) && !!cover?.some((c) => c.own.some((n) => {
  const W = nameWords(n), k = text.toLowerCase();
  return W.length > 1 && (W[0] === k || W.map((w) => w[0]).join('').startsWith(k));
}));

const brief = (s: unknown) => nameWords(typeof s === 'string' ? s.replace(/\b(?:\p{Lu}\.){2,}/gu, (m) => m.replace(/\./g, '')).replace(/(\S)\s\p{L}\.?(?=\s\S)/gu, '$1') : '');
export const rewords = (cover: TenantCover[] | undefined, text: string, longer: string[] = []) => {
  const W = brief(text), lead = W[0], dotted = /\b(?:[A-Z]\.){3,}/.test(text);
  if (W.length < 2 || /^\d/.test(lead)) return false;
  const same = (w: string, v: string) => w === v || (dotted && w === lead && v.startsWith(w) && v.length === w.length + 1);
  return !!cover?.some((c) => {
    if (!c.text) return false;
    const all = aliases(c).map(brief);
    if (all.some((V) => V.join(' ') === W.join(' '))) return true;
    if (lead.length < 3 || GENERIC.has(lead) || COMMON.has(lead) || !brief(c.text).some((v) => same(lead, v))) return false;
    const pool = new Set([...all, ...longer.filter((t) => all.some((A) => repeats(t, A.join(' ')))).map(brief)].flat());
    return W.slice(1).every((w) => pool.has(w));
  });
};

export function sameOccupant(text: string, name: unknown) {
  const a = squash(text), b = squash(name);
  return !!a && !!b && (a === b || repeats(text, name) || (a.length > 3 && b.includes(a)));
}

const GENERIC = new Set(['store', 'shop', 'bar', 'cafe', 'coffee', 'grill', 'restaurant', 'kitchen', 'food', 'pizza', 'salon', 'street', 'green', 'main', 'market', 'studio', 'lounge', 'services', 'professional', 'club']);
export function kinOf(cover: TenantCover[], text: string) {
  const lead = nameWords(text)[0], own = nameWords(text).filter((w) => !GENERIC.has(w));
  return cover.find((c) => aliases(c).some((n) => {
    const W = nameWords(n);
    return sameOccupant(text, n) || (!!lead && lead.length >= 2 && !GENERIC.has(lead) && !COMMON.has(lead) && W[0] === lead) || own.some((w) => w.length > 3 && W.includes(w));
  }));
}

export interface Taken { a: number; b: number; lo: number; hi: number; c: TenantCover }
export function takenOn(cover: TenantCover[] | undefined, e: Edge): Taken[] {
  const out: Taken[] = [];
  for (const c of cover ?? []) {
    if (c.top <= c.bottom || -Math.sin(c.yaw) * e.nx - Math.cos(c.yaw) * e.nz < 0.85) continue;
    const dx = c.center[0] - e.a[0], dz = c.center[1] - e.a[1], s = dx * e.tx + dz * e.tz;
    if (Math.abs(dx * e.nx + dz * e.nz) > 2 || s + c.width / 2 < 0 || s - c.width / 2 > e.len) continue;
    out.push({ a: s - c.width / 2, b: s + c.width / 2, lo: c.bottom, hi: c.top, c });
  }
  return out;
}

export const modelledAt = (cover: TenantCover[] | undefined, e: Edge, s0: number, s1: number, y: number, loose: boolean) => !!cover?.some((c) => c.modelled) && takenOn(cover, e).some((k) => k.c.modelled && y < k.hi + 0.1 && (loose || (s1 > k.a && s0 < k.b)));

export function gapNear(taken: { a: number; b: number }[], r0: number, r1: number, s: number, least: number, within = Infinity): [number, number] | undefined {
  let best: [number, number] | undefined, bd = within, t = r0;
  const gaps: [number, number][] = [];
  for (const k of [...taken].sort((p, q) => p.a - q.a)) { if (k.a > t) gaps.push([t, Math.min(k.a, r1)]); t = Math.max(t, k.b); }
  if (t < r1) gaps.push([t, r1]);
  for (const g of gaps) {
    const d = Math.max(g[0] - s, s - g[1], 0);
    if (g[1] - g[0] >= least && d <= bd) { bd = d; best = g; }
  }
  return best;
}

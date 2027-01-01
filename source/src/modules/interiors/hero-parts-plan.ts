import type { AssetEntry } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import type { Quality } from '../../core/types.ts';
import type { HeroLightmap } from './api.ts';
import { chooseWings, keeperOf, wingLevels, wingPlan, type WingPlan } from './climb/wing-plan.ts';
import { readCost, readWing, type Wing, type WingCost } from './climb/wing-spec.ts';
import type { HeroLevel, HeroSpec } from './hero-spec.ts';
import { coresOf } from './climb/staircore-spec.ts';
import { drumSees, takeDrum } from './climb/tall-core.ts';
import { someOpen } from './hero-open.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const size = (v: unknown) => (fin(v) && v > 0 ? v : 0);
const model = (v: unknown) => (/\.(glb|gltf)$/i.test(str(v)) ? str(v) : '');

export const HELD_MB: Record<Quality, number> = { low: 20, medium: 25, high: 80, ultra: 200 };

export const WHOLE = '__part';

export interface HeroPart {
  id: string; map: string; levels: number[]; bytes: number;
  lightmaps: HeroLightmap[];
  mapLod: Record<string, string>;
  lightmapsLod: Record<string, HeroLightmap[]>;
  wing?: Wing;
}

export function readParts(e: AssetEntry, raw: unknown, known: (level: number) => boolean, lightmaps: (v: unknown) => HeroLightmap[]): HeroPart[] {
  const ids = new Set<string>(), out: HeroPart[] = [];
  const bakes = (v: unknown) => lightmaps(Array.isArray(v) ? v.map((m) => { const o = obj(m); return m && o.nodes === undefined && o.node === undefined ? { ...o, nodes: [WHOLE] } : m; }) : v);
  for (const p of Array.isArray(raw) ? raw.map(obj) : []) {
    const map = str(p.map), id = str(p.id) || (fin(p.id) ? String(p.id) : map);
    const levels = [...new Set([p.levels ?? p.level].flat().filter((l): l is number => fin(l) && known(l)))];
    if (!map || !levels.length || ids.has(id)) { console.warn(`[interiors] ${e.id}: unusable part ${id || out.length}`); continue; }
    ids.add(id);
    const wing = readWing(p, id, levels);
    out.push({
      id, map, levels, bytes: size(p.release_bytes), lightmaps: bakes(p.lightmaps), ...(wing && { wing }),
      mapLod: Object.fromEntries(Object.entries(obj(p.mapLod)).filter(([k, v]) => str(v) && Number.isFinite(+k)) as [string, string][]),
      lightmapsLod: Object.fromEntries(Object.entries(obj(p.lightmapsLod)).map(([k, v]) => [k, bakes(v)])),
    });
  }
  return out;
}

export const partsBaked = (parts: HeroPart[] | undefined) => !!parts?.some((p) => p.lightmaps.length || Object.values(p.lightmapsLod).some((m) => m.length));

export interface Cut { id: string; key: string; path: string; levels: number[]; bytes: number; lightmaps: HeroLightmap[]; wing?: Wing; cost?: WingCost | null }
export interface Cuts { lod: number; files: Record<string, string>; main: Cut; parts: Cut[]; wings?: WingPlan }

export function cutsFor(e: AssetEntry, spec: HeroSpec, q: Quality): Cuts | null {
  const out = modelsFor(e, spec, q);
  if (out?.parts.some((c) => c.wing)) {
    out.main.cost = readCost(obj(e.extra?.interior).mainCost);
    out.wings = wingPlan(spec, out);
  }
  return out;
}

export function wingedParts(spec: HeroSpec): HeroSpec['parts'] {
  const parts = spec.parts;
  if (!parts?.some((p) => p.wing) || spec.levels.some((l) => !l.rooms)) return parts;
  const levels = wingLevels(spec, parts);
  return parts.map((p, i) => ({ ...p, levels: levels[i] }));
}

export function modelsFor(e: AssetEntry, spec: Pick<HeroSpec, 'parts' | 'lightmaps' | 'lightmapsLod'>, q: Quality): Cuts | null {
  const parts = spec.parts;
  if (!parts?.length) return null;
  const fine = q === 'high' || q === 'ultra';
  const lods = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level), at = fine ? lods[0] : lods.at(-1), lod = at?.level ?? 0;
  const files: Record<string, string> = { ...e.maps, ...at?.maps }, path = at?.path ?? e.path;
  const apart = !fine && !!at && at.path !== lods[0].path;
  if (apart && !parts.some((p) => Object.values(p.mapLod).some((k) => model(files[k])))) return null;
  const measured = obj(e.extra?.release_parts);
  const weight = (p: string, l: number) => size(obj(measured[String(l)])[p]);
  const cuts = parts.map((p): Cut => {
    let k: string | undefined;
    if (!fine) {
      const ks = Object.keys(p.mapLod).filter((c) => model(files[p.mapLod[c]])).sort((a, b) => +a - +b);
      k = apart ? ks.findLast((c) => +c <= lod) ?? ks[0] : ks.at(-1);
    }
    const key = k === undefined ? p.map : p.mapLod[k], file = model(files[key]);
    const lightmaps = (k !== undefined && p.lightmapsLod[k]) || (apart && p.lightmapsLod[String(lod)]) || p.lightmaps;
    return { id: p.id, key, path: file, levels: p.levels, lightmaps, bytes: weight(file, lod) || p.bytes, ...(p.wing && { wing: p.wing, cost: p.wing.cost }) };
  });
  const total = size(e.extra?.release_bytes), declared = parts.reduce((n, p) => n + p.bytes, 0);
  const guess = declared && lods.length < 2 && cuts.every((c) => c.bytes) && parts.every((p) => !Object.keys(p.mapLod).length) ? Math.max(0, total - declared) : 0;
  return { lod, files, parts: cuts, main: { id: '', key: '', path, levels: [], bytes: weight(path, lod) || guess, lightmaps: (lod && spec.lightmapsLod[lod]) || spec.lightmaps } };
}

export function draws(s: HeroSpec, l: HeroLevel, q: HeroLevel) {
  return q === l || drumSees(s, l.level, q.level) || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - s.levels.indexOf(l)) <= 1 && (q.sealed === l.sealed || (!q.sealed && someOpen(l)) || walks(s, l, q)));
}
const walks = (s: HeroSpec, a: HeroLevel, b: HeroLevel) => s.stairs.some((k) => (k.at.level === a.level && k.to.level === b.level) || (k.at.level === b.level && k.to.level === a.level));

export function choose(s: HeroSpec, cuts: Cuts, l: HeroLevel, cap: number, at?: XZ) {
  if (cuts.wings) return chooseWings(cuts.wings, l, cap, { at });
  const i = s.levels.indexOf(l), far = (q: HeroLevel) => Math.abs(s.levels.indexOf(q) - i);
  const order = s.levels.filter((q) => q !== l).sort((a, b) => +walks(s, l, b) - +walks(s, l, a) || far(a) - far(b));
  const need = new Set<Cut>(), seen = new Set<Cut>(), ahead = new Set<Cut>();
  let used = cuts.main.bytes;
  for (const c of cuts.parts) if (c.levels.includes(l.level)) { need.add(c); used += c.bytes; }
  takeDrum(s, l.level, (n) => {
    const more = cuts.parts.filter((c) => c.levels.includes(n) && !need.has(c) && !seen.has(c)), bytes = more.reduce((t, c) => t + c.bytes, 0);
    if (bytes && used + bytes > cap) return false;
    for (const c of more) seen.add(c);
    used += bytes;
    return true;
  });
  const take = (into: Set<Cut>, q: HeroLevel) => {
    if (drumSees(s, l.level, q.level)) return;
    for (const c of cuts.parts) {
      if (!c.levels.includes(q.level) || need.has(c) || seen.has(c) || into.has(c) || used + c.bytes > cap) continue;
      into.add(c); used += c.bytes;
    }
  };
  const under = coresOf(s).map((c) => c.levels[c.levels.indexOf(l.level) - 1]).filter((n) => n !== undefined);
  for (const q of order) if (under.includes(q.level) && draws(s, l, q)) take(seen, q);
  for (const q of order) if (draws(s, l, q)) take(seen, q);
  for (const q of order) if (walks(s, l, q) || far(q) === 1) take(ahead, q);
  for (const q of order) if (s.hops.some((k) => !k.leave && k.at.level === l.level && k.to.level === q.level)) take(ahead, q);
  return { need, seen, ahead, used };
}

export const keeper = (cuts: Cuts, level: number) => cuts.parts.find((c) => c.levels.includes(level)) ?? cuts.main;
export const keeperFor = (cuts: Cuts, q: Parameters<typeof keeperOf>[1] & { level: number }) => (cuts.wings ? keeperOf(cuts.wings, q) : keeper(cuts, q.level));

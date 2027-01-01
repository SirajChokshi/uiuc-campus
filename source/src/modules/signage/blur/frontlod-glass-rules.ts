
import type { AssetEntry } from '../../../core/assets.ts';
import { hashStr } from '../util.ts';

type Names = string | string[];
export type Rect = [number, number, number, number];

export interface GlassPane { center: [number, number, number]; size: [number, number]; yaw?: number; bars?: number; rows?: number }

export interface GlassRule {
  lod?: number | 'far' | (number | 'far')[];
  material?: Names;
  node?: Names;
  faces?: boolean;
  panes?: GlassPane[];
  uv?: Rect[];
  keep?: GlassPane[];
  keepUv?: Rect[];
  depth?: number;
  inset?: number;
  bars?: number;
  rows?: number;
  glow?: number;
  tint?: string;
  drop?: boolean;
}

export interface GlassMap {
  note?: string;
  follow?: boolean;
  pin?: string[];
  verified?: string[];
  rules: GlassRule[];
}
export type GlassFile = GlassMap | GlassMap[];

function listed(): Record<string, GlassFile> {
  try { return import.meta.glob<GlassFile>('./frontlod-glass/*.json', { eager: true, import: 'default' }); } catch {
    const fs = (globalThis as { process?: { getBuiltinModule?(m: string): { readdirSync(d: URL): string[]; readFileSync(f: URL, e: string): string } } }).process?.getBuiltinModule?.('node:fs');
    const dir = new URL('./frontlod-glass/', import.meta.url);
    return fs ? Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => [`./frontlod-glass/${f}`, JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'))])) : {};
  }
}

export const mapsOf = (f: GlassFile): GlassMap[] => (Array.isArray(f) ? f : [f]);

export const GLASS_MAPS = new Map<string, GlassMap[]>(Object.entries(listed()).map(([file, f]) => [file.slice(file.lastIndexOf('/') + 1).replace(/\.json$/, ''), mapsOf(f)]));

const chain = (e: AssetEntry) => (Array.isArray(e.lods) ? e.lods : []).filter((l) => l?.path).sort((a, b) => a.level - b.level);

export function stampOf(e: AssetEntry): string {
  const x = e.extra ?? {}, s = [x.revision ?? '', x.content ?? '', ...chain(e).map((l) => `${l.level}:${l.path}:${l.triangles ?? ''}:${l.bytes ?? ''}`), chain(e).length ? '' : `${e.path}:${e.bytes ?? ''}`].join('|');
  return hashStr(s).toString(16).padStart(8, '0') + hashStr(`#${s.length}|${s}`).toString(16).padStart(8, '0');
}

export function mapFor(e: AssetEntry, maps = GLASS_MAPS.get(e.id)): GlassMap | undefined {
  if (!maps?.length) return;
  const s = stampOf(e);
  return maps.find((m) => m.pin?.includes(s)) ?? maps.find((m) => m.follow);
}

export function onLevel(r: GlassRule, e: AssetEntry, level: number) {
  if (r.lod === undefined) return true;
  const far = chain(e).at(-1)?.level ?? 0;
  return [r.lod].flat().some((l) => (l === 'far' ? far : l) === level);
}

const plain = (s: string) => s.toLowerCase().replace(/\s/g, '_').replace(/[[\].:/]/g, '');
export function named(want: Names | undefined, name: string) {
  if (want === undefined) return true;
  const n = plain(name);
  return [want].flat().some((w) => (w.includes('*') ? new RegExp(`^${plain(w).replace(/[.+?^${}()|\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(n) : plain(w) === n));
}

const RULE_KEYS = new Set(['lod', 'material', 'node', 'faces', 'panes', 'uv', 'keep', 'keepUv', 'depth', 'inset', 'bars', 'rows', 'glow', 'tint', 'drop']);
const MAP_KEYS = new Set(['note', 'follow', 'pin', 'verified', 'rules']);
const nums = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const strs = (v: unknown) => [v].flat().every((s) => typeof s === 'string' && s.length > 0);

export function problems(f: GlassFile): string[] {
  const out: string[] = [];
  for (const m of mapsOf(f)) {
    if (!m || typeof m !== 'object') { out.push('a mapping must be an object'); continue; }
    for (const k of Object.keys(m)) if (!MAP_KEYS.has(k)) out.push(`unknown key "${k}"`);
    if (!!m.follow === !!m.pin?.length) out.push('give either "follow": true or "pin"');
    if (m.pin && !strs(m.pin)) out.push('"pin" lists stamps');
    if (!Array.isArray(m.rules)) { out.push('"rules" must be a list'); continue; }
    m.rules.forEach((r, i) => {
      const say = (s: string) => out.push(`rule ${i}: ${s}`);
      for (const k of Object.keys(r)) if (!RULE_KEYS.has(k)) say(`unknown key "${k}"`);
      if (r.material === undefined && r.node === undefined && !r.faces && !r.panes?.length && !r.uv?.length) say('selects the whole model; name a material, node or area');
      if ((r.material !== undefined && !strs(r.material)) || (r.node !== undefined && !strs(r.node))) say('names must be text');
      if (r.lod !== undefined && ![r.lod].flat().every((l) => l === 'far' || Number.isInteger(l))) say('lod is a number, "far" or a list');
      for (const p of [...(r.panes ?? []), ...(r.keep ?? [])]) if (!nums(p?.center, 3) || !nums(p?.size, 2) || !(p.size[0] > 0 && p.size[1] > 0)) say(`bad pane ${JSON.stringify(p)}`);
      for (const q of [...(r.uv ?? []), ...(r.keepUv ?? [])]) if (!nums(q, 4) || !(q[2] > q[0] && q[3] > q[1])) say(`bad uv rectangle ${JSON.stringify(q)}`);
      for (const k of ['depth', 'inset', 'bars', 'rows', 'glow'] as const) if (r[k] !== undefined && !(Number.isFinite(r[k]) && r[k]! >= 0)) say(`${k} must be a number from 0`);
      if (r.tint !== undefined && !/^#[0-9a-f]{6}$/i.test(r.tint)) say('tint is #rrggbb');
    });
  }
  return out;
}

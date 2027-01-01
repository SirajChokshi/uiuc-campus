import { depthFits } from './peek-depth-fields.ts';
import { TILT_MOST } from './peek-opening.ts';
import type { Quality } from '../../../core/types.ts';
import { boostsFit } from './peek-boost.ts';
import type { P3, PeekBox, PeekBudget, PeekNeeds, PeekSite } from './peek-api.ts';

export interface PeekTier {
  most: number;
  near: number; far: number; load: number;
  budget: PeekBudget;
}
export const TIERS: Record<Quality, PeekTier | null> = {
  low: null,
  medium: { most: 1, near: 16, far: 20, load: 30, budget: { triangles: 40000, draws: 4, mb: 12 } },
  high: { most: 2, near: 20, far: 24, load: 36, budget: { triangles: 60000, draws: 4, mb: 24 } },
  ultra: { most: 2, near: 20, far: 24, load: 40, budget: { triangles: 60000, draws: 4, mb: 24 } },
};
export const KEEP = 60;
const DRIFT = 0.1;
const STICK = 4;

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const is3 = (v: unknown): v is P3 => Array.isArray(v) && v.length === 3 && v.every(fin);
const names = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((s) => typeof s === 'string'));
const box = (b: PeekBox | undefined) => !!b && is3(b.min) && is3(b.max);

const tuned = (t: PeekSite['large']) => t === undefined || (!!t && typeof t === 'object' && (t.levels === undefined || (Array.isArray(t.levels) && t.levels.every(fin))) && [t.far, t.glow].every((v) => v === undefined || (fin(v) && v > 0)) && (t.below === undefined || fin(t.below))
  && (t.above === undefined || (!!t.above && fin(t.above.y) && Array.isArray(t.above.outline) && t.above.outline.length >= 3 && t.above.outline.every((p) => Array.isArray(p) && p.length === 2 && p.every(fin))))
  && (t.deck === undefined || t.deck === true) && (t.farDay === undefined || (fin(t.farDay) && t.farDay >= 0.2 && t.farDay <= 1)));

const buildsFit = (l: unknown) => l === undefined || ([l].flat().length > 0 && [l].flat().every((b) => typeof b === 'string' && b !== ''));
function needsFit(n: PeekNeeds | undefined) {
  if (n === undefined) return true;
  if (!n || typeof n !== 'object' || Array.isArray(n)) return false;
  const keys = Object.keys(n);
  return keys.length > 0 && keys.every((k) => k === 'room' || k === 'window' || k === 'lodLight' || k === 'build' || k === 'notBuild') && (n.room === undefined || (typeof n.room === 'string' && n.room !== ''))
    && (n.window === undefined || (Array.isArray(n.window) && n.window.length === 3 && n.window.every(fin)))
    && (n.lodLight === undefined || n.lodLight === true) && buildsFit(n.build) && buildsFit(n.notBuild);
}

export function listedSites(): PeekSite[] {
  let files: Record<string, PeekSite>;
  try { files = import.meta.glob<PeekSite>('./sites/*.json', { eager: true, import: 'default' }); } catch {
    const fs = (globalThis as { process?: { getBuiltinModule?(m: string): { readdirSync(d: URL): string[]; readFileSync(f: URL, e: string): string } } }).process?.getBuiltinModule?.('node:fs');
    const dir = new URL('./sites/', import.meta.url);
    files = fs ? Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [`./sites/${f}`, JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'))])) : {};
  }
  return Object.keys(files).sort().map((f) => files[f]);
}

export function readSites(t: unknown = listedSites()): PeekSite[] {
  const list = (Array.isArray(t) ? t : (t as { sites?: PeekSite[] } | null)?.sites) as (PeekSite & { ok?: boolean })[] | undefined;
  return (Array.isArray(list) ? list : []).filter((s) => s && s.ok !== false && typeof s.interior === 'string' && typeof s.hero === 'string' && is3(s.origin) && (s.shift === undefined || is3(s.shift)) && fin(s.level) && boostsFit(s) && needsFit(s.requires)
    && Array.isArray(s.windows) && s.windows.length > 0 && s.windows.every((w) => w && is3(w.at) && fin(w.yaw) && (w.tilt === undefined || (fin(w.tilt) && Math.abs(w.tilt) <= TILT_MOST)) && w.width > 0 && w.height > 0 && (w.through === undefined || (Array.isArray(w.through) && w.through.length === 2 && w.through.every((v) => fin(v) && v >= 0 && v <= 1))))
    && (Array.isArray(s.clear) ? s.clear : [s.clear]).every(box) && [s.keepOut, s.keep].every((l) => l === undefined || (Array.isArray(l) && l.every(box))) && names(s.glass) && names(s.standIn) && (s.look === undefined || ([s.look.day, s.look.night, s.look.contrast].every((v) => v === undefined || (fin(v) && v > 0)) && [s.look.tint, s.look.dayTint].every((v) => v === undefined || is3(v)))) && tuned(s.large) && depthFits(s));
}

export const inPlace = (s: PeekSite, origin: readonly number[]) => Math.hypot(s.origin[0] - origin[0], s.origin[1] - origin[1], s.origin[2] - origin[2]) <= DRIFT;

export interface Candidate<K> { k: K; hero: string; d: number; held: boolean; open: boolean; lead?: number }

export const leadFor = (triangles: number, tier: PeekTier) => (triangles > tier.budget.triangles ? Math.min(30, 15 + triangles / 20000) : 0);

export function choose<K>(all: Candidate<K>[], tier: PeekTier): K[] {
  const score = (c: Candidate<K>) => c.d - (c.held ? STICK : 0);
  const out: K[] = [], heroes = new Set<string>();
  for (const c of all.filter((q) => q.d <= (q.held ? tier.load + 6 : tier.load) + (q.lead ?? 0)).sort((a, b) => score(a) - score(b))) {
    if (out.length >= tier.most) break;
    if (heroes.has(c.hero)) continue;
    heroes.add(c.hero); out.push(c.k);
  }
  return out;
}
export const wantsOpen = (c: { d: number; open: boolean }, tier: PeekTier) => c.d <= (c.open ? tier.far : tier.near);

export function clearance(floor: number, ground: number[]) {
  const top = Math.max(-Infinity, ...ground.filter(fin));
  return top > floor - 0.04 ? Math.min(0.3, top - floor + 0.04) : 0;
}

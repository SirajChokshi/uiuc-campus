

import type { PeekBox, PeekSite } from '../modules/interiors/glass/peek-api.ts';

export const VERSION = 3;

export interface Chosen { box: number[]; z: number[] }
export interface Grid { w: number; h: number; cells: number[];   deep?: number[] }
export interface Baked { solid?: Chosen; clear?: Chosen; grid?: Grid;   mid?: number; spread?: number }
export interface BakedSite {
  from: string;
  build: string;
  fit?: Partial<PeekSite>;
  windows: Baked[] | null;
  stand: string[];
  stay: string[];
  hidden: number;
}
export interface GlassTable { v: number; revs: Record<string, unknown>; sites: Record<string, BakedSite[]> }

export const SLACK = 0.15;
export const ON_SOLID = 1, ON_CLEAR = 2;

function hash(t: string) {
  let a = 2166136261, b = 0x9747b28c;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15; }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
const cm = (v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 100) : Array.isArray(v) ? v.map(cm) : v && typeof v === 'object' ? Object.keys(v).sort().map((k) => [k, cm((v as Record<string, unknown>)[k])]) : v);
export const formKey = (s: PeekSite) => hash(JSON.stringify(cm([s.hero, s.level, s.windows.map((w) => [w.at, w.yaw, w.width, w.height, w.depth ?? 0, w.press ?? -1, !!w.through, ...(w.tilt ? [w.tilt] : [])]), s.clear, s.keep ?? [], s.keepOut ?? [], s.glass ?? null, s.standIn ?? null, s.shift ?? [0, 0, 0], s.large ?? null])));

export function changes(from: PeekSite, to: PeekSite): Partial<PeekSite> | undefined {
  const out: Record<string, unknown> = {}, a = from as unknown as Record<string, unknown>, b = to as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k] ?? null;
  return Object.keys(out).length ? out : undefined;
}

export const boxesOf = (s: PeekSite): PeekBox[] => (Array.isArray(s.clear) ? s.clear : [s.clear]);

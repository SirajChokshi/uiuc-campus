import type { AssetEntry } from '../../../core/assets.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { shiftOf } from '../hillclimb/walkin-dh-deps.ts';
import type { PeekNeeds, PeekSite, PeekVariant } from './peek-api.ts';
import { formsOf } from './peek-variants.ts';

const NEAR = 0.5;

const builds = new WeakMap<object, string>();
const plain = (v: unknown) => { const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]])); };

export function buildOf(e: AssetEntry): string {
  let id = builds.get(e);
  if (id) return id;
  const lods = (Array.isArray(e.lods) ? e.lods : []).filter((l) => l?.path).map((l) => [l.level, l.triangles ?? 0]).sort((a, b) => a[0] - b[0]);
  const t = plain(e.extra?.interior) + JSON.stringify(lods);
  let a = 2166136261, b = 0x9747b28c;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15; }
  id = (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0').slice(0, 4);
  builds.set(e, id);
  return id;
}

const barred = (n: PeekNeeds | undefined, e?: AssetEntry) => n?.notBuild !== undefined && !!e && [n.notBuild].flat().includes(buildOf(e));

function litApart(spec: HeroSpec, e?: AssetEntry) {
  const lit = (level: string | number) => Number(level) > 0 && !!spec.lightmapsLod?.[level]?.length;
  const levels = (Array.isArray(e?.lods) ? e.lods : []).filter((l) => l?.path).map((l) => l.level);
  return levels.length ? lit(Math.max(...levels)) : Object.keys(spec.lightmapsLod ?? {}).some(lit);
}

export function met(n: PeekNeeds | undefined, spec: HeroSpec, e?: AssetEntry) {
  if (!n) return true;
  if (!spec.levels?.length) return true;
  if (n.build !== undefined && !(e && [n.build].flat().includes(buildOf(e)))) return false;
  if (barred(n, e)) return false;
  if (n.room !== undefined && !spec.levels.some((l) => l.rooms?.some((r) => r.room.id === n.room))) return false;
  if (n.lodLight && !litApart(spec, e)) return false;
  const p = n.window, moved = p ? shiftOf(spec, e?.extra?.interior) : 0;
  return !p || (spec.windows ?? []).some((w) => Math.hypot(w.at[0] - p[0], w.y - moved - p[1], w.at[1] - p[2]) <= NEAR);
}

export function offered(s: PeekSite, spec: HeroSpec, e?: AssetEntry): PeekSite | null {
  if (s.requires === undefined && !(Array.isArray(s.variants) && s.variants.some((v) => v?.requires))) return s;
  const all = formsOf(s);
  if (!all) return s;
  const left = all.filter((f) => met(f.requires, spec, e));
  if (left.length === all.length) return s;
  if (!left.length) return null;
  const last = left[left.length - 1], none = Object.fromEntries(Object.keys(last).filter((k) => k !== 'interior').map((k) => [k, null]));
  const variants = left.slice(0, -1).map((f) => { const v: Record<string, unknown> = { ...none, ...f }; delete v.interior; return v as PeekVariant; });
  return variants.length ? { ...last, variants } : last;
}

export function excluded(s: PeekSite, spec: HeroSpec, e?: AssetEntry) {
  return (formsOf(s) ?? []).some((f) => barred(f.requires, e) && met({ ...f.requires, notBuild: undefined }, spec, e));
}

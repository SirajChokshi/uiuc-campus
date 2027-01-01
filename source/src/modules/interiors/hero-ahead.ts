import type { AssetEntry, Assets } from '../../core/assets.ts';
import type { Quality } from '../../core/types.ts';
import type { HeroLightmap } from './api.ts';
import type { HeroSpec } from './hero-spec.ts';

export const EDGE: Record<Quality, number> = { low: 256, medium: 512, high: 1024, ultra: 1024 };
const fine = (q: Quality) => q === 'high' || q === 'ultra';

export function surfaceFiles(src: AssetEntry, q: Quality): { map?: string; normal?: string; orm?: string } {
  const edge = EDGE[q] ?? 512, steps = (src.lods ?? []).filter((l) => l.maps?.basecolor).sort((a, b) => (b.resolution ?? 0) - (a.resolution ?? 0));
  const f = (steps.find((l) => (l.resolution ?? 0) <= edge) ?? steps.at(-1))?.maps ?? src.maps ?? {};
  return { map: f.basecolor, normal: fine(q) || q === 'medium' ? f.normal : undefined, orm: f.orm };
}

export function pieceLod(a: AssetEntry, q: Quality) {
  const ls = (a.lods ?? []).filter((l) => l.path).map((l) => l.level).sort((m, n) => m - n);
  return ls[Math.min(ls.length - 1, fine(q) ? 0 : q === 'medium' ? 1 : 2)] ?? 0;
}

export function filesAhead(A: Pick<Assets, 'get'>, spec: Pick<HeroSpec, 'materials'>, list: readonly HeroLightmap[], files: Record<string, string | undefined>, q: Quality) {
  const out = new Set<string>(), add = (p?: string) => { if (p) out.add(p); };
  for (const use of spec.materials.values()) {
    const src = A.get(use.asset);
    if (src) for (const p of Object.values(surfaceFiles(src, q))) add(p);
  }
  for (const lm of list) {
    if (lm.vertex) continue;
    for (const k of [lm.map, lm.daylight?.map, lm.night?.map]) if (k) add(files[k]);
  }
  return [...out];
}

export class Ahead {
  private begun = new Map<string, Promise<Response>>();
  private A: Pick<Assets, 'fetch'>;
  constructor(A: Pick<Assets, 'fetch'>, paths: Iterable<string> = []) {
    this.A = A;
    for (const p of paths) {
      try { const r = A.fetch(p); r.catch(() => {}); this.begun.set(p, r); } catch {   }
    }
  }
  fetch(p: string): Promise<Response> {
    const r = this.begun.get(p);
    if (!r) return this.A.fetch(p);
    this.begun.delete(p);
    return r.catch(() => this.A.fetch(p));
  }
  end() { this.begun.clear(); }
}

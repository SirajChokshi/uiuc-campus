
import type { AssetEntry } from '../../../core/assets.ts';
import { texelsHeld } from '../../../core/hifi.ts';
import { Lane, streamFor } from '../../../core/stream.ts';
import { scoreFor } from '../../../core/stream/plan.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';

type Any = any;

export const MB = 1 << 20;
export const CAP: Record<Quality, number> = { low: 100 * MB, medium: 200 * MB, high: 360 * MB, ultra: 400 * MB };
export const SLOTS: Record<Quality, number> = { low: 1, medium: 1, high: 2, ultra: 2 };


type Spec = Partial<Pick<HeroSpec, 'lightmaps' | 'lightmapsLod' | 'materials' | 'furniture'>>;
interface Library { get(id: string): AssetEntry | undefined; capOf?(e: AssetEntry, path: string): number }
const EDGE: Record<Quality, number> = { low: 256, medium: 512, high: 1024, ultra: 1024 };
const LIGHT: Record<Quality, number> = { low: 1024, medium: 2048, high: 4096, ultra: 4096 };
const BLOCKS = 4 / 3, PLAIN = 16 / 3, ATLAS = 2048 * 2048;

export function foresee(lib: Library, e: AssetEntry, spec: Spec, q: Quality, packed = true): number {
  const fine = q === 'high' || q === 'ultra', packs = (lib as Any).packs as { size?(p: string): number } | undefined;
  const stored = (p: string) => packs?.size?.(p) || 0;
  const chain = (a: AssetEntry) => (a.lods ?? []).filter((l) => l.path).sort((m, n) => m.level - n.level);
  const of = (a: AssetEntry, l: ReturnType<typeof chain>[number] | undefined, texels: number, tris: number) => ({
    texels: l?.texels !== undefined ? texelsHeld(l, lib.capOf?.(a, l.path!) ?? 0) : texels, tris: l?.triangles ?? tris,
  });
  const ls = chain(e), L = fine ? ls[0] : ls.at(-1), files = { ...e.maps, ...L?.maps };
  let { texels, tris } = of(e, L, 20e6, 300000), lent = 0, light = 0;
  const seen = new Set<string>(), edge = EDGE[q] ?? 512;
  for (const u of spec.materials?.values() ?? []) {
    const src = lib.get(u.asset);
    if (!src) continue;
    const steps = (src.lods ?? []).filter((l) => l.maps?.basecolor).sort((a, b) => (b.resolution ?? 0) - (a.resolution ?? 0));
    const pick = steps.find((l) => (l.resolution ?? 0) <= edge) ?? steps.at(-1), f = pick?.maps ?? src.maps ?? {}, side = Math.min(edge, pick?.resolution || edge);
    for (const p of [f.basecolor, q === 'low' ? undefined : f.normal, f.orm]) if (p && !seen.has(p)) { seen.add(p); texels += side * side; }
  }
  let nth = 0;
  for (const id of new Set((spec.furniture ?? []).map((f) => f.asset))) {
    const a = lib.get(id);
    if (!a) continue;
    const pl = chain(a), m = of(a, pl[Math.min(pl.length - 1, fine ? 0 : q === 'medium' ? 1 : 2)], 2e6, 8000);
    tris += m.tris;
    if (a.category === 'furniture' && !a.id.startsWith('furn_home_')) texels += m.texels / (1 + 0.12 * nth++); else lent += m.texels;
  }
  const most = (LIGHT[q] ?? 4096) ** 2, bake = (k: string | undefined, guess: (n: number) => number) => {
    const p = k ? files[k] : undefined;
    if (!p) return { n: 0, t: 0 };
    const n = stored(p), t = Math.min(most, guess(n));
    if (!seen.has(p)) { seen.add(p); light += t; }
    return { n, t };
  };
  const rough = (n: number, d: number) => (n ? Math.min(ATLAS, n * 16) : d);
  for (const lm of (L?.level && spec.lightmapsLod?.[L.level]) || spec.lightmaps || []) {
    if (lm.vertex) continue;
    const l = bake(lm.map, (n) => (n >= 140000 ? ATLAS : rough(n, 3.6e6)));
    bake(lm.daylight?.map, (n) => (n && l.n ? (n < l.n * 0.6 ? l.t / 4 : l.t) : rough(n, 1.6e6)));
    bake((lm as Any).night?.map, (n) => rough(n, 1.6e6));
  }
  return Math.round(texels * (packed ? BLOCKS : PLAIN) + (light + lent) * PLAIN + tris * 40);
}

export function packs(ctx: Ctx) {
  try { return ctx.config.params?.get('bc') !== 'off' && !!ctx.renderer?.hasFeature?.('texture-compression-bc'); } catch { return false; }
}


const NEARBY = 60, YIELD_S = 6, REST_S = 4;

export function outsideBusy(ctx: Ctx): boolean {
  if (ctx.chunks?.settling) return true;
  const Q = (ctx.assets && streamFor(ctx)?.memory.queue) as { running?: Set<{ pri(): { lane: number; score: number } }>; waiting?: Set<{ pri(): { lane: number; score: number } }> } | undefined;
  if (Q?.running) {
    const near = scoreFor(NEARBY);
    let n = 0;
    for (const set of [Q.running, Q.waiting ?? []]) for (const j of set) {
      const p = j.pri();
      if (p.lane <= Lane.fill || (p.lane === Lane.refine && p.score >= near)) return true;
      if (++n > 64) break;
    }
  }
  return (ctx.services?.heroes?.stats?.().loading ?? 0) > 0;
}

export class Yield {
  private since = -1; private until = -1; private at = -Infinity; private busy = false;
  private ask: () => boolean; private most: number;
  constructor(ask: () => boolean, most = YIELD_S) { this.ask = ask; this.most = most; }
  waits(t: number) {
    if (t < this.until) return false;
    if (t - this.at >= 0.5) { this.at = t; try { this.busy = this.ask(); } catch { this.busy = false; } }
    if (!this.busy) { this.since = -1; return false; }
    if (this.since < 0) this.since = t;
    if (t - this.since < this.most) return true;
    this.since = -1; this.until = t + REST_S;
    return false;
  }
}

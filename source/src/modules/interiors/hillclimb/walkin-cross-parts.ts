
import type { AssetEntry } from '../../../core/assets.ts';
import type { Quality } from '../../../core/types.ts';
import type { Load } from '../hero.ts';
import type { Parts } from '../hero-parts.ts';
import { choose, cutsFor, HELD_MB, type Cut } from '../hero-parts-plan.ts';
import { levelOf, type HeroLevel, type HeroSpec, type Place } from '../hero-spec.ts';

type Soup = Pick<Load, 'v' | 'i' | 'boxes'>;
interface Slot { cut: Cut; got: object | null; failed: number }
interface Solid { boxes: Load['boxes']; mesh: { v: Float32Array; i: Uint32Array } }
type Inner = { [K in keyof Parts]: Parts[K] } & {
  spec: HeroSpec; slots: Slot[]; level: HeroLevel; gone: boolean; inside: boolean; solids: Map<Cut, Solid>;
  plan(l?: HeroLevel, at?: [number, number]): ReturnType<typeof choose>;
};
const inner = (p: Parts) => p as unknown as Inner;

const RETRY = 15;

const levelAt = (P: Inner, p: Pick<Place, 'level'>) => levelOf(P.spec, p.level) ?? P.spec.levels[0];

function due(P: Inner, l: HeroLevel, at?: [number, number]) {
  const { need, seen } = P.plan(l, P.winged ? at : undefined);
  return P.slots.filter((s) => need.has(s.cut) || seen.has(s.cut));
}

export function partsHere(load: Pick<Load, 'parts'>, p: Pick<Place, 'level'> & Partial<Pick<Place, 'at'>>): boolean {
  if (!load.parts) return true;
  const P = inner(load.parts);
  return !P.gone && due(P, levelAt(P, p), p.at).every((s) => s.got);
}

export function partsOf(load: Pick<Load, 'parts'>, p: Pick<Place, 'level'> & Partial<Pick<Place, 'at'>>): object[] {
  if (!load.parts) return [];
  const P = inner(load.parts);
  return due(P, levelAt(P, p), p.at).flatMap((s) => (s.got ? [s.got] : []));
}

export function partsKept(load: Pick<Load, 'parts'>, was: readonly object[] | undefined): boolean {
  if (!was?.length || !load.parts) return true;
  const P = inner(load.parts);
  return was.every((m) => P.slots.some((s) => s.got === m));
}

const merged = new WeakMap<object, { n: number; soup: Soup }>();
export function solidOf(load: Load): Soup {
  const all = load.parts && inner(load.parts).solids;
  if (!all?.size) return load;
  const had = merged.get(load);
  if (had?.n === all.size) return had.soup;
  const list = [...all.values()], meshes = [load, ...list.map((k) => k.mesh).filter((m) => m.i.length)];
  let soup: Soup = { v: load.v, i: load.i, boxes: [...load.boxes, ...list.flatMap((k) => k.boxes)] };
  if (meshes.length > 1) {
    const v = new Float32Array(meshes.reduce((n, m) => n + m.v.length, 0)), i = new Uint32Array(meshes.reduce((n, m) => n + m.i.length, 0));
    let nv = 0, ni = 0;
    for (const m of meshes) {
      v.set(m.v, nv);
      for (let k = 0; k < m.i.length; k++) i[ni + k] = m.i[k] + nv / 3;
      nv += m.v.length; ni += m.i.length;
    }
    soup = { v, i, boxes: soup.boxes };
  }
  merged.set(load, { n: all.size, soup });
  return soup;
}

export function firstShare(e: AssetEntry, spec: HeroSpec, q: Quality, n = spec.spawn?.level): number {
  const cuts = spec.parts?.length ? cutsFor(e, spec, q) : null, l = cuts && (levelOf(spec, n) ?? spec.levels[0]);
  if (!cuts || !l) return 1;
  const all = cuts.parts.reduce((s, c) => s + c.bytes, cuts.main.bytes);
  if (!all || !cuts.main.bytes || cuts.parts.some((c) => !c.bytes)) return 1;
  const { need, seen } = choose(spec, cuts, l, (HELD_MB[q] ?? HELD_MB.medium) * 1e6);
  return [...need, ...seen].reduce((s, c) => s + c.bytes, cuts.main.bytes) / all;
}

export type Brought = 'here' | 'coming' | 'failed';
interface Ask { level: HeroLevel; busy: boolean; done: boolean; failed: number }

export class Bringing {
  private asks = new WeakMap<Parts, Ask>();
  private clock: () => number;
  constructor(clock: () => number = () => performance.now() / 1000) { this.clock = clock; }

  busy(load: Pick<Load, 'parts'>) { return !!load.parts && !!this.asks.get(load.parts)?.busy; }
  failed(load: Pick<Load, 'parts'>, p: Pick<Place, 'level'>) {
    const a = load.parts && this.asks.get(load.parts);
    return !!a && !!a.failed && a.level === levelAt(inner(load.parts!), p) && this.clock() - a.failed < RETRY;
  }

  bring(load: Pick<Load, 'parts'>, p: Place, may = true): Brought {
    if (!load.parts) return 'here';
    const P = inner(load.parts), l = levelAt(P, p), a = this.asks.get(load.parts);
    if (P.gone || this.failed(load, p)) return 'failed';
    if (a?.busy) return 'coming';
    const here = partsHere(load, p);
    if (P.level === l && (here || (a?.done && a.level === l && P.holds(l.level, p.at)))) return 'here';
    if (!may) return here ? 'here' : 'coming';
    const ask: Ask = { level: l, busy: false, done: false, failed: 0 };
    this.asks.set(load.parts, ask);
    const wait = P.ready(p);
    if (!wait) { ask.done = true; return 'here'; }
    ask.busy = true;
    wait.then(() => { ask.busy = false; ask.done = true; }, () => { ask.busy = false; ask.failed = this.clock() || 1e-3; });
    return 'coming';
  }
}

export function freshen(load: Pick<Load, 'light' | 'parts'>, on: boolean) {
  type L = { fresh: boolean } | null;
  const pool = load.parts && (load.parts as unknown as { live?: { shares: Set<{ light: unknown }> } | null }).live;
  if (pool) { for (const s of pool.shares) if (s.light) (s.light as { fresh: boolean }).fresh = on; }
  else if (load.light) (load.light as unknown as NonNullable<L>).fresh = on;
}

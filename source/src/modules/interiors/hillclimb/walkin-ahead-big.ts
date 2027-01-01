
import type { AssetEntry } from '../../../core/assets.ts';
import { memcap, type Budget } from '../../../core/memcap/index.ts';
import type { Quality } from '../../../core/types.ts';
import type { Load } from '../hero.ts';
import { arriving, arrivingAt } from '../hero-parts.ts';
import { choose, cutsFor, HELD_MB, keeperFor, type Cut } from '../hero-parts-plan.ts';
import { levelOf, type HeroSpec, type Place } from '../hero-spec.ts';
import { foresee } from './walkin-ahead-cap.ts';
import type { Files } from './walkin-ahead-files.ts';
import type { Open, WalkIn } from './walkin-api.ts';
import { Bringing, firstShare, partsHere } from './walkin-cross-parts.ts';
import { estimateCost, HUGE, loadOf } from './walkin-survey.ts';

type Library = Parameters<typeof foresee>[0];


export interface Entry {
  level: number;
  cuts: Cut[];
  files: Record<string, string>;
  share: number;
  more: number;
  furniture: HeroSpec['furniture'];
}

const PART_SHARE = 0.7;
const GROWTH = 22;

export function entryOf(e: AssetEntry, spec: HeroSpec, q: Quality, level: number, at?: [number, number]): Entry | null {
  const C = spec.parts?.length ? cutsFor(e, spec, q) : null;
  if (!C) return null;
  const l = levelOf(spec, level) ?? spec.levels[0];
  if (!l) return null;
  const { need, seen } = choose(spec, C, l, (HELD_MB[q] ?? HELD_MB.medium) * 1e6, at);
  const cuts = [C.main, ...need, ...seen], share = firstShare(e, spec, q, l.level);
  const all = C.parts.reduce((n, c) => n + c.bytes, C.main.bytes);
  const more = C.main.bytes > 0 && C.parts.every((c) => c.bytes > 0) ? Math.max(0, (share * all) / C.main.bytes - 1) : 0;
  return { level: l.level, cuts, files: C.files, share, more, furniture: (spec.furniture ?? []).filter((f) => cuts.includes(keeperFor(C, f))) };
}

export function entryBytes(lib: Library, e: AssetEntry, spec: HeroSpec, q: Quality, packed: boolean, E: Entry) {
  const whole = foresee(lib, e, { ...spec, furniture: E.furniture }, q, packed), parts = E.cuts.slice(1);
  if (!parts.length) return whole;
  const own = foresee(lib, e, { lightmaps: spec.lightmaps, lightmapsLod: spec.lightmapsLod }, q, packed);
  return Math.round(whole + (E.more > 0 ? own * E.more * PART_SHARE : parts.reduce((n, c) => n + c.bytes, 0) * GROWTH));
}

export function entryFiles(E: Entry, f: Files): Files {
  const light = new Set(f.light), parts = E.cuts.slice(1);
  for (const c of parts) for (const lm of c.lightmaps) {
    if (lm.vertex) continue;
    for (const k of [lm.map, lm.daylight?.map, lm.night?.map]) if (k && E.files[k]) light.add(E.files[k]);
  }
  return { ...f, path: E.cuts[0].path, more: parts.map((c) => c.path).filter(Boolean), light: [...light] };
}

export function preloadFor(h: Open, at: Place | undefined) {
  if (!at || !h.spec.parts?.length) { h.preload(); return; }
  arriving.set(h.spec, at.level); arrivingAt.set(h.spec, at.at);
  try { h.preload(); } finally { arriving.delete(h.spec); arrivingAt.delete(h.spec); }
}

export class Arrival {
  private own = new Bringing();
  private w: WalkIn & { bringing?: Bringing };
  constructor(w: WalkIn) { this.w = w; }
  private get B() { return this.w.bringing ?? this.own; }
  busy(load: Load) { return !!load.parts && this.B.busy(load); }
  here(load: Load, at: Place | undefined, may: boolean) {
    if (!load.parts || !at) return true;
    const B = this.B;
    if (B.busy(load)) return false;
    if (partsHere(load, at)) return true;
    return B.bring(load, at, may) === 'here';
  }
}


export function isHeaviest(lib: Library | undefined, e: AssetEntry, spec: HeroSpec, E: Entry | null) {
  try {
    return loadOf(estimateCost(e, spec, (id) => lib?.get?.(id))) * (E?.share ?? 1) > HUGE;
  } catch { return false; }
}

const CPU = 0.8, GPU = 1.4;
const FILL = 0.96;
const BOTH = 0.92;

export const short = (B: Budget = memcap) => B.active && (B.level !== 'calm' || B.tight());

export function hasRoom(bytes: number, B: Budget = memcap) {
  if (!B.active) return true;
  if (B.phase === 'boot' || short(B)) return false;
  const u = B.measure(), L = B.limits, cpu = u.cpu + bytes * CPU, gpu = u.gpu + bytes * GPU;
  return cpu <= L.cpu.soft * FILL && gpu <= L.gpu.soft * FILL && cpu + gpu <= L.total * BOTH * FILL;
}

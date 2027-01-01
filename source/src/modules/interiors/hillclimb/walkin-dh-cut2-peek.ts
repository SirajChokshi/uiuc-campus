
import type { HeroSpec, Place } from '../hero-spec.ts';
import { host, peers, shiftOf, stats } from './walkin-dh-cut2.ts';

const copies = new WeakMap<HeroSpec, { dy: number; spec: HeroSpec }>();

export function unmoved(spec: HeroSpec, dy: number): HeroSpec {
  const had = copies.get(spec);
  if (had?.dy === dy) return had.spec;
  const p = <T extends Place>(q: T): T => ({ ...q, y: q.y - dy });
  const out: HeroSpec = {
    ...spec, origin: [spec.origin[0], spec.origin[1] - dy, spec.origin[2]], lift: spec.lift - dy,
    levels: spec.levels.map((l) => ({ ...l, y: l.y - dy, low: l.low - dy, rooms: l.rooms?.map((r) => ({ ...r, y: r.y - dy, spot: r.spot && p(r.spot) })) })),
    windows: spec.windows?.map((w) => ({ ...w, y: w.y - dy })),
    furniture: spec.furniture?.map(p),
    exits: spec.exits?.map((x) => ({ ...x, at: p(x.at), inside: p(x.inside) })),
    ...(spec.spawn && { spawn: p(spec.spawn) }),
  };
  copies.set(spec, { dy, spec: out });
  return out;
}

export function peekSpec<S extends HeroSpec | undefined>(whole: S, baked: (s: HeroSpec) => boolean, level?: number): S {
  if (!whole || !host.on) return whole;
  const spec = (level !== undefined && peers.levels?.specOn ? peers.levels.specOn(whole, level) : whole) as NonNullable<S>;
  const dy = shiftOf(spec);
  if (!dy) return spec;
  try {
    if (baked(spec)) return spec;
    const was = unmoved(spec, dy);
    if (!baked(was)) return spec;
    stats.peeks++; apart.set(was, dy);
    return was as S;
  } catch (e) { console.warn('[walkin] peek', e); return spec; }
}

const APART = 0.1;
const apart = new WeakMap<HeroSpec, number>();
export const keepsWindows = (spec: HeroSpec) => Math.abs(apart.get(spec) ?? 0) > APART;

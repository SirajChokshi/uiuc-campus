
import { resolveBake, type HifiSpec } from '../hifi-spec.ts';
import { fileRanks, inOrder, namedBy, RANK, storeysFrom, type Entry } from './file-order.ts';

type V3 = { x: number; y: number; z: number };
export interface OrderedHome {
  readonly entry: { path: string; lods?: readonly { path?: string }[] };
  readonly spec: { inside: { p: readonly number[] }; entrances: readonly { p: readonly number[] }[]; floors: readonly { level: number; node: string; y: number }[] };
  readonly here?: { s: { level: number } } | null;
  readonly dressing?: { spec: HifiSpec } | null;
  L(v: V3): readonly number[];
}

const pathsOf = (e: OrderedHome['entry']) => { const l = (e.lods ?? []).map((x) => x.path).filter((p): p is string => !!p); return l.length ? l : [e.path]; };

export function entryOf(h: OrderedHome, p?: V3 | null, extra: readonly string[] = []): Entry {
  const { spec } = h;
  let at: readonly number[] = spec.inside.p;
  if (p) {
    const q = h.L(p);
    if (h.here) at = q;
    else {
      let best = Infinity;
      for (const e of spec.entrances) { const d = Math.hypot(e.p[0] - q[0], e.p[2] - q[2]); if (d < best) { best = d; at = e.p; } }
    }
  }
  const level = h.here?.s.level ?? spec.floors.slice().reverse().find((f) => at[1] > f.y - 0.5)?.level ?? spec.floors[0]?.level ?? 0;
  const storeys = storeysFrom(spec.floors, level);
  const list: Entry['extra'] = [], b = h.dressing?.spec;
  if (b?.collider) list.push({ file: b.collider });
  for (const [node, v] of Object.entries(b?.bake.by ?? {})) {
    const storey = storeys.find((s) => node.startsWith(s)) ?? storeys[0] ?? '';
    for (const file of Object.values(resolveBake(b!.bake, v)?.maps ?? {})) list.push({ file, storey });
  }
  for (const file of extra) if (!list.some((x) => x.file === file)) list.push({ file });
  return { at, storeys, extra: list };
}

export function homeRanks(h: OrderedHome, g: unknown, o: { p?: V3 | null; extra?: readonly string[]; middle?: unknown } = {}): Map<string, number> {
  const paths = pathsOf(h.entry), out = new Map<string, number>();
  if (o.middle && paths.length > 2) {
    out.set(paths[1], RANK.head);
    for (const f of namedBy(paths[1], o.middle)) out.set(f, RANK.middle);
  }
  for (const [f, r] of fileRanks(paths[0], g, entryOf(h, o.p, o.extra))) if (!out.has(f)) out.set(f, r);
  return out;
}

export const homeOrder = (h: OrderedHome, g: unknown, o: { p?: V3 | null; extra?: readonly string[]; middle?: unknown } = {}) => {
  const r = homeRanks(h, g, o);
  return inOrder([...r.keys()], r);
};

export function companionsInOrder(h: OrderedHome, extra: readonly string[], p?: V3 | null): string[] {
  if (!h.spec?.floors?.length || !h.spec.inside) return [...extra];
  const e = entryOf(h, p, extra), ranks = new Map<string, number>();
  for (const x of e.extra) {
    const r = x.storey === undefined ? -1 : Math.max(0, e.storeys.indexOf(x.storey));
    ranks.set(x.file, Math.min(r, ranks.get(x.file) ?? Infinity));
  }
  return inOrder(extra, ranks);
}

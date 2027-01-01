
import type { Any } from './api.ts';

export interface Thin {
  models: number;
  heroes: number;
  facades: boolean;
}

const tris = (cs: Any[]) => cs.reduce((s, c) => s + (c.tris ?? 0), 0);
const raw = (p: Any) => p.raw ?? p.len ?? 0;

export interface Handover { was: number; at: number; first: boolean }

export function thin(layers: Any[], o: Thin, lod = 1): Map<Any, Handover> {
  const open = new Map<Any, Handover>();
  for (const L of layers) {
    const cells: Any[] = (L.cells ?? []).filter((c: Any) => c.len > 0);
    if (o.heroes < 1) {
      const by = new Map<string, [Any[], Any[]]>();
      for (const c of cells) {
        const m = /^(.+)\.([01])$/.exec(String(c.id ?? ''));
        if (!m || c.tier !== (m[2] === '0' ? 'near' : 'mid')) continue;
        (by.get(m[1]) ?? by.set(m[1], [[], []]).get(m[1])!)[+m[2]].push(c);
      }
      for (const [a, b] of by.values()) {
        if (!a.length || !b.length || tris(b) >= tris(a)) continue;
        if ([...a, ...b].some((c) => c.x !== a[0].x || (c.cz ?? c.z) !== (a[0].cz ?? a[0].z)) || a.some((c) => c.reach !== a[0].reach)) continue;
        const was = a[0].reach;
        const at = Math.min(was, Math.max(24 * lod, was * o.heroes));
        if (!(at < was)) continue;
        for (const c of a) { c.reach = Math.min(was, at / Math.max(1, lod) + 4); open.set(c, { was, at, first: true }); }
        for (const c of b) open.set(c, { was, at, first: false });
      }
    }
    if (o.facades && L.bldg) {
      const a = cells.filter((c) => c.tier === 'full'), b = cells.filter((c) => c.tier === 'near');
      const have = new Set(b.flatMap((c) => (c.objects ?? []).map((r: Any) => r[0])));
      if (a.length && b.length && a.every((c) => c.objects?.length && c.objects.every((r: Any) => have.has(r[0])))) {
        for (const c of a) c.len = 0;
        for (const c of b) open.set(c, { was: Infinity, at: 0, first: false });
      }
    }
    if (o.models > 0) models(L.models ?? [], o.models);
  }
  return open;
}

function models(list: Any[], least: number) {
  const by = new Map<string, Any[]>();
  const swap = (l: Any, next: Any) => ({ ...next, near: l.near ?? 0, far: l.far, thin: true });
  for (const m of list) {
    const V: Any[] = m.levels ?? [];
    if (!V.length) continue;
    if (V.length > 1 && !(V[0].near > 0) && V[0].tris >= least && V[1].tris < V[0].tris && Math.abs((V[1].near ?? 0) - V[0].far) < 1) {
      m.levels = [swap(V[1], V[1]), ...V.slice(2)]; m.levels[0].near = 0;
      continue;
    }
    if (m.name) (by.get(m.name) ?? by.set(m.name, []).get(m.name)!).push(m);
  }
  for (const ms of by.values()) {
    const first = ms.filter((m) => !(m.levels[0].near > 0));
    if (first.length !== 1 || first[0].levels.length !== 1) continue;
    const l = first[0].levels[0];
    if (!(l.tris >= least) || !(l.far > 0)) continue;
    const next = ms.filter((m) => m.levels[0].near > 0 && m.levels[0].near <= l.far + 0.5).sort((a, b) => a.levels[0].near - b.levels[0].near);
    if (!next.length || (next[1] && next[1].levels[0].near === next[0].levels[0].near)) continue;
    const n = next[0].levels[0];
    if (n.tris < l.tris && raw(n) < raw(l)) first[0].levels = [swap(l, n)];
  }
}

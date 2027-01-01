
import type { Area, Bounds, Prop, XZ } from '../../core/data.ts';
import { triangulate, type Zone } from './areas.ts';
import type { Patch } from './grounds.ts';
import type { Model } from './model.ts';
import { surf, surfaceOf } from './surfaces.ts';
import { PolyIndex, area, bbox, cleanRing, inPoly, inRing, segX } from './util.ts';

const TAG = 'campus_site';

export const carry = (id: string, polygon: XZ[][], surface: string, order: number, over?: boolean): Area => ({ id, kind: 'other', polygon, tags: { [TAG]: `${surface}|${order}|${over ? 1 : ''}` } });

const FELLED = 'campus_felled';
export const fell = (p: Prop): Prop => ({ ...p, tags: { ...p.tags, [FELLED]: 'yes' } });
export const isFelled = (p: Prop) => p.tags?.[FELLED] !== undefined;

export function settlePaving(M: Model) {
  const list: { a: Area; surface: string; order: number; over: boolean }[] = [];
  for (const a of M.input.areas) {
    const t = a?.tags?.[TAG];
    if (t === undefined) continue;
    const [surface, order, over] = t.split('|');
    list.push({ a, surface, order: +order, over: over === '1' });
  }
  if (!list.length) return;
  const mine: Zone[] = list.sort((p, q) => p.order - q.order).map(({ a, surface, order }, i) => {
    const poly = a.polygon.map(cleanRing), b = bbox(poly[0]), s = surfaceOf(surface, surf('concrete'));
    const patch: Patch = { id: a.id, polygon: poly, clear: true, surface, border: 0, order };
    return { a: { id: `patch:${a.id}`, kind: 'plaza', polygon: poly, tags: { surface } }, poly, b, size: Math.abs(area(poly[0])), s, pri: 6.4 + i * 1e-4, lift: 0.018 + order * 0.002, water: false, level: NaN,
      hard: s.key !== 'mulch', sport: '', patch, index: new PolyIndex(poly, b.minZ, b.maxZ),
      box: { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, ux: 1, uz: 0, hl: (b.maxX - b.minX) / 2, hw: (b.maxZ - b.minZ) / 2 } };
  });
  const seated: [{ y: number; x: number; z: number }, number][] = [];
  for (const it of [...M.F.items, ...M.F.poles, ...M.F.peds]) if (mine.some(({ b, poly }) => it.x >= b.minX && it.x <= b.maxX && it.z >= b.minZ && it.z <= b.maxZ && inPoly(poly, it.x, it.z))) seated.push([it, M.ground(it.x, it.z, -1e9).y]);
  for (const z of mine) if (z.patch!.id.startsWith('herowalk:')) z.box = undefined;
  for (const z of mine) { M.zones.list.push(z); M.zones.grid.addB(z, z.b); M.patches.push(z.patch!); }
  const crosses = (r: XZ[], q: XZ[]) => r.some((c, i) => q.some((o, j) => segX(c, r[(i + 1) % r.length], o, q[(j + 1) % q.length])));
  mine.forEach((z, i) => {
    const cut: XZ[][] = [], fill: XZ[][] = [];
    for (const u of mine.slice(i + 1)) {
      const r = u.poly[0];
      if (u.patch!.order <= z.patch!.order || u.b.minX < z.b.minX || u.b.maxX > z.b.maxX || u.b.minZ < z.b.minZ || u.b.maxZ > z.b.maxZ) continue;
      if (!inPoly(z.poly, ...r[0]) || [...z.poly, ...cut].some((q) => crosses(r, q) || inRing(r, ...q[0]))) continue;
      cut.push(r); fill.push(...u.poly.slice(1));
    }
    if (!cut.length) return;
    const t = (z.tri = triangulate([...z.poly, ...cut]));
    for (const r of fill) { const f = triangulate([r]), n = t.pts.length; t.pts.push(...f.pts); t.idx.push(...f.idx.map((k) => k + n)); }
  });
  for (const [it, y] of seated) it.y += M.ground(it.x, it.z, -1e9).y - y;
  const open: { b: Bounds; poly: XZ[][] }[] = mine.filter((_, i) => list[i].over);
  if (!open.length) return;
  const cover = (x: number, y: number) => open.some((z) => x >= z.b.minX && x <= z.b.maxX && y >= z.b.minZ && y <= z.b.maxZ && inRing(z.poly[0], x, y));
  for (const st of M.L.streets) {
    const e = st.e, was = st.vis;
    if (e.cls !== 'walk' || !was?.length || st.prof || e.kind === 'steps' || e.bridge) continue;
    const pts = e.line.p;
    if (!open.some(({ b }) => pts.some(([x, z], i) => i > 0 && Math.max(x, pts[i - 1][0]) >= b.minX && Math.min(x, pts[i - 1][0]) <= b.maxX && Math.max(z, pts[i - 1][1]) >= b.minZ && Math.min(z, pts[i - 1][1]) <= b.maxZ))) continue;
    const k = Math.min(e.hw * 0.8, 2.4), under = (s: number) => cover(...e.line.pt(s)) && cover(...e.line.pt(s, -k)) && cover(...e.line.pt(s, k));
    let cut = false;
    const now = was.flatMap(([a, b]) => {
      const out: [number, number][] = [], n = Math.max(1, Math.ceil((b - a) / 0.75));
      let from = a, prev = a, on = under(a);
      cut ||= on;
      for (let i = 1; i <= n; i++) {
        const s = a + ((b - a) * i) / n, here = under(s);
        if (here !== on) {
          let lo = prev, hi = s;
          for (let j = 0; j < 6; j++) { const m = (lo + hi) / 2; if (under(m) === on) lo = m; else hi = m; }
          if (here) { if (hi - from > 0.3) out.push([from, hi]); } else from = lo;
          on = here; cut = true;
        }
        prev = s;
      }
      if (!on && (b - from > 0.3 || from === a)) out.push([from, b]);
      return out;
    });
    if (!cut) continue;
    if (!M.fronts.hidden.has(st)) M.fronts.hidden.set(st, was);
    st.vis = now;
  }
}

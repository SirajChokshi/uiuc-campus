import type { Area, Road, WorldData, XZ } from '../../../../core/data.ts';
import { creekOwns } from '../../creek/seams-creek-spans.ts';
import type { Edge } from '../../graph.ts';
import type { Layout, Street } from '../../layout.ts';
import { Line, area, bbox, clamp, cleanRing, dist, lerp, segX } from '../../util.ts';

const GAP = 12;
const BERM = 2.2;
const APPROACH = 60;
const SHOULDERS = 36;
const LEAST = 2.2, MOST = 3;
const GRADE = 0.03;
export const SPAN = 'stream_span';

const round = (p: XZ): XZ => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
const isStream = (a: Area) => a?.kind === 'water' && a.polygon?.length === 1 && a.polygon[0].length > 3 && /stream|river|ditch|canal/.test(a.tags?.waterway ?? a.tags?.water ?? '');

interface Mouth { a: Area; ring: XZ[]; i: number; c: XZ; w: number; s: number; o: number }

function mouth(a: Area, ring: XZ[], L: Line): Mouth | null {
  let best: Mouth | null = null;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], w = dist(p, q);
    if (w < 1.5 || w > 10) continue;
    const c: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], [s, d, o] = L.project(c[0], c[1]);
    if (d > GAP || d < 1 || (best && d >= Math.abs(best.o))) continue;
    const [, , dx, dz] = L.at(s);
    if (Math.abs((q[0] - p[0]) * dx + (q[1] - p[1]) * dz) / w < 0.7) continue;
    const n0 = ring[(i + ring.length - 1) % ring.length], n1 = ring[(i + 2) % ring.length];
    if (L.project(n0[0], n0[1])[1] < d + 1 || L.project(n1[0], n1[1])[1] < d + 1) continue;
    best = { a, ring, i, c, w, s, o };
  }
  return best;
}

export function spanStreams(data: WorldData, owned: (id: string) => boolean = () => false) {
  const roads = data.roads;
  if (!roads || !data.areas || data.manifest?.fixture || roads.some((r) => r?.tags?.[SPAN])) return;
  const tracks = roads.filter((r) => r?.kind === 'rail' && r.points?.length > 1 && !r.bridge && !r.tunnel && !r.layer);
  if (!tracks.length) return;
  const streams = data.areas.filter((a) => isStream(a) && !owned(a.id)).map((a) => { const ring = cleanRing(a.polygon[0]); return { a, ring, b: bbox(ring) }; });
  const cut = new Map<Road, Road[]>(), joined = new Map<Area, Area>();
  for (const r of tracks) {
    const L = new Line(r.points), B = bbox(r.points);
    const mouths: Mouth[] = [];
    for (const { a, ring, b } of streams) {
      if (joined.has(a) || b.minX > B.maxX + GAP || b.maxX < B.minX - GAP || b.minZ > B.maxZ + GAP || b.maxZ < B.minZ - GAP) continue;
      const m = mouth(a, ring, L);
      if (m) mouths.push(m);
    }
    mouths.sort((p, q) => p.s - q.s);
    const spans: [number, number][] = [];
    for (const A of mouths) {
      if (A.o > 0) continue;
      const C = mouths.find((m) => m.o > 0 && m.a !== A.a && Math.abs(m.s - A.s) < 8 && (m.a.name ?? '') === (A.a.name ?? ''));
      if (!C) continue;
      const P = [A.ring[A.i], A.ring[(A.i + 1) % A.ring.length]], Q = [C.ring[C.i], C.ring[(C.i + 1) % C.ring.length]];
      if (segX(P[0], Q[0], P[1], Q[1]) || dist(P[0], Q[0]) + dist(P[1], Q[1]) > dist(P[0], Q[1]) + dist(P[1], Q[0])) Q.reverse();
      const ss = [...P, ...Q].map((p) => L.project(p[0], p[1])[0]);
      const at = [0, 1].map((k) => lerp(ss[k], ss[k + 2], -A.o / (C.o - A.o)));
      const mid = (at[0] + at[1]) / 2, half = clamp(Math.abs(at[1] - at[0]) / 2 + BERM, 3.5, 7);
      if (mid - half < APPROACH + 10 || mid + half > L.len - APPROACH - 10 || spans.some(([, e]) => mid - half - e < 2 * APPROACH + 10)) continue;
      const into = (k: number): XZ => { const l = dist(P[k], Q[k]) || 1; return round([Q[k][0] + ((Q[k][0] - P[k][0]) / l) * 1, Q[k][1] + ((Q[k][1] - P[k][1]) / l) * 1]); };
      const ring = [...A.ring.slice(0, A.i + 1), into(0), into(1), ...A.ring.slice(A.i + 1)];
      if (Math.abs(area(ring)) <= Math.abs(area(A.ring))) continue;
      joined.set(A.a, { ...A.a, polygon: [ring] });
      spans.push([mid - half, mid + half]);
    }
    if (!spans.length) continue;
    const stops = [0, ...spans.flatMap(([a, b]) => [a - APPROACH, a, b, b + APPROACH]), L.len];
    cut.set(r, stops.slice(1).map((s1, i) => {
      const points = L.slice(stops[i], s1).map(round);
      if (i === 0) points[0] = r.points[0];
      if (i === stops.length - 2) points[points.length - 1] = r.points[r.points.length - 1];
      const piece: Road = { ...r, points, id: i ? `${r.id}^s${i}` : r.id, from: i ? `${r.id}^s${i}` : r.from, to: i < stops.length - 2 ? `${r.id}^s${i + 1}` : r.to };
      if (i % 4 === 2) Object.assign(piece, { bridge: true, layer: 1, tags: { ...r.tags, [SPAN]: 'yes' } });
      return piece;
    }));
  }
  if (!cut.size) return;
  data.roads = roads.flatMap((r) => cut.get(r) ?? [r]);
  data.areas = data.areas.map((a) => joined.get(a) ?? a);
}

export function gradeSpans(L: Layout) {
  const g = (e: Edge, s: number) => L.t.at(...e.line.pt(s));
  for (const st of L.streets) {
    const e = st.e;
    if (!e.tags[SPAN] || !e.bridge || e.hidden) continue;
    const sides = [e.a, e.b].map((n) => ({ n, o: n.edges.find((q) => q !== e && q.cls === 'rail' && !q.bridge) }));
    if (sides.some((q) => !q.o)) continue;
    const along = (k: number, d: number) => { const { n, o } = sides[k]; return o!.a === n ? d : o!.line.len - d; };
    let low = Infinity, top = -Infinity;
    for (let s = 0; s <= e.line.len; s += 0.5) low = Math.min(low, g(e, s));
    for (const k of [0, 1]) for (let d = 0; d <= Math.min(SHOULDERS, sides[k].o!.line.len); d += 2) top = Math.max(top, g(sides[k].o!, along(k, d)));
    const y = clamp(top, low + LEAST, low + MOST);
    const lay = (q: Street, f: (s: number) => number) => {
      const N = Math.max(2, Math.ceil(q.e.line.len / 2) + 1);
      q.prof = Float32Array.from({ length: N }, (_, i) => { const s = (i / (N - 1)) * q.e.line.len; return Math.max(g(q.e, s), f(s)); });
    };
    lay(st, () => y);
    for (const { n, o } of sides) {
      const q = L.streets[o!.i], len = o!.line.len;
      lay(q, (s) => { const d = o!.a === n ? s : len - s; return Math.min(y - GRADE * d, g(o!, s) + (len - d) * 0.1); });
    }
  }
}

export function prepareSpans(data: WorldData, _entries: unknown, params: URLSearchParams) {
  if (!params.has('raw')) spanStreams(data, creekOwns);
}

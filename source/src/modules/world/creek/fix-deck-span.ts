
import type { Road, WorldData, XZ } from '../../../core/data.ts';
import { dist, inPoly, lerp, segDist } from '../util.ts';

const SPANS = [{ way: 'osm:way/512991575#0', far: 'osm:way/563123925#0' }];
const BEARING = 1.2;
const MOST = 8;

const guessed = (r: Road) => r.tags?.connector === 'inferred';

export function spanCreekFragments(data: WorldData, _entries: unknown, params: URLSearchParams) {
  if (params.has('raw') || data.manifest?.fixture || !data.roads || !data.areas) return;
  for (const { way, far } of SPANS) {
    const roads = data.roads, deck = roads.find((r) => r?.id === way), target = roads.find((r) => r?.id === far);
    if (!deck?.bridge || deck.points?.length !== 2 || !deck.from || !deck.to || !target?.from || !target.to) continue;
    const [a, b] = deck.points, len = dist(a, b);
    if (len > 4) continue;
    const water = data.areas.filter((q) => q?.kind === 'water' && q.polygon?.[0]?.length >= 3 && q.polygon[0].some((p) => dist(p, a) < 60)).map((q) => q.polygon);
    const wet = (p: XZ) => water.some((q) => inPoly(q, p[0], p[1]));
    if (!wet(a) || !wet(b)) continue;
    const at = (id: string) => roads.filter((r) => r !== deck && (r?.from === id || r?.to === id));
    const before = at(deck.from), after = at(deck.to);
    if (before.length || after.length !== 1 || !guessed(after[0]) || after[0].points.length !== 2) continue;
    const link = after[0], fwd = link.from === deck.to, anchor = link.points[fwd ? 1 : 0];

    const mid: XZ = [lerp(a[0], b[0], 0.5), lerp(a[1], b[1], 0.5)];
    let k = -1;
    target.points.forEach((p, i) => { if (i > 0 && i < target.points.length - 1 && (k < 0 || dist(p, mid) < dist(target.points[k], mid))) k = i; });
    if (k < 0 || dist(target.points[k], mid) > 16) continue;
    const join = target.points[k], full = dist(join, anchor), u: XZ = [(anchor[0] - join[0]) / full, (anchor[1] - join[1]) / full];
    const c = (mid[0] - join[0]) * u[0] + (mid[1] - join[1]) * u[1], P = (s: number): XZ => [join[0] + u[0] * s, join[1] + u[1] * s];
    if (!wet(P(c))) continue;
    const hw = deck.width / 2, damp = (s: number) => [-hw, 0, hw].some((o) => { const p = P(s); return wet([p[0] - u[1] * o, p[1] + u[0] * o]); });
    let s0 = c, s1 = c;
    while (damp(s0) && c - s0 < MOST) s0 -= 0.1;
    while (damp(s1) && s1 - c < MOST) s1 += 0.1;
    s0 -= BEARING; s1 += BEARING;
    if (s0 < target.width / 2 + 0.5 || full - s1 < 2) continue;
    const w0 = P(s0), w1 = P(s1), node = `${deck.from}-far`;
    if (roads.some((r) => r !== deck && r !== link && r !== target && r?.points?.some((p, i) => i > 0 && [w0, P(c), w1].some((q) => segDist(q[0], q[1], r.points[i - 1], p) < 3)))) continue;

    const walk: Road = { ...link, id: `${link.id}-far`, points: [join, w0], from: node, to: deck.from };
    data.roads = roads.flatMap((r): Road[] => {
      if (r === deck) return [{ ...r, points: [w0, w1] }];
      if (r === link) return [{ ...r, points: fwd ? [w1, anchor] : [anchor, w1] }];
      if (r === target) return [{ ...r, id: `${r.id}~0`, points: r.points.slice(0, k + 1), to: node }, { ...r, points: r.points.slice(k), from: node }];
      return [r];
    });
    data.roads.push(walk);
  }
}

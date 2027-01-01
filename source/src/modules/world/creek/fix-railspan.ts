
import type { Road, WorldData, XZ } from '../../../core/data.ts';
import { dist, edgeDist, inPoly } from '../util.ts';

const SPANS = [{ way: 'osm:way/737691333#0', creek: 'osm:way/1528926494' }];
const DECK = 3.4, FOOT = 5.5;
const BEARING = 1.5, FILL = 8;
const MOST = 14;

export function extendRailSpan(data: WorldData, _entries: unknown, params: URLSearchParams) {
  if (params.has('raw') || data.manifest?.fixture || !data.roads || !data.areas) return;
  for (const { way, creek } of SPANS) {
    const deck = data.roads.find((r) => r?.id === way), water = data.areas.find((a) => a?.id === creek)?.polygon;
    if (!deck?.bridge || deck.points?.length !== 2 || !deck.to || !water || !((water[0]?.length ?? 0) >= 3)) continue;
    const next = data.roads.filter((r) => r !== deck && (r?.from === deck.to || r?.to === deck.to));
    if (next.length !== 1 || next[0].kind !== 'rail' || next[0].bridge || !(next[0].points?.length >= 2)) continue;
    const track = next[0], fwd = track.from === deck.to, k = fwd ? 0 : track.points.length - 1;
    const a = track.points[k], b = track.points[fwd ? 1 : k - 1], len = dist(a, b);
    if (dist(a, deck.points[1]) > 0.2 || len < MOST + FILL + 10) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    const P = (s: number, o = 0): XZ => [a[0] + ux * s - uz * o, a[1] + uz * s + ux * o];
    const wet = (s: number, w: number) => { for (let o = -w; o <= w + 1e-6; o += w / 6) if (inPoly(water, ...P(s, o))) return true; return false; };
    if (!wet(0, DECK) && edgeDist(water, a[0], a[1]) > DECK) continue;
    let s = 0;
    const clear = (at: number) => { for (let d = -BEARING; d <= FILL; d += 0.5) if (wet(at + d, d < 0 ? DECK : FOOT)) return false; return true; };
    while (s < MOST && !clear(s)) s += 0.5;
    if (!clear(s) || s === 0) continue;
    const end = P(s);
    data.roads = data.roads.map((r): Road => r === deck ? { ...r, points: [r.points[0], end] } : r === track ? { ...r, points: r.points.map((p, i) => (i === k ? end : p)) } : r);
  }
}

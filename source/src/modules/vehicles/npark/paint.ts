
import type { Road } from '../../../core/data.ts';

type Tags = Record<string, string>;
type Hand = 'left' | 'right';

export interface CurbLine {
  kind: 'edge' | 'bay' | 'bike';
  at: number;
  half: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const RANK: Record<string, number> = { primary: 6, secondary: 5, tertiary: 4, busway: 3, residential: 3 };
const HANDS: readonly Hand[] = ['left', 'right'];

const sided = (t: Tags, key: string, side: Hand) => t[`${key}:${side}`] ?? t[`${key}:both`];
const bayOf = (t: Tags, side: Hand) => {
  const v = sided(t, 'parking', side) ?? sided(t, 'parking:lane', side);
  return !!v && !/^(no|separate|fire_lane)|diagonal|perpendicular/.test(v);
};
const bikeOf = (t: Tags, side: Hand) => {
  const v = sided(t, 'cycleway', side) ?? (t['cycleway:left'] || t['cycleway:right'] ? '' : t.cycleway ?? '');
  return /lane|track|advisory/.test(v) && !/shared/.test(v);
};
const bufferOf = (t: Tags, side: Hand) => {
  if (/track/.test(sided(t, 'cycleway', side) ?? t.cycleway ?? '')) return 1.2;
  const how = t[`cycleway:${side}:lane`] ?? t['cycleway:both:lane'] ?? t['cycleway:lane'] ?? '', buf = t[`cycleway:${side}:buffer`] ?? t['cycleway:both:buffer'] ?? '';
  return how === 'buffered' || (buf && buf !== 'no') ? 0.9 : 0;
};

function paint(r: Road): [CurbLine | null, CurbLine | null] {
  const t = r.tags ?? {}, rank = RANK[r.kind] ?? 0;
  if (!rank || !(r.width > 0) || /dirt|gravel|unpaved|grass/.test(r.surface ?? t.surface ?? '')) return [null, null];
  const hw = clamp(r.width, 2.5, 40) / 2, W = hw * 2, room = r.oneway ? W : hw;
  const own = ['cycleway:left', 'cycleway:right', 'cycleway:both', 'cycleway'].some((k) => t[k] !== undefined);
  const wants = own ? HANDS.map((h) => bikeOf(t, h)) : [!r.oneway, true];
  if (own && r.oneway && t.cycleway && !t['cycleway:left']) wants[0] = false;
  const bikes = r.bikeLane ?? (wants.some(Boolean) && own);
  const total = Math.max(1, Math.round(Number(r.lanes) || Number(t.lanes) || 2));
  const fit = (n: number) => clamp(n, 1, clamp(Math.floor((room + 0.4) / 2.6), 1, 5));
  const per = (k: string) => fit(Number(t[k]) > 0 ? Number(t[k]) : Math.max(1, Math.floor(total / 2)));
  const lanes = r.oneway ? [fit(total), fit(total)] : [per('lanes:backward'), per('lanes:forward')];
  const n = Math.max(lanes[0], lanes[1]);
  const shared = !r.oneway && Number(t['lanes:both_ways']) > 0 && hw >= (n + 0.5) * 2.6 - 0.2, each = shared ? n + 0.5 : n;
  const lw = Math.max(2.6, Math.min(clamp((room - (bikes ? 1.5 : 0)) / each, 2.7, 3.5), room / each + 0.3));

  const out: [CurbLine | null, CurbLine | null] = [null, null], edges = [0, 0];
  let bays = 0, biked = false;
  for (const i of [0, 1]) {
    const edge = (edges[i] = (shared ? lw / 2 : 0) + (r.oneway ? n / 2 : lanes[i]) * lw), car = edge - lw / 2;
    const lane = !!bikes && wants[i];
    const clear = car + (r.bikeLane && (!r.oneway || i) ? Math.min(2.8, hw - 0.05 - car) : r.bikeLane ? 1.5 : 1.25);
    const bay = bayOf(t, HANDS[i]) && hw - 1.94 >= clear;
    if (bay) bays++;
    let bike: { inner: number; w: number } | null = null;
    if (lane && bay) {
      const limit = Math.max(clear, hw - 2.2) - 0.05, inner = Math.min(edge, Math.max(car + 1.2, limit - 1.5)), w = Math.min(1.8, limit - inner);
      if (w >= 1.0) bike = { inner, w };
    } else if (lane && hw - edge >= 1.0) {
      const avail = hw - edge - 0.25, gap = clamp(avail - 1.6, 0, bufferOf(t, HANDS[i]));
      bike = gap > 0.4 ? { inner: edge + gap, w: Math.min(1.8, avail - gap) } : { inner: edge, w: Math.min(1.8, avail) };
    }
    if (bike) { biked = true; edges[i] = bike.inner; out[i] = { kind: bay ? 'bay' : 'bike', at: bike.inner + bike.w, half: 0.06 }; }
    else if (bay) out[i] = { kind: 'bay', at: clamp(edge + 0.1, hw - 2.4, hw - 2.1), half: 0.05 };
  }
  const marked = t.lane_markings !== 'no' && (t.lane_markings === 'yes' || shared || rank >= 4 || (total >= 3 || W - 2.4 * bays >= 10 || (biked && !bays) || r.kind === 'busway'));
  if (marked && (rank >= 5 || hw - Math.max(edges[0], edges[1]) > 1.5)) {
    for (const i of [0, 1]) if (!out[i] && hw - edges[i] >= 0.5) out[i] = { kind: 'edge', at: edges[i], half: 0.06 };
  }
  return out;
}

const known = new WeakMap<Road, [CurbLine | null, CurbLine | null]>();
export function curbLine(r: Road, side: number): CurbLine | null {
  let l = known.get(r);
  if (!l) known.set(r, (l = paint(r)));
  return l[side < 0 ? 0 : 1];
}

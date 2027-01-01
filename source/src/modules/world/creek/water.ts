import { CHANNEL_SUPPORT, type Channel as Drawn, type Station, type Step } from '../realism/water-channel-api.ts';
import { area, clamp, lerp, segX } from '../util.ts';
import { RIM, SHORE, across, course, depthOf, sections, stretchesOf, type Section, type Stretch } from './course.ts';
import { PINS, type Pin } from './pins.ts';
import { Run } from './run.ts';
import type { EdgeKind, Mode, Segment, XZ } from './types.ts';

export type Edge = EdgeKind;
export type ChannelMode = 'water' | 'clear' | 'bare';
export type Channel = Omit<Drawn, 'mode'> & { mode?: ChannelMode };
export type { Station, Step };

export const gate = { lowered: (CHANNEL_SUPPORT as number) >= 1, support: CHANNEL_SUPPORT as number };
export const WATER_DRAWS = { modes: gate.support >= 2, steps: gate.support >= 3, rocks: gate.support >= 3, covers: gate.support >= 3 };

export const modeOf = (seg: Segment): Mode => ((seg.mode ?? 'lowered') === 'lowered' && gate.lowered ? 'lowered' : 'grade');

const pinsMade = new WeakMap<Segment, { pin: Pin; seg: Segment }>();
export function pinned(key: string, seg: Segment, pins: Record<string, Pin> = PINS): Segment {
  const pin = pins[key];
  if (!seg || !pin) return seg;
  let had = pinsMade.get(seg);
  if (!had || had.pin !== pin) pinsMade.set(seg, (had = { pin, seg: pin === 'off' ? { active: false } : { ...seg, mode: pin } }));
  return had.seg;
}

let known: Record<string, Segment> = {};
export const knowSegments = (reg: Record<string, Segment>) => { known = reg; };
const liveAt = (S: Stretch): [boolean, boolean] => [S.prev, S.next].map((n) => { const q = n && known[n.key] && pinned(n.key, known[n.key]); return !!q?.active && modeOf(q) === 'lowered'; }) as [boolean, boolean];

export const OVERLAP = 0.5;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const pt = (p: XZ): XZ => [r3(p[0]), r3(p[1])];

export function channelOf(S: Stretch, seg: Segment, secs: Section[] = sections(S, seg, 'lowered')): Channel {
  const r = S.reach, n = secs.length;
  const side = (q: Section, k: number, o: number, along = 0): XZ => {
    const p = across(q.st, k ? o : -o);
    return pt([p[0] + q.st.nz * along, p[1] - q.st.nx * along]);
  };
  const ring = (off: (q: Section, k: number) => number, e0: number, e1: number) => {
    const L: XZ[] = [], R: XZ[] = [];
    const add = (q: Section, a: number) => { L.push(side(q, 0, off(q, 0), a)); R.push(side(q, 1, off(q, 1), a)); };
    if (e0) add(secs[0], -e0);
    for (const q of secs) add(q, 0);
    if (e1) add(secs[n - 1], e1);
    const out = [...R, ...L.reverse()];
    return area(out) < 0 ? out.reverse() : out;
  };
  const e0 = S.prev ? OVERLAP : 0, e1 = S.next ? OVERLAP : 0;
  const outline = ring((q, k) => q.halves[k].o[SHORE], e0, e1);
  let replaces = ring((q, k) => Math.max(q.st.extent[k], q.halves[k].o[RIM]) + 0.5, S.prev ? 0 : 4, S.next ? 0 : 4);
  if (crosses(replaces)) replaces = ring((q, k) => Math.max(q.st.extent[k], q.halves[k].o[SHORE]) + 1, S.prev ? 0 : 4, S.next ? 0 : 4);
  if (crosses(replaces)) replaces = ring((q, k) => q.halves[k].o[SHORE], 0, 0);

  const pond = secs.filter((q) => q.st.pond).length > n / 2, W = seg.water ?? {};
  const count = new Map<Edge, number>();
  for (const q of secs) for (const h of q.halves) count.set(h.edge, (count.get(h.edge) ?? 0) + 1);
  const edge = [...count].sort((a, b) => b[1] - a[1])[0][0];
  const edges: NonNullable<Channel['edges']> = [];
  for (const k of [0, 1]) for (let i = 0; i < n; ) {
    const e = secs[i].halves[k].edge;
    let j = i;
    while (j + 1 < n && secs[j + 1].halves[k].edge === e) j++;
    if (e !== edge) edges.push({ edge: e, line: secs.slice(i, Math.min(n, j + 2)).map((q) => side(q, k, q.halves[k].o[SHORE])) });
    i = j + 1;
  }
  const len = secs[n - 1].s, m = Math.max(1, Math.ceil(len / 10)), path: Station[] = [], steps: Step[] = [];
  let last = -1, picks: number[] = [];
  for (let i = 0; i <= m; i++) picks.push(Math.round((i / m) * (n - 1)));
  const crests = secs.flatMap((q, i) => (q.fall ? [i] : []));
  if (crests.length) {
    const held: [number, number][] = crests.map((i) => { const f = secs[i].fall!; let j = i + 1; while (j < n - 1 && secs[j].s < f.s + f.run - 1e-6) j++; return [i, j]; });
    picks = [...picks.filter((j) => j === 0 || j === n - 1 || held.every(([i, k]) => secs[j].s < secs[i].s - 1 || secs[j].s > secs[k].s + 1)), ...held.flat()].sort((a, b) => a - b);
  }
  for (const j of picks) {
    if (j === last) continue;
    const q = secs[j], d = depthOf(q.st), sp = q.st.pond ? 0.05 : r.speed;
    const here = W.along?.(q.s, S.index) ?? {}, rough = here.rough ?? W.rough;
    const c: Station = { at: pt([q.st.x, q.st.z]), level: q.level, depth: r3(q.level - q.halves[0].y[0] || d), speed: r3(lerp(sp, clamp(here.speed ?? W.speed ?? sp, 0, 1.5), q.seam)) };
    if (rough !== undefined) c.rough = r3(lerp(0.2, clamp(rough, 0, 1), q.seam));
    const prev = path[path.length - 1];
    if (prev) {
      const run = q.s - secs[last].s, drop = prev.level - q.level, f = secs[last].fall;
      if (f) { const a = secs[last]; steps.push({ kind: f.kind, drop: r3(drop), run: r3(run), line: [side(a, 0, a.halves[0].o[SHORE]), side(a, 1, a.halves[1].o[SHORE])] }); }
      else if (drop > 0.02 * run) { const a = secs[last]; steps.push({ kind: 'riffle', drop: r3(drop), run: r3(run), line: [side(a, 0, a.halves[0].o[SHORE]), side(a, 1, a.halves[1].o[SHORE])] }); }
    }
    path.push(c); last = j;
  }
  if (e0) path.unshift({ ...path[0], at: side(secs[0], 1, 0, -e0) });
  if (e1) path.push({ ...path[path.length - 1], at: side(secs[n - 1], 1, 0, e1) });
  const placed = <T>(l: T[] | undefined, where: (t: T) => XZ): T[] => {
    if (!l?.length) return [];
    const parts = stretchesOf(S.key);
    return parts.length < 2 ? l : l.filter((t) => nearestPart(parts, where(t)) === S);
  };
  const rocks = placed(W.rocks, (q) => q.at), covers = placed(W.covers, (q) => q.outline[0]);
  const made: Channel = {
    id: S.index ? `${S.key}-${S.index + 1}` : S.key, replaces, outline: [outline], course: path,
    kind: pond ? 'pond' : r.kind, edge, extend: 0.3,
    ...(edges.some((e) => e.line.length > 1) ? { edges: edges.filter((e) => e.line.length > 1) } : {}),
    ...(steps.length ? { steps } : {}),
    ...(rocks.length ? { rocks } : {}),
    ...(covers.length ? { covers } : {}),
  };
  if (!W.channel) return made;
  const own = W.channel(made, S.index, liveAt(S), new Run(S, secs, 'lowered', [!!S.prev, !!S.next]));
  if (own && own.mode !== 'clear' && own.mode !== 'bare') return { ...made, ...own, id: made.id };
  const gone = own?.replaces ?? replaces;
  if (gate.support >= 2) return { id: made.id, mode: own?.mode ?? 'clear', replaces: gone, outline: [], course: [] };
  if (own?.mode === 'bare') return { id: made.id, mode: 'bare', replaces: gone, outline: [], course: [] };
  const { x, z } = secs[n >> 1].st, level = -200;
  return { id: made.id, replaces: gone, kind: 'pool', extend: 0, outline: [[pt([x - 1, z - 1]), pt([x + 1, z - 1]), pt([x + 1, z + 1]), pt([x - 1, z + 1])]], course: [{ at: pt([x - 1, z]), level, speed: 0 }, { at: pt([x + 1, z]), level, speed: 0 }] };
}

function nearestPart(parts: Stretch[], p: XZ) {
  let best = parts[0], d = Infinity;
  for (const S of parts) for (let i = S.i0; i <= S.i1; i++) { const q = S.reach.st[i], e = Math.hypot(q.x - p[0], q.z - p[1]); if (e < d) { d = e; best = S; } }
  return best;
}

export function crosses(r: XZ[]) {
  const n = r.length;
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = r[j], d = r[(j + 1) % n];
      if ((c[0] < x0 && d[0] < x0) || (c[0] > x1 && d[0] > x1) || (c[1] < z0 && d[1] < z0) || (c[1] > z1 && d[1] > z1)) continue;
      if (segX(a, b, c, d)) return true;
    }
  }
  return false;
}

const made = new Map<string, { seg: Segment; support: string; list: Channel[]; secs: Section[][] }>();
export function loweredOf(key: string, seg: Segment) {
  if (!seg?.active || modeOf(seg) !== 'lowered') return null;
  const had = made.get(key), list = stretchesOf(key), support = seg.water?.channel ? `${gate.support}:${list.map(liveAt)}` : `${gate.support}`;
  if (had?.seg === seg && had.support === support) return had;
  try {
    const secs = list.map((S) => sections(S, seg, 'lowered'));
    const all = list.map((S, i) => channelOf(S, seg, secs[i]));
    for (const c of all) {
      const ring = c.mode === 'clear' || c.mode === 'bare' ? c.replaces : c.outline?.[0];
      if (!ring || ring.length < 3 || crosses(ring)) throw new Error(`channel ${c.id} has a bad outline`);
    }
    const v = { seg, support, secs, list: gate.support >= 2 ? all : all.filter((c) => c.mode !== 'bare') };
    made.set(key, v);
    return v;
  } catch (e) { console.warn(`[creek] ${key} skipped`, e); return null; }
}
function bareOf(key: string, seg: Segment): Channel[] {
  const bare = seg.water?.bare;
  if (!bare || !seg.active || gate.support < 2 || modeOf(seg) !== 'grade') return [];
  const rings = bare === true ? stretchesOf(key).map((S) => channelOf(S, { active: true }).replaces!) : bare;
  return rings.filter((r) => r.length > 2 && !crosses(r)).map((replaces, i): Channel => ({ id: `${key}-bare-${i + 1}`, mode: 'bare', replaces, outline: [], course: [] }));
}
export const channelsOf = (key: string, seg: Segment): Channel[] => { const s = pinned(key, seg); return loweredOf(key, s)?.list ?? (s ? bareOf(key, s) : []); };

export interface Probe { level: number; depth: number; shore: number; flow: XZ; edge: Edge; ways: string[] }
let probe: ((x: number, z: number) => Probe | undefined) | undefined;
export const bindProbe = (f: typeof probe) => { probe = f; };

export const creekWater = {
  level: (zoneId: string, x: number, z: number) => { const p = probe?.(x, z); return p && p.ways.includes(zoneId) ? p.level : undefined; },
  flow: (x: number, z: number) => probe?.(x, z)?.flow,
  depth: (x: number, z: number) => probe?.(x, z)?.depth,
  shore: (x: number, z: number) => probe?.(x, z)?.shore,
  edge: (x: number, z: number) => probe?.(x, z)?.edge,
};
export { course };

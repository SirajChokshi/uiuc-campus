import type { FloorLight } from './hero-daylight.ts';
import type { HeroLevel, HeroRoom, HeroSpec } from './hero-spec.ts';

const BARE = 0.25;
const LAID = 0.4;
const PASSAGES = /stair|elevator|^lift$|shaft/i;

export function within(l: Pick<HeroLevel, 'y' | 'low' | 'h'>, y: number) {
  const up = y - l.y;
  return !(up < l.low - l.y - 0.5 || up > Math.max(2.6, Math.min(l.h, 6)));
}
const walks = (r: RefileRoom, y: number, ny: number) => ny > 0.8 && y > Math.min(r.y, r.spot.y) - 0.4 && y < Math.max(r.y, r.spot.y) + 0.5;

type RefileRoom = Pick<HeroRoom, 'y' | 'area'> & { spot: { y: number }; room: { kind: string } };
export interface RefileSpec { levels: (Pick<HeroLevel, 'level' | 'y' | 'low' | 'h'> & { rooms: RefileRoom[] })[]; parts?: { levels: number[] }[] }
export function refileSpec(spec: Pick<HeroSpec, 'levels'> & { parts?: { levels: number[] }[] }): RefileSpec {
  return {
    levels: spec.levels.map((l) => ({ level: l.level, y: l.y, low: l.low, h: l.h, rooms: l.rooms.map((r) => ({ y: r.y, area: r.area, spot: { y: r.spot.y }, room: { kind: r.room.kind } })) })),
    parts: (spec.parts ?? []).map((p) => ({ levels: p.levels })),
  };
}

export function refile(buf: ArrayLike<number> & { [i: number]: number }, size: number, spec: RefileSpec, floors: FloorLight[], counted?: Float64Array): number[] {
  const L = spec.levels, n = L.length, from = L.map(() => -1);
  if (n < 2) return from;
  const G = floors[0].G, nrm = size - 1, own = counted ?? new Float64Array(n), area = L.map((l) => l.rooms.reduce((s, r) => s + r.area, 0));
  if (!counted) for (let i = 0; i < buf.length; i += size) if (within(L[buf[i]], buf[i + 2]) && G.at(buf[i + 1], buf[i + 3]) >= 0) own[buf[i]] += buf[i + 4];
  const served = new Set((spec.parts ?? []).flatMap((p) => p.levels));
  const bare = L.map((l, t) => area[t] > 0 && own[t] < BARE * area[t] && !served.has(l.level));
  if (!bare.includes(true)) return from;

  const target = (i: number) => {
    const f = buf[i], y = buf[i + 2];
    if (within(L[f], y)) return -1;
    let t = 0;
    while (t + 1 < n && y > floors[t + 1].base) t++;
    return t !== f && bare[t] && within(L[t], y) && G.at(buf[i + 1], buf[i + 3]) >= 0 ? t : -1;
  };
  const moves: number[] = [], laid = new Float64Array(n), given = new Float64Array(n * n);
  for (let i = 0; i < buf.length; i += size) {
    const t = target(i);
    if (t < 0) continue;
    moves.push(i, t);
    const r = floors[t].room[G.at(buf[i + 1], buf[i + 3])];
    if (r < 0) continue;
    const room = L[t].rooms[r], w = buf[i + 4];
    given[t * n + buf[i]] += w;
    if (walks(room, buf[i + 2] - buf[i + nrm] * 0.1, buf[i + nrm]) && !PASSAGES.test(room.room.kind)) laid[t] += w;
  }
  for (let t = 0; t < n; t++) {
    if (!bare[t] || laid[t] < LAID * area[t]) continue;
    for (let f = 0; f < n; f++) if (given[t * n + f] > 0 && (from[t] < 0 || given[t * n + f] > given[t * n + from[t]])) from[t] = f;
  }
  for (let j = 0; j < moves.length; j += 2) {
    const t = moves[j + 1];
    if (from[t] >= 0) buf[moves[j]] = t;
  }
  return from;
}

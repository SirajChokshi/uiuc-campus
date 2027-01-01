import type { XZ } from '../../../../core/data.ts';
import { clamp, dist, isStreet, Path, type Edge, type Obstacles, type RoadGraph, type Snap } from '../../nav.ts';

export const BAIL = {
  glimpse: 0.6,
  stoppers: [0, 1, 1, 2, 2, 2],
  reach: 160,
  short: 9, spacing: 7,
  brake: 13,
  walk: 45,
  jam: 0.5,
  exit: 2,
  wait: [0.1, 0.3],
  last: 14,
};

export const FLANK = {
  level: 2,
  read: 1.2, patience: 5,
  lead: [60, 80, 100, 45],
  drive: 340, detour: 1.6,
  meet: 32,
  last: 24,
  tries: 2,
};

export const BOARD = {
  grab: 14,
  away: 5,
  far: 28,
  home: 50,
  partner: 2.5,
  call: 2.5,
  covered: 90,
  rejoin: 12,
  scope: 120,
  trek: 12,
  last: 30,
};

export function pullUp(o: { gap: number; speed: number; left: number; gain: number; still: number; clear: boolean; slot: number }) {
  const stop = BAIL.short + o.slot * BAIL.spacing, run = (Math.max(0, o.speed) ** 2) / (2 * BAIL.brake);
  if (o.gap < stop + run * 0.6 || o.left < 2 + run * 0.5) return o.gap < 120;
  if (o.gap > BAIL.walk + o.slot * BAIL.spacing) return false;
  if (o.still > BAIL.jam) return true;
  return o.clear && o.gain < 8;
}

export function outpaced(gap: number, speed: number, away: number, since: number) {
  if (gap > BOARD.far) return true;
  if (speed > BOARD.away && away > 2) return gap > 6 || since > 1;
  return gap > BOARD.grab && since > 1.5;
}

export function assign<T>(list: { c: T; gap: number; fore: number }[], level: number, flank: boolean): { stop: T[]; round: T | null } {
  const n = BAIL.stoppers[level] ?? 2;
  if (!list.length) return { stop: [], round: null };
  let round: T | null = null;
  if (flank && level >= FLANK.level && list.length >= 2) {
    let best = -Infinity;
    for (const q of list.slice(1)) {
      const s = q.fore - Math.abs(q.gap - 70) * 0.5;
      if (s > best) { best = s; round = q.c; }
    }
  }
  return { stop: list.filter((q) => q.c !== round).slice(0, n).map((q) => q.c), round };
}

export interface Meeting { at: XZ; way: XZ[]; len: number }

export function meeting(G: RoadGraph, obs: Obstacles, from: XZ, heading: XZ | undefined, at: XZ, dir: XZ, pace: number): Meeting | null {
  const a = G.snap(from[0], from[1], 30, (e) => G.comp(e) === G.main) ?? G.snap(from[0], from[1], 30);
  if (!a) return null;
  const k = G.comp(a.edge), ok = (e: Edge) => G.comp(e) === k && isStreet(e.road) && !e.road.tunnel && !e.road.bridge;
  const scene = G.snap(at[0], at[1], 25, (e) => G.comp(e) === k);
  const cands: { s: Snap; score: number }[] = [];
  const base = Math.atan2(dir[1], dir[0]);
  for (const len of FLANK.lead) for (const turn of [0, 0.45, -0.45]) {
    const s = G.snap(at[0] + Math.cos(base + turn) * len, at[1] + Math.sin(base + turn) * len, 35, ok);
    if (!s || !obs.inBounds(s.x, s.z, 10)) continue;
    const ox = s.x - at[0], oz = s.z - at[1], d = Math.hypot(ox, oz), fore = (ox * dir[0] + oz * dir[1]) / (d || 1);
    if (d < 35 || fore < 0.6 || cands.some((q) => dist(q.s.x, q.s.z, s.x, s.z) < 12)) continue;
    const eta = dist(from[0], from[1], s.x, s.z) / 14, due = d / clamp(pace, 4, 8);
    cands.push({ s, score: Math.abs(due - eta - 3) * 4 + (1 - fore) * 60 + s.dist });
  }
  cands.sort((p, q) => p.score - q.score);
  let best: Meeting | null = null, low = Infinity;
  for (const { s, score } of cands.slice(0, 3)) {
    let way = G.route(a, s, { heading });
    if (way.length < 2) continue;
    let len = new Path(way).len;
    const through = (w: XZ[]) => new Path(w).project(at[0], at[1], 0, 1e4).d < 10;
    if (scene && scene.edge !== a.edge && scene.edge !== s.edge && through(way)) {
      const alt = G.route(a, s, { heading, avoid: new Set([scene.edge]) });
      const l = alt.length > 1 ? new Path(alt).len : Infinity;
      if (l < len * FLANK.detour + 40 && l < FLANK.drive && !through(alt)) { way = alt; len = l; }
    }
    if (len > FLANK.drive) continue;
    const cost = score + len * 0.4;
    if (cost < low) { low = cost; best = { at: [s.x, s.z], way, len }; }
  }
  return best;
}

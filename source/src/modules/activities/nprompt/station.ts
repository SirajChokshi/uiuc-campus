import type { XZ } from '../../../core/data.ts';
import { beside, dist, yawTo, type Walks } from '../../indoorlife/grid.ts';
import { seatsOf } from '../../indoorlife/rooms.ts';
import type { SurveyItem } from '../../interiors/api.ts';
import { active, GEAR, gearOf, type Gear, type Service } from './sessionplan.ts';
import { nailSets, type Perch } from '../play-fix/indoor/nails.ts';

export interface Station {
  gear: Gear;
  at: XZ; yaw: number;
  top: number;
  floor: number;
  stand: XZ;
  aide?: XZ;
  perch?: Perch;
}

export interface Room { id: string; kind: string; floorY: number; unit?: string; tenant?: string }
export interface Surround { W: Walks; items: readonly SurveyItem[]; rooms: readonly Room[]; people: readonly XZ[]; ways: readonly { at: XZ; radius: number }[] }

const REACH = 28;
const KINDS = { care: /clinic|exam|patient|treatment|salon|spa|massage/, gym: /fitness|gym|studio|yoga|music|dance/ };

export function placeOn(g: Gear, it: SurveyItem, s: Service): { at: XZ; yaw: number; top: number; stands: XZ[]; aides: XZ[] }[] {
  const [w, h, d] = it.size, P = (f: number, r = 0) => beside(it.at, it.yaw, f, r);
  const seat = it.seats?.[0];
  switch (g) {
    case 'treadmill': return [{ at: P(-d * 0.15), yaw: it.yaw, top: 0.2, stands: [P(-d / 2 - 0.45), P(-d * 0.2, w / 2 + 0.4), P(-d * 0.2, -w / 2 - 0.4)], aides: [] }];
    case 'bike': {
      const at = seat ? P(-seat[2], seat[0]) : P(-d * 0.27);
      return [{ at, yaw: it.yaw + (seat?.[3] ?? 0), top: seat?.[1] ?? h * 0.7, stands: [P(0, w / 2 + 0.4), P(0, -w / 2 - 0.4), P(-d / 2 - 0.45)], aides: [] }];
    }
    case 'weights': case 'wall': {
      const off = d / 2 + (g === 'wall' ? 1.2 : 0.9), at = P(off);
      return [{ at, yaw: it.yaw + Math.PI, top: 0, stands: [at, P(off, w / 4), P(off, -w / 4), P(off + 0.5)], aides: [] }];
    }
    case 'mat': {
      const big = w > 3 && d > 3, spots: [number, number][] = big ? [[0, 0], [d / 4, w / 4], [-d / 4, -w / 4], [d / 4, -w / 4], [-d / 4, w / 4]] : [[0, 0]];
      return spots.map(([f, r]) => ({ at: P(f, r), yaw: it.yaw, top: 0, stands: [P(f, r)], aides: [] }));
    }
    case 'table': {
      const top = Math.min(0.9, Math.max(0.55, seat?.[1] ?? (h > 1 ? 0.75 : h - 0.03)));
      return [1, -1].map((k) => {
        const at = P(d * 0.12, k * (w / 2 - 0.27));
        return { at, yaw: it.yaw - (k * Math.PI) / 2, top, stands: [P(d * 0.12, k * (w / 2 + 0.5))], aides: [P(d * 0.12 + 0.55, k * (w / 2 + 0.6)), P(d * 0.12 - 0.55, k * (w / 2 + 0.6)), P(d * 0.12, k * (w / 2 + 0.85))] };
      });
    }
    case 'chair': return seatsOf(it).slice(0, 1).map((q) => chair(q.at, q.yaw, 0.46 + q.lift, s));
    default: return [];
  }
}

function chair(at: XZ, yaw: number, top: number, s: Service) {
  const Q = (f: number, r = 0) => beside(at, yaw, f, r);
  const front = [Q(0.85), Q(0.7, 0.55), Q(0.7, -0.55)], side = [Q(-0.1, 0.68), Q(-0.1, -0.68), Q(-0.7), Q(0.2, 0.72), Q(0.2, -0.72)];
  return { at, yaw, top, stands: [Q(0.7), Q(0.3, 0.7), Q(0.3, -0.7)], aides: s === 'hair' ? [...side, ...front] : [...front, ...side] };
}

export function findStation(S: Surround, s: Service, me: XZ, yaw: number, feet = false): Station {
  const { W } = S, here = W.roomAt(me), part = W.partAt(me), home = S.rooms[here];
  const ours = (r: number) => {
    const o = S.rooms[r];
    if (!o) return false;
    if (r === here) return true;
    if (home?.tenant && home.tenant === o.tenant) return true;
    if (o.tenant) return false;
    if (home?.unit || o.unit) return !!home?.unit && home.unit === o.unit;
    return (active(s) ? KINDS.gym : KINDS.care).test(o.kind);
  };
  const empty = (p: XZ, r = 0.8) => !S.people.some((q) => dist(p, q) < r);
  const floorAt = (p: XZ, r: number, slack = 0.45): XZ | null => {
    const k = W.near(p, slack, (c) => (W.g.room[c] === r || (ours(W.g.room[c]) && W.sight(p, W.at(c)))) && (!part || W.part[c] === part));
    if (k < 0) return null;
    const q = W.idx(p[0], p[1]) === k ? p : W.at(k);
    return S.ways.some((w) => dist(w.at, q) < Math.min(1.5, w.radius)) ? null : q;
  };
  const aideFor = (list: XZ[], r: number) => {
    for (const a of list) { const q = floorAt(a, r, 0.4); if (q && empty(q, 0.6)) return q; }
    return undefined;
  };
  const want = GEAR[s];
  const cands: { cost: number; make: () => Station | null }[] = [];
  const offer = (rank: number, r: number, at: XZ, places: () => ReturnType<typeof placeOn>, g: Gear) => {
    const d = dist(at, me);
    if (d > (r !== here && home?.tenant && !S.rooms[r]?.tenant ? 12 : REACH) || !ours(r)) return;
    cands.push({ cost: rank * 40 + d + (r === here ? 0 : 8), make: () => {
      for (const p of places()) {
        if (!empty(p.at, 0.6)) continue;
        const stand = p.stands.map((q) => floorAt(q, r, 0.6)).find((q) => q && empty(q, 0.55));
        if (!stand) continue;
        const onFoot = g === 'weights' || g === 'wall' || g === 'mat';
        const aide = active(s) ? undefined : aideFor(p.aides, r);
        if (!active(s) && !aide) continue;
        return { gear: g, at: onFoot ? stand : p.at, yaw: p.yaw, top: p.top, floor: S.rooms[r].floorY, stand, aide };
      }
      return null;
    } });
  };
  for (const it of S.items) {
    if (it.y > 0.3) continue;
    const g = gearOf(it.kind, it.src);
    if (g && want.includes(g)) offer(want.indexOf(g), it.room, it.at, () => placeOn(g, it, s), g);
    else if (!g && !active(s) && it.seat && /^(chair|armchair|office_chair|stool|sofa|bench)$/.test(it.kind)) offer(want.length, it.room, it.at, () => placeOn('chair', it, s), 'chair');
  }
  if (s === 'nails') for (const n of nailSets(S.items, feet)) {
    const d = dist(n.at, me);
    if (d > REACH || !ours(n.room)) continue;
    cands.push({ cost: (n.rank - 2) * 40 + d + (n.room === here ? 0 : 8), make: () => {
      const stand = empty(n.at, 0.6) && empty(n.aide, 0.6) && n.stands.map((q) => floorAt(q, n.room, 0.6)).find((q) => q && empty(q, 0.55));
      return stand ? { gear: 'chair', at: n.at, yaw: n.yaw, top: n.top, floor: S.rooms[n.room].floorY, stand, aide: n.aide, perch: n.perch } : null;
    } });
  }
  cands.sort((a, b) => a.cost - b.cost);
  for (const c of cands.slice(0, 40)) { const st = c.make(); if (st) return st; }

  const floor = home?.floorY ?? NaN;
  let best: XZ = me, score = -1;
  for (let r = 0; r <= 6; r += 1.5) for (let i = 0; i < (r ? 8 : 1); i++) {
    const p = beside(me, (i / 8) * Math.PI * 2, r), k = W.idx(p[0], p[1]);
    if (!W.open(k) || W.g.room[k] !== here || !empty(p, 1.2) || !floorAt(p, here)) continue;
    const v = Math.min(1.5, W.room(k)) * 3 - r * 0.3;
    if (v > score) { score = v; best = p; }
  }
  if (active(s)) return { gear: 'floor', at: best, yaw, top: 0, floor, stand: best };
  for (let i = 0; i < 8; i++) {
    const a = yaw + (i / 8) * Math.PI * 2, aide = aideFor([beside(best, a, 1)], here);
    if (aide) return { gear: 'floor', at: best, yaw: yawTo(best, aide), top: 0, floor, stand: best, aide };
  }
  return { gear: 'floor', at: best, yaw, top: 0, floor, stand: best };
}

export const VIEWS = [0.9, -0.9, 1.4, -1.4, 0.5, -0.5, 2.1, -2.1, 2.7, -2.7, 0];

import type { XZ } from '../../../core/data.ts';
import type { Gender } from '../../characters/api.ts';
import { dist, Path, type RoadGraph } from '../graph.ts';
import { SOLEMN, UNSUITABLE } from '../landmarks.ts';
import { kit, type Plan, type Step } from '../plan.ts';
import { isCarRoad, rngFrom, type Site, type Sites } from '../sites.ts';
import { fareFits, fareLook } from './rider.ts';

const { PACE, allowance, wage, along, yawTo } = kit;
const PLACES = /^(dorm|academic|university|library|stadium|arena|cultur|venue|commercial|retail|hotel|apartments|office|civic|public)/;
const UNFIT = /hydrogen|liquefier|police|jail|shelter|funeral|mortuar|cemetery|hospital|counsel|clinic|emergency|church|chapel|nuclear|radiation|connector$|^Z(-\d)? Building|pavilion$|annex|survey|safety|#|fabricat|testing|facilit(y|ies)$|headhouse|greenhouse| & |^\d/i;
const fit = (name?: string) => !!name && !UNFIT.test(name) && !SOLEMN.test(name) && !UNSUITABLE.test(name);
const CLOSE = 150, NEAR = 70, FAR = 180, IDEAL = 120;

type Curb = NonNullable<ReturnType<Sites['curb']>>;
interface Find { where: string; k: Curb; score: number }

const forward = (yaw: number): XZ => [-Math.sin(yaw), -Math.cos(yaw)];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const toward = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
const flip = (c: XZ, p: XZ): XZ => [c[0] * 2 - p[0], c[1] * 2 - p[1]];

export function driveBetween(g: RoadGraph, a: XZ, b: XZ, via?: Path | null): Path {
  const pts = ((via === undefined ? g.route(a, b) : via)?.points ?? []).map((q) => q.at);
  const overshoots = (end: XZ, n: XZ, next: XZ) => dot(toward(end, n), toward(n, next)) < -0.7;
  while (pts.length > 1 && overshoots(a, pts[0], pts[1])) pts.shift();
  while (pts.length > 1 && overshoots(b, pts[pts.length - 1], pts[pts.length - 2])) pts.pop();
  if (pts.length === 1 && overshoots(a, pts[0], b)) pts.pop();
  return new Path([a, ...pts.filter((q) => dist(q, a) > 6 && dist(q, b) > 6), b].map((at) => ({ at, width: 8 })));
}
const setting = (w: Path) => toward(w.sample(0).at, w.sample(Math.min(35, w.length)).at);
const arriving = (w: Path) => toward(w.sample(Math.max(0, w.length - 35)).at, w.sample(w.length).at);
export const turnsBack = (w: Path, dir: XZ) => dot(setting(w), dir) < -0.5;

export function nearerPickups(sites: Sites, p: Plan, n: number): Plan {
  const g = sites.graph('legal');
  if (!p.vehicle || !p.steps.length || g.empty || p.steps.length % 2 || p.steps.some((s) => s.type !== 'stop')) return p;
  const steps = p.steps.map((s) => ({ ...s })), vehicle = { ...p.vehicle };
  const rng = rngFrom(`nearby.${n}.${Math.round(vehicle.at[0])}.${Math.round(steps[steps.length - 1].at[1])}`);
  const taken = steps.filter((_, i) => i % 2).map((s) => s.at);
  let prev = vehicle.at, dir = forward(vehicle.yaw);
  for (let i = 0; i < steps.length; i += 2) {
    const up = steps[i], down = steps[i + 1], who = down.done?.[0] ?? up.done?.[0];
    const was = driveBetween(g, prev, up.at), old = was.length, back = i > 0 && turnsBack(was, dir);
    const waits = who && up.text.startsWith(`Pick up ${who} near `) ? up.text.slice(`Pick up ${who} near `.length) : undefined;
    const fare = who && up.npc ? fareLook(up.npc.appearance, who, waits) : undefined;
    if (fare) up.npc = { ...up.npc!, appearance: fare };
    if (who && fare && up.npc && up.time && down.pay && down.site && up.text.startsWith(`Pick up ${who} near `) && (old > CLOSE || back)) {
      const ride = driveBetween(g, up.at, down.at).length, look = (far: number, turn = false) => choose(sites, prev, i ? dir : undefined, down.at, ride, taken, rng, far, turn, fare.gender);
      const got = look(FAR) ?? (old > 280 && i ? look(FAR, true) : undefined) ?? (old > 300 ? look(FAR + 80) : undefined);
      if (got && (got.way.length < old - 40 || (back && got.way.length < old + 80))) {
        const len = got.way.length, now = along(sites, 'legal', got.k.lane, down.at);
        move(up, who, got.where, kerbside(sites, got.k, arriving(got.way)), len);
        down.pay = wage((len + now) / PACE.drive + 10);
        down.time = allowance(now, PACE.traffic, 22);
        if (i === 0) face(sites, vehicle, got.way);
      }
    }
    taken.push(up.at);
    dir = arriving(driveBetween(g, up.at, down.at));
    prev = down.at;
  }
  return { ...p, steps, vehicle };
}

function move(up: Step, who: string, where: string, k: Curb, len: number) {
  Object.assign(up, { text: `Pick up ${who} ${where}`, at: k.lane, yaw: k.yaw, time: allowance(len, PACE.traffic, 22) });
  up.npc = { ...up.npc!, at: k.curb, yaw: yawTo(k.curb, k.lane) };
}

const standable = (sites: Sites, p: XZ) => !sites.blocked(p, 0.3);

function kerbside(sites: Sites, k: Curb, dir: XZ): Curb {
  if (k.oneway || dot(forward(k.yaw), dir) > -0.5) return k;
  const curb = flip(k.center, k.curb);
  return standable(sites, curb) ? { ...k, lane: flip(k.center, k.lane), curb, yaw: k.yaw + Math.PI } : k;
}

function face(sites: Sites, v: NonNullable<Plan['vehicle']>, w: Path) {
  const k = sites.curb(v.at, 30);
  if (!k || k.oneway || dist(k.center, v.at) > 8 || !turnsBack(w, forward(v.yaw))) return;
  v.yaw += Math.PI; v.at = flip(k.center, v.at);
}

function usable(sites: Sites, k: Curb | null, taken: XZ[]): k is Curb {
  if (!k || dist(k.curb, k.lane) < 1.5 || !standable(sites, k.curb) || taken.some((t) => dist(t, k.lane) < 60)) return false;
  const f = forward(k.yaw);
  return !sites.geo.roadsNear(k.center[0], k.center[1], 14, isCarRoad).some((o) => o.road.kind !== 'service' && Math.abs(dot([o.dx, o.dz], f)) < 0.7);
}

function choose(sites: Sites, prev: XZ, dir: XZ | undefined, goal: XZ, ride: number, taken: XZ[], rng: () => number, far: number, turn: boolean, gender: Gender) {
  const g = sites.graph('legal'), tree = g.tree(g.nearest(prev), far + 120), onward = g.reachFrom(goal, 900), ideal = IDEAL + (far - FAR) / 2;
  const road = (b: XZ) => { const n = g.nearest(b); return (tree.len.get(n) ?? Infinity) + dist(b, g.nodes[n].at); };
  const longest = Math.max(640, ride + 100);
  const found: Find[] = [];
  const consider = (where: string, k: Curb | null, lean: number) => {
    if (!k) return;
    const crow = dist(prev, k.lane);
    if (crow < NEAR || crow > far + 30 || found.some((f) => dist(f.k.lane, k.lane) < 25)) return;
    const len = Math.max(crow, road(k.lane)), next = Math.max(dist(k.lane, goal), onward(k.lane));
    if (!Number.isFinite(len) || len > far + 60 || len > crow * 2 + 60 || next < 210 || next > longest || !usable(sites, k, taken)) return;
    const out = toward(prev, k.lane), ahead = dir ? dot(out, dir) : 1, on = dot(out, toward(k.lane, goal));
    if (ahead < -0.7 && !turn) return;
    found.push({ where, k, score: Math.abs(len - ideal) - ahead * 90 - on * 50 + Math.max(0, next - Math.max(ride, 420)) * 0.6 + lean + rng() * 60 });
  };
  const ok = (b: { name?: string }) => fit(b.name) && fareFits(gender, b.name);
  const pool: Site[] = [...sites.landmarks.filter((l) => l.size > 5 && dist(l.at, prev) < far + 60 && ok(l)), ...sites.buildingsAround(prev, 50, far + 40, PLACES, 24, ok),
    ...(dir ? sites.buildingsAround([prev[0] + dir[0] * 120, prev[1] + dir[1] * 120], 0, 90, /./, 12, ok) : [])];
  for (const site of pool) if (!taken.some((t) => dist(t, site.at) < 50)) consider(`near ${site.name}`, sites.curb(site.at, 90), site.known ? -40 : 0);
  const street = (q: XZ, lean: number) => { const k = sites.curb(q, 25); if (k?.street && fit(k.street)) consider(`on ${k.street}`, k, lean); };
  const way = driveBetween(g, prev, goal);
  for (const s of [ideal - 20, ideal + 10, ideal + 40]) if (way.length - s > 220) street(way.sample(s).at, 60);
  if (found.length < 4) for (const t of dir && !turn ? [0, 1.3, -1.3] : [0, 1.6, 3.1, -1.6]) for (const s of [ideal - 10, ideal + 30]) {
    const [x, z] = dir ?? [1, 0], c = Math.cos(t), q = Math.sin(t);
    street([prev[0] + (x * c - z * q) * s, prev[1] + (x * q + z * c) * s], 80);
  }

  found.sort((a, b) => a.score - b.score);
  let best: { where: string; k: Curb; way: Path } | undefined, low = Infinity;
  for (const f of found.slice(0, 10)) {
    if (f.score >= low) break;
    const ids = tree.pathTo(g.nearest(f.k.lane)), w = driveBetween(g, prev, f.k.lane, ids.length > 1 ? g.toPath(ids) : null);
    if (w.length > far + 40 || (dir && !turn && turnsBack(w, dir)) || (f.k.oneway && dot(forward(f.k.yaw), arriving(w)) < 0.5)) continue;
    const leave = driveBetween(g, f.k.lane, goal);
    if (leave.length < 200) continue;
    if (f.k.oneway && dot(forward(f.k.yaw), setting(leave)) < 0.5) continue;
    const score = f.score + (turnsBack(leave, arriving(w)) ? 70 : 0);
    if (score < low) { low = score; best = { where: f.where, k: f.k, way: w }; }
  }
  return best;
}

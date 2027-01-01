import type { XZ } from '../../../core/data.ts';
import { BODY, Shell, type Solid } from '../climb/clear-b-body.ts';
import { guarded, levelAt, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';
import type { Staged } from '../ewperf/inwalk-hold.ts';
import { levels } from '../ewperf/inwalk-level.ts';
import { lay, middle, onWay, pointOn, turns, type Half } from '../ewperf/inwalk-way.ts';
import { inRect, rCenter } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';

interface Track { from: XZ; dir: XZ; len: number; half: number; y: (t: number) => number }

const at = (p: XZ, u: XZ, t: number, s = 0): XZ => [p[0] + u[0] * t - u[1] * s, p[1] + u[1] * t + u[0] * s];
const holds = (w: Well, p: XZ) => w.legs.some((l) => inRect(l, p[0], p[1]));

function profile(plan: Plan, w: Well, from: XZ, dir: XZ, len: number) {
  const S = 0.05, n = Math.ceil((len + 0.5) / S), raw: number[] = [];
  for (let i = 0; i <= n; i++) { const p = at(from, dir, i * S); raw.push(holds(w, p) ? levelAt(plan, p[0], p[1]) : i * S < 0.4 ? -w.drop : 0); }
  const k = Math.round(w.tread / 2 / S);
  return (t: number) => {
    const i = Math.max(0, Math.min(n, Math.round(t / S)));
    let s = 0;
    for (let j = -k; j <= k; j++) s += raw[Math.max(0, Math.min(n, i + j))];
    return s / (2 * k + 1);
  };
}

function span(w: Well, from: XZ, dir: XZ, most: number) {
  let t = 0, side = 1;
  const edge = (q: number, s: number) => { let o = 0; while (o < 1.2 && holds(w, at(from, dir, q, s * (o + 0.05)))) o += 0.05; return o; };
  for (; t < most; t += 0.05) {
    const q = t + 0.05;
    if (q > 0.3 && !holds(w, at(from, dir, q))) break;
    if (q > 0.3) side = Math.min(side, edge(q, 1), edge(q, -1));
  }
  return { t, half: Math.max(0.05, side - BODY - 0.08) };
}

function trackOf(plan: Plan, w: Well, may: (u: XZ) => boolean = () => true, shell = new Shell(plan)): Track | null {
  const door = w.exit.door, last = w.treads[w.treads.length - 1], up = last.up;
  const clear = (p: XZ, u: XZ, a: number, b: number) => { for (let t = a; t <= b + 1e-6; t += 0.1) if (shell.room(...at(p, u, t), 0.5) < BODY + 0.02) return false; return true; };
  const make = (from: XZ, dir: XZ, len: number, half: number): Track => ({ from, dir, len, half: Math.min(0.4, half), y: profile(plan, w, from, dir, len) });
  const straight = up[0] * door.n[0] + up[1] * door.n[1] > 0.7;
  if (straight && may(up)) {
    const ax = up[0] ? 0 : 1, cx = 1 - ax, r = last.r, c0 = ax ? r.x0 : r.z0, c1 = ax ? r.x1 : r.z1;
    const from: XZ = [door.at[0], door.at[1]];
    from[cx] = Math.min(c1 - 0.4, Math.max(c0 + 0.4, door.at[cx]));
    const end = ((w.top[0] - from[0]) * up[0] + (w.top[1] - from[1]) * up[1]) - 0.1, len = Math.max(end, 1.0);
    if (clear(from, up, 0.6, len)) return make(from, up, len, Math.max(0.05, Math.min(from[cx] - c0, c1 - from[cx]) - BODY - 0.08));
  }
  for (const u of [door.n, w.treads[0].up]) {
    if (!may(u)) continue;
    const pad = { ...w, legs: [w.treads[0].r] }, s = span(pad, door.at, u, 3);
    const len = Math.min(1.3, s.t - 0.4);
    if (len >= 0.65 && clear(door.at, u, 0.5, len)) return make(door.at, u, len, s.half);
  }
  const r = w.legs[w.legs.length - 1], c = rCenter(w.n > 1 ? r : w.treads[0].r), pad = rCenter(w.treads[0].r);
  const back = (c[0] - pad[0]) * up[0] + (c[1] - pad[1]) * up[1], from = at(c, up, -Math.max(0, back) - 0.5);
  const len = (w.top[0] - from[0]) * up[0] + (w.top[1] - from[1]) * up[1];
  if (may(up) && len > 0.8) return make(from, up, len, 0.1);
  return null;
}

const world = (plan: Plan, u: XZ): XZ => { const { c, s } = plan.frame; return [u[0] * c + u[1] * s, -u[0] * s + u[1] * c]; };

export function guideOver(d: Doorway, plan: Plan, w: Well, y: number) {
  const g = d.way.guide;
  if (!g) return false;
  const may = (u: XZ) => { const [nx, nz] = world(plan, u); return Math.abs(turnOf(g.out, { ...g.in, nx, nz })) <= MOST_TURN; };
  const T = trackOf(plan, w, may);
  if (!T) return false;
  const [x, z] = plan.frame.toWorld(T.from[0], T.from[1]), [nx, nz] = world(plan, T.dir), seam = Math.min(0.35, T.len - 0.1);
  const floor = Array.from({ length: Math.ceil(T.len / STEP) + 1 }, (_, i) => y + T.y(Math.min(T.len, i * STEP)));
  const leg: Leg = { x, y: y + T.y(0), z, nx, nz, len: T.len, lean: 0, endY: y + T.y(T.len), seam, land: Math.min(T.len, seam + 0.25), half: T.half, keep: 0.2, floor };
  g.in = leg;
  d.way.b = onLeg(leg, T.len); d.way.in = T.len;
  d.in = { ...d.in, reach: T.len };
  return true;
}

export function carryOver(d: Doorway, plan: Plan, w: Well, body: Probe) {
  if (d.way.floor || d.way.levels?.in) return;
  const door = w.exit.door, [ax, az] = door.at, [ix, iz] = door.n, floor = d.in.y;
  const T = trackOf(plan, w, (u) => u[0] * ix + u[1] * iz > 0.7);
  if (!T) return;
  const end = at(T.from, T.dir, T.len), reach = Math.max(0.7, (end[0] - ax) * ix + (end[1] - az) * iz);
  const lean = (end[0] - ax) * iz - (end[1] - az) * ix, y = floor + T.y(T.len);
  const inn: Half = { ...d.in, reach, y };
  if (Math.abs(lean) > 0.1) inn.lean = lean; else delete inn.lean;
  const was = d.way, way = lay(d.out, inn, d.half, d.out.y, true);
  way.halfIn = Math.max(0.05, Math.min(way.halfIn, T.half)); way.half = Math.min(way.half, way.halfIn); way.pace = Math.min(way.pace, 3.6);
  way.a.y = was.a.y; way.m.y = floor - w.drop;
  const n = Math.max(1, Math.ceil((reach - 0.2) / 0.2));
  const inside = Array.from({ length: n + 1 }, (_, i) => {
    const q = pointOn(way, -reach + i * 0.2, middle(way, -reach + i * 0.2)), [x, z] = plan.frame.toLocal(q.x, q.z);
    return i ? floor + (holds(w, [x, z]) ? levelAt(plan, x, z) : reach - i * 0.2 < 0.4 ? -w.drop : 0) : y;
  });
  way.levels = { out: was.levels?.out ?? levels(body, (t) => pointOn(way, t, middle(way, t)), Math.min(way.out - 0.2, onWay(way, d.out.x, d.out.z).t + 0.3), way.out, was.a.y), in: { from: -reach, y: inside } };
  d.in = inn; d.way = way; d.turn = turns(d.out, way);
}

type Built = { list: Solid[]; shell: Shell };
export interface Fitter { solids?(st: Staged, h?: unknown): Built | undefined }
const spared = new WeakMap<Staged, readonly Well[]>(), hooked = new WeakSet<Fitter>();

export function spare(fitter: Fitter | undefined, st: Staged, wells: readonly Well[]) {
  const mine = wells.filter((w) => guarded(w) || w.drop < -0.3);
  if (!fitter || typeof fitter.solids !== 'function' || !mine.length) return;
  spared.set(st, mine);
  if (hooked.has(fitter)) return;
  hooked.add(fitter);
  const was = fitter.solids.bind(fitter), seen = new WeakSet<Built>();
  fitter.solids = (s, h) => {
    const got = was(s, h), list = got && spared.get(s);
    if (got && list && !seen.has(got)) {
      seen.add(got);
      const own = (b: Solid) => list.some((w) => b.x0 > w.box.x0 - 0.15 && b.x1 < w.box.x1 + 0.15 && b.z0 > w.box.z0 - 0.15 && b.z1 < w.box.z1 + 0.15 && w.legs.some((l) => inRect(l, b.x, b.z, 0.12)));
      got.list = got.list.filter((b) => !own(b));
    }
    return got;
  };
}

import type { XZ } from '../../../../core/data.ts';
import { clamp, dist, edgePoint, isStreet, laneOf, Path, type Edge, type Obstacles, type RoadGraph, type Snap } from '../../nav.ts';
import { ODDS, PACE } from './tuning.ts';
import { choiceOf, turnOf, veer, type Choice, type Habits, type Sighting } from './watch.ts';

export interface Way {
  path: Path;
  p: number;
  choice: Choice;
  fork: number;
  bends: [number, number][];
  dead: boolean;
  end?: { e: Edge; fwd: boolean; s: number };
}

interface Arm { pts: XZ[]; len: number; e: Edge; fwd: boolean; s: number; node: number; dead: boolean }

const exits = (g: RoadGraph, n: number, from: Edge) => g.nodes[n].edges.filter((e) => e !== from);

function leaving(e: Edge, n: number): XZ {
  const f = e.a === n, a = edgePoint(e, f ? 0 : e.len), b = edgePoint(e, f ? Math.min(e.len, 14) : Math.max(0, e.len - 14));
  const l = dist(a.x, a.z, b.x, b.z) || 1;
  return [(b.x - a.x) / l, (b.z - a.z) / l];
}
function arriving(e: Edge, fwd: boolean): XZ {
  const b = edgePoint(e, fwd ? e.len : 0), a = edgePoint(e, fwd ? Math.max(0, e.len - 14) : Math.min(e.len, 14));
  const l = dist(a.x, a.z, b.x, b.z) || 1;
  return [(b.x - a.x) / l, (b.z - a.z) / l];
}

function lay(out: XZ[], e: Edge, s0: number, s1: number) {
  if (s1 >= s0) { for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > s0 + 0.3 && e.cum[i] < s1 - 0.3) out.push(e.pts[i]); }
  else for (let i = e.pts.length - 1; i >= 0; i--) if (e.cum[i] < s0 - 0.3 && e.cum[i] > s1 + 0.3) out.push(e.pts[i]);
  const q = edgePoint(e, s1); out.push([q.x, q.z]);
}

const matters = (e: Edge, o: Edge) => !isStreet(e.road) || isStreet(o.road);

function arm(g: RoadGraph, e: Edge, fwd: boolean, s: number, max: number, minorForks: boolean): Arm {
  const pts: XZ[] = [];
  let len = 0;
  for (let i = 0; i < 60; i++) {
    const rem = fwd ? e.len - s : s;
    if (len + rem >= max) {
      const to = s + (fwd ? 1 : -1) * (max - len);
      lay(pts, e, s, to);
      return { pts, len: max, e, fwd, s: to, node: -1, dead: false };
    }
    lay(pts, e, s, fwd ? e.len : 0);
    len += rem;
    const n = fwd ? e.b : e.a, out = exits(g, n, e);
    if (!out.length) return { pts, len, e, fwd, s: fwd ? e.len : 0, node: n, dead: true };
    const real = minorForks ? out : out.filter((o) => matters(e, o));
    if (real.length > 1) return { pts, len, e, fwd, s: fwd ? e.len : 0, node: n, dead: false };
    e = real[0] ?? out[0]; fwd = e.a === n; s = fwd ? 0 : e.len;
  }
  return { pts, len, e, fwd, s, node: -1, dead: false };
}

export function deadEnd(g: RoadGraph, e: Edge, n: number, reach = 160) {
  const seen = new Set<Edge>();
  let left = 24;
  const stack: [Edge, number, number][] = [[e, n, 0]];
  while (stack.length) {
    const [o, from, d] = stack.pop()!;
    if (seen.has(o)) continue;
    seen.add(o);
    if (d + o.len > reach || --left < 0) return false;
    const to = o.a === from ? o.b : o.a;
    if (to === n) continue;
    for (const x of g.nodes[to].edges) if (x !== o) stack.push([x, to, d + o.len]);
  }
  return true;
}

export function roadUnder(g: RoadGraph, x: number, z: number, hx: number, hz: number, r = 16): Snap | null {
  let best: Snap | null = null, bc = Infinity;
  const tried = new Set<Edge>();
  for (let i = 0; i < 5; i++) {
    const s = g.snap(x, z, r, (e) => !tried.has(e));
    if (!s) break;
    tried.add(s.edge);
    const al = Math.abs(s.dx * hx + s.dz * hz), off = Math.max(0, s.dist - s.edge.road.width / 2);
    const c = off * 1.5 + s.dist * 0.3 + (1 - al) * 14 + (isStreet(s.edge.road) ? 0 : 6);
    if (c < bc) { bc = c; best = s; }
  }
  return best;
}

interface Ctx { g: RoadGraph; S: Sighting; H: Habits; sp: number; len: number; calm: boolean }

function weigh(C: Ctx, a: Arm, gone: number, used: Set<number>, first: boolean) {
  const { g, S, H } = C, n = a.node, [ix, iz] = arriving(a.e, a.fwd), N = g.nodes[n];
  const reach = Math.max(25, C.sp * ODDS.signalReach), near = first ? clamp(1.25 - gone / reach, 0, 1) : 0;
  const out: { e: Edge; w: number; c: Choice; ang: number }[] = [];
  for (const e of exits(g, n, a.e)) {
    const to = e.a === n ? e.b : e.a;
    if (used.has(to)) continue;
    const [ox, oz] = leaving(e, n), ang = turnOf(ix, iz, ox, oz), c = choiceOf(ang);
    let w = c === 'straight' ? ODDS.straight * (1 - Math.abs(ang) * 0.5) : c === 'back' ? ODDS.back : ODDS.turn;
    if (e.road.name && e.road.name === a.e.road.name) w *= ODDS.sameStreet;
    const kind = ODDS.road[e.road.kind] ?? 1;
    w *= isStreet(e.road) ? kind : isStreet(a.e.road) ? kind * H.shortcut : Math.max(kind, 0.8);
    if (e.road.oneway && e.a !== n) w *= ODDS.wrongWay;
    if (deadEnd(g, e, n)) w *= ODDS.deadEnd;
    if (!C.calm) w *= H.odds(c);
    if (S.chaser && gone < 120) {
      const cx = S.chaser[0] - N.x, cz = S.chaser[1] - N.z, cl = Math.hypot(cx, cz);
      if (cl > 15 && (cx * ox + cz * oz) / cl > 0.7) w *= ODDS.toward;
    }
    if (near > 0) {
      const lean = Math.abs(S.lean), side = Math.sign(S.lean);
      if (lean > 0.05) {
        if (c !== 'straight' && Math.sign(ang) === side) w *= 1 + (ODDS.signal - 1) * lean * near;
        else if (c === 'straight') w *= 1 - 0.6 * lean * near;
        else w *= 1 - 0.7 * lean * near;
      }
      if (c === 'left' || c === 'right') w *= 1 + (S.slowing * 1.5 - (C.sp > 30 ? 0.4 : 0)) * near;
    }
    out.push({ e, w, c, ang });
  }
  const sum = out.reduce((t, o) => t + o.w, 0) || 1;
  for (const o of out) o.w /= sum;
  return out.sort((p, q) => q.w - p.w);
}

interface Branch { pts: XZ[]; len: number; p: number; a: Arm; used: Set<number>; bends: [number, number][]; choice: Choice; fork: number; forks: number }
type Exit = { e: Edge; w: number; c: Choice; ang: number };

function bendAt(ang: number) { return Math.abs(ang) < 0.5 ? 0 : clamp(PACE.corner * (1.57 / Math.abs(ang)) ** 0.7, 6, 30); }

function bendsOf(path: Path, into: [number, number][]) {
  for (let s = 10; s < path.len - 8; s += 8) {
    const a = path.at(s - 10), b = path.at(s + 10), v = bendAt(turnOf(a.dx, a.dz, b.dx, b.dz));
    if (v && !into.some(([t]) => Math.abs(t - s) < 14)) into.push([s, v]);
  }
  return into.sort((p, q) => p[0] - q[0]);
}

function step(C: Ctx, b: Branch, o: Exit, keep: number, split: boolean): Branch {
  const fwd = o.e.a === b.a.node, a = arm(C.g, o.e, fwd, fwd ? 0 : o.e.len, Math.max(10, C.len - b.len), b.forks < 2);
  const used = new Set(b.used); used.add(b.a.node);
  const v = bendAt(o.ang), real = isStreet(o.e.road) || !isStreet(b.a.e.road);
  return {
    pts: [...b.pts, ...a.pts], len: b.len + a.len, p: b.p * keep, a, used,
    bends: v ? [...b.bends, [b.len, v]] : b.bends, choice: split ? o.c : b.choice, fork: split ? Math.max(0.1, b.len) : b.fork, forks: b.forks + (real ? 1 : 0),
  };
}

function finish(C: Ctx, b: Branch) {
  for (let i = 0; b.a.node >= 0 && !b.a.dead && b.len < C.len && i < 40; i++) {
    const o = weigh(C, b.a, b.len, b.used, b.forks === 0)[0];
    if (!o) { b.a = { ...b.a, dead: true }; break; }
    b = step(C, b, o, 1, false);
  }
  return b;
}

export function roadWays(g: RoadGraph, obs: Pick<Obstacles, 'clear'>, S: Sighting, H: Habits, most = 8, calm = false): Way[] {
  const sp = Math.hypot(S.vel[0], S.vel[1]);
  if (sp < 1) return [];
  const hx = S.vel[0] / sp, hz = S.vel[1] / sp, [x, z] = S.at;
  const len = clamp(Math.max(sp, S.cruise, PACE.floor) * PACE.horizon, 220, 480);
  let C: Ctx = { g, S, H, sp, len, calm };
  const roots: { s: Snap; fwd: boolean; w: number; c: Choice; used: boolean }[] = [];

  const turning = Math.abs(S.lean) > 0.15 && !calm, lean = Math.abs(S.lean), side: Choice = S.lean > 0 ? 'left' : 'right';
  const here = roadUnder(g, x, z, hx, hz);
  const along = (s: Snap, dx: number, dz: number) => { const k = s.dx * dx + s.dz * dz > 0 ? 1 : -1; return { fwd: k > 0, ang: turnOf(S.from[0], S.from[1], s.dx * k, s.dz * k) }; };
  if (here && here.dist < here.edge.road.width / 2 + 8) {
    const r = along(here, hx, hz), swung = Math.abs(turnOf(S.from[0], S.from[1], hx, hz));
    if (turning && swung > 0.25 && Math.abs(r.ang) > 0.6 && Math.sign(r.ang) === Math.sign(S.lean)) {
      roots.push({ s: here, fwd: r.fwd, w: 1, c: side, used: true });
    } else if (Math.abs(here.dx * hx + here.dz * hz) > 0.45) {
      roots.push({ s: here, fwd: r.fwd, w: 1, c: 'straight', used: false });
      if (!calm && S.slowing > 0.2 && Math.abs(S.lean) < 0.3) {
        const k = r.fwd ? 1 : -1, left = ((x - here.x) * here.dz - (z - here.z) * here.dx) * k + laneOf(here.edge.road);
        const across = clamp((Math.abs(left) - 2.5) / 4, 0, 1) * Math.sign(left) * 0.35 * S.slowing;
        if (across) C = { ...C, S: { ...S, lean: clamp(S.lean + across, -1, 1) } };
      }
      if (turning && swung > 0.3) {
        const ahead = veer(S.from[0], S.from[1], Math.sign(S.lean) * 1.4);
        const next = roadUnder(g, x + ahead[0] * 12 + S.from[0] * 6, z + ahead[1] * 12 + S.from[1] * 6, ahead[0], ahead[1], 14);
        if (next && next.edge !== here.edge && [next.edge.a, next.edge.b].some((n) => n === here.edge.a || n === here.edge.b)) {
          const o = along(next, ahead[0], ahead[1]);
          if (Math.sign(o.ang) === Math.sign(S.lean) && Math.abs(o.ang) > 0.6) roots.push({ s: next, fwd: o.fwd, w: 0.5 + lean * 4, c: side, used: true });
        }
      }
    }
  }
  if (!roots.length) {
    for (const d of [25, 45, 70]) {
      const s = g.snap(x + hx * d, z + hz * d, 30, (e) => isStreet(e.road));
      if (!s || !obs.clear(x, z, s.x, s.z, 1)) continue;
      const al = s.dx * hx + s.dz * hz;
      roots.push({ s, fwd: true, w: 1 + al * 0.8, c: choiceOf(turnOf(hx, hz, s.dx, s.dz)), used: true }, { s, fwd: false, w: 1 - al * 0.8, c: choiceOf(turnOf(hx, hz, -s.dx, -s.dz)), used: true });
      break;
    }
    if (!roots.length) return [];
  } else if (!calm) roots.push({ s: roots[0].s, fwd: !roots[0].fwd, w: (ODDS.back / ODDS.straight) * H.odds('back'), c: 'back', used: true });

  const total = roots.reduce((t, r) => t + r.w, 0);
  const open: Branch[] = roots.map((r) => {
    const lead = dist(x, z, r.s.x, r.s.z), a = arm(g, r.s.edge, r.fwd, r.s.s, len, true);
    const raw = new Path([[r.s.x, r.s.z], ...a.pts]), m = Math.min(raw.len, lead > 10 ? 0 : 20), q = raw.at(m);
    const pts: XZ[] = [[x, z], [q.x, q.z], ...raw.pts.filter((_, i) => raw.cum[i] > m + 0.5)];
    return { pts, len: new Path(pts).len, p: r.w / total, a, used: new Set<number>(), bends: r.c === 'back' ? [[0, 5]] : [], choice: r.c, fork: 0, forks: r.used ? 1 : 0 };
  });


  const done: Branch[] = [];
  let budget = 60;
  while (open.length && budget-- > 0) {
    open.sort((p, q) => q.p - p.p);
    const b = open.shift()!;
    if (b.a.node < 0 || b.a.dead || b.len > len * 0.55 || b.forks >= 3 || (b.choice === 'back' && b.bends[0]?.[0] === 0)) { done.push(finish(C, b)); continue; }
    const opts = weigh(C, b.a, b.len, b.used, b.forks === 0);
    if (!opts.length) { done.push(finish(C, b)); continue; }
    const give = [1, 0.6, 0.4][b.forks];
    let kept = 0;
    for (const o of opts.slice(1)) {
      const k = o.w * give;
      if (b.p * k < 0.012 || done.length + open.length >= most + 6) continue;
      kept += k; open.push(step(C, b, o, k, true));
    }
    const main = step(C, b, opts[0], 1 - kept, false);
    if (b.forks === 0 && b.choice === 'straight') main.choice = opts[0].c;
    open.push(main);
  }
  for (const b of open) done.push(finish(C, b));
  done.sort((p, q) => q.p - p.p);
  const ways: Way[] = [], probe = Math.min(len * 0.6, Math.max(120, sp * 8));
  for (const b of done) {
    const path = new Path(b.pts.filter((p, i, l) => !i || dist(p[0], p[1], l[i - 1][0], l[i - 1][1]) > 0.2));
    if (path.pts.length < 2) continue;
    const m = path.at(probe), twin = ways.find((w) => { const n = w.path.at(probe); return dist(m.x, m.z, n.x, n.z) < 35; });
    if (twin) { twin.p += b.p; continue; }
    if (ways.length >= most) continue;
    ways.push({ path, p: b.p, choice: b.choice, fork: b.fork, bends: bendsOf(path, b.bends.slice()), dead: b.a.dead, end: b.a.dead ? undefined : { e: b.a.e, fwd: b.a.fwd, s: b.a.s } });
  }
  return ways.sort((p, q) => q.p - p.p);
}

export function extendRoad(g: RoadGraph, w: Way, S: Sighting, H: Habits, more = 200) {
  if (!w.end) return false;
  const C: Ctx = { g, S: { ...S, lean: 0, slowing: 0, chaser: null }, H, sp: 20, len: more, calm: false };
  const a = arm(g, w.end.e, w.end.fwd, w.end.s, more, false);
  const b = finish(C, { pts: a.pts, len: a.len, p: 1, a, used: new Set(), bends: [], choice: w.choice, fork: 1, forks: 3 });
  if (b.len < 5) { w.end = undefined; w.dead = true; return false; }
  const base = w.path.len;
  w.path = new Path([...w.path.pts, ...b.pts.filter((p, i) => i || dist(p[0], p[1], w.path.end[0], w.path.end[1]) > 0.2)]);
  w.bends = bendsOf(w.path, [...w.bends, ...b.bends.map(([s, v]): [number, number] => [s + base, v])]);
  w.dead = b.a.dead;
  w.end = b.a.dead ? undefined : { e: b.a.e, fwd: b.a.fwd, s: b.a.s };
  return true;
}

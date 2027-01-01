
import { CAR, type Edge, type Lane, type Move } from '../graph.ts';
import { clamp, sample, type Sample } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';

const DT = 0.1, N = 24;
const P = sample(), Q = sample();

const open = (m: Move) => m.turn !== 'uturn' && (m.to.cls & CAR) !== 0 && m.to.lanes.length > 0;
const usable = (e: Edge) => (e.cls & CAR) !== 0 && e.lanes.length > 0;

class Course {
  b: Body | null = null;
  at = -9;
  v = 0;
  hx = 0; hz = -1;
  w = 0;
  acc = 0;
  lane: Lane | null = null; s = 0; off = 0;
  drift = 0; kept = 0;
  seek = -9;
  laid = -9;
  pts = new Float64Array((N + 1) * 4);
  n = N;
  x0 = 0; z0 = 0; x1 = 0; z1 = 0;
}
const courses = new WeakMap<Sim, Course>();

interface Mind { until: number }
const minds = new WeakMap<Agent, Mind>();

function courseOf(sim: Sim) {
  let c = courses.get(sim);
  if (!c) courses.set(sim, (c = new Course()));
  return c;
}

function apart(ax: number, az: number, adx: number, adz: number, al: number, aw: number, bx: number, bz: number, bdx: number, bdz: number, bl: number, bw: number) {
  const rx = bx - ax, rz = bz - az, c = Math.abs(adx * bdx + adz * bdz), s = Math.abs(adx * bdz - adz * bdx);
  const m1 = Math.max(Math.abs(rx * adx + rz * adz) - al - bl * c - bw * s, Math.abs(rz * adx - rx * adz) - aw - bl * s - bw * c);
  return Math.max(m1, Math.abs(rx * bdx + rz * bdz) - bl - al * c - aw * s, Math.abs(rz * bdx - rx * bdz) - bw - al * s - aw * c);
}

export function watchCourse(sim: Sim, dt: number) {
  const b = sim.life.player;
  if (!b || b.kind !== 'vehicle') return;
  const c = courseOf(sim), v = Math.hypot(b.vx, b.vz);
  const hx = v > 1 ? b.vx / v : b.dx, hz = v > 1 ? b.vz / v : b.dz;
  if (c.b !== b || sim.time - c.at > 0.5) {
    c.b = b; c.w = 0; c.acc = 0; c.lane = null; c.drift = 0; c.kept = 0; c.seek = -9;
  } else {
    const turn = clamp(Math.atan2(c.hx * hz - c.hz * hx, c.hx * hx + c.hz * hz) / dt, -2.5, 2.5);
    c.w += ((v > 1.5 ? turn : 0) - c.w) * Math.min(1, dt * 10);
    c.acc += (clamp((v - c.v) / dt, -10, 8) - c.acc) * Math.min(1, dt * 5);
  }
  c.hx = hx; c.hz = hz; c.v = v; c.at = sim.time;
  if (v < 1.5) { c.lane = null; c.kept = 0; c.drift = 0; return; }
  follow(sim, c, b, dt);
}

function misfit(c: Course, b: Body, l: Lane) {
  const h = l.path.project(b.x, b.z);
  l.path.at(h.s, P);
  const dot = P.dx * c.hx + P.dz * c.hz;
  if (h.dist > (l.src ? 4 : 3.4) || dot < (l.src ? 0.8 : 0.85)) return Infinity;
  const t = 0.6, ang = c.w * t, cs = Math.cos(ang), sn = Math.sin(ang), fx = c.hx * cs - c.hz * sn, fz = c.hz * cs + c.hx * sn;
  let ahead: Lane = l, s = h.s + c.v * t;
  if (s > l.len && l.dst) { s -= l.len; ahead = l.dst; }
  ahead.path.at(s, Q);
  const later = Q.dx * fx + Q.dz * fz;
  return h.dist * 0.5 + (1 - dot) * 25 + (1 - later) * 40;
}

function pickLink(sim: Sim, c: Course, b: Body, from: Lane) {
  let best: Lane | null = null, low = Infinity;
  const e = from.edge;
  const swung = Math.atan2(e.inX * c.hz - e.inZ * c.hx, e.inX * c.hx + e.inZ * c.hz);
  const through = e.moves.some((m) => m.turn === 'straight' && open(m));
  for (const m of e.moves) {
    if (!open(m)) continue;
    const k = sim.g.link(from, m), called = !!b.turn && b.turn === m.turn;
    let sc = misfit(c, b, k) + (k === c.lane ? -0.8 : 0) - (called ? 3 : 0);
    if (through && m.turn !== 'straight' && !called && k !== c.lane) sc += 2 + Math.max(0, 0.3 - swung * (m.turn === 'right' ? 1 : -1)) * 15;
    if (sc < low) { low = sc; best = k; }
  }
  return best;
}

function follow(sim: Sim, c: Course, b: Body, dt: number) {
  const was = c.lane;
  let l = was;
  if (l) {
    const h = l.path.project(b.x, b.z);
    if (h.s >= l.len - 0.3) l = l.dst ?? pickLink(sim, c, b, l);
    else if (l.src && sim.time >= c.seek) { c.seek = sim.time + 0.1; l = pickLink(sim, c, b, l.src!); }
    else if (!l.src && Math.abs(h.lat) > l.edge.laneW * 0.6) l = null;
    if (l && misfit(c, b, l) === Infinity) l = null;
  }
  if (!l && (was || sim.time >= c.seek)) {
    c.seek = sim.time + 0.15;
    let low = Infinity;
    for (const e of sim.g.edgesNear(b.x, b.z, 16)) {
      if (!usable(e)) continue;
      const mid = e.center.project(b.x, b.z);
      if (mid.dist < e.width / 2 + 3) for (const q of e.lanes) {
        const h = q.path.project(b.x, b.z);
        if (h.dist > 3.4 || h.s >= q.len - 0.3) continue;
        const sc = misfit(c, b, q);
        if (sc < low) { low = sc; l = q; }
      }
      if (e.center.len - mid.s < 30 && mid.dist < 30 && e.inX * c.hx + e.inZ * c.hz > -0.3) for (const q of e.lanes) {
        const k = pickLink(sim, c, b, q);
        if (!k || k.path.project(b.x, b.z).s >= k.len - 0.3) continue;
        const sc = misfit(c, b, k) + 0.3;
        if (sc < low) { low = sc; l = k; }
      }
    }
  }
  c.lane = l;
  if (!l) { c.kept = 0; c.drift = 0; return; }
  const h = l.path.project(b.x, b.z);
  l.path.at(h.s, P);
  c.s = h.s; c.off = h.lat;
  const drift = b.vz * P.dx - b.vx * P.dz;
  c.kept = Math.abs(drift) > 0.8 && drift * c.drift >= 0 ? c.kept + dt : Math.abs(drift) > 0.8 ? dt : 0;
  c.drift = drift;
}

function onward(sim: Sim, c: Course, l: Lane, d: number): Lane | null {
  if (l.dst) return l.dst;
  const b = c.b!, call = d < 25 ? b.turn : null;
  const steer = d < 10 && c.kept > 0.3 && Math.abs(c.w) > 0.4 && c.w * c.drift > 0 && Math.abs(c.drift) > c.v * 0.2 ? (c.w > 0 ? 'right' : 'left') : null;
  const e = l.edge;
  if (d > 3 && (c.v < 6 || c.acc < -1.5) && !e.internal && e.to.group && !e.to.minor) {
    const sig = sim.signalFor(e);
    if (sig === 'red' || (sig === 'none' && e.control === 'stop')) return null;
  }
  let best: Move | null = null, low = Infinity, n = 0;
  for (const m of e.moves) {
    if (open(m)) n++;
    if (!open(m)) continue;
    const sc = Math.abs(m.angle) + (m.to.rank < 2 && !m.to.internal ? 3 : 0) - (call && m.turn === call ? 5 : 0) - (steer && m.turn === steer ? 4 : 0);
    if (sc < low) { low = sc; best = m; }
  }
  if (best && n > 1 && low > 1) return null;
  return best ? sim.g.link(l, best) : null;
}

function lay(sim: Sim, c: Course) {
  if (c.laid === sim.time) return;
  c.laid = sim.time;
  const b = c.b!, p = c.pts;
  let l = c.lane, s = c.s, x = b.x, z = b.z, dx = c.hx, dz = c.hz, v = c.v, d = 0, turned = false;
  const slow = c.acc < -3 ? c.acc * 0.6 : 0;
  c.x0 = c.x1 = x; c.z0 = c.z1 = z; c.n = N;
  for (let i = 0; i <= N; i++) {
    if (l) {
      for (let k = 0; l && s > l.len && k < 6; k++) { s -= l.len; l = onward(sim, c, l, d); }
      if (!l) c.n = Math.max(0, i - 1);
      if (l) { l.path.at(s, P, l.src || turned ? c.off * Math.max(0.3, 1 - d / 20) : c.off); if (l.src) turned = true; x = P.x; z = P.z; dx = P.dx; dz = P.dz; }
    }
    const j = i * 4;
    p[j] = x; p[j + 1] = z; p[j + 2] = dx; p[j + 3] = dz;
    if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (z < c.z0) c.z0 = z; if (z > c.z1) c.z1 = z;
    v = Math.max(0, v + slow * DT);
    const step = v * DT;
    d += step; s += step;
    if (!l) {
      if (i * DT < 0.7) { const ang = c.w * DT, cs = Math.cos(ang), sn = Math.sin(ang), nx = dx * cs - dz * sn; dz = dz * cs + dx * sn; dx = nx; }
      x += dx * step; z += dz * step;
    }
  }
}

export function readsCourse(sim: Sim, a: Agent, b: Body) {
  if (!b.player || b.kind !== 'vehicle' || a.trip?.urgent || a === sim.life.rager || a.passing) return false;
  const c = courses.get(sim);
  return !!c && c.b === b && c.v >= 1.5 && sim.time - c.at < 0.2;
}

function mine(sim: Sim, a: Agent, d: number, o: Sample) {
  sim.way.ahead(a, d, o);
  let sh = a.shift + (a.mood?.nudge ?? 0);
  if (a.glide) { const u = Math.min(1, a.glideAt + Math.max(0, d) / a.glideLen); sh += a.glideFrom * (1 - u * u * (3 - 2 * u)); }
  o.x += a.ox - o.dz * sh; o.z += a.oz + o.dx * sh;
  return o;
}

function roomBefore(sim: Sim, a: Agent, b: Body, from: number, upTo: number) {
  for (let d = from; d <= upTo; d += 0.75) {
    mine(sim, a, d, Q);
    if (apart(Q.x, Q.z, Q.dx, Q.dz, a.hl, a.hw, b.x, b.z, b.dx, b.dz, b.hl, b.hw) < 0.3) return Math.max(0, d - 0.5);
  }
  return Infinity;
}

function cover(a: Agent, t: number) {
  if (a.v > 5) return a.v * t;
  const acc = 2, top = 5, t1 = (top - a.v) / acc;
  return t < t1 ? a.v * t + (acc * t * t) / 2 : ((a.v + top) / 2) * t1 + top * (t - t1);
}

export function heedCourse(sim: Sim, a: Agent, look: number) {
  const b = sim.life.player;
  if (!b || !readsCourse(sim, a, b)) return;
  let m = minds.get(a);
  if (a.blocker === b && Math.abs(a.dx * b.dx + a.dz * b.dz) < 0.995) {
    const real = roomBefore(sim, a, b, a.scanGap, a.scanGap + b.hl * 2 + a.hl);
    if (real > a.scanGap) { a.scanGap = real; if (real === Infinity) { a.blocker = null; a.scanV = 0; } }
  }
  const c = courses.get(sim)!, rx = b.x - a.x, rz = b.z - a.z, R = look + 20;
  if (rx * rx + rz * rz > R * R || Math.abs((b.y ?? a.y) - a.y) > 4) return;
  const lon0 = rx * a.dx + rz * a.dz, lat0 = rz * a.dx - rx * a.dz, rel = a.dx * c.hx + a.dz * c.hz;
  if (lon0 < -a.hl - b.hl - 2) return;
  lay(sim, c);
  const p = c.pts, reach = cover(a, N * DT) + a.hl + b.hl + 6;
  if (a.x < c.x0 - reach || a.x > c.x1 + reach || a.z < c.z0 - reach || a.z > c.z1 + reach) return;
  const holding = !!m && sim.time < m.until;
  const onLane = !!c.lane;
  let gap = Infinity, lead = 0;

  if (rel > 0.8 && onLane && Math.abs(lat0) < 8) {
    const toward = -c.drift * Math.sign(lat0);
    if (lon0 < a.hl * 0.5 || lon0 > look + b.hl || toward < (holding ? 0.8 : 1.3)) return;
    const most = Math.min(Math.abs(lat0), toward * 1.1);
    for (let i = 1; i <= 12; i++) {
      const j = i * 4, sh = Math.sign(c.drift) * Math.min(most, toward * i * DT);
      const x = p[j] - p[j + 3] * sh, z = p[j + 1] + p[j + 2] * sh;
      const d = lon0 + c.v * i * DT;
      mine(sim, a, d, Q);
      if (Math.abs((z - Q.z) * Q.dx - (x - Q.x) * Q.dz) < a.hw + b.hw + 0.1) { gap = Math.max(0, lon0 - b.hl - a.hl); lead = Math.max(0, b.vx * a.dx + b.vz * a.dz); break; }
    }
  } else {
    const head = rel < -0.7;
    let most = 0;
    if (onLane && Math.abs(c.drift) > 0.8) {
      const out = c.off * Math.sign(c.drift);
      const sure = head ? clamp(Math.max((c.kept - 0.35) / 0.4, (out - 0.9) / 0.8), 0, 1) : 0.6;
      most = c.drift * 0.7 * sure;
    }
    const far = (Math.max(11, c.v * 0.9) + (holding ? 3 : 0)) ** 2, box = a.hl + b.hl + 2;
    const span = Math.min(c.n, head ? 14 : holding ? 15 : 12), slack = holding ? 4 : a.v < 4 ? 4 : 2;
    const margin = head ? (holding ? 0 : -0.3) : holding ? 0.5 : 0.25;
    for (let i = 1; i <= span + slack && i <= N; i++) {
      const d = cover(a, i * DT);
      if (d - a.hl > Math.min(look, a.scanGap + 1)) break;
      mine(sim, a, d, Q);
      const lo = head ? Math.max(1, i - 1) : Math.max(1, i - slack), hi = Math.min(N, span, i + (head ? 1 : slack));
      for (let k = lo; k <= hi; k++) {
        const j = k * 4, sh = most ? clamp(c.drift * k * DT, -Math.abs(most), Math.abs(most)) : 0;
        const x = p[j] - p[j + 3] * sh, z = p[j + 1] + p[j + 2] * sh;
        if (Math.abs(x - Q.x) > box || Math.abs(z - Q.z) > box) continue;
        if (!head && (x - b.x) ** 2 + (z - b.z) ** 2 > far) continue;
        const dot = p[j + 2] * Q.dx + p[j + 3] * Q.dz;
        if (apart(Q.x, Q.z, Q.dx, Q.dz, a.hl, a.hw, x, z, p[j + 2], p[j + 3], b.hl, b.hw) > (dot < -0.7 ? Math.min(margin, -0.2) : margin)) continue;
        gap = d; lead = Math.max(0, dot * c.v);
        if (head && dot < -0.5) gap = Math.min(d, Math.max(0, lon0 - b.hl - a.hl));
        else if (dot < 0.7) {
          while (gap > 0) {
            mine(sim, a, Math.max(0, gap - 1), Q);
            if (apart(Q.x, Q.z, Q.dx, Q.dz, a.hl, a.hw, x, z, p[j + 2], p[j + 3], b.hl, b.hw) > 0.25) break;
            gap = Math.max(0, gap - 1);
          }
          if (a.v > 4 && !holding && Math.abs(dot) < 0.5 && (a.v * a.v) / 16 > gap + a.hl && k * DT > (gap + a.hl * 2 + b.hw * 2) / a.v - 0.3) return;
        }
        break;
      }
      if (gap < Infinity) break;
    }
  }
  if (gap >= a.scanGap) return;
  if (!m) minds.set(a, (m = { until: 0 }));
  m.until = sim.time + 0.4;
  a.scanGap = gap; a.scanV = lead; a.blocker = b; a.seen = null;
}

export function skidOn(a: Agent, gap: number, lead: number, ds: number) {
  const b = a.blocker;
  if (!b?.player || b.kind !== 'vehicle' || a.v - lead <= 1.5 || a.scanGap >= gap + 0.6 || a.trip?.urgent) return false;
  if (b.vx * b.vx + b.vz * b.vz < 2.25 || a.seen) return false;
  const o = a.leader;
  if (o && Math.hypot(o.x - a.x, o.z - a.z) < o.hl + a.hl + 2) return false;
  const f = ds + 0.3, x = a.x + a.dx * f, z = a.z + a.dz * f;
  return apart(x, z, a.dx, a.dz, a.hl, a.hw, b.x, b.z, b.dx, b.dz, b.hl, b.hw) > 0.15
    && apart(x, z, a.dx, a.dz, a.hl, a.hw, b.x + b.vx * 0.05, b.z + b.vz * 0.05, b.dx, b.dz, b.hl, b.hw) > 0.15;
}

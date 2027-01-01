import type { Course } from '../drivers/api.ts';
import { BUS, CAR, type Edge, type Group, type Lane, type Move } from '../graph.ts';
import { clamp, sample } from '../path.ts';
import type { Body, Sim } from '../sim.ts';

const P = sample(), Q = sample();
const STEP = 1.5, STRIDE = 2;
const MOST = 40, FAR = 90;
const HORIZON = 9;

export interface Giver { x: number; y: number; z: number; dx: number; dz: number; v: number; hl: number; hw: number; limit: number; line: number; given: number; course: Course | null }

export const giving = { gap: Infinity, bar: Infinity, by: null as Body | null };

const mine = new Float64Array(MOST * 4), theirs = new Float64Array(FAR * 4);

class Track {
  b: Body | null = null;
  at = -9;
  lane: Lane | null = null;
  s = 0;
  v = 0;
  acc = 0;
  reach = 0;
  n = 0;
  into: Edge[] = [];
  intoAt: number[] = [];
}
const tracks = new WeakMap<Sim, Track>();

class Mind { held = -9; go = -9; }
const minds = new WeakMap<object, Mind>();

const open = (m: Move) => m.turn !== 'uturn' && (m.to.cls & CAR) !== 0 && m.to.lanes.length > 0;

function onward(e: Edge, call: Body['turn']): Move | undefined {
  let best: Move | undefined, low = Infinity;
  for (const m of e.moves) {
    if (!open(m)) continue;
    const sc = Math.abs(m.angle) + (m.to.rank < 2 && !m.to.internal ? 3 : 0) - (call && m.turn === call ? 5 : 0);
    if (sc < low) { low = sc; best = m; }
  }
  return best;
}

function track(sim: Sim, b: Body, v: number) {
  let t = tracks.get(sim);
  if (!t) tracks.set(sim, (t = new Track()));
  const dt = sim.time - t.at;
  if (t.b === b && dt >= 0 && dt < 0.08) return t;
  const fresh = t.b === b && dt > 0 && dt < 1;
  t.acc = fresh ? clamp(t.acc * 0.6 + ((v - t.v) / dt) * 0.4, -8, 6) : 0;
  const was = fresh && t.lane && t.lane.len - t.s < v * dt + 1.5 ? t.lane : null, wasS = t.s + v * dt;
  t.b = b; t.at = sim.time; t.v = v; t.lane = null; t.n = 0; t.into.length = t.intoAt.length = 0;
  let low = Infinity;
  for (const h of sim.g.near(b.x, b.z, 3.5, CAR)) {
    h.lane.path.at(h.s, P);
    const dot = P.dx * b.dx + P.dz * b.dz, sc = h.dist + (1 - dot) * 10;
    if (dot > 0.85 && h.s < h.lane.len - 0.3 && sc < low) { low = sc; t.lane = h.lane; t.s = h.s; }
  }
  if (!t.lane && was) { t.lane = was; t.s = wasS; }
  if (!t.lane) return t;
  t.reach = Math.min((FAR - 1) * STRIDE, Math.max(v, 5) * HORIZON + 10);
  let lane: Lane = t.lane, s = t.s, called = false;
  lane.path.at(Math.min(s, lane.len), P);
  const side = clamp((b.z - P.z) * P.dx - (b.x - P.x) * P.dz, -2.5, 2.5);
  let d = 0;
  for (let hops = 0; hops < 16 && d <= t.reach && t.n < FAR; ) {
    if (!lane.src && lane.edge.to.group && !lane.edge.internal && !lane.edge.to.minor) { t.into.push(lane.edge); t.intoAt.push(d + lane.len - s); }
    for (; s <= lane.len && d <= t.reach && t.n < FAR; s += STRIDE, d += STRIDE) {
      lane.path.at(s, P, side * Math.max(0.4, 1 - d / 60));
      const k = t.n++ * 4;
      theirs[k] = P.x; theirs[k + 1] = P.z; theirs[k + 2] = P.dx; theirs[k + 3] = P.dz;
    }
    s -= lane.len; hops++;
    if (lane.src) { lane = lane.dst!; continue; }
    const real = !!lane.edge.to.group && !lane.edge.to.minor && !lane.edge.internal;
    const m = onward(lane.edge, real && !called ? b.turn : null);
    if (real) called = true;
    if (!m) break;
    lane = sim.g.link(lane, m);
  }
  return t;
}

function depth(i: number, pl: number, pw: number, j: number, ql: number, qw: number) {
  const rx = theirs[j] - mine[i], rz = theirs[j + 1] - mine[i + 1], ax = mine[i + 2], az = mine[i + 3], bx = theirs[j + 2], bz = theirs[j + 3];
  const c = Math.abs(ax * bx + az * bz), s = Math.abs(ax * bz - az * bx);
  const d1 = pl + ql * c + qw * s - Math.abs(rx * ax + rz * az), d2 = pw + ql * s + qw * c - Math.abs(rz * ax - rx * az);
  const d3 = ql + pl * c + pw * s - Math.abs(rx * bx + rz * bz), d4 = qw + pl * s + pw * c - Math.abs(rz * bx - rx * bz);
  return Math.min(Math.min(d1, d2), Math.min(d3, d4));
}

function eta(v: number, d: number, top: number) {
  if (d <= 0) return 0;
  const acc = 1.1, cap = Math.max(top, v);
  v = Math.max(v, 0);
  const t1 = (cap - v) / acc, d1 = ((v + cap) / 2) * t1;
  return d <= d1 ? (Math.sqrt(v * v + 2 * acc * d) - v) / acc : t1 + (d - d1) / cap;
}

function entry(g: Group, dx: number, dz: number, x: number, z: number) {
  let best: Edge | null = null, low = Infinity;
  for (const e of g.entries) {
    if (!(e.cls & (CAR | BUS)) || !e.lanes.length) continue;
    const dot = e.inX * dx + e.inZ * dz;
    if (dot < 0.7) continue;
    const l = e.lanes[e.lanes.length - 1];
    l.path.at(l.len, Q);
    const sc = Math.abs((z - Q.z) * Q.dx - (x - Q.x) * Q.dz) + (1 - dot) * 20;
    if (sc < low) { low = sc; best = e; }
  }
  return best;
}

const lowly = (e: Edge) => e.control === 'stop' || e.control === 'yield';

export function giveWay(sim: Sim, m: Giver) {
  giving.gap = giving.bar = Infinity; giving.by = null;
  const b = sim.life.player, course = m.course;
  if (!b || !course || b.kind !== 'vehicle' || m.limit < 2 || m.given > 30 || Math.abs((b.y ?? m.y) - m.y) > 3) return giving;
  const v = b.vx * b.dx + b.vz * b.dz;
  const R = Math.max(v, 5) * HORIZON + 40;
  if (v < -0.5 || (b.x - m.x) ** 2 + (b.z - m.z) ** 2 > R * R) return giving;
  const now = sim.time;
  let mind = minds.get(m);
  if (!mind) minds.set(m, (mind = new Mind()));
  const holding = now < mind.held;
  if (now < mind.go) return giving;
  const dot = m.dx * b.dx + m.dz * b.dz, lon = (b.x - m.x) * m.dx + (b.z - m.z) * m.dz, lat = (b.z - m.z) * m.dx - (b.x - m.x) * m.dz;
  if ((dot > 0.9 && Math.abs(lat) < 1.5 && (lon < 0 || lon > m.hl + b.hl)) || (dot < -0.5 && lon < -m.hl - b.hl)) return giving;
  if (v < 2.5 && (b.x - m.x) ** 2 + (b.z - m.z) ** 2 > 60 * 60) return giving;

  const t = track(sim, b, v);
  if (!t.lane || !t.into.length) return giving;
  const lag = v * (now - t.at);

  const n = Math.min(MOST, Math.ceil(Math.min(m.limit + 1, clamp(m.v * 5, 42, 58)) / STEP) + 1);
  for (let i = 0; i < n; i++) {
    course.ahead(i * STEP, P);
    mine[i * 4] = P.x; mine[i * 4 + 1] = P.z; mine[i * 4 + 2] = P.dx; mine[i * 4 + 3] = P.dz;
  }
  const slack = holding ? 0.5 : 0.3, rr = (m.hl + m.hw + b.hl + b.hw + slack) ** 2;
  let i0 = -1, i1 = -1, j0 = 1e9, j1 = -1, along = 0, bar = -slack;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < t.n; j++) {
      const qx = theirs[j * 4] - mine[i * 4], qz = theirs[j * 4 + 1] - mine[i * 4 + 1], q2 = qx * qx + qz * qz;
      if (q2 > rr) { j += Math.max(0, Math.floor((Math.sqrt(q2) - Math.sqrt(rr)) / STRIDE) - 1); continue; }
      const d = depth(i * 4, m.hl, m.hw, j * 4, b.hl, b.hw);
      if (d < bar) continue;
      const c = mine[i * 4 + 2] * theirs[j * 4 + 2] + mine[i * 4 + 3] * theirs[j * 4 + 3];
      if (c < -0.85 && d < 0.5) continue;
      if (i === 0 && d < 0.4) { bar = Math.max(bar, d + 0.1); continue; }
      if (i0 < 0) { i0 = i; along = c; }
      if (j < j0) j0 = j;
      if (j > j1) j1 = j;
      i1 = i;
    }
    if (i1 >= 0 && (i1 < i || i - i0 > 18)) break;
  }
  if (i0 <= 0) return giving;
  const dm = (i0 - 0.5) * STEP, em = (i1 + 0.5) * STEP, dO = Math.max(0, (j0 - 0.5) * STRIDE - lag), eO = (j1 + 0.5) * STRIDE - lag;
  if (dm > m.limit) return giving;

  let k = -1;
  for (let q = 0; q < t.into.length; q++) if (t.intoAt[q] - lag < eO + 12 && t.intoAt[q] - lag > dO - 45) { k = q; break; }
  if (k < 0) return giving;
  const other = t.into[k], g = other.to.group!, toLine = t.intoAt[k] - lag - b.hl;
  const own = entry(g, m.dx, m.dz, m.x, m.z);
  if (own === other) return giving;
  const back = Math.max(0, i0 - 8) * 4;
  course.ahead(dm + 30, Q);
  const ix = mine[back + 2], iz = mine[back + 3], turn = Math.atan2(iz * Q.dx - ix * Q.dz, ix * Q.dx + iz * Q.dz);
  const facing = ix * other.inX + iz * other.inZ < -0.5;
  const joining = along > 0.6;

  const sig = own ? sim.signalFor(own) : 'none', sigO = sim.signalFor(other);
  const left = facing && turn > 0.5;
  const gives = !!own && (sig === 'red' || (sig === 'none' && lowly(own)));
  if (toLine > 6 && (sigO === 'red' || sigO === 'yellow' || (sigO === 'none' && lowly(other) && !gives))) return giving;
  const fresh = left && sigO === 'green' && now - other.greenAt < 4 && toLine < 14;
  if (v < 2.5 && !fresh) return giving;
  if (t.acc < -2 && (v * v) / (-2 * t.acc) + 4 < dO) return giving;
  const pace = fresh ? Math.max(v, 5) : v;
  const arrive = dO / pace, gone = eO / pace;
  if (arrive > HORIZON) return giving;

  const owed = gives || left || (!facing && Math.abs(turn) > 0.6 && (!own || own.rank <= other.rank));
  const stopIn = (m.v * m.v) / 11;
  if (!holding && m.v > 2.5 && dm < stopIn) { mind.go = now + 2.5; return giving; }
  if (holding && m.v > 3 && dm < (m.v * m.v) / 14) { mind.go = now + 2.5; return giving; }
  const enter = eta(m.v, dm, 6) + (m.v < 1 ? 0.5 : 0);
  const clear = eta(m.v, joining ? dm + m.hl * 2 + 2 : em, Math.abs(turn) > 0.5 ? 5.5 : 8) + (m.v < 1 ? 0.5 : 0);
  if (gone + 0.3 < enter && !holding) return giving;
  const margin = (joining ? 2.2 : 1.5) * clamp(1 - m.given / 30, 0.4, 1) + (holding ? 0.8 : 0);
  if (owed) { if (arrive > clear + margin) return giving; }
  else if (holding ? arrive > clear : arrive > 2.2 || arrive > clear || enter < arrive - 1.5) return giving;

  let stop = dm - (joining ? 1.5 : 2);
  if (m.line >= 0 && m.line < stop && dm < m.line + 30 && (m.v * m.v) / 9 < m.line + 1) stop = m.line;
  mind.held = now + 0.6;
  giving.gap = Math.max(0, stop); giving.by = b;
  giving.bar = Math.max(dm + 0.3, (m.v * m.v) / 16);
  return giving;
}

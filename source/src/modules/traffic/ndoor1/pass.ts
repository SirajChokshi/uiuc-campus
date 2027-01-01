import type { PathCourtesy, Ped } from '../../pedestrians/api.ts';
import { BIKE, type Edge, type Lane } from '../graph.ts';
import { clamp, sample } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';

const ROOM = 1.25, LEAST = 1.0;
const TIGHT = 0.78;
const NEAR = 100;
const STEP = 3, BACK = 2, N = 16;

interface Pass { mark: Body; who: Body | Agent; since: number; side: number; moved: number }
const passes = new WeakMap<Agent, Pass>();
const rest = new WeakMap<Agent, number>();
interface Host { courtesy: () => PathCourtesy | undefined; ring: (a: Agent) => void; rung: number }
const hosts = new WeakMap<Sim, Host>();

export const hostRiders = (sim: Sim, courtesy: () => PathCourtesy | undefined, ring: (a: Agent) => void) => { hosts.set(sim, { courtesy, ring, rung: -99 }); };

let folk: PathCourtesy | undefined;
const ped = (b: Body) => b.ref as Ped | undefined;
const along = (b: Body, dx: number, dz: number) => { const p = ped(b); return !!folk && !!p && folk.along(p, dx, dz); };
const partyOf = (b: Body, dx: number, dz: number) => { const p = ped(b); return folk && p ? folk.party(p, dx, dz) : null; };

const shared = (e: Edge) => e.cls === BIKE && !!e.bike;
const walking = (b: Body) => b.kind === 'ped' && !b.ai && !b.crossing;
const F = sample();


const W = new Float64Array(N * 4);
let laid = 0, cx = 0, cz = 0, cr = 0;

function runway(a: Agent, most: number) {
  let d = -a.s, l: Lane | undefined = a.lane;
  for (let k = 0; l; l = a.plan[k++]) {
    if (!shared(l.edge) || (l.src && (l.move!.turn !== 'straight' || l.len > 16 || l.src.edge.to.ins.some((e) => e.cls !== BIKE)))) return Math.max(0, d);
    d += l.len;
    if (d > most) return d;
  }
  return d;
}

function lay(sim: Sim, a: Agent, far: number) {
  laid = Math.min(N, BACK + Math.ceil(far / STEP) + 1);
  for (let i = 0; i < laid; i++) {
    sim.way.ahead(a, (i - BACK) * STEP, F);
    W[i * 4] = F.x; W[i * 4 + 1] = F.z; W[i * 4 + 2] = F.dx; W[i * 4 + 3] = F.dz;
  }
  const m = (laid >> 1) * 4;
  cx = W[m]; cz = W[m + 1]; cr = (laid * STEP) / 2 + 6;
}

const at = { lon: 0, lat: 0, i: 0 };
function place(x: number, z: number) {
  let best = Infinity, bi = 0;
  for (let i = 0; i < laid; i++) {
    const d = (x - W[i * 4]) ** 2 + (z - W[i * 4 + 1]) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  const i = bi * 4, rx = x - W[i], rz = z - W[i + 1];
  at.lon = (bi - BACK) * STEP + rx * W[i + 2] + rz * W[i + 3];
  at.lat = rz * W[i + 2] - rx * W[i + 3];
  at.i = i;
  return at;
}


interface Thing { lon: number; lat: number; v: number; across: number; half: number; i: number; b: Body | null; o: Agent | null; party: object | null; left: number; right: number }
const things: Thing[] = [];
let count = 0;
const bodies: Body[] = [];
let me: Agent;

function note(v: number, across: number, half: number, b: Body | null, o: Agent | null) {
  const t = (things[count] ??= { lon: 0, lat: 0, v: 0, across: 0, half: 0, i: 0, b: null, o: null, party: null, left: 0, right: 0 });
  count++;
  t.lon = at.lon; t.lat = at.lat; t.i = at.i; t.v = v; t.across = across; t.half = half; t.b = b; t.o = o;
  t.party = null; t.left = t.right = 0;
  return t;
}

const peer = (o: Agent) => {
  if (o === me || Math.abs(o.y - me.y) > 3) return;
  place(o.x, o.z);
  if (Math.abs(at.lat) > 4.5) return;
  const dot = o.dx * W[at.i + 2] + o.dz * W[at.i + 3];
  if (Math.abs(dot) > 0.7) at.lat += (o.shiftGoal - o.shift) * Math.sign(dot);
  note(o.v * dot, o.v * (o.dz * W[at.i + 2] - o.dx * W[at.i + 3]), Math.abs(dot) > 0.7 ? o.hw : o.hl, null, o);
};

function gather(sim: Sim, a: Agent) {
  count = 0; me = a;
  const end = (laid - 1 - BACK) * STEP + 2;
  for (const b of sim.life.ops.bodies(cx, cz, cr, bodies)) {
    if ((b.x - cx) ** 2 + (b.z - cz) ** 2 > cr * cr || Math.abs((b.y ?? a.y) - a.y) > 3) continue;
    place(b.x, b.z);
    if (Math.abs(at.lat) > 4.5 || at.lon > end || at.lon < -BACK * STEP - 2) continue;
    const dx = W[at.i + 2], dz = W[at.i + 3], person = b.kind === 'ped' || b.kind === 'player';
    const t = note(b.vx * dx + b.vz * dz, b.vz * dx - b.vx * dz, person ? 0 : Math.max(b.hw, b.hl * 0.5), b, null);
    if (!walking(b)) continue;
    if (Math.abs(t.across) < 1.2 && along(b, dx, dz)) t.across = 0;
    if (Math.abs(t.across) < 0.8) {
      t.party = partyOf(b, dx, dz);
      if (t.party) { t.left = folk!.leeway(ped(b)!, dx, dz, -1); t.right = folk!.leeway(ped(b)!, dx, dz, 1); }
    }
  }
  sim.around(cx, cz, cr, peer);
}

const find = (who: Body | Agent) => { for (let i = 0; i < count; i++) if (things[i].b === who || things[i].o === who) return things[i]; return undefined; };


const span = { lo: 0, hi: 0 };

function limits(sim: Sim, a: Agent, far: number, guide: Body | null) {
  span.lo = -3; span.hi = 3;
  let d = -a.s, l: Lane | undefined = a.lane;
  for (let k = 0; l && d < far; d += l.len, l = a.plan[k++]) {
    if (l.src) continue;
    const e = l.edge, edge = Math.max(Math.abs(l.lat), e.width / 2 - (e.road.bridge || e.road.tunnel ? 0.45 : 0.2));
    span.lo = Math.max(span.lo, -edge - l.lat); span.hi = Math.min(span.hi, edge - l.lat);
  }
  const who = guide && ped(guide);
  if (who && folk) for (let d2 = 0; d2 <= far; d2 += 5) { sim.way.ahead(a, d2, F); folk.ground(who, F.x, F.z, F.dx, F.dz, span); }
  span.lo = Math.min(span.lo, 0); span.hi = Math.max(span.hi, 0);
}

let lead: Thing;
function sideOf(t: Thing, s: number) {
  const ref = t.party && t.party === lead.party ? lead : t;
  return ref.lat >= s ? 1 : -1;
}

function clearOf(a: Agent, s: number, end: number, T: number, give: number) {
  let worst = 9;
  for (let i = 0; i < count; i++) {
    const t = things[i];
    if (t.lon < -2.5 && (t.v <= a.v || t.lon + (t.v - a.v) * T < -2.5)) continue;
    if (Math.min(t.lon, t.lon + t.v * T) > end) continue;
    if (t.half > 0) {
      if (t.lon < 0 && t.v >= 0 && Math.abs(t.lat - a.shift) < 0.5) continue;
      if (t !== lead && t.o && t.lon > 3 && t.v > 2.5 && t.lon + (t.v - Math.max(a.v, 4)) * T > 4) continue;
      worst = Math.min(worst, Math.abs(t.lat - s) - t.half - a.hw + 0.75);
      continue;
    }
    const k = sideOf(t, s);
    let off = (t.lat - s) * k;
    if (Math.abs(t.across) > 0.8) { const later = off + t.across * k * Math.min(T, 2); off = later * off <= 0 ? 0 : Math.min(off, later); }
    if (give > 0 && off < ROOM) off += Math.min(ROOM - off, give * (k > 0 ? t.right : t.left));
    if (t.b!.kind === 'player') off -= 0.3;
    worst = Math.min(worst, off);
  }
  return worst;
}

const TRIES = [0, 0.35, 0.7, 1.1, -0.25, -0.5];
function choose(a: Agent, t: Thing, end: number, T: number, give: number, only = 0) {
  lead = t;
  const need = t.half > 0 ? t.half + a.hw + 0.45 : ROOM;
  let best = NaN, low = Infinity;
  for (let k = -1; k <= 1; k += 2) {
    if (only && k !== only) continue;
    for (const extra of TRIES) {
      if (extra < 0 && (give === 0 || t.half > 0)) continue;
      const s = clamp(t.lat + k * (need + extra), span.lo, span.hi);
      if ((s - t.lat) * k < (t.half > 0 ? need - 0.15 : 0.4)) continue;
      const c = clearOf(a, s, end, T, give);
      if (c < LEAST) continue;
      const cost = Math.abs(s - a.shift) + Math.abs(s) * 0.3 + (k > 0 ? 0.4 : 0) + Math.max(0, ROOM - c) * 5;
      if (cost < low) { low = cost; best = s; }
    }
  }
  return best;
}

function warn(sim: Sim, s: number, end: number) {
  for (let i = 0; i < count; i++) {
    const t = things[i];
    if (!t.party || t.lon < -1.5 || Math.min(t.lon, t.lon + t.v * 2.5) > end || Math.abs(t.lat - s) > ROOM + 0.8) continue;
    const dx = W[t.i + 2], dz = W[t.i + 3];
    folk!.ask(ped(t.b!)!, W[t.i] - dz * s, W[t.i + 1] + dx * s, dx, dz, sideOf(t, s), ROOM + 0.1, sim);
  }
}

function steer(a: Agent, s: number) {
  if (Math.abs(s - a.shiftGoal) < 0.05 && a.shiftGoal !== 0) return;
  a.shiftGoal = Math.abs(s) < 0.05 ? 0.05 : s;
  if (a.mover) a.mover.due = 0;
}

function finish(a: Agent, ok: boolean, now: number) {
  passes.delete(a);
  if (!ok) rest.set(a, now + 2);
  a.passing = null; a.shiftGoal = 0;
  (a.lane.shared ?? a.lane).agents.sort((p, q) => q.s - p.s);
}

function reach(t: Thing, top: number) {
  const pace = Math.max(3.5, Math.min(top, 5.5));
  const T = clamp((t.lon + 3) / Math.max(1.5, pace - t.v), 1.2, t.half > 0 ? 10 : 6);
  return { T, end: clamp(t.lon + Math.max(0, t.v) * T + 2.5, 4, 34) };
}

export function passOnPath(sim: Sim, a: Agent, raw: number): boolean {
  if (a.cls !== BIKE || !a.ambient) return false;
  let p = passes.get(a);
  if (p && a.passing !== p.mark) { passes.delete(a); p = undefined; }
  if (!p && !a.blocker && !a.leader) return false;
  const now = sim.time, top = sim.life.ops.cruise(a, a.lane.edge), host = hosts.get(sim);
  folk = host?.courtesy();
  if (!p) {
    if (a.passing || !shared(a.lane.edge) || a.pull > now || a.halt > now || a.push > 0 || a.ox !== 0 || a.oz !== 0) return false;
    if ((a.x - sim.focus.x) ** 2 + (a.z - sim.focus.z) ** 2 > NEAR * NEAR || now < (rest.get(a) ?? 0)) return false;
    const b = a.blocker, o = a.leader, m = a.mover;
    const gap = b ? Math.min(a.scanGap, m && m.by === b ? m.gap - m.gone : Infinity) : Infinity;
    const foot = !!b && walking(b) && gap < 17;
    const slow = !foot && !!o && o.cls === BIKE && raw < 9 && o.v > 1.5 && o.v < top - 0.9 && !o.passing && o.ambient;
    if (!foot && !slow) return false;
    const run = runway(a, 40);
    if (run < 8) return false;
    lay(sim, a, Math.min(run + 4, 39));
    gather(sim, a);
    const who: Body | Agent = foot ? b! : o!, t = find(who);
    if (!t || (foot && (Math.abs(t.across) > 0.8 || t.v > top - 1.5))) return false;
    const { T, end } = reach(t, top);
    if (end > run + 3) return false;
    limits(sim, a, end, foot ? b : null);
    let s = choose(a, t, end, T, 0.4);
    if (Number.isNaN(s) && foot) s = choose(a, t, end, T, 0.8);
    if (Number.isNaN(s)) return false;
    const mark: Body = { x: who.x, z: who.z, vx: 0, vz: 0, hl: who.hl, hw: who.hw, dx: a.dx, dz: a.dz, kind: 'crash' };
    p = { mark, who, since: now, side: Math.sign(s - t.lat), moved: now };
    passes.set(a, p);
    a.passing = mark;
    steer(a, s);
    warn(sim, s, end);
    a.think = 0.3;
    if (host && foot && t.v > 0.4 && now - host.rung > 5 && (a.x - sim.focus.x) ** 2 + (a.z - sim.focus.z) ** 2 < 35 * 35) { host.rung = now; host.ring(a); }
    return true;
  }

  const w = p.who, run = runway(a, 40);
  p.mark.x = w.x; p.mark.z = w.z;
  lay(sim, a, Math.min(Math.max(run + 4, 12), 39));
  gather(sim, a);
  const t = find(w), lon = t ? t.lon : place(w.x, w.z).lon, s = a.shiftGoal;
  if (a.v > 1) p.moved = now;
  let beside = false, next: Thing | undefined;
  for (let i = 0; i < count; i++) {
    const u = things[i], need = u.half > 0 ? u.half + a.hw + 0.3 : 1.15;
    if (Math.abs(u.lat - clamp(u.lat, Math.min(0, s), Math.max(0, s))) > need) continue;
    if (u.lon > -2.6 && u.lon < 2.5) beside = true;
    else if (u.lon >= 2.5 && u.lon < 12 && Math.abs(u.lat) < need && (!next || u.lon < next.lon) && (u.o ? u.o.cls === BIKE && u.v > 1.5 && u.v < top - 0.9 : walking(u.b!) && Math.abs(u.across) < 0.8)) next = u;
  }
  if (a.pull > now || a.push > 0 || (run < 3 && (!beside || run <= 0))) { finish(a, lon < 0, now); return false; }
  if (!t || lon < -2.6) {
    if (next && run > 10 && now - p.since < 25) {
      const { T, end } = reach(next, top);
      if (end <= run + 3) {
        limits(sim, a, end, next.b);
        lead = next;
        const to = clearOf(a, s, end, T, 0.5) >= LEAST ? s : choose(a, next, end, T, 0.8, beside ? Math.sign(s - next.lat) : 0);
        if (!Number.isNaN(to)) {
          p.who = next.b ?? next.o!; p.mark.hl = p.who.hl; p.mark.hw = p.who.hw; p.side = Math.sign(to - next.lat) || p.side;
          steer(a, to); warn(sim, to, end);
          return true;
        }
      }
    }
    if (!beside || now - p.moved > 4) finish(a, true, now);
    return true;
  }
  const { T, end } = reach(t, top);
  lead = t;
  if (!beside && lon > 2.5 && (now - p.moved > 3 || now - p.since > 30)) { finish(a, false, now); return false; }
  if (now - p.moved > 8) { finish(a, false, now); return false; }
  if (clearOf(a, s, end, T, lon < 6 ? 0.3 : 0.8) < LEAST - 0.1) {
    limits(sim, a, end, t.b);
    const to = choose(a, t, end, T, 0.8, beside || lon < 4 ? p.side : 0);
    if (!Number.isNaN(to)) { steer(a, to); p.side = Math.sign(to - t.lat); }
    else if (!beside && lon > 2.5) { finish(a, false, now); return false; }
  }
  warn(sim, a.shiftGoal, end);
  a.think = Math.min(a.think, 0.3);
  return true;
}

export const rollingPast = (a: Agent) => a.cls === BIKE && a.passing !== null && passes.get(a)?.mark === a.passing;

export function pastWalker(a: Agent, b: Body, lat: number, d: number, dx: number, dz: number) {
  if (!walking(b) || !rollingPast(a)) return 0;
  const across = b.vz * dx - b.vx * dz;
  if (Math.abs(across) > 1.2 || (Math.abs(across) > 0.6 && !along(b, dx, dz))) return 0;
  const off = lat - clamp(a.shiftGoal - a.shift, -0.6 * d, 0.6 * d);
  const need = d > 6 && partyOf(b, dx, dz) ? TIGHT - 0.4 : TIGHT;
  return Math.abs(off + clamp(across, -0.6, 0.6) * 0.5) > need ? 1 : -1;
}

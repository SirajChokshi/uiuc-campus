import { CAR, type Lane } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent, Body, Sim, Wait } from '../sim.ts';

const BEFORE = 1.2, AFTER = 1.0;
const FORESIGHT = 6;
const EASY = 2;
const STEP = 3, MOST = 24;

const P = sample();
const W = new Float64Array(MOST * 4);

interface Mind {
  on: boolean; by: Body | null; x: number; z: number; until: number;
  pass: Body | null; passUntil: number;
  line: Lane | null; lineAt: number;
  press: number; pressAt: number; worn: number;
}
const minds = new WeakMap<Agent, Mind>();
function mindOf(a: Agent) {
  let m = minds.get(a);
  if (!m) minds.set(a, (m = { on: false, by: null, x: 0, z: 0, until: -9, pass: null, passUntil: -9, line: null, lineAt: -9, press: 0, pressAt: -9, worn: -9 }));
  return m;
}

interface Gait { vx: number; vz: number; at: number }
const gaits = new WeakMap<Body, Gait>();
function gaitOf(b: Body, now: number) {
  let g = gaits.get(b);
  if (!g) gaits.set(b, (g = { vx: b.vx, vz: b.vz, at: now }));
  else if (now > g.at) {
    const dt = now - g.at, k = dt > 1 ? 1 : 1 - Math.exp(-dt / 0.4);
    g.vx += (b.vx - g.vx) * k; g.vz += (b.vz - g.vz) * k; g.at = now;
  }
  return g;
}

function eta(v: number, d: number) {
  if (d <= 0) return 0;
  if (v >= 6) return d / v;
  const acc = 1.8, t1 = (6 - v) / acc, d1 = ((v + 6) / 2) * t1;
  return d <= d1 ? (Math.sqrt(v * v + 2 * acc * d) - v) / acc : t1 + (d - d1) / 6;
}

const crosser = (b: Body) => b.kind === 'ped' && !!b.crossing && !b.ai;
const drives = (a: Agent) => a.cls === CAR && !a.trip?.urgent;

export function watchCrossers(sim: Sim, a: Agent, near: Body[], look: number, eager: boolean) {
  if (!drives(a) || a.passing) return;
  const now = sim.time;
  let m = minds.get(a);
  let far = -1;
  for (let i = 0; i < near.length; i++) {
    const b = near[i];
    if (crosser(b)) far = Math.max(far, Math.sqrt((b.x - a.x) ** 2 + (b.z - a.z) ** 2));
  }
  if (far < 0) { if (m?.on) bridge(a, m, now); return; }
  m ??= mindOf(a);
  m.worn = eager || a.stuck > 7 ? now + 6 : m.worn;
  const worn = now < m.worn;
  const other = a.scanGap, otherBy = a.blocker && !crosser(a.blocker) ? a.blocker : null;
  a.scanGap = Infinity; a.scanV = 0; a.blocker = null;

  const n = Math.min(MOST, Math.ceil(Math.min(look + a.hl + 2, far * 1.3 + 12) / STEP) + 1);
  for (let i = 0; i < n; i++) {
    const d = i * STEP;
    sim.way.ahead(a, d, P);
    let sh = a.shift;
    if (a.glide) { const u = Math.min(1, a.glideAt + d / a.glideLen); sh += a.glideFrom * (1 - u * u * (3 - 2 * u)); }
    W[i * 4] = P.x - P.dz * sh + a.ox; W[i * 4 + 1] = P.z + P.dx * sh + a.oz; W[i * 4 + 2] = P.dx; W[i * 4 + 3] = P.dz;
  }
  const held = !worn && (m.on || now < m.until), half = a.hw + 0.75;
  const straight = W[2] * W[(n - 1) * 4 + 2] + W[3] * W[(n - 1) * 4 + 3] >= 0.8;
  let best = Infinity, by: Body | null = null, kept = 0;
  for (let j = 0; j < near.length; j++) {
    const b = near[j];
    if (!crosser(b)) { near[kept++] = b; continue; }
    if (eager && a.v < 4) continue;
    const g = gaitOf(b, now), sp = Math.sqrt(g.vx * g.vx + g.vz * g.vz);
    let bi = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const q = (b.x - W[i * 4]) ** 2 + (b.z - W[i * 4 + 1]) ** 2; if (q < bd) { bd = q; bi = i; } }
    let dx = W[bi * 4 + 2], dz = W[bi * 4 + 3];
    const rx = b.x - W[bi * 4], rz = b.z - W[bi * 4 + 1], lat = rz * dx - rx * dz, inside = Math.abs(lat) <= half;
    let d = bi * STEP + rx * dx + rz * dz, tIn = 0, tOut = 8, px = b.x, pz = b.z;
    let ux = 0, uz = 0, left = Infinity, pace = sp;
    const far = b.far;
    if (far) {
      const fx = far.x - b.x, fz = far.z - b.z, l = Math.sqrt(fx * fx + fz * fz);
      if (l > 0.5) { ux = fx / l; uz = fz / l; left = l; pace = Math.min(3.5, Math.max(1.3, g.vx * ux + g.vz * uz)); } else pace = 0;
    } else if (sp >= 0.4) { ux = g.vx / sp; uz = g.vz / sp; pace = Math.max(sp, 0.8); } else pace = 0;
    if (worn && inside && Math.abs(lat) > a.hw + 0.5) continue;
    if (inside) {
      const vl = (uz * dx - ux * dz) * pace, vo = (ux * dx + uz * dz) * pace;
      if (Math.abs(vl) > 0.4) tOut = (half - (vl > 0 ? lat : -lat)) / Math.abs(vl);
      if (vo < 0 && !worn) d += Math.max(vo * Math.min(tOut, 1.5, left / pace), -1.5);
    } else if (!pace) {
      if (!held || m.by !== b || Math.abs(lat) > half + 0.4) continue;
    } else {
      let hit = -1, hs = Infinity, ht = 0;
      for (let k = 0; k + 1 < n; k++) {
        const ax = W[k * 4], az = W[k * 4 + 1], ex = W[k * 4 + 4] - ax, ez = W[k * 4 + 5] - az, den = ux * ez - uz * ex;
        if (den < 0.3 * STEP && den > -0.3 * STEP) continue;
        const qx = ax - b.x, qz = az - b.z, s = (qx * ez - qz * ex) / den;
        if (s <= 0 || s > hs) continue;
        const t = (qx * uz - qz * ux) / den;
        if (t < 0 || t > 1) continue;
        hs = s; hit = k; ht = t;
      }
      if (hit < 0) continue;
      dx = W[hit * 4 + 2]; dz = W[hit * 4 + 3];
      const side = Math.min(hs, half / Math.max(0.5, Math.abs(uz * dx - ux * dz)));
      if (hs - side > left + 0.3) continue;
      tIn = (hs - side) / pace; tOut = (hs + side) / pace;
      d = (hit + ht) * STEP - Math.max(-1.5, Math.min(1.5, side * (ux * dx + uz * dz)));
      px = b.x + ux * (hs - side); pz = b.z + uz * (hs - side);
    }
    const gap = d - a.hl - 0.35;
    if (d < (inside && a.v < 3 ? a.hl * 0.3 : a.hl * 0.5) || gap > look) continue;
    if (tIn > 0) {
      if (tIn > (worn ? 0.8 : held ? FORESIGHT + 1.5 : FORESIGHT)) continue;
      const gone = eta(a.v, Math.max(0, gap) + 2 * a.hl + 1);
      const spare = worn ? 0 : held ? BEFORE + 1.2 : m.pass === b && now < m.passUntil ? BEFORE / 2 : BEFORE;
      const late = !held && a.v > 4 && tIn > gone && (a.v * a.v) / (2 * Math.max(0.5, gap)) > 6.5;
      if (late || tIn > gone + spare) { if (tIn < 4) { m.pass = b; m.passUntil = now + 0.6; } continue; }
    }
    if (!held && straight && a.v > 4 && tOut + AFTER + (inside ? 1.2 : 0.5) < gap / Math.max(a.v, 6)) continue;
    if (gap < best) { best = Math.max(0, gap); by = b; m.x = px; m.z = pz; }
  }
  near.length = kept;
  if (by) { m.on = true; m.until = now + 0.5; m.by = by; a.scanGap = best; a.blocker = by; }
  else if (worn) m.on = false;
  else if (m.on) bridge(a, m, now);
  if (otherBy && other < a.scanGap) { a.scanGap = other; a.blocker = otherBy; }
}

function bridge(a: Agent, m: Mind, now: number) {
  if (now < m.until && m.by && a.v > 1) {
    const g = (m.x - a.x) * a.dx + (m.z - a.z) * a.dz - a.hl - 0.35;
    if (g > 0) { if (g < a.scanGap) { a.scanGap = g; a.scanV = 0; a.blocker = m.by; } return; }
  }
  m.on = false;
}

export function walkLeft(b: Body, sp: number) {
  const f = b.far!;
  return (Math.sqrt((f.x - b.x) ** 2 + (f.z - b.z) ** 2) + 1) / Math.max(sp, 0.5);
}

const onFoot = (b: Body | null) => !!b && b.kind === 'ped' && !b.ai;

export function lineRoom(a: Agent, link: Lane, now: number) {
  const old = (a.v * a.v) / 12;
  if (!onFoot(a.blocker) || !drives(a)) return old;
  const m = minds.get(a);
  if (m && m.line === link && now - m.lineAt < 0.4) return -1;
  return a.v < 2 ? old : (a.v * a.v) / 7;
}

export function lineHeld(a: Agent, link: Lane, now: number, w: Wait | null) {
  if (w === 'ped' && onFoot(a.blocker)) { const m = mindOf(a); m.line = link; m.lineAt = now; }
  return w;
}

export function brakeFor(a: Agent, ac: number, base: number, gap: number, stand: number, now: number, dt: number) {
  if (!onFoot(a.blocker) || !drives(a) || a.v < 0.5 || gap === Infinity) return ac;
  const v = a.v, m = mindOf(a), real = gap;
  if (m.on && a.scanGap > gap && a.scanGap - gap < 3) gap = Math.max(gap, a.scanGap - 0.6);
  let room = gap - stand;
  if (room < (v * v) / 7) room = Math.min(gap - Math.min(stand, 1), (v * v) / 7);
  room -= v * 0.15;
  const need = (v * v) / (2 * Math.max(0.3, room));
  let out: number;
  if (need > 7.5) out = v < 3 ? -Math.min(9, need) : -9;
  else if (v < 2 && room < 1) out = -Math.max(2.5, need * 1.2);
  else if (need < EASY / 2) out = room < 6 ? Math.min(0, (Math.sqrt(EASY * Math.max(0, room)) - v)) : Math.min((EASY / 2 - need) * 2.5, Math.max(0, (Math.sqrt(1.2 * EASY * room) - v) * 1.2));
  else out = -need * 1.1;
  const calm = (gap + 0.35) / 1.2;
  if (v > calm && calm > 2.6) out = Math.min(out, -Math.max(need, 1) - (v - calm) * 1.5);
  if (real < 3) out = Math.min(out, -(v * v) / (2 * Math.max(0.3, real - 0.4)));
  const was = now - m.pressAt < 0.3 ? m.press : Math.min(a.acc, 0), most = (need > 6 ? 60 : need > 4 ? 20 : 10) * dt;
  if (out < was - most) out = was - most;
  m.press = out; m.pressAt = now;
  return Math.min(out, Math.max(base, Math.min(ac, -3)));
}

export function beyondLeader(a: Agent, ac: number, now: number, dt: number) {
  const m = minds.get(a);
  if (!m?.on || a.v < 2 || a.scanGap === Infinity || a.blocker !== m.by) return ac;
  return brakeFor(a, ac, ac, Math.max(0, a.scanGap), 3, now, dt);
}

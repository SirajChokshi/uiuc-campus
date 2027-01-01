
import { yawFromDir } from '../../../core/geo.ts';
import { allows } from '../../../core/peaceful.ts';
import { isSeatActivity } from '../../characters/climb/indoor/names.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { heldBack } from '../../vehicles/peaceful-impact/part.ts';
import type { Agent } from '../agent.ts';
import { rolling } from '../bugactors/skater.ts';
import { chosen, keepLine, open } from '../ncross/rider.ts';
import { guardBorrow } from '../peaceful-react/borrow.ts';
import { calm } from '../reactions/crowd.ts';
import type { Rolling } from '../reactions/host.ts';
import type { Sim } from '../sim.ts';
import { clamp } from '../util.ts';

export const calmly = (): boolean => !allows('harm');

const CAR_AHEAD = 3.2, RIDE_AHEAD = 2.8;
const WALK = 2.1, JOG = 3;
const LINGER = 0.8;

interface Inner { world: { yielding?(v: Vehicle): boolean; groundY(x: number, z: number, near?: number): number }; parkedNear(x: number, z: number): readonly Rolling[]; parked: readonly Rolling[]; steer(a: Agent, x: number, z: number, v: number, dt: number): void; move(a: Agent, dt: number): void }
interface Board { v: Vehicle; x: number; y: number; z: number; mx: number; mz: number; hw: number; hl: number; speed: number; player: boolean; small: boolean; board: boolean }
const boards = new WeakMap<Sim, Board>();

export function boardOf(sim: Sim): Rolling | null {
  const f = sim.focus, sp = Math.hypot(f.vx, f.vz);
  if (!f.onFoot || f.inside || sp < 0.8 || !rolling(sim)) return null;
  let b = boards.get(sim);
  if (!b) boards.set(sim, (b = { v: { position: f, driver: 'player', kind: 'bike' } as unknown as Vehicle, x: 0, y: 0, z: 0, mx: 0, mz: 0, hw: 0.3, hl: 0.45, speed: 0, player: true, small: true, board: true }));
  b.x = f.x; b.y = f.y; b.z = f.z; b.mx = f.vx / sp; b.mz = f.vz / sp; b.speed = sp;
  return b;
}

const roomOf = (c: Rolling) => (c.small ? (c.player ? 1.35 : 1.1) : c.hw + (c.player ? 0.9 : 0.7));
const bodyOf = (c: Rolling) => c.hw + 0.35;
const onRoad = (sim: Sim, x: number, z: number, m = 0) => !!sim.net.roadAt(x, z, m, false);

function trusted(sim: Sim, a: Agent, c: Rolling, ahead: number, lat: number): boolean {
  if (c.small && c.player) return false;
  const p = a.position, ai = !c.player && c.v.driver === 'ai';
  if (!c.small && a.state !== 'cross' && !onRoad(sim, p.x, p.z, 0.2) && onRoad(sim, c.x, c.z)) {
    const x = c.x + c.mx * Math.max(0, ahead), z = c.z + c.mz * Math.max(0, ahead);
    return ai || Math.abs(lat) > bodyOf(c) + 0.15 || onRoad(sim, x, z, -0.3);
  }
  if (!ai) return false;
  const sp = Math.abs(c.speed);
  if (!c.small && a.state === 'cross' && ((sim as unknown as Inner).world.yielding?.(c.v) || (ahead - c.hl) / sp > 1.6 || sp < 2.5)) return true;
  return false;
}

const RESUME = 3;
const PATIENT = 2.5;
const held = new WeakMap<Vehicle, { until: number; mx: number; mz: number }>();
const waiting = { v: null as unknown as Vehicle, x: 0, y: 0, z: 0, mx: 0, mz: 0, hw: 0, hl: 0, speed: 0, player: false, small: false };
const waits = new WeakMap<Vehicle, Rolling>();

function waitsFor(sim: Sim, v: Vehicle): boolean {
  const h = held.get(v);
  if (heldBack(v)) {
    const k = Math.sign(v.speed || 1);
    if (h) h.until = sim.time + PATIENT;
    else held.set(v, { until: sim.time + PATIENT, mx: -Math.sin(v.yaw) * k, mz: -Math.cos(v.yaw) * k });
    if (h && Math.abs(v.speed) > 0.5) { h.mx = -Math.sin(v.yaw) * k; h.mz = -Math.cos(v.yaw) * k; }
    return true;
  }
  return !!h && sim.time < h.until && v.driver !== 'none';
}

function resuming(c: Rolling): Rolling {
  const h = held.get(c.v)!;
  let w = waits.get(c.v) as typeof waiting | undefined;
  if (!w) waits.set(c.v, (w = { ...waiting, v: c.v }));
  w.x = c.x; w.y = c.y; w.z = c.z; w.mx = h.mx; w.mz = h.mz; w.hw = c.hw; w.hl = c.hl; w.speed = RESUME; w.player = c.player; w.small = c.small;
  return w;
}

const found = { c: null as Rolling | null, t: 0, ahead: 0, lat: 0, across: 0, room: 0, held: false };

function weigh(sim: Sim, a: Agent, c: Rolling, vx: number, vz: number, kept: boolean, held = false) {
  const p = a.position, sp = Math.abs(c.speed), lead = c.small ? RIDE_AHEAD : CAR_AHEAD, reach = c.hl + 3 + (sp + 2) * lead;
  const ox = p.x - c.x, oz = p.z - c.z;
  if (Math.abs(ox) > reach || Math.abs(oz) > reach || Math.abs(p.y - c.y) > 2) return;
  const ahead = ox * c.mx + oz * c.mz, lat = oz * c.mx - ox * c.mz;
  if (ahead < -c.hl - 0.5) return;
  const closing = Math.max(sp, held ? RESUME : 0) - (vx * c.mx + vz * c.mz);
  if (closing < 0.4) return;
  const t = Math.max(0, ahead - c.hl) / closing, room = roomOf(c);
  if (t > lead || (found.c && t >= found.t)) return;
  const across = vz * c.mx - vx * c.mz, then = lat + across * t, after = then + across * Math.min(1.2, (2 * c.hl + 0.8) / closing);
  const edge = room + (kept ? 0.5 : 0);
  if (Math.abs(lat) > edge && Math.abs(then) > edge && Math.abs(after) > edge && lat * after > 0) return;
  if (held && !c.player && a.state === 'cross') return;
  if (trusted(sim, a, c, ahead, lat)) return;
  found.c = c; found.t = t; found.ahead = ahead; found.lat = lat; found.across = across; found.room = room; found.held = held;
}

export function soonest(sim: Sim, a: Agent, vx = 0, vz = 0, kept = false) {
  found.c = null;
  const cars = sim.crowd.host.cars;
  for (let i = 0; i < cars.length; i++) weigh(sim, a, cars[i], vx, vz, kept, waitsFor(sim, cars[i].v));
  const parked = (sim as unknown as Inner).parked;
  for (let i = 0; i < parked.length; i++) {
    const c = parked[i];
    if (c.v.driver !== 'none' && Math.abs(c.x - a.position.x) < 15 && Math.abs(c.z - a.position.z) < 15 && waitsFor(sim, c.v)) weigh(sim, a, resuming(c), vx, vz, kept, true);
  }
  const b = boardOf(sim);
  if (b) weigh(sim, a, b, vx, vz, kept);
  return found;
}

function clearAt(sim: Sim, a: Agent, x: number, z: number, c: Rolling): boolean {
  const p = a.position, o = sim.obs, e = a.edge, s = sim as unknown as Inner;
  if (o.rails?.bars(p, x, z, 0.2) || (sim.crowd.keepOut.any && sim.crowd.keepOut.crosses(p.x, p.z, x, z))) return false;
  if (e && !a.goal && (e.through || e.clipped || e.deck)) {
    if (Math.hypot(x - p.x, z - p.z) > 1.5 || o.hits(x, z, 0.25)) return false;
  } else if (!open(sim, a, x, z) && !(a.npc && o.free(x, z, 0.3) && !o.crossesWall(p.x, p.z, x, z) && onRoad(sim, p.x, p.z, 0.5))) return false;
  else if (!o.clearLine(p.x, p.z, x, z, 0.2)) return false;
  if (Math.abs(s.world.groundY(x, z, p.y) - p.y) > 0.8) return false;
  for (const q of s.parkedNear(x, z)) {
    const ox = x - q.x, oz = z - q.z, fx = -Math.sin(q.v.yaw), fz = -Math.cos(q.v.yaw);
    if (q.v !== c.v && Math.abs(ox * fx + oz * fz) < q.hl + 0.3 && Math.abs(oz * fx - ox * fz) < q.hw + 0.3) return false;
  }
  return true;
}

const out = { k: 0, d: 0 };
function side(sim: Sim, a: Agent, c: Rolling, lat: number, room: number, across: number, t: number) {
  const p = a.position, had = chosen.get(a), on = Math.abs(across) > 0.6 ? Math.sign(across) : 0;
  let first = Math.abs(lat) < 0.12 ? (a.id % 2 ? 1 : -1) : Math.sign(lat);
  if (on && room - lat * on <= room + lat * on + 1.2 && (room - lat * on) / Math.max(t - 0.2, 0.3) < WALK) first = on;
  else if (on) first = -on;
  if (had?.k && sim.time < had.until) first = had.k;
  out.k = 0; out.d = 0;
  for (const k of [first, -first]) {
    for (const r of [room + 0.35, bodyOf(c) + 0.25]) {
      const d = Math.max(0, r - lat * k);
      if (clearAt(sim, a, p.x - c.mz * k * d, p.z + c.mx * k * d, c)) { out.k = k; out.d = d; break; }
    }
    if (out.k) break;
  }
  if (!had?.k || sim.time >= had.until) { if (out.k) sim.crowd.gaze(a, c.v.position, 2); }
  chosen.set(a, { k: out.k, until: sim.time + 1.2 });
  return out;
}

const pace = (d: number, t: number) => clamp((d / Math.max(t - 0.4, 0.3)) * 1.2, 0.9, d / Math.max(t - 0.2, 0.2) > WALK ? JOG : WALK);
const keptBy = (sim: Sim, a: Agent) => { const h = chosen.get(a); return !!h?.k && sim.time < h.until; };

export const step = { x: 0, z: 0, v: 0, slow: 1, hold: false };

export function walkerStep(sim: Sim, a: Agent, vx: number, vz: number, lead: boolean) {
  step.x = step.z = step.v = 0; step.slow = 1; step.hold = false;
  if (a.dist > 70 || a.npc || a.mind?.act || a.passage) return step;
  const kept = keptBy(sim, a), m = soonest(sim, a, vx, vz, kept), c = m.c;
  if (!c) return step;
  const { t, lat, across, room } = m, on = Math.sign(across);
  step.hold = true;
  a.checkT = 0; a.checkX = a.position.x; a.checkZ = a.position.z;
  if (Math.abs(across) > 0.7 && -lat * on > room - 0.1) {
    if (m.held || (room - lat * on) / Math.abs(across) < t - 0.5) return step;
    const gap = -lat * on - room;
    step.slow = gap < 0.4 ? 0.02 : clamp((gap - 0.3) / 1.2, 0.15, 0.7);
    sim.crowd.gaze(a, c.v.position, 1.5);
    return step;
  }
  const k0 = chosen.get(a)?.k ?? 0;
  if (kept && lat * k0 >= room) {
    chosen.get(a)!.until = sim.time + 1.2;
    step.x = -c.mz * k0; step.z = c.mx * k0;
    keepLine(a, lead);
    return step;
  }
  const { k, d } = side(sim, a, c, lat, room, across, t);
  if (!k) { step.hold = false; return step; }
  step.x = -c.mz * k; step.z = c.mx * k;
  step.v = pace(d - 0.2, t);
  step.slow = Math.abs(across) > 0.7 ? 0.05 : 0.8;
  keepLine(a, lead);
  return step;
}

const BUSY = new Set(['rise', 'fight', 'shove']);

function standAside(sim: Sim, a: Agent, c: Rolling, lat: number, room: number, t: number): boolean {
  const crowd = sim.crowd, act = a.mind?.act, p = a.position;
  if (act && BUSY.has(act.kind)) return false;
  if (a.state === 'sit') {
    if (Math.abs(lat) < bodyOf(c) + 0.2 && a.timer > 0) a.timer = 0;
    crowd.gaze(a, c.v.position, 2);
    return false;
  }
  if (act?.kind === 'aside' && act.go) {
    const gx = act.go.x - c.x, gz = act.go.z - c.z;
    if (Math.abs(gz * c.mx - gx * c.mz) >= room - 0.1) {
      act.len = Math.max(act.len, act.t + t + LINGER);
      act.speed = Math.max(act.speed, pace(Math.hypot(act.go.x - p.x, act.go.z - p.z) - 0.2, t));
      return true;
    }
  }
  if (Math.abs(lat) >= room) {
    if (act?.kind === 'aside') act.len = Math.max(act.len, act.t + LINGER);
    return false;
  }
  const bound = !!a.spot?.anchor || a.goal?.free !== undefined;
  if (bound && Math.abs(lat) > bodyOf(c) + 0.3) return false;
  const { k, d } = side(sim, a, c, lat, room, 0, t);
  if (!k) return false;
  if (bound) {
    crowd.loosen(a);
    if (act) { act.loose = true; act.back = 'walk'; }
    else { a.state = 'walk'; a.timer = 20; }
  }
  if (act?.kind === 'talk') crowd.talk.end();
  const next = crowd.start(a, 'aside', t + LINGER, 'idle', { look: c.v.position });
  if (!next) return false;
  if (!crowd.mobile(a)) next.loose = true;
  if (!crowd.walk(a, next, { x: p.x - c.mz * k * d, z: p.z + c.mx * k * d }, Math.max(1.4, pace(d, t)))) { crowd.end(a); return false; }
  return true;
}

const walking = (a: Agent) => (a.state === 'walk' || a.state === 'cross') && !a.mind?.act;

const guided = new WeakSet<Sim>();
function guide(sim: Sim) {
  if (guided.has(sim)) return;
  guided.add(sim);
  const s = sim as unknown as Inner, steer = s.steer, move = s.move;
  let who: Agent | null = null, vx = 0, vz = 0, ux = 0, uz = 0, speed = 0, lead = false;
  s.steer = (a, tx, tz, v, dt) => {
    const p = a.position, l = Math.hypot(tx - p.x, tz - p.z);
    if (l < 1e-4 || v <= 0.01 || a.dist > 70 || a.npc || a.mind?.act) { steer.call(s, a, tx, tz, v, dt); return; }
    who = a; vx = a.velocity.x; vz = a.velocity.z; ux = (tx - p.x) / l; uz = (tz - p.z) / l; speed = v;
    lead = !!a.edge && !a.goal && (a.state === 'walk' || a.state === 'cross') && (!a.group || a.group.leader === a);
    steer.call(s, a, tx, tz, v, dt);
    who = null;
  };
  s.move = (a, dt) => {
    if (who === a) {
      who = null;
      const w = walkerStep(sim, a, ux * speed, uz * speed, lead);
      if (w.hold) {
        const back = Math.min(0, (ux * w.x + uz * w.z) * speed * w.slow), k = Math.min(1, dt * 6);
        a.velocity.x = vx + (ux * speed * w.slow + w.x * (w.v - back) - vx) * k;
        a.velocity.z = vz + (uz * speed * w.slow + w.z * (w.v - back) - vz) * k;
      }
    }
    move.call(s, a, dt);
  };
}

export function calmSense(sim: Sim, a: Agent) {
  guide(sim);
  guardBorrow(sim, sim.crowd);
  a.react = -1;
  if (a.dist > 80 || a.npc || a.passage || !calm(a.state) || a.mind?.rider) return;
  if (walking(a) && !(a.group && a.group.leader !== a && a.speed < 0.3 && !keptBy(sim, a))) return;
  if (a.state === 'cross') return;
  const m = soonest(sim, a, 0, 0, keptBy(sim, a)), c = m.c;
  if (!c) return;
  standAside(sim, a, c, m.lat, m.room, m.t);
}

export function calmHorn(sim: Sim, a: Agent, v: Vehicle) {
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), p = a.position, ox = p.x - v.position.x, oz = p.z - v.position.z;
  const c: Rolling = { v, x: v.position.x, y: v.position.y, z: v.position.z, mx: fx, mz: fz, hw: (v.size?.x || 1.9) / 2, hl: (v.size?.z || 4.5) / 2, speed: v.speed || 0, player: true, small: false };
  standAside(sim, a, c, oz * fx - ox * fz, roomOf(c), 1.5);
}

interface Post { x: number; z: number; tx: number; tz: number; wait: number; v: number; back: boolean; stuck: number; ex: number; ez: number }
const posts = new WeakMap<Agent, Post>();

export const to = { x: 0, z: 0, v: 0, look: null as { x: number; z: number } | null, away: false };
export function postStep(sim: Sim, a: Agent, dt: number, walks = false, vx = 0, vz = 0): boolean {
  const p = a.position;
  let had = posts.get(a);
  if (had && Math.hypot(had.ex - p.x, had.ez - p.z) > 1.5) { posts.delete(a); had = undefined; }
  if (had) { had.ex = p.x; had.ez = p.z; }
  const m = soonest(sim, a, vx, vz, !!had), c = m.c;
  to.x = to.z = to.v = 0; to.look = null; to.away = false;
  if (c) {
    const { t, lat, room, across } = m, on = Math.sign(across);
    to.look = c.v.position;
    if (walks && Math.abs(across) > 0.7 && -lat * on > room - 0.1) {
      if (m.held || (room - lat * on) / Math.abs(across) < t - 0.5) return false;
      if (-lat * on - room > 0.8) return false;
      to.x = p.x; to.z = p.z; to.away = true;
      return true;
    }
    let s = had;
    const off = s && !s.back ? Math.abs((s.tx - c.x) * -c.mz + (s.tz - c.z) * c.mx) : 0;
    if (Math.abs(lat) < room && off < room - 0.1) {
      const { k, d } = side(sim, a, c, lat, room, across, t);
      if (k) {
        if (!s) posts.set(a, (s = { x: p.x, z: p.z, tx: p.x, tz: p.z, wait: 0, v: 0, back: false, stuck: 0, ex: p.x, ez: p.z }));
        s.tx = p.x - c.mz * k * d; s.tz = p.z + c.mx * k * d; s.v = Math.max(1.4, pace(d, t)); s.back = false; s.stuck = 0;
      }
    }
    if (s) s.wait = LINGER;
  }
  const s = posts.get(a);
  if (!s) return false;
  if (!c) s.wait -= dt;
  if (s.wait <= 0) {
    if (walks) { posts.delete(a); return false; }
    if (!s.back) { s.back = true; s.stuck = 0; }
  }
  const x = s.back ? s.x : s.tx, z = s.back ? s.z : s.tz, d = Math.hypot(x - p.x, z - p.z);
  if (d < 0.12 || s.stuck > 1.2) {
    if (s.back) { posts.delete(a); return false; }
    to.x = p.x; to.z = p.z; to.away = true;
    return true;
  }
  const v = Math.min(s.back ? 1.3 : s.v, 0.6 + d * 2);
  if (a.speed < 0.15) s.stuck += dt; else s.stuck = 0;
  to.x = x; to.z = z; to.v = v; to.away = true;
  return true;
}

export const forgetPost = (a: Agent) => { posts.delete(a); };
export const atPost = (a: Agent) => posts.has(a);
export const seatedPose = (anim: string) => anim === 'sit' || anim === 'sit_ground' || anim === 'down' || anim === 'drive' || anim === 'ride' || anim === 'ride_stand' || isSeatActivity(anim as Agent['anim']);

export function calmNpc(sim: Sim, a: Agent, dt: number): boolean {
  const n = a.npc!;
  if (n.indoor || n.hidden || a.sheltered || seatedPose(n.anim)) return false;
  const host = sim.crowd.host;
  if (!postStep(sim, a, dt)) {
    if (a.speed > 0) { host.halt(a, dt); if (a.speed < 0.2) { a.velocity.x = a.velocity.z = 0; a.speed = 0; } }
    return false;
  }
  if (to.v > 0) { host.steer(a, to.x, to.z, to.v, dt); if (a.speed > 0.2) a.anim = 'walk'; }
  else {
    host.halt(a, dt);
    if (to.look) a.face = yawFromDir(to.look.x - a.position.x, to.look.z - a.position.z);
  }
  return true;
}

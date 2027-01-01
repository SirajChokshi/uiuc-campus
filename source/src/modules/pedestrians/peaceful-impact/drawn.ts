import { allows } from '../../../core/peaceful.ts';
import { GROUP } from '../../../core/physics.ts';
import { isSeated } from '../../characters/climb/indoor/names.ts';
import { asides } from '../../vehicles/peaceful-impact/people.ts';
import type { Sim } from '../sim.ts';
import { claim } from './claim.ts';

interface V3 { x: number; y: number; z: number }
interface Body { play?(anim: string, speed?: number): void; anim?: string; member?: { anim?: { anim?: string } }; object?: { visible: boolean; parent: unknown } }
interface Drawn {
  alive: boolean; seized: boolean; yielding?: boolean; released?: boolean; role?: string;
  position: V3; yaw: number; body?: Body | null; actor?: unknown;
  at: V3; turn: number; heldFor: number; stray: unknown;
  opts?: { seize?(): void; touchable?(): boolean };
  pace(): void; hold(): void; place(at: V3, yaw: number): void; resume(): void;
}
interface Step {
  p: Drawn; sim: Sim; by: object; x: number; z: number; y: number; yaw: number; tx: number; tz: number;
  at: V3; face: number; kept: number; wait: number; back: boolean; clear: () => boolean; pose: string; shown: string;
  play: Body['play']; own: Body['play']; walks: boolean; resume: () => void;
}
interface Inner { world: { groundY(x: number, z: number, near?: number): number }; parkedNear(x: number, z: number): readonly { v: object; x: number; z: number; hw: number; hl: number }[] }

const WALK = 2.1, BACK = 1.4, LINGER = 0.6, LONGEST = 10;
const ROOTED = /^(kneel|lie|lying|crawl|down|sit_ground|drive|ride|passenger|car_|bus_)/;
export const calmly = () => !allows('harm');
export const rooted = (anim: string) => isSeated(anim) || ROOTED.test(anim);
const steps = new Map<Drawn, Step>();
const loosed = new Map<Drawn, { sim: Sim; by: object; left: number; x: number; z: number; clear: () => boolean }>();
let last = -1;

const poseOf = (b: Body) => b.anim ?? b.member?.anim?.anim ?? 'idle';
const told = (f?: () => void) => { try { f?.(); } catch (e) { console.warn('[real]', e); } };
export const isDrawn = (p: unknown): p is Drawn => !!p && typeof (p as Drawn).place === 'function' && typeof (p as Drawn).pace === 'function' && !!(p as Drawn).body && !(p as Drawn).actor;

function free(p: Drawn) {
  if (!p.alive || p.released || !p.body?.object?.visible || !p.body.object.parent) return false;
  try { return !p.opts?.touchable || p.opts.touchable(); } catch { return false; }
}

export function inside(v: { position: V3; yaw: number; size: V3 }, x: number, z: number, m: number) {
  const dx = x - v.position.x, dz = z - v.position.z, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
  return Math.abs(dx * fx + dz * fz) < v.size.z / 2 + m && Math.abs(dz * fx - dx * fz) < v.size.x / 2 + m;
}

export function clearWay(sim: Sim, p: V3, x: number, z: number, by: object) {
  const o = sim.obs, s = sim as unknown as Inner, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < 0.01) return true;
  if (o.rails?.bars(p, x, z, 0.2) || (sim.crowd.keepOut.any && sim.crowd.keepOut.crosses(p.x, p.z, x, z))) return false;
  if (!o.free(x, z, 0.3) || o.crossesWall(p.x, p.z, x, z) || !o.clearLine(p.x, p.z, x, z, 0.2)) return false;
  const S = asides.ctx, dir = { x: dx / d, y: 0, z: dz / d };
  if (S?.physics?.raycast) for (const h of [0.6, 1.2]) for (const k of [-0.25, 0, 0.25]) {
    if (S.physics.raycast({ x: p.x - dir.z * k, y: p.y + h, z: p.z + dir.x * k }, dir, d + 0.3, GROUP.static | GROUP.prop)) return false;
  }
  const n = Math.ceil(d / 0.4), cars = S?.services.vehicles?.near(p.x, p.z, d + 8) ?? [];
  const v0 = by as { position?: V3; yaw?: number; size?: V3 }, inBy = !!v0.position && !!v0.size && inside(v0 as { position: V3; yaw: number; size: V3 }, p.x, p.z, 0.2);
  let y = p.y;
  const lift = p.y - s.world.groundY(p.x, p.z, p.y);
  for (let i = 1; i <= n; i++) {
    const qx = p.x + (dx * i) / n, qz = p.z + (dz * i) / n, g = s.world.groundY(qx, qz, y) + lift;
    if (!Number.isFinite(g) || Math.abs(g - y) > 0.4) return false;
    y = g;
    for (const v of cars) if ((v !== by || !inBy) && Math.abs(v.position.y - y) < 2 && inside(v, qx, qz, 0.2)) return false;
    for (const q of s.parkedNear(qx, qz)) if (q.v !== by && inside(q.v as { position: V3; yaw: number; size: V3 }, qx, qz, 0.3)) return false;
  }
  return true;
}

export function spotFor(sim: Sim, at: V3, x: number, z: number, x2: number, z2: number, by: object): [number, number] | null {
  const cx = (x + x2) / 2, cz = (z + z2) / 2, ux = asides.by === by ? asides.ux : 0, uz = asides.by === by ? asides.uz : 0;
  for (const along of [0, 1.5, 3]) for (const [qx, qz] of [[x, z], [x2, z2]]) for (const k of [1, 0.8]) {
    const ex = cx + (qx - cx) * k + ux * along, ez = cz + (qz - cz) * k + uz * along;
    if (clearWay(sim, at, ex, ez, by)) return [ex, ez];
  }
  return null;
}

function show(s: Step, anim: string, speed?: number) {
  if (s.shown === anim) return;
  s.shown = anim;
  s.play?.call(s.p.body, anim, speed);
}

function letGo(s: Step, back: boolean) {
  const p = s.p, b = p.body!;
  steps.delete(p);
  p.resume = s.resume;
  delete (p as { hurt?: boolean }).hurt;
  if (b.play === s.own) b.play = s.play;
  p.yielding = false;
  if (!p.seized) { if (p.alive) s.play?.call(b, s.pose); return; }
  if (back) p.place({ x: s.x, y: s.y, z: s.z }, s.yaw);
  s.play?.call(b, s.pose);
  s.resume.call(p);
}

function take(p: Drawn, sim: Sim, by: object, clear: () => boolean): Step {
  const q = p.position, b = p.body!, pose = poseOf(b), yaw = p.yaw;
  p.at.x = q.x; p.at.y = q.y; p.at.z = q.z;
  p.turn = yaw; p.stray = null; p.seized = true; p.yielding = true; p.heldFor = 0;
  told(p.opts?.seize);
  p.pace();
  const s: Step = { p, sim, by, x: p.at.x, z: p.at.z, y: p.at.y, yaw, tx: p.at.x, tz: p.at.z, at: { x: p.at.x, y: p.at.y, z: p.at.z }, face: yaw, kept: 0, wait: LINGER, back: false, clear, pose, shown: pose, play: b.play, own: b.play, walks: /^(walk|run|jog|sprint)/.test(pose), resume: p.resume };
  p.resume = () => letGo(s, false);
  Object.defineProperty(p, 'hurt', { configurable: true, get: () => false });
  if (b.play) b.play = s.own = (anim) => { s.pose = anim; if (/^(walk|run|jog|sprint)/.test(anim)) s.walks = true; };
  p.hold();
  steps.set(p, s);
  loosed.delete(p);
  claim([p, p.body, p.body!.object, p.at], () => steps.get(p) === s);
  return s;
}

function walk(s: Step, x: number, z: number, v: number, dt: number) {
  const dx = x - s.at.x, dz = z - s.at.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return true;
  const go = Math.min(d, v * dt), nx = s.at.x + (dx / d) * go, nz = s.at.z + (dz / d) * go;
  const w = (s.sim as unknown as Inner).world, g = w.groundY(nx, nz, s.at.y), h = w.groundY(s.at.x, s.at.z, s.at.y);
  if (Number.isFinite(g - h) && Math.abs(g - h) < 0.4) s.at.y += g - h;
  s.at.x = nx; s.at.z = nz;
  const turn = Math.atan2(Math.sin(Math.atan2(-dx, -dz) - s.face), Math.cos(Math.atan2(-dx, -dz) - s.face));
  s.face += Math.max(-8 * dt, Math.min(8 * dt, turn));
  show(s, 'walk', v);
  s.p.place(s.at, s.face);
  return go >= d;
}

function tick(t: number) {
  const dt = Math.max(0, Math.min(0.1, last < 0 ? 0 : t - last));
  last = t;
  if (dt <= 0) return;
  for (const [p, l] of loosed) {
    if ((l.left -= dt) <= 0 || !calmly() || !p.alive) { loosed.delete(p); continue; }
    const q = p.position, vx = (q.x - l.x) / dt, vz = (q.z - l.z) / dt, v = l.by as { position?: V3; yaw?: number; size?: V3 };
    l.x = q.x; l.z = q.z;
    if (!v.position || !v.size || p.seized || Math.hypot(vx, vz) < 0.3) continue;
    const c = v as { position: V3; yaw: number; size: V3 };
    if (!inside(c, q.x + vx * 0.3, q.z + vz * 0.3, 0.4)) continue;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), dx = q.x - c.position.x, dz = q.z - c.position.z;
    const along = dx * fx + dz * fz, side = Math.sign(dz * fx - dx * fz) || 1, room = c.size.z / 2 + 0.8, wide = c.size.x / 2 + 1.2;
    const end = Math.sign(along) || 1, cx = c.position.x + fx * end * Math.max(room, Math.abs(along)), cz = c.position.z + fz * end * Math.max(room, Math.abs(along));
    if (drawnWay(l.sim, p, cx - fz * side * wide, cz + fx * side * wide, cx + fz * side * wide, cz - fx * side * wide, l.clear, l.by)) steps.get(p)!.walks = true;
  }
  if (!steps.size) return;
  for (const s of steps.values()) {
    if (!s.p.seized) { letGo(s, false); continue; }
    if (!calmly() || !free(s.p)) { letGo(s, false); continue; }
    s.kept += dt;
    if (!s.back) {
      if (walk(s, s.tx, s.tz, WALK, dt)) {
        show(s, 'idle');
        if (s.kept > 1 && s.clear()) s.wait -= dt; else s.wait = LINGER;
      }
      if (s.wait <= 0 || s.kept > LONGEST) {
        if (s.walks) {
          letGo(s, false);
          loosed.set(s.p, { sim: s.sim, by: s.by, left: LONGEST, x: s.at.x, z: s.at.z, clear: s.clear });
          continue;
        }
        s.back = true;
      }
      continue;
    }
    const cars = asides.ctx?.services.vehicles?.near(s.x, s.z, 8) ?? [];
    if (cars.some((v) => inside(v, s.x, s.z, 0.4))) { show(s, 'idle'); if (s.kept > LONGEST * 2) letGo(s, false); continue; }
    if (walk(s, s.x, s.z, BACK, dt)) letGo(s, true);
  }
}

export function drawnWay(sim: Sim, p: Drawn, x: number, z: number, x2: number, z2: number, clear: () => boolean, by: object) {
  if (!calmly() || !free(p)) return false;
  const had = steps.get(p);
  if (!had) {
    const pose = poseOf(p.body!);
    if (p.seized || rooted(pose)) return false;
  } else if (!had.back && had.by === by) {
    const cx = (x + x2) / 2, cz = (z + z2) / 2, l = Math.hypot(x - cx, z - cz) || 1;
    if (Math.abs(((had.tx - cx) * (x - cx) + (had.tz - cz) * (z - cz)) / l) > l - 0.6) { had.clear = clear; return true; }
  }
  const spot = spotFor(sim, had ? had.at : p.position, x, z, x2, z2, by);
  if (!spot) return false;
  const [tx, tz] = spot;
  const s = had ?? take(p, sim, by, clear);
  if (!p.seized) { letGo(s, false); return false; }
  Object.assign(s, { by, tx, tz, clear, kept: 0, wait: LINGER, back: false });
  asides.step = tick;
  return true;
}

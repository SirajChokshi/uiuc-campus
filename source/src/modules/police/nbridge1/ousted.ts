import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { standClear, stepAside } from '../../characters/animcarin/swing.ts';
import { seatClimber, slideAcross } from '../../characters/animcarinb/across.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import { shownBy } from '../people-cops/persona.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { CabinSeat } from '../../vehicles/cabinfit/api.ts';

export interface Ousted {
  position: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown };
  yaw: number; state: string; ch: Character; look?: Appearance; age: number; wait: number; speed: number; anim: string;
}
type Thief = PlayerService & { climbAt?: number; climbSide?: number; climbLength?: number };

export const QUICKEST = 0.9, SLOWEST = 1.3;
const PATIENCE = 2.5;
const SHARED = 0.6;
export const GATHER = 0.5;
const AWAY = 4;
const CUT = 1.2;
const ROUND = 3.6, LONGEST = 3.5;

interface Way { seat: CabinSeat; o: [number, number, number]; end: [number, number]; flip: boolean; shared: boolean }
interface Climb { ctx: Ctx; v: Vehicle; body: Character; way: Way; t: number; len: number; rate: number; waited: number; door: { x: number; z: number }; gone: () => void; started: boolean; settle: () => void; free: (x: number, z: number) => boolean }

const climbs = new WeakMap<Ousted, Climb>();
interface After { ctx: Ctx; v: Vehicle; left: number; held: number; settle: () => void; free: (x: number, z: number) => boolean; round: XZ[] | null; ran: number }
const gathering = new WeakMap<Ousted, After>();
let active = 0;

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
function toLocal(v: Vehicle, x: number, z: number): XZ {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.position.x, dz = z - v.position.z;
  return [dx * c - dz * s, dx * s + dz * c];
}
export function roundCar(from: XZ, to: number, door: number, hw: number, hl: number, open: (p: XZ) => boolean): XZ[] {
  const side = Math.sign(from[0]) || -to;
  if (side === to) return [];
  const W = hw + 0.6, L = hl + 0.7;
  for (const e of from[1] < 0 ? [-1, 1] : [1, -1]) {
    const way: XZ[] = [[side * W, e * L], [-side * W, e * L], [to * (hw + 0.8), door]];
    if (way.every(open)) return way;
  }
  return [];
}
function toWorld(v: Vehicle, x: number, z: number) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: v.position.x + x * c + z * s, z: v.position.z - x * s + z * c };
}

function wayOut(ctx: Ctx, v: Vehicle, side: number, shared: boolean, free: (x: number, z: number) => boolean): Way | null {
  const C = ctx.services.characters, clip = C.clipInfo?.('car_exit'), off = C.seatOffset?.('drive'), cabin = v.cabin;
  const name = side > 0 ? 'right' : 'left';
  if (!cabin || !clip?.door || !off || !v.doorHinged?.[name]) return null;
  const home = cabin.seats[0], seat = cabin.seats.find((s) => !s.rear && !s.yaw && s.at.x * side > 0.2);
  if (!seat || !home) return null;
  const flip = Math.sign(clip.door.x) !== side;
  const o: [number, number, number] = [seat.at.x - off.x, seat.at.y - off.y, seat.at.z - off.z];
  const end: [number, number] = [o[0] + (flip ? -clip.door.x : clip.door.x), o[2] + clip.door.z];
  standClear(v, o, end);
  const at = toWorld(v, end[0], end[1]), from = toWorld(v, side * (v.size.x / 2 + 0.05), end[1]);
  if (!free(at.x, at.z)) return null;
  const dx = at.x - from.x, dz = at.z - from.z, d = Math.hypot(dx, dz);
  if (d > 0.05 && ctx.physics?.raycast({ x: from.x, y: v.position.y + 1, z: from.z }, { x: dx / d, y: 0, z: dz / d }, d + 0.5, GROUP.static | GROUP.prop | GROUP.vehicle, v.body ?? undefined)) return null;
  return { seat, o, end, flip, shared };
}

export function oust<T extends Ousted>(ctx: Ctx, o: T | undefined, v: Vehicle, free: (x: number, z: number) => boolean, settle: () => void = () => {}): T | undefined {
  const C = ctx.services?.characters, P = ctx.services?.player as Thief | undefined;
  if (!o?.ch || !C || !P || !v.cabin || !v.doors || !v.object || v.size.z >= 7 || Math.abs(v.speed) > 3) return o;
  const clip = C.clipInfo?.('car_exit'), look = shownBy(C, o.ch, o.look), q = v.object.quaternion;
  if (!clip?.door || !(clip.duration > 0) || !look || 1 - 2 * (q.x * q.x + q.z * q.z) < 0.9 || Math.abs(o.position.y - v.position.y) > 0.8) return o;
  const home = v.cabin.seats[0];
  if (!home || home.yaw || Math.abs(home.at.x) < 0.2) return o;
  const taken = (P.boarding === 'enter' && P.climbSide) || Math.sign(home.at.x);
  const way = wayOut(ctx, v, -taken, false, free) ?? wayOut(ctx, v, taken, true, free);
  if (!way) return o;

  const body = C.create(look), b = body.object;
  b.userData.ousted = true;
  ctx.scene.add(b);
  body.play('drive', 0); body.update(0.5);
  seatClimber(v.cabin, b, way.seat, way.o, C.seatOffset?.('drive'), way.flip);
  const len = Math.min(SLOWEST, Math.max(QUICKEST, (P.climbLength ?? 1.1) * 0.9));
  const at = toWorld(v, way.end[0], way.end[1]);
  o.position.set(at.x, o.position.y, at.z);
  o.yaw = v.yaw; o.speed = 0;
  o.ch.object.visible = false;
  const gone = () => finish(o, k, false);
  const k: Climb = { ctx, v, body, way, t: way.shared ? -SHARED : 0, len, rate: clip.duration / len, waited: 0, door: clip.door, gone, started: false, settle, free };
  climbs.set(o, k); active++;
  o.ch.object.addEventListener('removed', gone);
  pose(o, k);
  return o;
}

function pose(o: Ousted, k: Climb) {
  const b = k.body.object, v = k.v, w = k.way, u = Math.min(1, Math.max(0, k.t / k.len));
  b.visible = k.t >= 0;
  const floor = o.position.y - v.position.y;
  b.position.set(w.o[0], w.o[1] + (floor - w.o[1]) * ease((u - 0.3) / 0.6), w.o[2]);
  stepAside(b.position, { lx: w.end[0], lz: w.end[1] }, k.door, u);
  slideAcross(b, u);
  b.position.applyQuaternion(v.object.quaternion).add(v.position);
  b.rotation.set(0, v.yaw, 0);
}

function finish(o: Ousted, k: Climb, stand: boolean) {
  if (!climbs.delete(o)) return;
  active--;
  o.ch.object.removeEventListener('removed', k.gone);
  k.body.object.removeFromParent(); k.body.dispose();
  o.ch.object.visible = true;
  if (!stand) return;
  o.ch.object.position.set(o.position.x, o.position.y, o.position.z);
  o.ch.object.rotation.set(0, o.yaw, 0);
  o.ch.play('idle', 0); o.ch.update(CUT);
  o.anim = ''; o.wait = Math.max(o.wait, GATHER);
  gathering.set(o, { ctx: k.ctx, v: k.v, left: GATHER, held: 0, settle: k.settle, free: k.free, round: null, ran: 0 }); active++;
}

export function ousting(o: Ousted, dt: number): boolean {
  if (!active) return false;
  const k = climbs.get(o);
  if (!k) {
    const g = gathering.get(o);
    if (!g) return false;
    const P = g.ctx.services.player, v = g.v;
    g.left -= dt; g.held += dt;
    const done = () => { gathering.delete(o); active--; return false; };
    if (g.held > PATIENCE + LONGEST || o.state !== 'chase' || !v.object.parent) return done();
    if (g.left > 0 || P.boarding === 'enter') g.settle();
    if (g.left > 0) return false;
    if (P.vehicle !== v || Math.abs(v.speed) > 2.5) return done();
    const home = v.cabin?.seats[0];
    g.round ??= roundCar(toLocal(v, o.position.x, o.position.z), Math.sign(home?.at.x ?? -1), (home?.at.z ?? 0) - 0.3, v.size.x / 2, v.size.z / 2,
      (p) => { const w = toWorld(v, p[0], p[1]); return g.free(w.x, w.z); });
    if (!g.round.length || (g.ran += dt) > LONGEST) return done();
    return runRound(o, g, dt);
  }
  const v = k.v, P = k.ctx.services.player as Thief, sp = Math.abs(v.speed);
  k.settle();
  o.age += dt;
  if (!v.object.parent || sp > AWAY || o.state === 'down') { finish(o, k, true); return false; }
  const entering = P.boarding === 'enter';
  if (!k.started && entering && (P.climbAt ?? 0) < -0.05 && k.waited < PATIENCE) {
    k.waited += dt; pose(o, k); k.body.update(dt); return true;
  }
  if (!k.started) {
    k.started = true;
    if (k.t >= 0) k.body.play('car_exit', 0);
    const aim = { x: k.way.o[0], z: k.way.o[2] };
    v.doors?.use(aim, { entering: false, seconds: k.len, clip: true, body: k.body.object, progress: () => (climbs.get(o) !== k ? 1 : k.t < 0 ? -1 : Math.min(1, k.t / k.len)) });
  }
  const was = k.t, step = dt * (entering || sp < 0.8 ? 1 : 2 + sp * 1.5);
  k.t += step;
  if (k.t >= k.len) { finish(o, k, true); return false; }
  if (was < 0 && k.t >= 0) { k.body.play('car_exit', 0); k.body.update(k.t * k.rate); }
  else if (k.t >= 0) k.body.update(step * k.rate);
  pose(o, k);
  return true;
}

function runRound(o: Ousted, g: After, dt: number) {
  const way = g.round!, p = o.position, w = toWorld(g.v, way[0][0], way[0][1]);
  const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
  o.speed = Math.min(ROUND, o.speed + 12 * dt, way.length > 1 ? ROUND : 1.2 + d * 3);
  const s = Math.min(d, o.speed * dt), nx = p.x + (dx / (d || 1)) * s, nz = p.z + (dz / (d || 1)) * s;
  const y = g.ctx.services.world?.groundY(nx, nz, p.y);
  p.set(nx, y !== undefined && Math.abs(y - p.y) < 0.5 ? y : p.y, nz);
  if (d - s < 0.1) way.shift();
  if (d > 0.05) {
    const turn = Math.atan2(-dx, -dz) - o.yaw;
    o.yaw += Math.max(-10 * dt, Math.min(10 * dt, Math.atan2(Math.sin(turn), Math.cos(turn))));
  }
  const a: Anim = o.speed > 2.4 ? 'run' : 'walk', key = `${a}${Math.round(o.speed * 2)}`;
  if (key !== o.anim) { o.anim = key; o.ch.play(a, o.speed); }
  o.age += dt;
  o.ch.object.position.set(p.x, p.y, p.z); o.ch.object.rotation.y = o.yaw;
  o.ch.update(dt);
  return true;
}

import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Character, RideFit } from '../api.ts';
import type { CabinHold } from '../cabinfit/types.ts';
import type { Ground } from '../live.ts';
import { ROW } from '../material.ts';
import { brawlOf, brawlStirred } from '../melee/index.ts';
import { Rig, upper } from '../rig.ts';
import type { Member, Roster } from '../roster.ts';
import { falling } from '../wipeout/index.ts';
import type { AimTarget, Feed, FirstPerson, ReachKind, Side, V3, View } from './api.ts';
import { loadArms } from './arms/index.ts';
import { blend } from './blend.ts';
import { makeBody } from './body/index.ts';
import { LAYERS } from './layers.ts';
import { stillBody } from './reach/whole.ts';
import { ArmGoal, type Arms, type DriverSpot, type Body, type Frame, type Held, type Kit, type Layer, type Reaching } from './types.ts';

interface Figure extends Character {
  readonly hero?: boolean; readonly member?: Member;
  sync?(dist: number, at: THREE.Vector3, ground?: Ground | null): void;
  shown?: THREE.Object3D; holder?: THREE.Object3D; ride?: RideFit | null; cabin?: { hold?: CabinHold | null } | null;
}
interface Inner extends PlayerService {
  eyeView?: 'off' | 'foot' | 'seat' | 'drive' | 'ride'; cameraBob?: NonNullable<Frame['bob']>;
  cam?: { reach: number; view?: number; director?: { showing: boolean } } }

const sideOf = (s: Side | undefined) => (s === 'left' ? 0 : 1);
const layers: Layer[] = [...LAYERS];
const hidden = new Set<object>(), bare = new Set<object>();
const claims: View[] = [];
const aimed: [AimTarget | null, AimTarget | null] = [null, null];
let held: Held | null = null, reaching: Reaching | null = null;
let feed: Feed | null = null;
let ctx: Ctx | null = null, roster: Roster | null = null;
let on = false, last = 0, broken = false;
let sought: View | null = null, figure: Figure | null = null;
const veiled: THREE.Object3D[] = [];

export const debug = { force: false, off: false };

const goals: [ArmGoal, ArmGoal] = [new ArmGoal(), new ArmGoal()];
const F = { eye: new THREE.Vector3(), toWorld: new THREE.Matrix4(), shoulders: [new THREE.Vector3(), new THREE.Vector3()], vel: new THREE.Vector3(), aimed, notes: {} } as unknown as Frame;
const e = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
const group = new THREE.Group();
group.name = 'firstperson';

const arms: (Arms | null | undefined)[] = [];
let body: Body | null = null, worn = '';
const missed = [0, 0];

function fetchArms(female: boolean) {
  const i = +female;
  if (arms[i] !== undefined || !ctx) return arms[i];
  arms[i] = null;
  loadArms(ctx, female).then((a) => { arms[i] = a; worn = ''; }, (err) => {
    console.warn('characters: first-person arms', err);
    if (++missed[i] <= 4) setTimeout(() => { arms[i] = undefined; }, 4000 * 3 ** (missed[i] - 1));
  });
  return null;
}

function drop(l: Layer, err: unknown) {
  console.warn('characters: first person', err);
  const i = layers.indexOf(l); if (i >= 0) layers.splice(i, 1);
  try { l.claim?.(ctx!, null); l.stop?.(); } catch {   }
}
function guard<T>(l: Layer, run: () => T): T | undefined {
  try { return run(); } catch (err) { drop(l, err); return undefined; }
}

function reach(kind: ReachKind, to?: V3, o: { side?: Side; seconds?: number } = {}) {
  if (!on) return 0;
  let seconds = o.seconds ?? 0;
  if (!seconds) for (const l of layers) seconds ||= l.length?.(kind) ?? 0;
  seconds ||= 0.7;
  reaching = { kind, at: to ? { x: to.x, y: to.y, z: to.z } : null, side: sideOf(o.side), t: 0, seconds };
  return seconds;
}

const api: FirstPerson = {
  get shown() { return on; },
  feed(f) { feed = f; },
  hide(what = 'all') { const k = {}, set = what === 'arms' ? bare : hidden; set.add(k); return () => { set.delete(k); }; },
  reach,
  hold(item, o = {}) { const h = (held = { item, o }); return () => { if (held === h) held = null; }; },
  aim(side, t) { aimed[sideOf(side)] = t; },
  claim(view) { claims.push(view); let done = false; return () => { if (!done) { done = true; claims.splice(claims.indexOf(view), 1); } }; },
};

const kit: Kit = {
  view: (x, y, z, out) => out.set(x, y, -z).applyMatrix4(F.camera.matrixWorld),
  dir: (x, y, z, out) => out.set(x, y, -z).transformDirection(F.camera.matrixWorld),
  levelDir: (x, y, z, out) => out.set(x, y, -z).applyAxisAngle(UP, F.yaw).normalize(),
  level: (x, y, z, out) => out.set(x, y, -z).applyAxisAngle(UP, F.yaw).add(F.eye),
  bone: (i, out) => out.copy(F.rig.at[i]).applyMatrix4(F.toWorld),
  goal: (s) => goals[s],
  put(s, g) { if (g.weight > 0) blend(F.arms, s, goals[s], g, Math.min(1, g.weight)); },
  reach,
};

const head = new THREE.Vector3();
function inSeat(P: Inner) {
  const v = P.vehicle!;
  if (!v.seat || !ctx) return false;
  head.set(v.seat.x, v.seat.y + 0.7, v.seat.z).applyMatrix4(v.object.matrixWorld);
  return head.distanceTo(ctx.camera.position) < 0.6;
}

function usual(P: Inner): View | null {
  if (P.dead || P.wipingOut) return null;
  if (claims.length) return claims[claims.length - 1];
  if (P.cameraShotActive || P.cam?.director?.showing) return null;
  const seen = feed?.view ?? P.eyeView;
  if (seen !== undefined && !debug.force) {
    if (seen === 'off') return null;
    if (seen === 'drive' || seen === 'ride') return seen;
    if (P.vehicle) return seen;
    if (P.character.object.visible || (seen === 'foot' && P.cam && P.cam.reach > 0.15)) return null;
    if (P.swimming) return 'swim';
    return seen === 'seat' || (P.character as Figure).member?.anim.anim.startsWith('sit') ? 'seat' : 'foot';
  }
  if (P.vehicle) {
    if (P.mode !== 'drive' || P.boarding) return null;
    if (P.vehicle.kind === 'bike' || P.vehicle.kind === 'scooter') return P.cam?.view === 1 ? 'ride' : null;
    return inSeat(P) ? 'drive' : null;
  }
  if (P.boarding) return null;
  if (!debug.force && (!P.firstPerson || P.character.object.visible || (P.cam && P.cam.reach > 0.15))) return null;
  if (P.swimming) return 'swim';
  const a = (P.character as Figure).member?.anim.anim ?? '';
  return a.startsWith('sit') ? 'seat' : 'foot';
}

function unveil() { for (const o of veiled) o.visible = true; veiled.length = 0; }
function veil(o: THREE.Object3D | undefined) {
  if (o) for (const c of o.children) if (c.visible) { c.visible = false; veiled.push(c); }
}

function stop() {
  if (!on) return;
  on = false; reaching = null;
  group.removeFromParent();
  for (const l of layers) guard(l, () => l.stop?.());
}

export function initFirstPerson(c: Ctx, r: Roster) {
  ctx = c; roster = r; F.rig = new Rig(r.joints);
  if (c.config.params.get('fp') === '0') debug.off = true;
  return api;
}
function own() { if (!body) { body = makeBody(ctx!); group.add(body.object); } return body; }
export function startFirstPerson(c: Ctx) {
  for (const l of [...layers]) guard(l, () => l.start?.(c));
  stillBody(c);
  const go = () => {
    const ch = c.services.player?.character as Figure | undefined, m = ch?.member;
    if (debug.off || !roster) return;
    if (m) fetchArms(m.model?.female ?? m.look.female);
    try { own().prepare(ch ?? null, roster, fetchArms); } catch (err) { console.warn('characters: first person', err); }
  };
  if (c.config.capture) go(); else setTimeout(go, 4000);
}

function fail(err: unknown) { console.warn('characters: first person', err); broken = true; sought = figure = null; unveil(); stop(); }

const solid = (o: THREE.Object3D | null): boolean => !o || (o.visible && solid(o.parent));
const driverOf = (P: Inner) => (P.vehicle?.cabin as { driver?(): DriverSpot } | undefined)?.driver?.() ?? null;

export function seekFirstPerson() {
  unveil(); sought = figure = null;
  if (!ctx || !roster || broken || debug.off) return;
  try {
    const P = ctx.services.player as Inner | undefined;
    if (!P?.character) return;
    let view = usual(P);
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (!l.sense) continue;
      try { const s = l.sense(ctx, view); if (s) view = s === 'none' ? null : s; } catch (err) { drop(l, err); i--; }
    }
    if (hidden.size) view = null;
    if (view) {
      let ch: Character | null = null;
      for (const l of layers) if (!ch && l.body) ch = guard(l, () => l.body!(ctx!)) || null;
      const fig = (ch || (P.vehicle && (P.vehicle as unknown as { rider?: Character | null }).rider) || P.character) as Figure;
      if (fig.sync && fig.member && fig.object.parent && !falling(fig.object) && fetchArms(fig.member.model?.female ?? fig.member.look.female)) { sought = view; figure = fig; }
    }
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (l.claim) try { l.claim(ctx, sought); } catch (err) { drop(l, err); i--; }
    }
  } catch (err) { fail(err); }
}

export function poseFirstPerson(ground: Ground | null) {
  const fig = figure;
  if (!fig || !ctx) return;
  try {
    if (solid(fig.object) && (fig.holder?.visible !== false || fig.cabin?.hold)) return;
    fig.object.getWorldPosition(at);
    fig.sync!(at.distanceTo(ctx.camera.position), at, ground);
  } catch (err) { fail(err); }
}

export function drawFirstPerson(ground: Ground | null) {
  if (!ctx || !roster || broken) return;
  try { if (sought && figure) frame(ctx, roster, ground, sought, figure); else stop(); } catch (err) { fail(err); }
  sought = figure = null;
  aimed[0] = aimed[1] = null;
}

function frame(c: Ctx, R: Roster, ground: Ground | null, view: View, fig: Figure) {
  const P = c.services.player as Inner, ch: Character = fig;
  const cam = c.camera, driver = view === 'drive' ? driverOf(P) : null;
  const unseated = !!fig.holder && !fig.holder.visible;
  if (unseated && !driver?.wheel) return stop();
  const m = fig.member!, o = m.slot * ROW * 4, d = R.data;
  if (fig.holder && !fig.object.visible) fig.holder.updateWorldMatrix(true, false);
  const A = fetchArms(m.model?.female ?? m.look.female);
  if (!A) return stop();
  const B = own();
  if (F.arms !== A) { F.arms?.object.removeFromParent(); F.arms = A; group.add(A.object); worn = ''; }

  const fresh = !on || F.character !== ch || F.view !== view;
  const dt = fresh && !on ? 0 : Math.min(0.1, Math.max(0, c.time - last));
  last = c.time;
  F.ctx = c; F.camera = cam; F.player = P; F.character = ch; F.member = m; F.anim = m.anim; F.roster = R; F.view = view;
  F.dt = dt; F.time = c.time; F.fresh = fresh; F.ground = ground; F.meshes = unseated ? null : fig.shown ?? null;
  F.eye.setFromMatrixPosition(cam.matrixWorld);
  e.setFromRotationMatrix(cam.matrixWorld, 'YXZ'); F.yaw = e.y; F.pitch = e.x;
  F.rig.read(unseated ? R.poses : R.livePoses, d[o + 4]);
  const size = d[o + 7] || 1;
  F.toWorld.copy((fig.holder ?? fig.object).matrixWorld).multiply(m4.makeTranslation(d[o], d[o + 1], d[o + 2])).multiply(m4.makeRotationY(d[o + 3])).multiply(m4.makeScale(size, size, size));
  kit.bone(upper(0), F.shoulders[0]); kit.bone(upper(1), F.shoulders[1]);
  const cs = Math.cos(F.yaw), sn = Math.sin(F.yaw), v = P.velocity;
  F.vel.set(v.x * cs - v.z * sn, v.y, -v.x * sn - v.z * cs);
  F.brawl = brawlStirred(fig.object) ? brawlOf(R, fig.object) : null;
  F.cabin = unseated ? null : fig.cabin?.hold ?? null; F.ride = fig.ride ?? null;
  F.held = held; F.feed = feed; F.bob = P.cameraBob ?? null;
  F.risen = !on ? (c.time - lastAway < 0.2 && c.time >= lastAway ? 1 : 0) : Math.min(1, F.risen + dt / RISE);
  lastAway = c.time;
  F.ownShoulders = false;
  F.driver = driver; F.showBody = view !== 'swim' && !unseated; F.showArms = !bare.size;
  for (const n in F.notes) delete F.notes[n];
  if (reaching && (reaching.t += dt) >= reaching.seconds) reaching = null;
  F.reaching = reaching;

  if (!unseated) {
    const look = B.outfit(F);
    if (look.key !== worn) { worn = look.key; A.dress(look); }
  }
  if (view === 'foot' || view === 'seat') B.place(F);
  A.object.visible = F.showArms;
  for (let s = 0; s < 2; s++) {
    const g = goals[s].reset();
    kit.bone(upper(s) + 2, g.at);
    kit.bone(upper(s) + 3, g.fingers).sub(g.at).normalize();
    g.palm.set(s ? -1 : 1, 0, 0).transformDirection(F.toWorld);
    g.weight = 1; g.rooted = 1;
  }
  for (let i = 0; i < layers.length; i++) { const l = layers[i]; try { l.pose(F, kit); } catch (err) { drop(l, err); i--; } }
  for (let s = 0; s < 2; s++) {
    const t = aimed[s];
    if (!t) continue;
    const g = spare.reset(); g.weight = t.weight ?? 1; g.anchor = 'grip'; g.at.copy(t.at as THREE.Vector3); g.shape = t.shape ?? 'grip';
    g.fingers.subVectors(g.at, F.shoulders[s]).normalize();
    if (t.fingers) g.fingers.copy(t.fingers as THREE.Vector3);
    if (t.palm) g.palm.copy(t.palm as THREE.Vector3); else g.palm.set(0, -1, 0);
    kit.put(s, g);
  }
  if (F.risen < 1 && view === 'foot') {
    const low = 1 - F.risen * F.risen * (3 - 2 * F.risen);
    for (let s = 0; s < 2; s++) goals[s].at.y -= 0.3 * low;
  }
  B.pose(F, F.showBody);
  A.object.visible = F.showArms && !bare.size;
  A.pose(F, goals, F.shoulders);
  B.follow?.(F, A);
  if (fig.object.visible) veil(fig.holder);
  if (!group.parent) c.scene.add(group);
  group.updateMatrixWorld(true);
  on = true;
  for (let i = 0; i < layers.length; i++) { const l = layers[i]; if (l.after) try { l.after(F); } catch (err) { drop(l, err); i--; } }
}
const spare = new ArmGoal();
const RISE = 0.35;
let lastAway = -9;

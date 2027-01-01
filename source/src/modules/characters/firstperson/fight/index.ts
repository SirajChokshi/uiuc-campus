import * as THREE from 'three/webgpu';
import type { MeleeMove, MeleeService } from '../../../player/api.ts';
import type { BrawlClip, BrawlMove, BrawlPose } from '../../melee/api.ts';
import { clamp, ramp, wrap } from '../gait/kit.ts';
import { Limb, square, stir } from './limb.ts';
import { ArmGoal, type Frame, type Layer } from '../types.ts';
import { handover } from './handover.ts';
import { Fists, PATHS, stance, type Blow, type Stance } from './motion.ts';

interface V3 { x: number; y: number; z: number }
interface Move { name: MeleeMove; clip: BrawlClip; impact: number; total: number; heavy?: boolean; force?: number }
type Act =
  | { k: 'idle' }
  | { k: 'swing'; m: Move; t: number; impact: number; windup: number; struck: boolean; mark: { foe?: Foe } | null; slipped?: boolean; lag?: number }
  | { k: 'dodge'; t: number; dx: number; dz: number; yaw: number }
  | { k: 'hurt'; t: number; len: number; dx: number; dz: number };
interface Foe { state: string; doll?: { pose: BrawlPose | null } }
interface Drawn { group?: THREE.Object3D; hide(): void; draw(...a: unknown[]): void }
interface EyesFight { s?: Stance; live?: boolean; own?: Drawn; fists?: { shown: number } }
interface Inner extends MeleeService { act?: Act; aim?: V3; eyesFight?: EyesFight; h?: { free(): boolean } }
interface Played extends BrawlMove { about?: { broke?: boolean; went?: 'whiff' | 'blocked' } }
interface Posed extends BrawlPose { cur?: { m: Played; take: { hand: number } } | null }

const DODGE = 0.46;
const FOLD = 0.55, REACH = 0.8;

const F = new Fists(), S = stance(), g = new ArmGoal(), under = new ArmGoal(), L = new Limb();
const V = () => new THREE.Vector3();
const near = V(), palm = V(), want = V(), spot = V(), bendTo = V(), one = new THREE.Vector3(1, 1, 1), hung = new THREE.Matrix4(), turn = new THREE.Quaternion(), tilt = new THREE.Euler(0, 0, 0, 'YXZ');
const blow: Blow = { key: {}, move: 'jab', hand: 0, t: 0, windup: 0, impact: 0, total: 0, aim: null, went: null };
const aim = { x: 0, y: 0, z: 0 }, v = new THREE.Vector3(), inv = new THREE.Matrix4();
let shown = false, mine = false, yaw = 0, went: Blow['went'] = null, broke = false, since = 9, lasts = 0.4, shove = 0;

const across = (dx: number, dz: number, y = yaw) => dx * Math.cos(y) - dz * Math.sin(y);

const taken = new WeakSet<Drawn>();
function takeOver(d: Drawn | undefined) {
  if (!d || taken.has(d) || typeof d.draw !== 'function') return;
  taken.add(d);
  const draw = d.draw.bind(d);
  d.draw = (...a: unknown[]) => { if (mine) d.hide(); else draw(...a); };
}

const HANDS: Partial<Record<string, number>> = { jab: 0, hook_left: 0, body: 0, hook_heavy: 0, enemy_hook_left: 0, enemy_body: 0 };
const MOVES: Partial<Record<string, MeleeMove>> = { hook_left: 'hook', hook_right: 'hook', hook_heavy: 'hook', jab_right: 'cross', body_right: 'body', enemy_jab: 'cross', enemy_hook: 'hook', enemy_hook_left: 'hook', enemy_body: 'body', enemy_uppercut: 'uppercut' };

function handOf(p: Posed | null, clip: BrawlClip) {
  const c = p?.cur;
  if (c && c.m.clip === clip) return c.take.hand;
  return p ? p.info(clip).hand : HANDS[clip] ?? 1;
}
function aimAt(f: Frame, a: V3) {
  v.set(a.x, a.y, a.z).applyMatrix4(inv.copy(f.camera.matrixWorld).invert());
  aim.x = v.x; aim.y = v.y; aim.z = -v.z;
  return aim;
}
const raw = { x: 0, y: 0, z: 0 };
function seen(a: V3, o: V3) { v.set(a.x, a.y, a.z).applyMatrix4(inv); o.x = v.x; o.y = v.y; o.z = -v.z; }
function watch(f: Frame, M: Inner | undefined) {
  const T = F.theirs, act = M?.act, who = ((act?.k === 'swing' ? act.mark?.foe : null) ?? M?.target) as Foe | null | undefined;
  const pose = who && who.state !== 'down' && who.state !== 'out' ? who.doll?.pose : null;
  T.on = !!pose;
  if (!pose) return;
  inv.copy(f.camera.matrixWorld).invert();
  seen(pose.point('fistL', raw), T.hands[0]); seen(pose.point('fistR', raw), T.hands[1]); seen(pose.point('body', raw), T.chest);
}
function begin(key: object, move: MeleeMove, hand: number) {
  blow.key = key; blow.move = move; blow.hand = hand; blow.went = blow.aim = null; went = null;
}

function read(f: Frame, M: Inner | undefined, p: Posed | null) {
  const act = M?.act, cur = p?.cur ?? null, free = f.player.mode === 'foot' && (M?.h?.free() ?? true);
  const target = M?.target;
  S.up = free && (!!target || (!M && !!p && p.stance !== 'none')) && !(target && (target.state === 'down' || target.state === 'out') && f.pitch < -0.5);
  S.block = M ? M.action === 'block' : p?.stance === 'block';
  S.blow = null; S.dodge = S.hurt = -1; S.way = 0; S.broke = false;
  S.weary = p?.weary ?? 0; S.vx = f.vel.x; S.vz = f.vel.z;
  if (!free) return S;
  if (act?.k === 'swing') {
    const m = act.m;
    if (blow.key !== act) begin(act, m.name, handOf(p, m.clip));
    blow.t = act.t; blow.impact = act.impact; blow.windup = act.windup; blow.total = act.impact + (m.total - m.impact) + (act.lag ?? 0);
    if (act.struck && !blow.went) blow.went = act.slipped || !act.mark ? 'whiff' : went ?? cur?.m.about?.went ?? null;
    if (act.mark && M!.aim && !act.slipped) blow.aim = aimAt(f, M!.aim); else if (!act.struck) blow.aim = null;
    F.heavy = !!m.heavy;
    S.blow = blow;
  } else if (act?.k === 'dodge') {
    const w = clamp(across(act.dx, act.dz, act.yaw), -1, 1);
    S.dodge = act.t / DODGE; S.way = Math.abs(w) < 0.5 ? 0 : w;
  } else if (act?.k === 'hurt') {
    S.hurt = act.t / Math.max(0.1, act.len); S.push = clamp(across(act.dx, act.dz), -1, 1); S.broke = broke || !!cur?.m.about?.broke;
  } else if (cur && p && !cur.m.reel && !act) fromPose(f, p, cur.m, cur.take.hand);
  return S;
}

function fromPose(f: Frame, p: Posed, m: Played, hand: number) {
  const c: string = m.clip, u = p.t / Math.max(0.1, m.seconds);
  if (u >= 1) return;
  if (c.startsWith('hit') || c.startsWith('stagger')) {
    S.hurt = u; S.broke = broke || !!m.about?.broke;
    S.push = c.endsWith('left') ? -1 : c.endsWith('right') ? 1 : 0;
    if (c === 'hit_body') F.gut = true;
    return;
  }
  if (c.startsWith('dodge')) { S.dodge = u; S.way = c.endsWith('left') ? -1 : c.endsWith('right') ? 1 : 0; return; }
  const move = MOVES[c] ?? (c in PATHS ? (c as MeleeMove) : null);
  if (!move) return;
  if (blow.key !== m) begin(m, move, hand);
  blow.t = p.t; blow.impact = m.impact ?? m.seconds * 0.3; blow.windup = m.windup ?? blow.impact * 0.4; blow.total = m.seconds;
  if (m.aim) blow.aim = aimAt(f, m.aim);
  if (p.t >= blow.impact && !blow.went) blow.went = went ?? (m.aim ? null : 'whiff');
  S.blow = blow;
}

function lay(f: Frame, i: number, wide: number, tall: number) {
  const p = F.arms[i], x = i ? 1 : -1, h = f.arms.hold(i, 'fist');
  L.size(f.arms);
  L.fore.copy(want.set(x * p[9], p[10], -p[11]).normalize());
  L.hand(i, palm.set(x * p[6], p[7], -p[8]));
  L.hold(h, spot.set(x * p[0] * wide, p[1] * tall, -p[2]));
  const U = L.upper, D = L.lower, r = L.full * clamp(p[5], FOLD, REACH);
  const bend = Math.acos(clamp((r * r - U * U - D * D) / (2 * U * D), -1, 1));
  L.E.copy(L.W).addScaledVector(want, -D);
  bendTo.set(p[3] * 4 * x - x * 0.25, 0.3 + p[4] * 4, 1);
  square(bendTo, want);
  L.S.copy(L.E).addScaledVector(want, -Math.cos(bend) * U).addScaledVector(bendTo, Math.sin(bend) * U);
  L.pole.subVectors(L.E, L.S);
  L.chain(REACH + 0.01);
  L.S.applyMatrix4(hung); L.W.applyMatrix4(hung); L.pole.applyQuaternion(turn); L.q.premultiply(turn);
}

const layer: Layer = {
  start(ctx) {
    const ev = ctx.events;
    ev.on('melee:hit', (e) => {
      if (e.by === 'player') { if (e.outcome === 'blocked') went = 'blocked'; return; }
      if (e.outcome === 'blocked') { if (shown) F.knock(e.strength, clamp(across(e.dirX, e.dirZ) * 2, -1, 1)); return; }
      broke = !!e.guardBroken; since = 0; F.gut = e.zone === 'body'; F.force = e.strength;
      lasts = broke ? 0.8 : e.heavy ? 0.55 : 0.36; shove = clamp(across(e.dirX, e.dirZ) * 1.5, -1, 1);
    });
    ev.on('melee:swing', (e) => { if (e.by === 'player') went = null; });
    ev.on('melee:miss', (e) => { if (e.by === 'player') went = 'whiff'; });
    ev.on('melee:windup', (e) => { if (shown) F.warn(e.seconds); });
    takeOver((ctx.services.player?.melee as Inner | undefined)?.eyesFight?.own);
  },
  claim(ctx, view) {
    mine = view === 'foot';
    if (!mine) return;
    const d = (ctx.services.player?.melee as Inner | undefined)?.eyesFight?.own;
    takeOver(d); d?.hide();
  },
  stop() { shown = false; F.reset(); },
  pose(f, k) {
    if (f.view !== 'foot') { if (shown) { shown = false; F.reset(); } return; }
    const M = f.player.melee as Inner | undefined, E = M?.eyesFight, p = f.brawl as Posed | null;
    F.spin = shown && f.dt > 0 && !f.fresh ? wrap(f.yaw - yaw) / f.dt : f.dt > 0 ? 0 : F.spin;
    shown = true;
    yaw = f.yaw; since += f.dt;
    if (since > 1.5) broke = false;
    let s: Stance;
    if (E?.s && E.live !== false && (E.live || (E.fists?.shown ?? 0) > 0)) {
      s = E.s;
      const b = s.blow;
      const act = M!.act;
      if (act?.k === 'swing') F.heavy = !!act.m.heavy;
      if (b && !b.went && went && b.t >= b.impact - 1e-4) {
        Object.assign(S, s); Object.assign(blow, b); blow.went = went; S.blow = blow; s = S;
      }
    } else s = read(f, M, p);
    if (s.hurt >= 0) { lasts = 0; if (broke && !s.broke) { if (s !== S) Object.assign(S, s); S.broke = true; s = S; } }
    else if (since < lasts && !s.blow && s.dodge < 0 && F.shown > 0) {
      if (s !== S) Object.assign(S, s);
      S.hurt = since / lasts; S.push = shove; S.broke = broke; s = S;
    }
    if (s.blow || s.dodge >= 0) lasts = 0;
    if (F.shown <= 0 && !s.up && !s.blow) return;
    if (F.shown < 1) F.slow = 1 + 0.5 * ramp(0.4, 0.65, f.eye.y - k.goal(1).at.y);
    watch(f, M);
    F.update(f.dt, s);
    if (F.shown <= 0) return;
    tilt.setFromRotationMatrix(f.camera.matrixWorld, 'YXZ');
    if (tilt.x < -0.5) tilt.x = -0.5 + (tilt.x + 0.5) * 0.45;
    tilt.x = clamp(tilt.x, -1.0, 0.9);
    hung.compose(f.eye, turn.setFromEuler(tilt), one);
    const fit = clamp(Math.tan((f.camera.fov * Math.PI) / 360) / 0.7002, 0.8, 1.25) - 1;
    const tall = 1 + fit * 0.5, wide = 1 + ((1 + fit) * clamp(f.camera.aspect / 1.7778, 0.6, 1.3) - 1) * 0.5;
    const risen = f.risen ?? 1, drop = risen < 1 ? 0.3 * (1 - ramp(0, 1, risen)) : 0;
    for (let i = 0; i < 2; i++) {
      const w = ramp(0, 1, F.raise[i]);
      if (w <= 0) continue;
      g.reset(); g.weight = 1;
      lay(f, i, wide, tall);
      L.write(g, near);
      g.shape = 'fist'; g.shape2 = 'loose'; g.mix = F.loose[i];
      stir(g.curl, i, f.time * 1.6, 0.09 * (1 - F.clench[i]));
      const o = k.goal(i);
      if (w < 0.999 && o.weight > 0) handover(f, i, under.copy(o), g, near, w);
      else f.shoulders[i].copy(near);
      f.shoulders[i].y -= drop;
      k.put(i, g);
    }
  },
};
export default layer;

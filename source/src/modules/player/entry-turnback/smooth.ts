import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { Baked } from '../../characters/anims.ts';
import { carriedAcross, type WayOut } from '../../characters/animcarin/across.ts';
import { fittedToCar, markFitted } from '../../characters/climb/carin/hands.ts';
import { Stage, W, clamp, ease, rigs } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { coverMayWalk } from '../../vehicles/peaceful-cover/wheel.ts';
import { HIPS, NB, type Rig } from '../../characters/rig.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { jacking, keepWay, keptWay } from '../../vehicles/carin/state.ts';
import { SPAN, travelled } from '../../vehicles/entry-slide/slide.ts';
import { pairClips, paired, type Pairing } from './match.ts';
import { plainClimb } from './stepout.ts';

type P3 = { x: number; y: number; z: number };
interface Climb { readonly entering: boolean; readonly phase: string; readonly seated: number; readonly progress: number; readonly side: number; readonly whole: number; readonly outside: P3; readonly clock: number }
interface Clock { readonly time: number }

const FRESH = 0.25;
const AFTER = 1;
const EASE = 0.32;
const NEAR = 0.7;
const SEATED = 0.76;
const ABOARD = 0.7;

interface Seen { ctx: Clock; v: Vehicle; body: Object3D; s: Climb; way: WayOut | null; drawn: number; over: boolean; cutAt: number; across: number; last: number; ended: number; fitted: boolean }
interface Easing { since: number; span: number; fresh: boolean }

let seen: Seen | null = null;
let easing: Easing | null = null;
let anim: Animator | null = null;
let pairing: Pairing | null = null, pairedOf: Baked | null = null;
let kept: Rig, now: Rig, joints: ArrayLike<number> | null = null;
let keptSize = 1;
const S = new Stage();
const shift = new Vector3(), twist = Array.from({ length: NB }, () => new Quaternion()), q = new Quaternion(), NONE = new Quaternion();
let turned: { a: Animator; cut: number; ground: number } | null = null;

const staged = (v: Vehicle) => { const j = jacking(); return !!j && (j.v as Vehicle) === v && j.plan.style !== 'scramble'; };

const justCut = (v: Vehicle) => (seen && seen.v === v && seen.cutAt === seen.ctx.time ? seen : null);

export function cutShort(body: Object3D, s: Climb) {
  if (seen?.body !== body || seen.s !== s) return;
  seen.over = true; seen.ended = seen.ctx.time;

  const left = anim?.leaving?.clip.door;
  if (s.phase === 'done' && !s.entering && left && left[0] * s.side < 0 && !anim!.cur.clip.door) {
    anim!.cutIn();
    if (!easing && seen.ctx.time - seen.drawn <= FRESH) easing = { since: seen.ctx.time, span: EASE, fresh: true };
  }
  if (s.phase === 'walk' && seen.ctx.time - seen.drawn <= FRESH && !staged(seen.v)) easing = { since: seen.ctx.time, span: EASE, fresh: true };
  seen.cutAt = (s.phase === 'clip' || s.phase === 'settle') && !staged(seen.v) ? seen.ctx.time : NaN;
  seen.across = carriedAcross(body);
  seen.fitted = !!anim && fittedToCar(anim);
}

export function matched(v: Vehicle, back: number | undefined, entering: boolean, side: number, r: { across: WayOut | undefined }) {
  const c = justCut(v);
  if (!c || c.s.entering === entering || c.s.side !== side) return back;
  if (back !== undefined) return paired(pairing, back, entering);
  if (c.s.phase !== 'settle' || c.drawn === -Infinity) return back;
  r.across = c.way ?? undefined;
  return paired(pairing, c.last, entering);
}

export function seekRound(v: Vehicle, s: Climb) {
  const c = justCut(v);
  if (!c || !anim || c.ctx.time - c.drawn > FRESH) return false;
  anim.update(s.clock);
  return true;
}

export function takeUp(ctx: Clock, v: Vehicle, body: Object3D, s: Climb, way: WayOut | null, back: number | undefined, own = false) {
  const c = justCut(v), was = seen;
  easing = null; turned = null;
  plainClimb(body, own);
  if (own || !Number.isFinite(ctx.time)) { seen = null; return; }
  const drawn = was?.body === body && was.v === v && ctx.time - was.drawn <= FRESH && anim ? was.drawn : -Infinity;
  const again = !!c && c.s.entering !== s.entering && back !== undefined && !staged(v);
  if (again) carryAcross(way, c!);
  if (c && drawn > -Infinity && c.s.entering !== s.entering && !staged(v)) {
    if (back !== undefined) {
      anim!.cutIn(); anim!.cutDur = 1e-3;
      if (c.fitted) markFitted(anim!);
      turned = { a: anim!, cut: anim!.cut, ground: s.outside.y };
      easing = { since: ctx.time, span: spanFor(s, way), fresh: true };
    } else if (c.s.entering && c.way?.follow && c.s.seated >= ABOARD) easing = { since: ctx.time, span: EASE, fresh: true };
  } else if (!c && s.entering && drawn > -Infinity && !staged(v)) {
    easing = { since: ctx.time, span: EASE, fresh: true };
  }
  seen = { ctx, v, body, s, way, drawn: easing ? drawn : -Infinity, over: false, cutAt: NaN, across: 0, last: s.seated, ended: Infinity, fitted: false };
}

function spanFor(s: Climb, way: WayOut | null) {
  if (!s.entering) return EASE;
  const left = (SEATED - s.progress) * s.whole + (way?.slide ? (1 - way.slide.u) * SPAN : 0);
  return clamp(left, 0.1, EASE);
}

export const turnedGround = (a: Animator) => (turned && turned.a === a && turned.cut === a.cut ? turned.ground : undefined);

function justLeft(v: Vehicle, from: P3) {
  const c = seen;
  if (!c?.over || c.v !== v || (c.s.entering && c.s.phase !== 'walk') || c.ctx.time - c.ended > AFTER || staged(v)) return null;
  const o = c.s.outside, cs = Math.cos(v.yaw), sn = Math.sin(v.yaw), dx = from.x - v.position.x, dz = from.z - v.position.z;
  return Math.hypot(dx * cs - dz * sn - o.x, dx * sn + dz * cs - o.z) < 2 ? c : null;
}

export function backAcross(v: Vehicle, from: P3, go: () => boolean) {
  if (!coverMayWalk(v)) return false;
  const c = justCut(v) ?? justLeft(v, from);
  if (!c || (c.s.entering && c.s.phase !== 'walk') || !c.way?.follow || keptWay(v)) return false;
  keepWay(v, { side: c.s.side, across: true });
  try { return go(); } finally { keepWay(v, null); }
}

function carryAcross(way: WayOut | null, c: Seen) {
  const slide = way?.slide;
  if (!way?.follow || !slide || !c.way?.follow || slide.u > 0) return;
  const k = clamp(1 - c.across / slide.by);
  if (k < 0.01) return;
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (travelled(m) < k) lo = m; else hi = m; }
  slide.u = hi;
  way.follow({ ...way.seat }, 1);
}

export function easeRound(fitted: boolean, body: Object3D, a: Animator, skeleton: ArrayLike<number>, poses: Float32Array, out: Float32Array, row: number, turn: number) {
  const c = seen;
  if (!c || c.body !== body) return fitted;
  const t = c.ctx.time;
  if (c.cutAt === c.ended && c.s.phase === 'clip') { seen = null; easing = null; return fitted; }
  if (c.over && !easing && (t - c.ended > AFTER || (c.s.entering && c.s.phase !== 'walk'))) { seen = null; return fitted; }
  if (staged(c.v) || (c.over && a.shown === 'down')) { seen = null; easing = null; return fitted; }
  anim = a;
  if (c.s.phase === 'clip') c.last = c.s.seated;
  const into = a.clip('car_enter'), away = a.clip('car_exit');
  if (into && away && into !== pairedOf) { pairedOf = into; pairing = pairClips(into, away, poses, skeleton); }
  if (joints !== skeleton) { joints = skeleton; [kept, now] = rigs(skeleton, 2); easing = null; }
  const size = a.size > 0 ? a.size : 1;
  S.set(c.v.object, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
  S.take(now.read(out, row));
  let wrote = false;
  const e = easing;
  if (e) {
    if (e.fresh) {
      e.fresh = false;
      shift.copy(kept.at[HIPS]).multiplyScalar(keptSize / size).sub(now.at[HIPS]);
      for (let i = 0; i < NB; i++) twist[i].copy(now.local[i]).invert().premultiply(kept.local[i]);
      if (shift.length() * size > NEAR) easing = null;
    }
    const u = (t - e.since) / e.span;
    if (u >= 1 || u < 0) easing = null;
    if (easing) {
      const w = 1 - ease(0, 1, u);
      now.root.addScaledVector(shift, w);
      for (let i = 0; i < NB; i++) now.local[i].premultiply(q.slerpQuaternions(NONE, twist[i], w));
      now.fk();
      wrote = true;
    }
  }
  kept.copy(now); kept.at[HIPS].copy(now.at[HIPS]); keptSize = size; c.drawn = t;
  if (!wrote) return fitted;
  S.put(now).write(out, row * W);
  return true;
}

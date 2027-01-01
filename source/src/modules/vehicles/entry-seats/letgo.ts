import type { Object3D } from 'three/webgpu';
import { Stage, W, clamp, ease, rigs } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { HIPS, type Rig } from '../../characters/rig.ts';
import type { Vehicle } from '../api.ts';
import type { JackView } from '../carin/api.ts';
import { drawSunk } from '../../player/entry-awkward/sinkpose.ts';

type P3 = { x: number; y: number; z: number };

const FRESH = 0.25;
const OUTSIDE = 0.8;
const STOOD = 0.1, SAT = 0.75;

interface Held { j: JackView; seen: number; s: number; since: number; span: number }
let held: Held | null = null;
let kept: Rig, now: Rig;
const S = new Stage();

const fresh = (h: Held) => h.j.ctx.time - h.seen <= FRESH && h.j.v.alive;

export function noteThief(r: Rig, j: JackView, s: number) {
  if (j.ctx.services.player?.vehicle !== j.v) return;
  if (!kept) [kept, now] = rigs(r.rest.flatMap((p) => p.toArray()), 2);
  kept.copy(r).fk();
  held = { j, seen: j.ctx.time, s, since: -1, span: 0 };
}

export function leftAt(v: Vehicle, seat: P3, door: P3, back: number | undefined) {
  const h = held;
  if (!h || h.j.v !== v || h.since >= 0 || !fresh(h) || Math.sign(door.x) !== Math.sign(kept.at[HIPS].x)) return back;
  const gone = clamp((kept.at[HIPS].x * h.s - seat.x) / door.x / OUTSIDE);
  return SAT + (STOOD - SAT) * gone;
}

export function easeOut(fitted: boolean, body: Object3D, a: Animator, out: Float32Array, row: number, turn: number) {
  drawSunk(fitted, body, a, out, row);
  const h = held;
  if (!h) return fitted;
  const { ctx, v } = h.j, P = ctx.services.player;
  if (!P || body !== P.character?.object || P.vehicle === v) return fitted;
  if (h.since < 0) {
    if (!fresh(h) || P.vehicle || P.dead) { held = null; return fitted; }
    h.since = ctx.time;
  }
  if (P.vehicle || P.dead || !v.alive) { held = null; return fitted; }
  const size = a.size > 0 ? a.size : 1;
  S.set(v.object, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
  S.take(now.read(out, row));
  if (!h.span) h.span = clamp(0.2 + 0.25 * now.at[HIPS].distanceTo(kept.at[HIPS]) * size, 0.25, 0.45);
  const t = (ctx.time - h.since) / h.span;
  if (t >= 1) { held = null; return fitted; }
  S.put(now.blend(kept, 1 - ease(0, 1, t))).write(out, row * W);
  return true;
}

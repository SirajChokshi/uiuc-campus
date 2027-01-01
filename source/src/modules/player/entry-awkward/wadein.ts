import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import { letGo } from '../../characters/nbridge1/led.ts';
import type { Wading } from '../water/wade.ts';
import { sinkPose } from './sinkpose.ts';

interface Climbing { readonly entering: boolean; readonly phase: string; readonly seated: number; readonly pace: number; readonly outside: V3; readonly at: V3 }
type Frame = V3 & { yaw: number };
interface Wader { wading?: Wading; indoors?: boolean }

const LEAST = 0.02;
const RISEN = 0.7;
const FASTEST = 3;

interface Way { wading: Wading; body: object; sink: number; from: number; pose: Anim | null; first: boolean; splashed: boolean; feet: V3 }
const ways = new WeakMap<object, Way>();
let cut = { body: null as object | null, at: -1, drop: 0 };

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export function wadeIn(ctx: Ctx, s: Climbing, ch: Character, from: V3, frame: Frame) {
  sinkPose(null);
  const p = ctx.services?.player as unknown as Wader | undefined, w = p?.wading;
  if (!w?.canSwim || p!.indoors || !s.entering) return;
  const feet = { x: from.x, y: from.y, z: from.z };
  if (s.phase === 'clip' && s.seated > 0) {
    if (cut.body === ch.object && cut.at === ctx.time && cut.drop > LEAST && s.seated < RISEN) ways.set(s, { wading: w, body: ch.object, sink: cut.drop, from: s.seated, pose: null, first: false, splashed: true, feet });
    return;
  }
  if (w.sink <= LEAST) {
    if (s.phase !== 'walk') return;
    const [fx, fz] = yawForward(frame.yaw), o = s.outside;
    if (ctx.services.world?.surfaceAt(frame.x - fz * o.x - fx * o.z, frame.z + fx * o.x - fz * o.z, frame.y + o.y) !== 'water') return;
  }
  ways.set(s, { wading: w, body: ch.object, sink: w.sink, from: 0, pose: null, first: true, splashed: false, feet });
}

export function wadeWalk(s: Climbing, ch: Character, dt: number) {
  const k = ways.get(s);
  if (!k) return false;
  const pace = Math.min(FASTEST, s.pace), pose = k.wading.pose(pace, true, k.feet, dt);
  if (!pose) { k.pose = null; return false; }
  letGo(); ch.steer?.(null);
  if (pose !== k.pose || !k.wading.swimming) ch.play(pose, pace);
  k.pose = pose;
  return true;
}

export function wadeLift(s: Climbing, o: V3, dt: number) {
  const k = ways.get(s);
  if (!k) return 0;
  const w = k.wading;
  if (s.phase === 'walk') {
    k.feet.x = o.x; k.feet.y = o.y; k.feet.z = o.z;
    if (!k.first) { w.sense(k.feet, true, true, s.pace, dt); k.sink = w.draw(o.y, dt); }
    k.first = false;
    return -k.sink;
  }
  if (!k.splashed) { k.splashed = true; if (k.sink > 0.3) w.splash(k.feet, w.swimming ? 0.5 : 0.35); }
  const left = 1 - ease((s.seated - k.from) / (RISEN - k.from));
  sinkPose(k.body, k.sink * left, left, s.outside.y);
  return 0;
}

export function wadeDone(s: object) { if (ways.delete(s)) sinkPose(null); }

export function wadeFeet(s: object, o: V3): V3 {
  const k = ways.get(s);
  return k ? { x: o.x, y: o.y + k.sink, z: o.z } : o;
}

export function wadeLeft(ctx: Ctx, s: Climbing, ch: Character) {
  cut = { body: ch.object, at: ctx.time, drop: s.outside.y - s.at.y };
}

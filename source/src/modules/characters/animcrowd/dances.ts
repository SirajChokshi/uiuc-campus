import type * as THREE from 'three/webgpu';
import type { Baked, Clip } from '../anims.ts';
import type { Animator } from '../motion.ts';
import { retargetClip, type Humanoid } from '../retarget.ts';
import { Rig, hand } from '../rig.ts';

export const DANCES = ['dance_sway', 'dance_bounce', 'dance_flow', 'dance_swing', 'dance_groove', 'dance_party'];
const ROWS = 200;
const EVERY = 10;
export const DANCE_CHANGE = 0.8;

type Dance = Clip & { dance?: string };
interface Cast { moves: Baked[]; order: number[] }

const hash = (seed: number, k: number) => { const x = Math.sin(seed * 91.7 + k * 12.9898) * 43758.5453; return x - Math.floor(x); };

let read: Clip[] = [];

export function readDances(h: Humanoid, clips: readonly THREE.AnimationClip[], meta: Readonly<Record<string, Readonly<Record<string, unknown>>>>, rig: Rig) {
  for (const name of DANCES) {
    const c = clips.find((x) => x.name === name);
    if (!c || meta[name]?.loop === false) continue;
    try { const clip = retargetClip(h, c, name, { loop: true }, undefined, rig); if (clip) read.push(clip); } catch (err) { console.warn(`characters: cannot read ${name}`, err); }
  }
}

function liveliness(c: Clip, r: Rig) {
  const n = Math.max(8, Math.round(c.dur * 8)), was = [r.at[0].clone(), r.at[0].clone()];
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    c.pose(r.reset(), (i % n) / n); r.fk();
    for (let s = 0; s < 2; s++) { if (i) sum += was[s].distanceTo(r.at[hand(s)]); was[s].copy(r.at[hand(s)]); }
  }
  return sum / 2 / c.dur;
}

export function addDances(list: Map<string, Clip>, rig: Rig) {
  const takes = read; read = [];
  if (!takes.length || !list.has('dance')) return;
  const r = new Rig(rig.rest.flatMap((p) => p.toArray()));
  const want = takes.map((c) => c.dur * Math.min(8, 3.5 + 4 * liveliness(c, r)));
  const k = Math.min(1, (ROWS - takes.length) / want.reduce((a, b) => a + b, 0));
  takes.forEach((c, i) => list.set(c.name, { ...c, loop: true, fade: 0.35, frames: Math.max(8, Math.floor(want[i] * k)) }));
}

const casts = new WeakMap<Map<string, Baked>, Cast | null>();
function castOf(clips: Map<string, Baked>) {
  let cast = casts.get(clips);
  if (cast !== undefined) return cast;
  cast = null;
  const own = DANCES.flatMap((n) => { const b = clips.get(n); return b ? [b] : []; });
  if (own.length) {
    const moves = own.map((b): Baked => ({ ...b, clip: { ...b.clip, name: 'dance', dance: b.clip.name } as Dance }));
    cast = { moves, order: moves.map((_, i) => i) };
  }
  casts.set(clips, cast);
  return cast;
}

function deal(cast: Cast, not = -1) {
  const i = cast.order[0] === not ? 1 : 0, [m] = cast.order.splice(i, 1);
  cast.order.push(m);
  return cast.moves[m];
}

export function danceFor(clips: Map<string, Baked>): Baked | undefined {
  const cast = castOf(clips);
  return cast ? deal(cast) : undefined;
}

export function nextDance(clips: Map<string, Baked>, a: Animator, dt: number): Baked | null {
  if (a.cur.clip.name !== 'dance' || !(dt > 0) || dt > 0.5) return null;
  const at = a.time + hash(a.whim, 0.5) * EVERY;
  if (Math.floor((at + dt) / EVERY) === Math.floor(at / EVERY)) return null;
  const cast = castOf(clips);
  if (!cast || cast.moves.length < 2) return null;
  const i = cast.moves.indexOf(a.cur);
  return i < 0 ? null : deal(cast, i);
}

export function dancePose(a: Animator, r: Rig) {
  const c = a.cur;
  if (!(c.clip as Dance).dance) return;
  c.clip.pose(r.reset(), Math.min(1, Math.max(0, (a.rowB - c.start) / c.frames)));
  r.fk();
}

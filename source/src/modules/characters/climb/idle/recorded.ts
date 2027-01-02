import { AnimationMixer, LoopOnce, Quaternion, type AnimationClip } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../../core/assets.ts';
import type { Baked, Clip } from '../../anims.ts';
import type { ClipSet } from '../../motion.ts';
import { clamp, mix } from '../../motionfx/pose.ts';
import { Humanoid } from '../../retarget.ts';
import { NB, Rig } from '../../rig.ts';
import type { PlayerClips } from '../motion/clips.ts';

const ID = 'anim_humanoid_player_idle';
const STAND = 'player_stand';
const SHIFT = /^player_shift_/;
const E = NB * 4;
const ROWS = 380;

interface Recorded { stand: Clip; shifts: Clip[] }
const loaded = new WeakMap<Clip, Recorded>();
const shiftsOf = new WeakMap<Baked, Baked[]>();
const recorded = new WeakSet<Baked>();

export const isRecorded = (b: Baked | undefined) => !!b && recorded.has(b);
export const shiftsFor = (b: Baked | undefined) => (b ? shiftsOf.get(b) : undefined);

function sample(h: Humanoid, clip: AnimationClip, n: number, rig: Rig): Float32Array[] | null {
  h.restore();
  const mixer = new AnimationMixer(h.root), act = mixer.clipAction(clip);
  act.setLoop(LoopOnce, 1); act.clampWhenFinished = true; act.play();
  const rows: Float32Array[] = [];
  for (let f = 0; f <= n; f++) {
    mixer.setTime(Math.min((f / n) * clip.duration, clip.duration - 1e-4));
    h.toRig(rig.reset());
    const d = new Float32Array(E + 3);
    rig.local.forEach((q, i) => q.toArray(d, i * 4)); rig.root.toArray(d, E);
    if (!d.every(Number.isFinite)) { rows.length = 0; break; }
    rows.push(d);
  }
  mixer.stopAllAction(); mixer.uncacheRoot(h.root); h.restore();
  return rows.length ? rows : null;
}

function poser(rows: Float32Array[]): Clip['pose'] {
  const n = rows.length - 1, a = new Quaternion(), b = new Quaternion();
  return (o, t) => {
    const x = clamp(t) * n, i = Math.min(Math.floor(x), n - 1), k = x - i, A = rows[i], B = rows[i + 1];
    for (let j = 0; j < NB; j++) o.local[j].slerpQuaternions(a.fromArray(A, j * 4), b.fromArray(B, j * 4), k);
    o.root.set(mix(A[E], B[E], k), mix(A[E + 1], B[E + 1], k), mix(A[E + 2], B[E + 2], k));
  };
}

async function read(assets: Pick<Assets, 'get' | 'gltf'>, rig: Rig): Promise<Recorded | null> {
  const e = assets.get(ID), meta = e?.extra?.clips as Record<string, unknown> | undefined;
  if (!e || !meta || typeof meta !== 'object' || !(STAND in meta)) return null;
  const g = await assets.gltf(ID), h = g && Humanoid.read(clone(g.scene));
  if (!g || !h) return null;
  const all = (g.animations as AnimationClip[]).filter((a) => a.name in meta && a.duration > 1 && (a.name === STAND || SHIFT.test(a.name)));
  const stand = all.find((a) => a.name === STAND);
  if (!stand) return null;
  const shifts = all.filter((a) => a !== stand).sort((a, b) => (a.name < b.name ? -1 : 1)).slice(0, 4);
  const total = [stand, ...shifts].reduce((s, a) => s + a.duration, 0), rate = Math.min(15, ROWS / total);
  const own = new Rig(rig.rest.flatMap((p) => p.toArray()));
  const make = (a: AnimationClip, loop: boolean): Clip | null => {
    const n = Math.max(8, Math.floor(a.duration * rate)), rows = sample(h, a, n, own);
    return rows && { name: 'idle', dur: a.duration, loop, frames: n, fade: 0.25, pose: poser(rows) };
  };
  const s = make(stand, true);
  return s && { stand: s, shifts: shifts.map((a) => make(a, false)).filter((c): c is Clip => !!c) };
}

export async function withRecordedIdle(assets: Pick<Assets, 'get' | 'gltf'>, rig: Rig, clips: Promise<PlayerClips | null>): Promise<PlayerClips | null> {
  const [P, R] = await Promise.all([clips, read(assets, rig).catch((e) => { console.warn('characters: player idle', e); return null; })]);
  if (!R) return P;
  return { gaits: P?.gaits ?? [], idle: record(R.stand, R.shifts) };
}

export function record(stand: Clip, shifts: Clip[]): Clip {
  loaded.set(stand, { stand, shifts });
  return stand;
}

const size = (c: Clip) => c.frames! + 1;

interface Rows { rows: number; install(set: ClipSet, add: (c: Clip) => Baked | null, data: Float32Array): void }
export function recordedRows(rows: (P: PlayerClips | null, rig: Rig) => Rows, P: PlayerClips | null, rig: Rig): Rows {
  const R = P?.idle && loaded.get(P.idle), base = rows(P, rig);
  if (!R || !base.rows) return base;
  const shifts = R.shifts, more = shifts.reduce((n, c) => n + size(c), 0);
  return {
    rows: base.rows + more,
    install(set: ClipSet, add: (c: Clip) => Baked | null, data: Float32Array) {
      base.install(set, add, data);
      const idle = set.player?.idle;
      if (idle?.clip !== R.stand) return;
      recorded.add(idle);
      const list = shifts.map((c) => add(c)).filter((b): b is Baked => !!b);
      for (const b of list) recorded.add(b);
      shiftsOf.set(idle, list);
    },
  };
}

export class Shifts {
  private r: number;
  private wait: number;
  private last = -1;
  back = 0;

  constructor(seed: number) { this.r = (Math.floor(seed * 2 ** 30) % 2147483646) + 1; this.wait = this.gap(6, 4); }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }
  private gap(lo: number, span: number) { return lo + span * this.rand(); }

  next(list: readonly Baked[], dt: number): Baked | null {
    if (!list.length || (this.wait -= dt) > 0) return null;
    this.wait = this.gap(7, 6);
    let i = Math.floor(this.rand() * list.length) % list.length;
    if (i === this.last && list.length > 1) i = (i + 1) % list.length;
    this.last = i;
    return list[i];
  }
  settle() { this.wait = Math.min(Math.max(this.wait, 4), 6); }
}

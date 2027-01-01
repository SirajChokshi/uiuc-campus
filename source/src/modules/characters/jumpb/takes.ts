import { Quaternion } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../core/assets.ts';
import type { Clip } from '../anims.ts';
import { Humanoid, retargetClip } from '../retarget.ts';
import { shedClipFile } from '../retarget-files.ts';
import { NB, Rig, foot } from '../rig.ts';

const MIRROR = Array.from({ length: NB }, (_, i) => (i < 6 ? i : i < 11 ? i + 5 : i < 16 ? i - 5 : i < 20 ? i + 4 : i - 4));

export class Take {
  private frames: Float32Array[] = [];
  private n: number;
  private a = new Quaternion(); private b = new Quaternion();
  readonly dur: number;
  deepest = 0; at = 0;
  from = 0; to = 0;

  constructor(c: Clip, rig: Rig, t0 = 0, t1 = c.dur, mirror = false) {
    this.dur = t1 - t0;
    this.n = Math.max(8, Math.min(40, Math.round(this.dur * 40)));
    for (let f = 0; f <= this.n; f++) {
      rig.reset(); c.pose(rig, (t0 + (this.dur * f) / this.n) / c.dur);
      const d = new Float32Array(NB * 4 + 3);
      for (let i = 0; i < NB; i++) {
        const q = rig.local[mirror ? MIRROR[i] : i], o = i * 4;
        d[o] = q.x; d[o + 1] = mirror ? -q.y : q.y; d[o + 2] = mirror ? -q.z : q.z; d[o + 3] = q.w;
      }
      d[NB * 4] = mirror ? -rig.root.x : rig.root.x; d[NB * 4 + 1] = rig.root.y; d[NB * 4 + 2] = rig.root.z;
      if (f === 0 || rig.root.y < this.deepest) { this.deepest = rig.root.y; this.at = f / this.n; }
      this.frames.push(d);
    }
    this.from = this.frames[0][NB * 4 + 1]; this.to = this.frames[this.n][NB * 4 + 1];
  }

  pose(r: Rig, u: number) {
    const x = Math.min(1, Math.max(0, u)) * this.n, i = Math.min(Math.floor(x), this.n - 1), k = x - i, A = this.frames[i], B = this.frames[i + 1], o = NB * 4;
    for (let j = 0; j < NB; j++) r.local[j].slerpQuaternions(this.a.fromArray(A, j * 4), this.b.fromArray(B, j * 4), k);
    r.root.set(A[o] + (B[o] - A[o]) * k, A[o + 1] + (B[o + 1] - A[o + 1]) * k, A[o + 2] + (B[o + 2] - A[o + 2]) * k);
    return r.fk();
  }
}

export const TAKES: { hop?: Take; leap: (Take | undefined)[]; land: (Take | undefined)[]; settle?: Take } = { leap: [], land: [] };

interface Meta { loop?: boolean; takeoff_s?: number; land_s?: number; foot_in?: string; foot_out?: string }
const WANTED = ['jump', 'leap_left', 'leap_right', 'land_run', 'jump_land'];

export function adopt(found: { c: Clip; m: Meta }[], joints: ArrayLike<number>) {
  const rig = new Rig(joints);
  const pair = (list: (Take | undefined)[], side: number, c: Clip, t0: number, t1: number, only: boolean) => {
    list[side] = new Take(c, rig, t0, t1);
    if (only || !list[1 - side]) list[1 - side] = new Take(c, rig, t0, t1, true);
  };
  for (const { c, m } of found) {
    const t0 = m.takeoff_s ?? 0, t1 = Math.min(c.dur, m.land_s ?? c.dur);
    if (!(t1 - t0 > 0.15)) continue;
    if (c.name === 'jump') { if (m.land_s) TAKES.hop = new Take(c, rig, t0, t1); }
    else if (c.name === 'jump_land') TAKES.settle = new Take(c, rig);
    else {
      rig.reset(); c.pose(rig, c.name === 'land_run' ? 0 : (t1 - 0.02) / c.dur); rig.fk();
      const said = c.name === 'land_run' ? m.foot_in : m.foot_out;
      const side = typeof said === 'string' && said ? (said[0].toLowerCase() === 'r' ? 1 : 0) : rig.at[foot(0)].y < rig.at[foot(1)].y ? 0 : 1;
      if (c.name === 'land_run') pair(TAKES.land, side, c, 0, c.dur, true);
      else pair(TAKES.leap, side, c, t0, t1, false);
    }
  }
}

let source: (() => void) | null = null;
export function offerTakes(assets: Assets, joints: ArrayLike<number>) {
  source = () => { loadTakes(assets, joints).catch((e) => console.warn('characters: jump takes', e)); };
}
export function fetchTakes() { const go = source; source = null; go?.(); }

export async function loadTakes(assets: Assets, joints: ArrayLike<number>) {
  const want = new Set(WANTED), found: { c: Clip; m: Meta }[] = [], rig = new Rig(joints);
  const entries = assets.find('animations').filter((e) => {
    const meta = e.extra?.clips;
    return meta && typeof meta === 'object' && WANTED.some((n) => n in meta);
  }).sort((a, b) => Number(/core/.test(b.id)) - Number(/core/.test(a.id)));
  for (const e of entries) {
    const meta = e.extra!.clips as Record<string, Meta>, names = [...want].filter((n) => meta[n]);
    if (!names.length) continue;
    const g = shedClipFile(await assets.gltf(e.id));
    const h = g && Humanoid.read(clone(g.scene));
    if (!g || !h) continue;
    for (const n of names) {
      const clip = g.animations.find((k) => k.name === n);
      const c = clip && retargetClip(h, clip, n, { loop: false }, undefined, rig);
      if (c) { want.delete(n); found.push({ c, m: meta[n] }); }
    }
  }
  adopt(found, joints);
}

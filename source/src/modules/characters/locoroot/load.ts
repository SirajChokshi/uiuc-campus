import { Quaternion, Vector3 } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Clip } from '../anims.ts';
import { clamp, mix, wrap } from '../motionfx/pose.ts';
import { Humanoid, retargetClip } from '../retarget.ts';
import { shedClipFile } from '../retarget-files.ts';
import { HIPS, NB, type Rig } from '../rig.ts';
import { Library } from './library.ts';
import { again, yawOf } from './take.ts';
import { type Course, type Move, transition, used } from './transitions.ts';

type Meta = Readonly<Record<string, unknown>>;
const UP = new Vector3(0, 1, 0);
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const triple = (x: unknown): x is number[] => Array.isArray(x) && x.length >= 3 && [x[0], x[1], x[2]].every((y) => num(y) !== undefined);
const metaOf = (e: AssetEntry) => { const c = e.extra?.clips; return (c && typeof c === 'object' && !Array.isArray(c) ? c : {}) as Record<string, Meta>; };
const namesOf = (e: AssetEntry) => { const n = Object.keys(metaOf(e)); return n.length ? n : Array.isArray(e.animations) ? e.animations : []; };

function readCourse(m: Meta, dur: number, k: number): Course | undefined {
  const c: Course = {}, enter = num(m.phase_in), a = num(m.speed_in), b = num(m.speed_out);
  if (enter !== undefined) c.enter = clamp(enter);
  if (a !== undefined) c.speedIn = a * k;
  if (b !== undefined) c.speedOut = b * k;
  if (m.plants && typeof m.plants === 'object') {
    const P = m.plants as Record<string, unknown>;
    c.plants = [P.l, P.r].map((l) => (Array.isArray(l) ? l : []).filter((w): w is number[] => Array.isArray(w) && num(w[0]) !== undefined && num(w[1]) !== undefined && w[1] > w[0]).map(([s, e]) => [clamp(s / dur), clamp(e / dur)] as [number, number]));
  }
  const path = m.root_path;
  if (Array.isArray(path) && path.length > 1 && path.every(triple)) c.path = path.map((p) => [p[0] * k, p[1] * k, p[2]]);
  return Object.keys(c).length ? c : undefined;
}

function smooth(x: number[], w: number) {
  const n = x.length - 1;
  for (let pass = 0; pass < 3; pass++) x = x.map((_, i) => { const h = Math.min(w, i, n - i); let s = 0; for (let j = -h; j <= h; j++) s += x[i + j]; return s / (2 * h + 1); });
  return x;
}

export function adapt(c: Clip, m: Meta, k: number, rig: Rig): Move {
  const t = transition(c.name)!, deg = num(m.turn_deg), told = deg !== undefined ? (deg * Math.PI) / 180 : num(m.turn) ?? num(m.turn_rad);
  const out: Move = { name: c.name, dur: c.dur, loop: false, frames: Math.round(clamp(c.dur * 30, 8, 48)), course: readCourse(m, c.dur, k), pose: c.pose };
  const turns = !!t.side || Math.abs(told ?? 0) > 0.1;
  const n = Math.round(clamp(c.dur * 30, 12, 90)), r = again(rig), X: number[] = [], Z: number[] = [], W: number[] = [];
  for (let f = 0; f <= n; f++) {
    c.pose(r.reset(), f / n);
    X.push(r.root.x + r.rest[HIPS].x); Z.push(r.root.z + r.rest[HIPS].z);
    const y = yawOf(r.local[HIPS]);
    W.push(f ? W[f - 1] + wrap(y - W[f - 1]) : y);
  }
  const net = W[n] - W[0], side = t.side > 0 ? 1 : -1, baked = turns && Math.abs(net) > 0.6;
  const w = Math.max(2, Math.round(n / 8)), PX = smooth(X, w), PZ = smooth(Z, w), PW = smooth(W, w);
  let path = 0;
  for (let f = 1; f <= n; f++) path += Math.hypot(PX[f] - PX[f - 1], PZ[f] - PZ[f - 1]);
  const drift = Math.hypot(X[n] - X[0], Z[n] - Z[0]);
  const offset = [m.travel, m.root_motion].some((x) => triple(x) && x.length === 3), far = num(m.travel) ?? num(m.travel_m) ?? num(m.distance_m) ?? num(m.distance);
  const moves = offset ? drift > 0.05 : far === undefined && (drift > 0.4 || path > 0.9);
  if (turns) out.turn = told ?? (baked ? side * (Math.abs(net) > 2.3 ? Math.PI : Math.PI / 2) : side * (Math.abs(t.angle) || Math.PI));
  if (!baked && !moves) return out;

  const rows: Float32Array[] = [], a = new Quaternion(), b = new Quaternion(), v = new Vector3(), e = NB * 4;
  for (let f = 0; f <= n; f++) {
    c.pose(r.reset(), f / n);
    if (moves) { r.root.x -= PX[f] - X[0]; r.root.z -= PZ[f] - Z[0]; }
    if (baked) {
      a.setFromAxisAngle(UP, -out.turn! * mix(clamp((PW[f] - W[0]) / net), f / n, 0.1));
      v.copy(r.rest[HIPS]).add(r.root).applyQuaternion(a).sub(r.rest[HIPS]);
      r.root.set(v.x, r.root.y, v.z); r.local[HIPS].premultiply(a);
    }
    const d = new Float32Array(e + 3); r.local.forEach((q, i) => q.toArray(d, i * 4)); r.root.toArray(d, e); rows.push(d);
  }
  out.pose = (o, u) => {
    const x = clamp(u) * n, i = Math.min(Math.floor(x), n - 1), s = x - i, A = rows[i], B = rows[i + 1];
    for (let j = 0; j < NB; j++) o.local[j].slerpQuaternions(a.fromArray(A, j * 4), b.fromArray(B, j * 4), s);
    o.root.set(mix(A[e], B[e], s), mix(A[e + 1], B[e + 1], s), mix(A[e + 2], B[e + 2], s));
  };
  return out;
}

export async function loadMoves(assets: Pick<Assets, 'find' | 'gltf'>, rig: Rig): Promise<Library> {
  const own = again(rig), got = new Map<string, Move>();
  const files = assets.find('animations').filter((e) => !/melee/.test(e.id) && !e.tags?.includes('melee') && namesOf(e).some(used))
    .sort((a, b) => +/onfoot/.test(b.id) - +/onfoot/.test(a.id)).slice(0, 4);
  let since = performance.now();
  for (const e of files) {
    try {
      if (!namesOf(e).some((n) => used(n) && !got.has(n))) continue;
      const g = shedClipFile(await assets.gltf(e.id)), h = g && Humanoid.read(clone(g.scene));
      if (!g || !h) continue;
      const meta = metaOf(e), k = h.ratio(own);
      for (const a of g.animations) {
        const m = meta[a.name] ?? {};
        if (!used(a.name) || got.has(a.name) || m.loop === true) continue;
        try {
          const c = retargetClip(h, a, a.name, { loop: false }, undefined, own);
          if (c) got.set(a.name, adapt(c, m, k, own));
        } catch (err) { console.warn(`characters: cannot read ${a.name}`, err); }
        if (performance.now() - since > 3) { await new Promise((go) => setTimeout(go, 0)); since = performance.now(); }
      }
    } catch (err) { console.warn(`characters: ${e.id}`, err); }
  }
  return Library.of(own, [...got.values()]);
}

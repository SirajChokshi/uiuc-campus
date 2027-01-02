import { AnimationMixer, LoopOnce, Quaternion, Vector3, type AnimationClip } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../../../../core/assets.ts';
import { gaitFor, type Baked, type Clip } from '../../anims.ts';
import type { ClipSet } from '../../motion.ts';
import { contacts, type Contacts } from '../../motionfx/footing.ts';
import { clamp, mix } from '../../motionfx/pose.ts';
import { Humanoid } from '../../retarget.ts';
import { NB, Rig, foot, shin, thigh, toe } from '../../rig.ts';
import { recordedRows, withRecordedIdle } from '../idle/recorded.ts';

interface Meta { speed_mps?: number; clip_mps?: number; cycles?: number; contact?: number[] }
interface Gait { speed: number; stride: number; cycles: Clip[]; feet?: Contacts }
export interface PlayerClips { idle?: Clip; gaits: Gait[] }

export interface PlayerSet { idle?: Baked; ladders: Baked[][];   from?: number }

const ID = 'anim_humanoid_player';
const RECORDED = new WeakSet<Clip['pose']>();
export const recorded = (b: Baked) => RECORDED.has(b.clip.pose);
const E = NB * 4;
const again = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));
const PACED = new Set([1.65, 3.1, 4.3, 5, 7.5]);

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

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function loadPlayerClips(assets: Pick<Assets, 'get' | 'gltf'>, rig: Rig): Promise<PlayerClips | null> {
  return withRecordedIdle(assets, rig, loadMoves(assets, rig));
}

async function loadMoves(assets: Pick<Assets, 'get' | 'gltf'>, rig: Rig): Promise<PlayerClips | null> {
  const e = assets.get(ID), meta = e?.extra?.clips as Record<string, Meta> | undefined;
  if (!e || !meta || typeof meta !== 'object') return null;
  const g = await assets.gltf(ID), h = g && Humanoid.read(clone(g.scene));
  if (!g || !h) return null;
  const own = again(rig), k = h.ratio(own), out: PlayerClips = { gaits: [] };
  for (const a of g.animations as AnimationClip[]) {
    const m = meta[a.name];
    if (!m || !(a.duration > 0.2)) continue;
    if (a.name === 'player_idle') {
      const n = Math.min(360, Math.round(a.duration * 12)), rows = sample(h, a, n, own);
      if (rows) out.idle = { name: 'idle', dur: a.duration, loop: true, frames: n, fade: 0.25, pose: poser(rows) };
      continue;
    }
    if (!num(m.speed_mps) || m.speed_mps <= 0.3 || gaitFor(m.speed_mps).run) continue;
    const paced = num(m.clip_mps) && m.clip_mps > 0.3;
    const cycles = num(m.cycles) ? Math.round(clamp(m.cycles, 1, 8)) : 1, dur = a.duration / cycles;
    const per = Math.round(clamp(dur * (PACED.has(m.speed_mps) || paced ? 60 : 30), 15, 60)), rows = sample(h, a, per * cycles, own);
    if (!rows) continue;
    const speed = m.speed_mps, stride = (paced ? m.clip_mps! : speed) * k * dur, name = `gait${speed}`;
    const c = m.contact, feet: Contacts | undefined = Array.isArray(c) && num(c[0]) && num(c[1]) && c[1] > 0.05 && c[1] < 0.9
      ? { start: [c[0] % 1, (c[0] + 0.5) % 1], len: [c[1], c[1]] } : undefined;
    out.gaits.push({ speed, stride, feet, cycles: Array.from({ length: cycles }, (_, i) => {
      const c: Clip = { name, dur, loop: true, speed, stride, frames: per, fade: 0.25, pose: poser(rows.slice(i * per, (i + 1) * per + 1)) };
      const g = feet ? planted(c, feet, own) : c;
      if (paced) RECORDED.add(g.pose);
      return g;
    }) });
  }
  out.gaits.sort((a, b) => a.speed - b.speed);
  return out.idle || out.gaits.length ? out : null;
}

const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };

function planted(c: Clip, feet: Contacts, rig: Rig): Clip {
  const n = c.frames!, r = again(rig), floor = r.rest[toe(0)].y, rows: Float32Array[] = [], run = gaitFor(c.speed!).run;
  const fix = [0, 1].map((s) => {
    const roll: number[] = [];
    const at = Array.from({ length: n }, (_, f) => {
      c.pose(r.reset(), f / n); r.fk();
      const p = r.at[toe(s)].clone(), h = new Vector3(0, -r.rest[foot(s)].y, 0.06).applyQuaternion(r.world[foot(s)]).add(r.at[foot(s)]);
      roll.push(run ? 0 : Math.max(0, p.y - floor - h.y));
      return p;
    });
    const a = Math.round(feet.start[s] * n * 2) / 2, L = Math.round(feet.len[s] * n * 2) / 2, per = c.stride! / n;
    const inside = (f: number) => (((f - a) % n) + n) % n;
    const on = at.map((_, f) => inside(f) <= L + 1e-6);
    let x = 0, z = 0, k = 0;
    at.forEach((p, f) => { if (on[f]) { x += p.x; z += p.z - inside(f) * per; k++; } });
    x /= k || 1; z /= k || 1;
    const want = (f: number) => new Vector3(x, floor + (inside(f) < L * 0.3 ? roll[f] : 0), z + inside(f) * per);
    const first = Math.ceil(a - 1e-6) % n, last = Math.floor(a + L + 1e-6) % n;
    const d0 = want(first).sub(at[first]), d1 = want(last).sub(at[last]), span = n * 0.12;
    return at.map((p, f) => {
      if (on[f]) return want(f).sub(p);
      const after = inside(f) - L, before = n - inside(f);
      return d1.clone().multiplyScalar(1 - ease(after / span)).addScaledVector(d0, 1 - ease(before / span));
    });
  });
  const q = new Quaternion(), t = new Quaternion(), to = new Vector3(), leg = r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0));
  const goals: Vector3[][] = [], sink = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    c.pose(r.reset(), f / n); r.fk();
    goals.push([0, 1].map((s) => {
      const g = r.at[foot(s)].clone().add(fix[s][f]), h = r.at[thigh(s)];
      g.y += Math.max(0, floor - (r.at[toe(s)].y + fix[s][f].y));
      const most = Math.max(leg * 0.985, Math.min(h.distanceTo(r.at[foot(s)]), leg * 0.992)), hd = Math.hypot(g.x - h.x, g.z - h.z);
      sink[f] = Math.max(sink[f], h.y - g.y - Math.sqrt(Math.max(0.04, most * most - hd * hd)));
      return g;
    }));
  }
  const w = Math.max(2, Math.round(n * 0.08)), dip = Array.from(sink, (_, f) => {
    let m = 0;
    for (let i = -w; i <= w; i++) m = Math.max(m, sink[(f + i + n) % n] * (1 - ease(Math.abs(i) / (w + 1))));
    return Math.min(m, 0.04);
  });
  for (let f = 0; f <= n; f++) {
    c.pose(r.reset(), f / n); r.root.y -= dip[f % n]; r.fk();
    for (const s of [0, 1]) {
      to.copy(goals[f % n][s]);
      q.copy(r.world[foot(s)]); t.copy(r.world[toe(s)]);
      r.reach(thigh(s), to, 0.03); r.turnTo(foot(s), q); r.turnTo(toe(s), t);
    }
    const row = new Float32Array(E + 3);
    r.local.forEach((l, i) => l.toArray(row, i * 4)); r.root.toArray(row, E);
    rows.push(row);
  }
  return { ...c, pose: poser(rows) };
}

function held(f: Contacts, n: number): Contacts {
  const a0 = Math.round(f.start[0] * n * 2) / 2, a = Math.ceil(a0 - 1e-6), b = Math.floor(a0 + Math.round(f.len[0] * n * 2) / 2 + 1e-6);
  const s0 = (a / n) % 1, L = (b - a) / n;
  return { start: [s0, (s0 + 0.5) % 1], len: [L, L] };
}

function shortened(c: Clip, v: number, rig: Rig): Clip {
  const stride = c.stride! * Math.pow(v / c.speed!, 0.8), k = stride / c.stride!, stand = rig.rest[foot(0)].y;
  return { name: `gait${v}`, dur: stride / v, loop: true, speed: v, stride, frames: 30, fade: c.fade, pose(r, t) {
    c.pose(r, t); r.fk();
    const z0 = r.root.z, feet = [0, 1].map((s) => ({ p: r.at[foot(s)].clone(), q: r.world[foot(s)].clone() }));
    const leg = r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0));
    let up0 = Math.max(0, (-0.015 - r.root.y) * (1 - k * k));
    for (const s of [0, 1]) {
      const h = r.at[thigh(s)], p = feet[s].p, hd = Math.hypot(p.x - h.x, (p.z - z0) * k + z0 - h.z);
      up0 = Math.min(up0, Math.max(0, Math.sqrt(Math.max(0, (leg * 0.97) ** 2 - hd * hd)) - (h.y - p.y)));
    }
    r.root.y += up0; r.fk();
    for (const s of [0, 1]) {
      const { p, q } = feet[s], up = p.y - stand;
      p.set(p.x, up > 0 ? stand + up * (0.5 + 0.5 * k) : p.y, z0 + (p.z - z0) * k);
      r.reach(thigh(s), p, 0.15); r.turnTo(foot(s), q);
    }
  } };
}

export function playerRows(P: PlayerClips | null, rig: Rig): ReturnType<typeof moveRows> {
  return recordedRows(moveRows, P, rig);
}

export function bakeApart(P: ReturnType<typeof playerRows> | null | undefined, set: ClipSet, rig: Rig, data: Float32Array, rows: number): Float32Array {
  if (!P?.rows) return data;
  const W = NB * 8, all = new Float32Array((rows + P.rows + 1) * W);
  all.set(data);
  let next = rows;
  P.install(set, (clip) => {
    const frames = clip.frames ?? 24;
    if (next + frames + 1 > rows + P.rows) return null;
    const b = { clip, start: next, frames }; next += frames + 1;
    for (let f = 0; f <= frames; f++) {
      rig.reset();
      clip.pose(rig, clip.loop && f === frames ? 0 : f / frames);
      rig.fk();
      rig.write(all, (b.start + f) * W);
    }
    return b;
  }, all);
  if (set.player) set.player.from = rows;
  return all;
}

function moveRows(P: PlayerClips | null, rig: Rig) {
  const none = { rows: 0, install(_set: ClipSet, _add: (c: Clip) => Baked | null, _data: Float32Array) {} };
  if (!P) return none;
  const own = again(rig), gaits = [...P.gaits], walk = gaits.find((g) => !gaitFor(g.speed).run);
  if (walk) for (const v of [0.6, 0.9, 1.2]) if (v < walk.speed - 0.1) {
    const c = shortened(walk.cycles[0], v, own);
    if (RECORDED.has(walk.cycles[0].pose)) RECORDED.add(c.pose);
    gaits.unshift({ speed: v, stride: c.stride!, cycles: [c], feet: walk.feet });
  }
  gaits.sort((a, b) => a.speed - b.speed);
  const size = () => [...(P.idle ? [P.idle] : []), ...gaits.flatMap((g) => g.cycles)].reduce((n, c) => n + c.frames! + 1, 0);
  return {
    rows: size(),
    install(set: ClipSet, add: (c: Clip) => Baked | null, data: Float32Array) {
      const idle = P.idle ? add(P.idle) ?? undefined : undefined;
      const baked = gaits.map((g) => g.cycles.map((c) => {
        const b = add({ ...c, loop: false });
        if (b) { b.clip = c; b.feet = g.feet ? held(g.feet, c.frames!) : contacts(own, data, b); }
        return b;
      }));
      const runs = set.gaits.filter((g) => gaitFor(g.clip.speed!).run);
      const usable = baked.length > 0 && runs.length > 0 && baked.every((l) => l.every((b) => b?.feet));
      const count = Math.max(1, ...gaits.map((g) => g.cycles.length));
      const ladders = usable ? Array.from({ length: count }, (_, i) => [...baked.map((l) => l[i % l.length]!), ...runs]) : [];
      if (idle || ladders.length) set.player = { idle, ladders };
    },
  };
}

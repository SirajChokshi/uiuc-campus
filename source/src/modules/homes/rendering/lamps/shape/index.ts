import * as THREE from 'three/webgpu';
import { away, canGoAway } from '../../../../../core/away.ts';
import { Preload } from '../../../../../core/preload-pace.ts';
import type { EnvService, HomeLamps } from '../../../../render/api.ts';
import type { HifiLight } from '../../../hifi-spec.ts';
import type { P3 } from '../../../meta.ts';
import { beamFor, LOOK, survey, type Beam, type Mount } from './optics.ts';
import { buffersOf } from '../../shapes.ts';
import { gathering, jobsOf, parcel, type Piece } from './probe.ts';
import type { Survey } from './survey.ts';

interface Site { p: P3; range: number; copies: number; at: THREE.Vector3 }

const PATIENCE = 15000;

const read = new WeakMap<HomeLamps, Set<string>>();

function sites(lights: HifiLight[], toWorld: THREE.Matrix4): Site[] {
  const out: Site[] = [];
  for (const l of lights) {
    if (!l.outdoor) continue;
    const twin = out.find((s) => Math.abs(s.p[0] - l.p[0]) < 0.05 && Math.abs(s.p[1] - l.p[1]) < 0.05 && Math.abs(s.p[2] - l.p[2]) < 0.05);
    if (twin) { twin.copies++; continue; }
    out.push({ p: l.p, range: Math.min(120, Math.max(6, l.range)), copies: 1, at: new THREE.Vector3(...l.p).applyMatrix4(toWorld) });
  }
  return out;
}

function put(reg: HomeLamps, home: string, s: Site, b: Beam, toWorld: THREE.Matrix4) {
  const d = new THREE.Vector3(...b.dir).transformDirection(toWorld);
  const o = new THREE.Vector3(b.out[0], 0, b.out[1]).transformDirection(toWorld);
  reg.put({ ...b, home, x: s.at.x, y: s.at.y, z: s.at.z, range: s.range, dir: [d.x, d.y, d.z], out: [o.x, o.z] });
}

export function beams(list: { p: P3; range: number; copies: number }[], mounts: Mount[]): Beam[] {
  const spot = (i: number) => mounts[i].lens?.c.map((v, k) => v + list[i].p[k]);
  const spots = mounts.map((_, i) => spot(i));
  mounts = mounts.map((m, i) => (spots[i] && mounts.some((o, j) => j !== i && spots[j] && o.lens!.gap < m.lens!.gap && Math.hypot(...spots[i]!.map((v, k) => v - spots[j]![k])) < 0.4) ? { ...m, lens: null } : m));
  const dist = (a: P3, b: P3) => (Math.abs(a[1] - b[1]) < 1.2 ? Math.hypot(a[0] - b[0], a[2] - b[2]) : Infinity);
  const filler = mounts.map((m, i) => !m.lens && mounts.some((o, j) => o.lens && dist(list[i].p, list[j].p) < 2.6));
  return mounts.map((m, i) => {
    let gap = Infinity, crowd = 0;
    mounts.forEach((_, j) => {
      if (j === i || filler[j]) return;
      const d = dist(list[i].p, list[j].p);
      gap = Math.min(gap, d); crowd += Math.max(0, 1 - d / 10);
    });
    return beamFor(m, list[i].range, filler[i] ? Infinity : gap, (filler[i] ? LOOK.filler : 1) / list[i].copies, crowd);
  });
}

export function shapeLamps(env: EnvService | undefined, home: string, lights: HifiLight[], toWorld: THREE.Matrix4, ground?: (x: number, z: number) => number, now = true): ((parts: Piece[]) => void) | null {
  if (!env?.openHomeLamps) return null;
  const list = sites(lights, toWorld);
  if (!list.length) return null;
  const reg = env.openHomeLamps();
  let done = read.get(reg);
  if (!done) read.set(reg, (done = new Set()));
  if (done.has(home)) return null;
  const guess: Mount = { kind: 'down', height: 2.4, wall: Infinity, out: [0, 0], roof: 0.3, lens: null, shut: 0.3 };
  const below = list.map(({ at }) => { const g = ground ? at.y - ground(at.x, at.z) : 0; return g > 0.5 && g < 15 ? g : guess.height; });
  beams(list, list.map(() => guess)).forEach((b, i) => put(reg, home, list[i], b, toWorld));
  return (parts) => {
    if (done.has(home)) return;
    done.add(home);
    const lamps = list.map((s) => s.p), jobs = jobsOf(parts);
    const settle = (mounts: Mount[]) => beams(list, mounts).forEach((b, i) => put(reg, home, list[i], b, toWorld));
    function* work() {
      const near = yield* gathering(lamps, jobs);
      const mounts: Mount[] = [];
      for (let i = 0; i < near.length; i++) { mounts.push(survey(near[i], below[i])); yield; }
      settle(mounts);
    }
    const fail = (e: unknown) => { done.delete(home); console.warn('[homes] lamp shapes', home, e); };
    if (now) { try { const it = work(); while (!it.next().done); } catch (e) { fail(e); } return; }
    const pace = new Preload();
    pace.brisk = true;
    const paced = async <T>(it: Generator<void, T>): Promise<T> => { for (;;) { const r = await pace.run(() => it.next()); if (r.done) return r.value; } };
    void (async () => {
      if (canGoAway()) {
        await new Promise((r) => setTimeout(r, 0));
        const placed = await paced(parcel(lamps, jobs));
        const mounts = await away<Survey, Mount[]>(() => new Worker(new URL('./lamp-worker.ts', import.meta.url), { type: 'module' }), { lamps, below, placed }, '[homes] lamp worker', PATIENCE, buffersOf(placed));
        if (mounts) { settle(mounts); return; }
      }
      await paced(work());
    })().catch(fail);
  };
}

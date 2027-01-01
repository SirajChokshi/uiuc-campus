import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry } from '../../../../core/assets.ts';
import type { Baked, Clip } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { Humanoid, retargetClip } from '../../retarget.ts';
import { Rig } from '../../rig.ts';

export const PASSENGER = 'car_exit_passenger';
interface Meta { seat_point?: number[]; start_offset?: number[]; end_offset?: number[] }
const triple = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function passengerExit(entries: readonly AssetEntry[], files: readonly (GLTF | null)[], found: ReadonlyMap<string, Clip>, rig: Rig): Clip | null {
  const base = found.get('car_exit');
  if (!base?.door || found.has(PASSENGER)) return null;
  for (let i = 0; i < entries.length; i++) {
    const m = (entries[i].extra?.clips as Record<string, Meta> | undefined)?.[PASSENGER], g = files[i];
    const a = m && g?.animations.find((c) => c.name === PASSENGER);
    if (!m || !g || !a) continue;
    try {
      const h = Humanoid.read(clone(g.scene));
      if (!h) return null;
      const own = new Rig(rig.rest.flatMap((p) => p.toArray())), k = h.ratio(own), d = m.end_offset ?? m.start_offset;
      if (Math.abs(a.duration - base.dur) > 0.02 || !triple(d) || Math.hypot(d[0] * k - base.door[0], d[2] * k - base.door[2]) > 0.02) return null;
      const c = retargetClip(h, a, PASSENGER, { loop: false }, base, own);
      if (!c) return null;
      c.door = base.door; c.frames = base.frames; c.dur = base.dur;
      if (triple(m.seat_point)) c.seat = [m.seat_point[1] * k, m.seat_point[2] * k];
      return c;
    } catch (err) { console.warn('characters: passenger exit', err); return null; }
  }
  return null;
}

const dressed = new WeakMap<Baked, Baked>();
export function leaveAsPassenger(a: Animator) {
  if (a.hero || a.cur.clip.name !== 'car_exit') return;
  const v = a.clip(PASSENGER);
  if (!v || v.frames !== a.cur.frames) return;
  let b = dressed.get(v);
  if (!b) dressed.set(v, (b = { ...v, clip: { ...v.clip, name: 'car_exit' } }));
  if (a.cur !== b) a.swap(b);
}

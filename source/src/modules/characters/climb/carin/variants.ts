import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Object3D, Vector3 } from 'three/webgpu';
import type { AssetEntry } from '../../../../core/assets.ts';
import type { Baked, Clip } from '../../anims.ts';
import type { Cabin, Stature } from '../../identity/cabin.ts';
import type { Animator } from '../../motion.ts';
import { Humanoid, retargetClip } from '../../retarget.ts';
import { Rig } from '../../rig.ts';
import { climbFrom } from './footing.ts';
import { readHands, setHands } from './hands.ts';

type Style = 'low' | 'tall';
const STYLES: Style[] = ['low', 'tall'];
const WAYS = ['car_enter', 'car_exit'];
const NAMES = WAYS.flatMap((w) => STYLES.map((s) => `${w}_${s}`));
const CARS = new Set(['sedan', 'hatchback', 'suv', 'sports', 'taxi']);
export const HIGH = new Set(['pickup', 'van']);
export const HIGHEST = 1.15;

interface Meta { seat_point?: number[]; start_offset?: number[]; end_offset?: number[]; carin?: unknown }
const triple = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function carVariants(entries: readonly AssetEntry[], files: readonly (GLTF | null)[], found: ReadonlyMap<string, Clip>, rig: Rig): Clip[] {
  const out: Clip[] = [];
  entries.forEach((e, i) => {
    const meta = (e.extra?.clips ?? {}) as Record<string, Meta>, g = files[i];
    if (!g) return;
    for (const way of WAYS) {
      const base = found.get(way), hands = readHands(meta[way]?.carin);
      if (base?.door && hands && g.animations.some((c) => c.name === way)) setHands(base, hands);
    }
    if (!NAMES.some((n) => meta[n])) return;
    try {
      const h = Humanoid.read(clone(g.scene));
      if (!h) return;
      const own = new Rig(rig.rest.flatMap((p) => p.toArray())), k = h.ratio(own);
      for (const way of WAYS) {
        const base = found.get(way);
        if (!base?.door) continue;
        for (const s of STYLES) {
          const name = `${way}_${s}`, a = g.animations.find((c) => c.name === name), m = meta[name] ?? {};
          const d = m.start_offset ?? m.end_offset;
          if (!a || found.has(name) || Math.abs(a.duration - base.dur) > 0.02 || !triple(d) || Math.hypot(d[0] * k - base.door[0], d[2] * k - base.door[2]) > 0.02) continue;
          const c = retargetClip(h, a, name, { loop: false }, base, own);
          if (!c) continue;
          c.door = base.door; c.frames = base.frames; c.dur = base.dur;
          if (triple(m.seat_point)) c.seat = [m.seat_point[1] * k, m.seat_point[2] * k];
          const hands = readHands(m.carin);
          if (hands) setHands(c, hands);
          out.push(c);
        }
      }
    } catch (err) { console.warn('characters: car climbs', err); }
  });
  return out;
}

export function styleOf(v: Cabin | null): Style | null {
  if (!v || !(CARS.has(v.kind) || HIGH.has(v.kind))) return null;
  const seats = (v.cabin as { seats?: readonly { at: Vector3 }[] } | undefined)?.seats, seat = (seats?.[0]?.at ?? v.seat)?.y;
  if (seat === undefined || !v.size) return null;
  if (HIGH.has(v.kind)) return seat > 0.7 && seat <= HIGHEST ? 'tall' : null;
  if (seat > 0.8) return 'tall';
  return v.size.y < 1.4 || v.size.y - seat < 0.85 ? 'low' : null;
}

const dressed = new WeakMap<Baked, Baked>(), chosen = new WeakMap<Animator, number>();

export function fitClimb(a: Animator, stature: Stature | null, body: Object3D, at: Vector3) {
  const cur = a.cur;
  if (!cur.clip.door || !stature || chosen.get(a) === a.cut) return;
  chosen.set(a, a.cut);
  const name = cur.clip.name;
  if ((name !== 'car_enter' && name !== 'car_exit') || a.clip(name) !== cur) return;
  if (!a.clip(`${name}_low`) && !a.clip(`${name}_tall`)) return;
  const car = stature.around(body, at);
  const mine = !!car && (CARS.has(car.kind) || (a.hero && HIGH.has(car.kind) && !!styleOf(car)));
  climbFrom(a, mine ? car!.position.y : null);
  const s = mine ? styleOf(car) : null, v = s && a.clip(`${name}_${s}`);
  if (!v || v.frames !== cur.frames) return;
  let b = dressed.get(v);
  if (!b) dressed.set(v, (b = { ...v, clip: { ...v.clip, name } }));
  a.swap(b);
}

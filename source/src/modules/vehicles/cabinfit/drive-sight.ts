import type { CabinSpace, SteeringWheel } from '../../characters/api.ts';
import { RIG, SECTION } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import type { DriverSight, DriverSpot } from './api.ts';
import { wheelOf } from './drive-wheel.ts';
import type { Layout } from './layout.ts';

const ACROSS = [-0.14, 0.0013, 0.14];
const ASTERN = [-0.3, -0.15, 0.0017, 0.15, 0.3];

function cut(parts: readonly Part[], at: readonly number[], wheel: SteeringWheel | undefined, keep: (k: number, z: number, y: number) => boolean) {
  const out = at.map(() => [] as number[]);
  for (const q of parts) {
    if (q.glass) continue;
    const a = q.geo.attributes.position as { array: ArrayLike<number>; data?: { stride: number } } | undefined, I = q.geo.index?.array;
    if (!a || !I) continue;
    const b = a.array, st = a.data?.stride ?? 3;
    for (let i = 0; i < I.length; i += 3) {
      const A = I[i] * st, B = I[i + 1] * st, C = I[i + 2] * st, ax = b[A], bx = b[B], cx = b[C];
      const lo = Math.min(ax, bx, cx), hi = Math.max(ax, bx, cx);
      for (let k = 0; k < at.length; k++) {
        const x = at[k];
        if (x < lo || x > hi) continue;
        if (st === 19) {
          const code = Math.round(b[A + 18]) % SECTION;
          if (code === RIG.helm || code === RIG.roll || code === RIG.steerRoll) continue;
        }
        let n = 0, z0 = 0, y0 = 0, z1 = 0, y1 = 0;
        for (let e = 0; e < 3 && n < 2; e++) {
          const P = e === 0 ? A : e === 1 ? B : C, Q = e === 0 ? B : e === 1 ? C : A, p = b[P] - x, r = b[Q] - x;
          if ((p < 0) === (r < 0)) continue;
          const t = p / (p - r), y = b[P + 1] + (b[Q + 1] - b[P + 1]) * t, z = b[P + 2] + (b[Q + 2] - b[P + 2]) * t;
          if (n++) { z1 = z; y1 = y; } else { z0 = z; y0 = y; }
        }
        if (n < 2 || !keep(k, (z0 + z1) / 2, (y0 + y1) / 2)) continue;
        if (wheel && Math.hypot(x - wheel.at[0], (y0 + y1) / 2 - wheel.at[1], (z0 + z1) / 2 - wheel.at[2]) < wheel.r + 0.04 && Math.abs(((y0 + y1) / 2 - wheel.at[1]) * wheel.axis[1] + ((z0 + z1) / 2 - wheel.at[2]) * wheel.axis[2]) < 0.06) continue;
        out[k].push(z0, y0, z1, y1);
      }
    }
  }
  return out.map((o) => Float32Array.from(o));
}

const sights = new WeakMap<readonly Part[], DriverSight>();

function sightOf(m: Model, L: Layout): DriverSight {
  const parts = m.lods[0];
  let s = sights.get(parts);
  if (s) return s;
  const [x, y, z] = L.seats[0].at, cx = L.wheel?.at[0] ?? x;
  const cuts = cut(parts, [...ACROSS.map((d) => cx + d), ...ASTERN], L.wheel, (k, cz, cy) => cy > y - 0.3 && (k < ACROSS.length ? cz < z + 0.5 : cz > z + 0.15));
  sights.set(parts, (s = { ahead: cuts.slice(0, ACROSS.length), astern: cuts.slice(ACROSS.length) }));
  return s;
}

interface Sprung { model: Model; pitch: number; roll: number; heave: number }
const spots = new WeakMap<object, DriverSpot>();

export function driverSpot(v: Sprung, L: Layout, space: CabinSpace | undefined, turned: number): DriverSpot {
  let d = spots.get(v);
  if (!d) spots.set(v, (d = { eye: [0, 0, 0], turned: 0, lean: { pitch: 0, roll: 0, heave: 0 } }));
  const s = L.seats[0].at;
  if (d.seat !== s) { d.seat = s; d.eye = L.eye ?? [s[0], s[1] + 0.65, s[2] + 0.05]; }
  const W = wheelOf(v.model, L, d.eye), sound = !!W && W.kind !== 'unsure' && W.kind !== 'broken';
  if (sound) d.wheel = W!.wheel; else delete d.wheel;
  d.wheelFrom = W === undefined ? undefined : W?.kind ?? 'none'; d.column = W?.column;
  d.turned = sound && W!.kind !== 'fixed' ? turned : 0;
  d.space = space; d.sight = sightOf(v.model, L);
  const lean = d.lean!;
  lean.pitch = v.pitch || 0; lean.roll = v.roll || 0; lean.heave = v.heave || 0;
  return d;
}

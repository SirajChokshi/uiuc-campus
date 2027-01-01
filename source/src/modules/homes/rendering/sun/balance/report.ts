import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../../core/types.ts';
import type { HomeDaylight } from '../../../../render/features/homesun-balance/model.ts';
import { exposureFor, type FloorField } from '../../../hifi-field.ts';
import type { BakeSpec } from '../../../hifi-spec.ts';

interface Uniform<V> { value: V }
interface Light { day: Uniform<THREE.Vector3>; daylight: Uniform<number>; lampShare(x: number, z: number, i: number): number }
interface Sink { report(owner: object, r: HomeDaylight | null): void }

const sinkOf = (ctx: Ctx) => (ctx.services.env as { host?: { shared?: { homesunBalance?: Sink } } } | undefined)?.host?.shared?.homesunBalance;
const at = new THREE.Vector3(), inverse = new THREE.Matrix4();
const told = new WeakMap<object, { r: HomeDaylight; t: number }>();

export function markSun(c: { envKey?: { assign(v: unknown): void } | null; reflectedLight: { directDiffuse: unknown } }) {
  c.envKey?.assign(c.reflectedLight.directDiffuse);
}

export function reportDaylight(ctx: Ctx, L: Light, fields: FloorField[], i: number, toWorld: THREE.Matrix4, B: BakeSpec) {
  const sink = sinkOf(ctx);
  if (!sink) return;
  const f = fields[i];
  if (!f) { if (told.delete(L)) sink.report(L, null); return; }
  let now = told.get(L);
  if (!now || ctx.config.capture || ctx.time - now.t > 0.3 || ctx.time < now.t) {
    const p = ctx.services.player.position;
    at.set(p.x, p.y, p.z).applyMatrix4(inverse.copy(toWorld).invert());
    const m = f.meter(at.x, at.z, 5);
    if (m) {
      const d = Math.min(1, Math.max(0, L.daylight.value)), s = L.lampShare(at.x, at.z, i);
      const share = d > 0.05 ? Math.min(1, Math.max(0, 1 - (1 - s) / d)) : now?.r.share ?? 1;
      const k = f.G.at(at.x, at.z), adapt = B.controls.adapt ?? +B.normalize;
      const gd = B.gain * B.daylightGain || 1, gl = B.gain * B.lampsGain || 1;
      now = { t: ctx.time, r: {
        day: m.day, lamp: m.lamp, share, switched: k >= 0 ? f.sw[k] : 1, gain: 1, floor: B.controls.ambientFloor ?? 0.037, ease: B.controls.contrastEase ?? +B.normalize,
        seen: (v) => (adapt > 0 ? exposureFor((m.day * v) / gd + (m.lamp * (0.85 + 0.3 * (1 - v)) * (1 + (share - 1) * Math.min(1, Math.max(0, v)))) / gl, v, adapt) : 1),
      } };
      told.set(L, now);
    } else if (!now) return;
  }
  const c = L.day.value;
  now.r.gain = 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z;
  sink.report(L, now.r);
}

// Modelled rooms behind clear glass (family 100), seen from close by in daylight.
// shopsInside lights them dimly and squeezes them under a low knee, which suits glass seen across a street. Up close
// that leaves furniture grey and flat. Here such rooms take more daylight and keep their contrast and colour.
// Far rooms and rooms after dark stay as they were.
import { rglassOn } from './r-glass-landmark.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const INSIDE = {
  /** Metres over which the close look gives way. */
  reach: [18, 45],
  /** Gain on the light of the room, and how far the baked gains (0.35 emissive, 0.55 plain, 0.9 unlit) are evened out. */
  gain: 2.4, even: 0.6, level: 0.5,
  /** Radiance where the room rolls off, in units of shops' `model` gain. The far look uses 0.09. */
  knee: 0.4,
};

/** Rewrites shopsInside in the shops shader. `model`: shops' gain on modelled rooms. */
export function insideLight(ctx, code, model) {
  if (!rglassOn(ctx.Q)) return code;
  const at = /  s\.emis = max\(shopsCalm\(c, ([\d.]+)\), vec3f\(2e-4\)\);/;
  if (!at.test(code)) { console.warn('r-glass: shopsInside not found'); return code; }
  const I = INSIDE;
  return code.replace(at, (_, knee) => `  let near = (1.0 - smoothstep(${fl(I.reach[0])}, ${fl(I.reach[1])}, distance(s.pos, shU.eye.xyz))) * smoothstep(0.1, 0.2, shLum(shU.amb.rgb));
  let lift = mix(1.0, ${fl(I.gain)} * mix(1.0, ${fl(I.level)} / max(gain, 0.2), ${fl(I.even)}), near);
  s.emis = max(shopsCalm(c * lift, mix(${knee}, ${fl(I.knee * model)}, near)), vec3f(2e-4));`);
}

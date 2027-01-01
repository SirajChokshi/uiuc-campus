

import { rglassOn } from './r-glass-landmark.js';

const fl = (x) => { const s = String(+(+x).toPrecision(6)); return /[.e]/.test(s) ? s : s + '.0'; };

export const INSIDE = {
  reach: [18, 45],
  gain: 2.4, even: 0.6, level: 0.5,
  knee: 0.4,
};

export function insideLight(ctx, code, model) {
  if (!rglassOn(ctx.Q)) return code;
  const at = /  s\.emis = max\(shopsCalm\(c, ([\d.]+)\), vec3f\(2e-4\)\);/;
  if (!at.test(code)) { console.warn('r-glass: shopsInside not found'); return code; }
  const I = INSIDE;
  return code.replace(at, (_, knee) => `  let near = (1.0 - smoothstep(${fl(I.reach[0])}, ${fl(I.reach[1])}, distance(s.pos, shU.eye.xyz))) * smoothstep(0.1, 0.2, shLum(shU.amb.rgb));
  let lift = mix(1.0, ${fl(I.gain)} * mix(1.0, ${fl(I.level)} / max(gain, 0.2), ${fl(I.even)}), near);
  s.emis = max(shopsCalm(c * lift, mix(${knee}, ${fl(I.knee * model)}, near)), vec3f(2e-4));`);
}

import { smooth, clamp01 } from './r-env-model.js';

export const EASE = {
  moonIn: [-0.1, -0.13],
  even: [-0.04, -0.098],
  fillIn: 0.03,
};

export function easeLight(S, home) {
  if (!S.moon) return;
  const k = smooth(EASE.moonIn[0], EASE.moonIn[1], S.sunDir[1]);
  if (k >= 1) return;
  const up = Math.max(0.15, S.moonDir[1]) / Math.PI;
  for (let i = 0; i < 3; i++) {
    const all = S.skyColor[i] + S.keyColor[i] * up;
    if (all > 0) S.groundColor[i] *= (S.skyColor[i] + S.keyColor[i] * up * k) / all;
  }
  const was = open(S);
  for (let i = 0; i < 3; i++) S.keyColor[i] *= k;
  S.exposure = Math.min(4, S.exposure + 0.6 * Math.log2(was / Math.max(open(S), 1e-4)));
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const open = (S) => lum(S.skyColor) + (lum(S.keyColor) * Math.max(S.moonDir[1], 0.12)) / Math.PI;

export function evenness(E) {
  const own = Math.max(E.night * 0.7, E.deck, (E.fog ?? 0) * 0.8);
  return own + (1 - own) * smooth(EASE.even[0], EASE.even[1], E.sunDir[1]);
}

const kept = new WeakMap();
export function easerOf(E) {
  let z = kept.get(E);
  if (!z) kept.set(E, (z = { crowd: 0, even: -1, post: null }));
  return z;
}

export function easeFrame(ctx, E, f) {
  const Z = easerOf(E);
  const at = E.night > 0 || E.lamps > 0 ? ctx.shared.rNight?.busyAt : null;
  Z.crowd = at && f.view && f.eye ? clamp01(at(f.eye[0] - f.view[2] * 10, f.eye[2] - f.view[10] * 10)) : 0;

  const T = ctx.shared.rTod;
  if (!T?.setOvercast || !T.hooks) return;
  const cur = T.hooks.overcast;
  if (cur && (Z.even < 0 || cur.flat !== Z.even || cur.amount !== undefined || cur.ground !== undefined)) { Z.even = -1; return; }
  const v = E.sunDir[1] < EASE.even[0] ? evenness(E) : -1;
  if (v < 0) { if (cur) T.setOvercast(null); Z.even = -1; }
  else if (!cur || Math.abs(v - Z.even) > 0.01 || (v >= 1 && Z.even < 1)) { T.setOvercast({ flat: v }); Z.even = T.hooks.overcast?.flat ?? -1; }
}

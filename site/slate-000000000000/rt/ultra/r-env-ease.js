// r-env-ease: keeps light continuous while the clock runs through dusk and dawn.
import { smooth, clamp01 } from './r-env-model.js';

export const EASE = {
  /** Sines of sun elevation over which moonlight comes in. The first is where r-env-model hands over to the moon. */
  moonIn: [-0.1, -0.13],
  /** Sines over which sky light in the gi volume loses the rest of its lean before that handover. */
  even: [-0.04, -0.098],
  /** Depth of the sun below the horizon over which lamp-lit streets dim the fill. */
  fillIn: 0.03,
};

/** Adjusts the solved state S in place after lowLight, before gains are recomputed. */
export function easeLight(S, home) {
  if (!S.moon) return;
  const k = smooth(EASE.moonIn[0], EASE.moonIn[1], S.sunDir[1]);
  if (k >= 1) return;
  const up = Math.max(0.15, S.moonDir[1]) / Math.PI;
  for (let i = 0; i < 3; i++) {
    // Ground light and expected exposure follow the key light down.
    const all = S.skyColor[i] + S.keyColor[i] * up;
    if (all > 0) S.groundColor[i] *= (S.skyColor[i] + S.keyColor[i] * up * k) / all;
  }
  const was = open(S);
  for (let i = 0; i < 3; i++) S.keyColor[i] *= k;
  S.exposure = Math.min(4, S.exposure + 0.6 * Math.log2(was / Math.max(open(S), 1e-4)));
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const open = (S) => lum(S.skyColor) + (lum(S.keyColor) * Math.max(S.moonDir[1], 0.12)) / Math.PI;

/**
 * How even sky light in r-tod's volume should be. r-tod-gi-mix goes from 0.7 × night to 1 on the frame the moon
 * takes over; this arrives at 1 just before.
 */
export function evenness(E) {
  const own = Math.max(E.night * 0.7, E.deck, (E.fog ?? 0) * 0.8);
  return own + (1 - own) * smooth(EASE.even[0], EASE.even[1], E.sunDir[1]);
}

const kept = new WeakMap();
/** What easing remembers between frames for one rEnv. */
export function easerOf(E) {
  let z = kept.get(E);
  if (!z) kept.set(E, (z = { crowd: 0, even: -1, post: null }));
  return z;
}

/** Per frame while rEnv.live, after the state is solved. */
export function easeFrame(ctx, E, f) {
  const Z = easerOf(E);
  // How many lamps stand here, whether lit or not.
  const at = E.night > 0 || E.lamps > 0 ? ctx.shared.rNight?.busyAt : null;
  Z.crowd = at && f.view && f.eye ? clamp01(at(f.eye[0] - f.view[2] * 10, f.eye[2] - f.view[10] * 10)) : 0;

  const T = ctx.shared.rTod;
  if (!T?.setOvercast || !T.hooks) return;
  const cur = T.hooks.overcast;
  // Leave the setting alone when someone else holds it.
  if (cur && (Z.even < 0 || cur.flat !== Z.even || cur.amount !== undefined || cur.ground !== undefined)) { Z.even = -1; return; }
  const v = E.sunDir[1] < EASE.even[0] ? evenness(E) : -1;
  if (v < 0) { if (cur) T.setOvercast(null); Z.even = -1; }
  else if (!cur || Math.abs(v - Z.even) > 0.01 || (v >= 1 && Z.even < 1)) { T.setOvercast({ flat: v }); Z.even = T.hooks.overcast?.flat ?? -1; }
}

// r-env-post-low: eases the warm golden tint under a low morning sun in clear weather (see r-env-low.js).
// `o` holds r-env-post's rows (layout in r-env-post.js); `F` is the current frame ({ view, eye, dt }) or null.
import { smooth } from './r-env-model.js';
import { LOW, morningWeight } from './r-env-low.js';

/** 0..1 how squarely the camera looks toward the sun. */
function toward(F, sun) {
  const v = F?.view;
  if (!v || !sun) return 0;
  const l = Math.hypot(v[2], v[10]) * Math.hypot(sun[0], sun[2]);
  return l > 1e-4 ? smooth(0.4, 0.9, -(v[2] * sun[0] + v[10] * sun[2]) / l) : 0;
}

export function lowPost(E, day, o, F) {
  const w = morningWeight(E);
  if (w <= 0) return;
  // Row 13: stops of blue over red in highlights. Only warmth is eased, and the backlight keeps its own.
  if (o[13] < 0) o[13] *= 1 - LOW.high * w * (1 - toward(F, E.sunDir));
}

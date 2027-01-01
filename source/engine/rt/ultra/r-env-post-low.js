
import { smooth } from './r-env-model.js';
import { LOW, morningWeight } from './r-env-low.js';

function toward(F, sun) {
  const v = F?.view;
  if (!v || !sun) return 0;
  const l = Math.hypot(v[2], v[10]) * Math.hypot(sun[0], sun[2]);
  return l > 1e-4 ? smooth(0.4, 0.9, -(v[2] * sun[0] + v[10] * sun[2]) / l) : 0;
}

export function lowPost(E, day, o, F) {
  const w = morningWeight(E);
  if (w <= 0) return;
  if (o[13] < 0) o[13] *= 1 - LOW.high * w * (1 - toward(F, E.sunDir));
}

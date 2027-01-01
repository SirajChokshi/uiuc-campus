// Eases the clearing of tree leaves (ultra/wtrunk.js) when the camera starts or stops trailing the player.
// Going to or from first person, a camera pushed up against the player and a long vehicle camera crossed that
// line in one frame, and the leaves around the lens and toward the player went or came back at once.
// The shader already eases the clearing while the way is 0.5 to 1 m long. This uses that, then lengthens the way.
// ?steadytemporal=0 keeps the one-frame switch.

import { CU_VIEW, MAXV } from './render-cull.js';

/** Seconds the clearing takes to open and to close. */
export const OPEN = 0.45, CLOSE = 0.5;
/** Share of that time spent opening the first metre. */
const FIRST = 0.35;
const AIM = 1.1;

export const steadyTemporalOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadytemporal') !== '0';

const smooth = (p) => p * p * (3 - 2 * p);

/** Whether the camera trails the player, with slack so that it does not flicker on the line. */
export function trails(d, face, was) {
  return was ? d > 0.85 && d < 15 && face > 0.5 : d > 1 && d < 14 && face > 0.6;
}

/** Returns (U, f, on) => metres of the way to clear, writing its end and length to U[0..3]. */
export function leafEase() {
  let p = 0, was = false, seen = false, lx = 0, ly = 0, lz = 0, dx = 0, dy = 0, dz = -1, len = 1;
  const ease = (U, f, on) => {
    const e = f.eye, c = f.car, dt = f.dt;
    const x = c[0] - e[0], y = c[1] + AIM - e[1], z = c[2] - e[2], d = Math.hypot(x, y, z);
    const face = d > 1e-3 ? -(x * f.view[2] + y * f.view[6] + z * f.view[10]) / d : 0;
    was = on && trails(d, face, was);
    const cut = !seen || dt === undefined || !(Math.hypot(c[0] - lx, c[1] - ly, c[2] - lz) < 2 + 60 * Math.max(dt, 0));
    seen = true; lx = c[0]; ly = c[1]; lz = c[2];
    const step = Math.min(Math.max(dt || 0, 0), 0.05);
    if (cut) p = was ? 1 : 0;
    else p = was ? Math.min(1, p + step / OPEN) : Math.max(0, p - step / CLOSE);
    if (d > 0.3) { dx = x / d; dy = y / d; dz = z / d; len = Math.min(Math.max(d, 1), 15); }
    ease.share = smooth(p);
    if (p <= 0) { U[0] = U[1] = U[2] = U[3] = 0; return 0; }
    // A short way needs little time to lengthen.
    const first = FIRST + (1 - FIRST) * Math.max(0, 1 - (len - 1) / 2);
    const w = p >= 1 ? len : p < first ? 0.5 + 0.5 * (p / first) : 1 + (len - 1) * (p - first) / (1 - first);
    U[0] = e[0] + dx * w; U[1] = e[1] + dy * w; U[2] = e[2] + dz * w; U[3] = w;
    return w;
  };
  ease.share = 0;
  return ease;
}

/** Adds the eased clearing of leaves to what `trunks` of wtrunk.js returned. */
export function easeLeaves(app, tk) {
  if (!tk.way || !steadyTemporalOn()) return tk;
  const ease = leafEase(), U = tk.way, T = app.trunks;
  return {
    ...tk,
    knobs(cu, at, f, cap) {
      tk.knobs(cu, at, f, cap);
      if (cap) return;
      const reach = at + (MAXV - 1) * CU_VIEW + 3;
      if (cu[reach] < 0 || !f.car) return;
      const w = ease(U, f, app.roam?.anchored !== false);
      T.leaf = ease.share;
      const trunk = U[7] > 0 ? Math.hypot(U[4] - f.eye[0], U[5] - f.eye[1], U[6] - f.eye[2]) + 10 : 0;
      cu[reach] = 1 + Math.max(w ? Math.max(2.5, w + 1.85) : 2, trunk);
    },
  };
}

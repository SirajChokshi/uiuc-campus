// Eases the clearing of the trunk between camera and player (ultra/wtrunk.js) over time.
// The trunk comes and goes over 0.35 m beside its bark. Turning the view at the 2.6 to 4 rad/s that keys and sticks
// give crosses that in two or three frames, so a trunk filling much of the view vanishes or returns at once.
// Here the share cleared follows that rule at a bounded rate: quickly out of the way, more gently back.
// Slow movement is untouched, and a cut of the camera applies the rule at once.
// ?off=steady-nleaf-trunk leaves the rule as it was.

/** Seconds a whole trunk takes to clear and to come back. */
export const OUT = 0.12, BACK = 0.3;
/** Seconds a trunk gives way in when another one stands more in the way. */
const SWAP = 0.08;

/** Returns (stem, f) => void, which rewrites `stem` (foot of the trunk, share cleared) in place. */
export function trunkEase(app) {
  const sw = app.switch?.('steady-nleaf-trunk') ?? { on: true };
  const held = new Float32Array(4);
  let lx = NaN, ly = NaN, lz = NaN;
  return (stem, f) => {
    const e = f.eye, dt = f.dt, jump = Math.hypot(e[0] - lx, e[1] - ly, e[2] - lz);
    lx = e[0]; ly = e[1]; lz = e[2];
    if (!sw.on || dt === undefined || !(jump < 2 + 60 * Math.max(dt, 0))) { held.set(stem); return; }
    const step = Math.min(Math.max(dt, 0), 0.1), want = stem[3];
    const same = held[3] <= 0 || (want > 0 && stem[0] === held[0] && stem[2] === held[2]);
    if (same) {
      if (held[3] <= 0) { held[0] = stem[0]; held[1] = stem[1]; held[2] = stem[2]; }
      held[3] = want > held[3] ? Math.min(want, held[3] + step / OUT) : Math.max(want, held[3] - step / BACK);
    } else held[3] = Math.max(0, held[3] - step / (want > 0 ? SWAP : BACK));
    if (held[3] > 0) stem.set(held); else stem[3] = 0;
  };
}

// Keeps gc-wscreen-ao from switching back and forth with r-ao's own passes on foot, and from starting cold.
//
// gc-wscreen-ao handed over to r-ao once the eye moved 0.32 m a frame. A quick turn around a standing player, a
// sprint below 30 frames a second both did that. Each resolution step forgot the pace and
// switched back, and every return started from half a frame of samples.
// Here the pace is that of the body the camera follows, a long frame counts no more than one at 30 frames a second,
// the pace survives resizes, and a cold start is seeded with r-ao's own result.
// ?steadysavings=0 leaves gc-wscreen-ao as it was.

/** Metres from the followed body within which the camera is taken to trail it. */
const TRAIL = 16;
/** The frame time gc-wscreen-ao's limit was chosen for. */
const FRAME = 1 / 30;
/** Share of the limit below which the cheap path returns. */
const BACK = 0.75;
/** Seconds the full path stays at least, so that a stuttering pace does not toggle it. */
const HOLD = 1;

export const savingsOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadysavings') !== '0';

/** Decides whether r-ao's own passes should draw. `limit` is in metres a frame. */
export function paceKeeper(limit) {
  const eye = new Float64Array(3), body = new Float64Array(3);
  let pace = 0, fast = false, held = 0, known = false, n = -9, t = 0;
  return {
    /** f: the engine's frame. anchored: whether f.car is the body the camera follows. */
    step(f, anchored = true) {
      const e = f.eye, c = f.car, dt = Math.max(0, f.dt || 0);
      const moved = Math.hypot(e[0] - eye[0], e[1] - eye[1], e[2] - eye[2]);
      const walked = c ? Math.hypot(c[0] - body[0], c[1] - body[1], c[2] - body[2]) : moved;
      const trails = anchored && !!c && Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) < TRAIL;
      const joined = known && f.n - n <= 2 && f.n >= n && f.t >= t - 1e-4 && f.t - t < 0.5 + dt;
      const far = 2 + 60 * dt;
      for (let i = 0; i < 3; i++) { eye[i] = e[i]; body[i] = c ? c[i] : e[i]; }
      known = true; n = f.n; t = f.t;
      if (!joined || moved >= far) {
        // A jump hides a change of path.
        if (!joined || !trails || walked >= far) { pace = 0; fast = false; held = 0; }
        return fast;
      }
      if (dt <= 0) return fast;
      const step = (trails && walked < far ? walked : moved) * Math.min(1, FRAME / dt);
      pace += (step - pace) * Math.min(1, dt * 1.5);
      held += dt;
      if (fast) {
        if (held >= HOLD && pace < limit * BACK) { fast = false; held = 0; }
      } else if (pace > limit) { fast = true; held = 0; }
      return fast;
    },
    get fast() { return fast; },
    get pace() { return pace; },
  };
}

/**
 * r-ao's own chain, writing its samples into history `h` and resolving from there. Null when that chain has another
 * shape. `full`: { across, a0 } of r-ao. `resolve` is the draw that resolves `h`.
 */
export function seedChain(G, V, full, h, resolve) {
  if (!full?.across || !full.a0 || V?.chain?.length !== 4) return null;
  return [V.chain[0], V.chain[1], G.draw(full.across, h, [full.a0]), resolve];
}






const TRAIL = 16;
const FRAME = 1 / 30;
const BACK = 0.75;
const HOLD = 1;

export const savingsOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadysavings') !== '0';

export function paceKeeper(limit) {
  const eye = new Float64Array(3), body = new Float64Array(3);
  let pace = 0, fast = false, held = 0, known = false, n = -9, t = 0;
  return {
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

export function seedChain(G, V, full, h, resolve) {
  if (!full?.across || !full.a0 || V?.chain?.length !== 4) return null;
  return [V.chain[0], V.chain[1], G.draw(full.across, h, [full.a0]), resolve];
}

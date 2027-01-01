// Keeps exposure adapting through camera moves that are no change of scene.
//
// r-post snaps exposure whenever temporal anti-aliasing drops its history: a quick flick of the mouse, a change
// of resolution by the dynamic scaler, a switch between a car's camera views. Each of those made the whole
// picture jump in brightness and then follow the meter frame by frame for a fifth of a second. The game's own
// grade (render/features/grade) snaps only on teleports and jumps of the clock.
//
// Inside the game, outdoors, only a real jump of the camera counts here. Teleports still settle through
// `app.arrive` and jumps of the clock through r-env. The opening frames, frames drawn for doorways and
// interiors, and the standalone engine keep r-post's own rule.
//   ?off=steady-nlook-exposure   leaves r-post's rule everywhere; toggles live

export const STEADY = {
  /** Metres the eye must move in one frame to count as a jump, as the loader judges it (rt/load.js). */
  jump: 12, speed: 120,
  /** Seconds the clock may run on without a frame before the next one counts as a cut, as in r-taa. */
  gap: 0.5,
  /** Frames after the engine's own first one that keep the old rule, while the host places its camera. */
  opening: 3,
};

/** Returns null outside the game, else { watch(shade), cut(f, moved, was) -> bool, stats() }. */
export function steadyExposure(app, shared) {
  if (!app?.embedded) return null;
  const sw = app.switch?.('steady-nlook-exposure') ?? { on: true };
  let watched = false, seen = false, asked = false, apart = false, wasApart = false, frames = 0, lastT = 0, lastN = -1, kept = 0;

  return {
    /** Notes what r-taa and the host's hooks consume before post runs. */
    watch(shade) {
      if (watched || !shade?.begin) return;
      watched = true;
      const begin = shade.begin;
      shade.begin = (enc, f, ...more) => {
        seen = true; asked = !!app.roam?.cut; apart = !!app.solo;
        return begin(enc, f, ...more);
      };
    },
    /** Whether this frame cuts. `moved` metres since the last frame post saw; `was` r-post's own answer. */
    cut(f, moved, was) {
      const dt = Math.max(0, f.dt || 0), gap = f.t - lastT, A = app.arrive;
      const old = !sw.on || !seen || asked || apart || wasApart || frames < STEADY.opening || f.n !== lastN + 1
        || gap < -1e-4 || gap > STEADY.gap + dt || !!A?.away || !!A?.covered || !!A?.settling || !!shared?.rEnv?.indoors;
      frames++; lastT = f.t; lastN = f.n; wasApart = apart; seen = false;
      if (old) return was;
      const now = moved > Math.max(STEADY.jump, dt * STEADY.speed);
      if (was && !now) kept++;
      return now;
    },
    stats: () => ({ kept }),
  };
}

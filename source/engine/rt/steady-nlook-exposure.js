





export const STEADY = {
  jump: 12, speed: 120,
  gap: 0.5,
  opening: 3,
};

export function steadyExposure(app, shared) {
  if (!app?.embedded) return null;
  const sw = app.switch?.('steady-nlook-exposure') ?? { on: true };
  let watched = false, seen = false, asked = false, apart = false, wasApart = false, frames = 0, lastT = 0, lastN = -1, kept = 0;

  return {
    watch(shade) {
      if (watched || !shade?.begin) return;
      watched = true;
      const begin = shade.begin;
      shade.begin = (enc, f, ...more) => {
        seen = true; asked = !!app.roam?.cut; apart = !!app.solo;
        return begin(enc, f, ...more);
      };
    },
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

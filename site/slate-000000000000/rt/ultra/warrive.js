// Settles exposure on arrival after a teleport.
//
// The game moves the camera to the destination before the scenery there has loaded and reports the arrival
// (`player:teleport`) once it has. A jump seen by r-post therefore spends its settling time on a half-loaded
// view. Here exposure keeps tracking at once from the moment the host reports the arrival, for as long as a
// curtain hides the view, while light that loads on its own is still coming, and for a moment after.
//
//   app.arrive.land()        the player has arrived
//   app.arrive.covered       set by the host: a curtain hides the view
//   app.arrive.away          set by the host: the indoor renderer owns the picture; arrivals are dropped
//   app.arrive.drop()        forget the arrival under way
//   ?off=warrive             leaves r-post's own settling; toggles live

export const ARRIVE = {
  /** Seconds and frames exposure keeps tracking once the view is shown and its light is in. */
  settle: 0.3, frames: 4,
  /** Longest, in seconds, that late light extends tracking after the view is shown. */
  late: 1.5,
  /** Longest tracking lasts behind a curtain. */
  most: 20,
};

/** Whether light that other plugins stream or relight after the scenery is still on its way. */
function lightComing(app, shared) {
  const E = shared?.rEnv;
  if (!E?.live) return false;
  let U;
  try { U = app.shade?.stats?.().ultra; } catch { return false; }
  const gi = U?.['r-tod']?.gi, lamps = U?.['r-night']?.lamps;
  return !!gi?.busy || (!!shared.rNight?.on && (lamps?.loading > 0 || shared.rNight.ready?.pending() > 0));
}

export function arrival(app, shared) {
  const A = ARRIVE, sw = app.switch?.('warrive') ?? { on: true };
  let on = false, left = 0, frames = 0, waited = 0, held = 0, poll = 0, coming = false, count = 0, tracked = 0, late = 0;
  const close = () => { on = false; };
  const api = {
    covered: false, away: false,
    land() {
      if (api.away) return;
      on = true; left = A.settle; frames = A.frames; waited = held = poll = 0; coming = false; count++;
    },
    drop: close,
    get settling() { return on; },
    stats: () => ({ on: sw.on, settling: on, arrivals: count, tracked, late }),
  };

  /** Whether exposure should follow the meter at once in this frame. */
  api.track = (dt) => {
    if (!on) return false;
    if (!sw.on || api.away) { close(); return false; }
    if (api.covered) {
      if ((held += dt) < A.most) { tracked++; return true; }
      close(); return false;
    }
    if (waited < A.late) {
      if (poll-- <= 0) { poll = 3; coming = lightComing(app, shared); }
      if (coming) { waited += Math.max(dt, 1 / 240); late++; tracked++; return true; }
    }
    if (left <= 0 && frames <= 0) { close(); return false; }
    left -= dt; frames--; tracked++;
    return true;
  };
  return api;
}

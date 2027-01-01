






export const ARRIVE = {
  settle: 0.3, frames: 4,
  late: 1.5,
  most: 20,
};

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
